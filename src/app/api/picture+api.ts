/*
 * GET /api/picture?prompt=...&seed=...
 * The illustrator: paints the writer's one-line illustration prompt and sends
 * back the image.
 *
 * - With REPLICATE_API_TOKEN set, it uses Replicate (https://replicate.com),
 *   by default the FLUX Schnell model. Set REPLICATE_MODEL to use another one.
 * - Without it, it falls back to Pollinations (free, one image every 45 seconds).
 *
 * It runs on the server so the Replicate token stays secret, and because
 * Pollinations blocks picture downloads made by browser code. When a service
 * says "wait", we pass that on (HTTP 429 + Retry-After) and the app waits and
 * asks again.
 */

const TIMEOUT_MS = 90_000;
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

async function paintWithPollinations(prompt: string, seed: number): Promise<Response> {
  const params = new URLSearchParams({ width: '768', height: '512', seed: String(seed), nologo: 'true' });
  let res: Response;
  try {
    res = await fetch(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${params}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return fail(504, 'The illustrator took too long.');
  }
  const image = await sendImage(res);
  if (image) return image;
  // The free limit, or the free service being full: "come back in N seconds".
  if (res.status === 402 || res.status === 429 || res.status === 503) {
    return fail(429, 'The illustrator is resting.', retryAfter(res, 10));
  }
  console.warn(`[picture] Pollinations answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return fail(502, `The illustrator had a problem (error ${res.status}).`);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const prompt = (url.searchParams.get('prompt') ?? '')
    .trim()
    // Older stories asked for "big friendly eyes", which painted odd-looking eyes; ask for simpler faces.
    .replace(/cute rounded characters with big friendly eyes/i, 'cute rounded characters with simple sweet faces, small friendly eyes and gentle smiles')
    .slice(0, 900);
  const parsedSeed = Number.parseInt(url.searchParams.get('seed') ?? '', 10);
  const seed = Number.isFinite(parsedSeed) ? parsedSeed : 1;
  if (prompt.length < 3) return fail(400, 'Nothing to paint.');

  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) return paintWithPollinations(prompt, seed);
  const picture = await paintWithReplicate(prompt, seed, token);
  // If Replicate can't paint at all (no credit, bad token, service down), the free illustrator steps in.
  if (picture.status === 502 || picture.status === 504) {
    const reason = await picture.clone().json().catch(() => ({}));
    console.warn(`[picture] Replicate unavailable (${(reason as { error?: string }).error ?? picture.status}); using Pollinations.`);
    return paintWithPollinations(prompt, seed);
  }
  return picture;
}
