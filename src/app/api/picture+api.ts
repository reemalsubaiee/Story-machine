/*
 * GET /api/picture?prompt=...&seed=...
 * The illustrator: paints the writer's one-line illustration prompt and sends
 * back the image.
 *
 * The painters, best first (each one steps in when the one before can't paint):
 * 1. Higgsfield (https://higgsfield.ai), Z-Image Turbo: a real picture-book look with sweet,
 *    simple faces, about $0.015 a picture from the Higgsfield balance. Needs
 *    HIGGSFIELD_API_KEY and HIGGSFIELD_API_SECRET. Set HIGGSFIELD_IMAGE_MODEL to use another.
 *    Its PNGs are made smaller here (960 wide, JPEG) so the app can keep them.
 * 2. Replicate (https://replicate.com), by default FLUX Schnell, with REPLICATE_API_TOKEN set.
 *    Set REPLICATE_MODEL to use another one.
 *
 * There is deliberately no free fallback painter: the free ones paint realistic, odd-looking
 * faces, and every Moonbeam picture must be in the cartoon style. If no painter can paint right
 * now, the app is told to wait and ask again (HTTP 503 + Retry-After).
 *
 * It runs on the server so the keys stay secret. When a service says "wait", we pass that on
 * (HTTP 429 or 503 + Retry-After) and the app waits and asks again.
 */

import jpeg from 'jpeg-js';

import { inMoonbeamStyle } from '@/lib/art-style';
import { PNG } from 'pngjs';

const TIMEOUT_MS = 90_000;
const DEFAULT_HIGGSFIELD_IMAGE_MODEL = 'z-image/turbo';
/** Pictures are kept on the device, so they are made this wide (about 100 KB as JPEG). */
const KEEP_WIDTH = 960;
const DEFAULT_REPLICATE_MODEL = 'black-forest-labs/flux-schnell';

const fail = (status: number, error: string, retryAfter?: number) =>
  Response.json({ error }, { status, headers: retryAfter ? { 'Retry-After': String(retryAfter) } : undefined });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Passes the finished image on to the app, cached for good (the same URL always means the same picture). */
async function sendImage(res: Response): Promise<Response | null> {
  const type = res.headers.get('content-type') ?? '';
  if (!res.ok || !type.startsWith('image/')) return null;
  return new Response(await res.arrayBuffer(), {
    headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}

/** "Come back in N seconds", read from a Retry-After header. */
function retryAfter(res: Response, fallback = 10): number {
  const wait = Number(res.headers.get('retry-after'));
  return Number.isFinite(wait) && wait > 0 ? Math.ceil(wait) : fallback;
}

/** Makes a big PNG smaller: scales it down to KEEP_WIDTH and turns it into a JPEG. */
function shrinkPng(png: ArrayBuffer): Uint8Array | null {
  try {
    const source = PNG.sync.read(Buffer.from(png));
    const scale = Math.min(1, KEEP_WIDTH / source.width);
    const width = Math.round(source.width * scale);
    const height = Math.round(source.height * scale);
    const out = Buffer.alloc(width * height * 4);
    // Average the source pixels that land in each new pixel (smooth, no jagged edges).
    for (let y = 0; y < height; y++) {
      const y0 = Math.floor(y / scale);
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) / scale));
      for (let x = 0; x < width; x++) {
        const x0 = Math.floor(x / scale);
        const x1 = Math.max(x0 + 1, Math.floor((x + 1) / scale));
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let sy = y0; sy < y1 && sy < source.height; sy++) {
          for (let sx = x0; sx < x1 && sx < source.width; sx++) {
            const i = (sy * source.width + sx) * 4;
            r += source.data[i];
            g += source.data[i + 1];
            b += source.data[i + 2];
            n++;
          }
        }
        const o = (y * width + x) * 4;
        out[o] = r / n;
        out[o + 1] = g / n;
        out[o + 2] = b / n;
        out[o + 3] = 255;
      }
    }
    return jpeg.encode({ data: out, width, height }, 85).data;
  } catch (e) {
    console.warn('[picture] could not shrink the PNG:', e instanceof Error ? e.message : e);
    return null;
  }
}

/** Paints with Higgsfield (Z-Image Turbo by default): sends the job, waits for it, and returns a small JPEG. */
async function paintWithHiggsfield(prompt: string, seed: number, auth: string): Promise<Response> {
  const model = process.env.HIGGSFIELD_IMAGE_MODEL || DEFAULT_HIGGSFIELD_IMAGE_MODEL;
  const deadline = Date.now() + TIMEOUT_MS;
  const headers = { Authorization: auth, 'Content-Type': 'application/json' };
  let res: Response;
  try {
    res = await fetch(`https://api.higgsfield.ai/${model}`, {
      method: 'POST',
      signal: AbortSignal.timeout(30_000),
      headers,
      body: JSON.stringify({ prompt, seed: (seed % 1_000_000) + 1, aspect_ratio: '3:2', resolution: '1k' }),
    });
  } catch {
    return fail(504, 'The illustrator took too long.');
  }
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 200);
    console.warn(`[picture] Higgsfield answered ${res.status}: ${detail}`);
    // No balance, bad key, busy or down: the next painter steps in.
    return fail(502, `The illustrator had a problem (error ${res.status}).`);
  }
  const job = (await res.json()) as { status_url?: string };
  if (!job.status_url) return fail(502, "The illustrator didn't start.");

  while (Date.now() < deadline) {
    await sleep(1500);
    let state: { status?: string; images?: { url?: string }[]; image?: { url?: string } };
    try {
      state = await (await fetch(job.status_url, { headers: { Authorization: auth } })).json();
    } catch {
      continue;
    }
    if (state.status === 'completed') {
      const imageUrl = state.images?.[0]?.url ?? state.image?.url;
      if (!imageUrl) return fail(502, 'The illustrator could not paint this one.');
      try {
        const picture = await fetch(imageUrl, { signal: AbortSignal.timeout(30_000) });
        const bytes = await picture.arrayBuffer();
        const type = picture.headers.get('content-type') ?? '';
        const small = type.includes('png') || new Uint8Array(bytes, 0, 4)[1] === 0x50 ? shrinkPng(bytes) : null;
        const body = small ? (small.buffer.slice(small.byteOffset, small.byteOffset + small.byteLength) as ArrayBuffer) : bytes;
        return new Response(body, {
          headers: { 'Content-Type': small ? 'image/jpeg' : type || 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' },
        });
      } catch {
        return fail(502, "Couldn't download the picture.");
      }
    }
    if (state.status === 'failed' || state.status === 'nsfw' || state.status === 'canceled') {
      console.warn(`[picture] Higgsfield job ${state.status}`);
      return fail(502, 'The illustrator could not paint this one.');
    }
  }
  return fail(504, 'The illustrator took too long.');
}

type Prediction = {
  status?: 'starting' | 'processing' | 'succeeded' | 'failed' | 'canceled';
  output?: string[] | string | null;
  error?: string | null;
  urls?: { get?: string };
};

async function paintWithReplicate(prompt: string, seed: number, token: string): Promise<Response> {
  const model = process.env.REPLICATE_MODEL || DEFAULT_REPLICATE_MODEL;
  const deadline = Date.now() + TIMEOUT_MS;
  const auth = { Authorization: `Bearer ${token}` };

  let res: Response;
  try {
    res = await fetch(`https://api.replicate.com/v1/models/${model}/predictions`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { ...auth, 'Content-Type': 'application/json', Prefer: 'wait=60' },
      body: JSON.stringify({
        input: {
          prompt,
          seed,
          aspect_ratio: '3:2',
          num_outputs: 1,
          output_format: 'webp',
          output_quality: 85,
          go_fast: true,
        },
      }),
    });
  } catch {
    return fail(504, 'The illustrator took too long.');
  }

  if (res.status === 401 || res.status === 403) return fail(502, 'Replicate rejected the API token.');
  if (res.status === 402) return fail(502, 'The Replicate account needs credit (add billing at replicate.com).');
  if (res.status === 429) return fail(429, 'The illustrator is resting.', retryAfter(res, 10));
  if (!res.ok) {
    console.warn(`[picture] Replicate answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return fail(502, `The illustrator had a problem (error ${res.status}).`);
  }

  // "Prefer: wait" usually returns the finished picture; if not, keep checking until it's done.
  let prediction = (await res.json()) as Prediction;
  while ((prediction.status === 'starting' || prediction.status === 'processing') && prediction.urls?.get) {
    if (Date.now() > deadline) return fail(504, 'The illustrator took too long.');
    await sleep(1000);
    try {
      prediction = (await (await fetch(prediction.urls.get, { headers: auth })).json()) as Prediction;
    } catch {
      return fail(502, "Couldn't reach the illustrator.");
    }
  }

  const imageUrl = Array.isArray(prediction.output) ? prediction.output[0] : prediction.output;
  if (prediction.status !== 'succeeded' || !imageUrl) {
    console.warn(`[picture] Replicate prediction ${prediction.status}: ${prediction.error ?? 'no output'}`);
    // The safety checker sometimes blocks a harmless picture; the app offers "Paint it again".
    return fail(502, 'The illustrator could not paint this one.');
  }

  try {
    const image = await sendImage(await fetch(imageUrl, { signal: AbortSignal.timeout(30_000) }));
    if (image) return image;
  } catch {
    // fall through
  }
  return fail(502, "Couldn't download the picture.");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  // Every picture is painted in today's Moonbeam style, also for stories made with an older one.
  const asked = (url.searchParams.get('prompt') ?? '').trim();
  if (asked.length < 3) return fail(400, 'Nothing to paint.');
  const prompt = inMoonbeamStyle(asked).slice(0, 1200);
  const parsedSeed = Number.parseInt(url.searchParams.get('seed') ?? '', 10);
  const seed = Number.isFinite(parsedSeed) ? parsedSeed : 1;

  // Each painter in turn; one that can't paint at all (no credit, bad key, down) hands on to the next.
  const painters: { name: string; paint: () => Promise<Response> }[] = [];
  const hfKey = process.env.HIGGSFIELD_API_KEY;
  const hfSecret = process.env.HIGGSFIELD_API_SECRET;
  const token = process.env.REPLICATE_API_TOKEN;
  if (hfKey && hfSecret) painters.push({ name: 'Higgsfield', paint: () => paintWithHiggsfield(prompt, seed, `Key ${hfKey}:${hfSecret}`) });
  if (token) painters.push({ name: 'Replicate', paint: () => paintWithReplicate(prompt, seed, token) });
  for (const painter of painters) {
    const picture = await painter.paint();
    if (picture.status !== 502 && picture.status !== 504) return picture;
    const reason = await picture.clone().json().catch(() => ({}));
    console.warn(`[picture] ${painter.name} unavailable (${(reason as { error?: string }).error ?? picture.status}); trying the next painter.`);
  }
  if (!painters.length) return fail(503, 'No illustrator is set up on the server.');
  // Nobody could paint just now: the app waits a little and asks again (it never gets a non-cartoon picture).
  return fail(503, 'The illustrator is resting.', 20);
}
