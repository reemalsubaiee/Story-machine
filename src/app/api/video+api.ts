/*
 * /api/video: turns a page's picture into a short moving clip with Higgsfield
 * (https://docs.higgsfield.ai), using Kling 2.5 Turbo Standard image-to-video.
 *
 * POST { picture: data URI of the painted page (or our own /api/picture?… path), prompt }
 *   → { id }   the Higgsfield request id; the clip takes a minute or two
 * GET  ?id=…
 *   → { status: 'working' }  |  { status: 'done', url }  |  { error } with an HTTP error status
 *
 * The Higgsfield key stays on the server (HIGGSFIELD_API_KEY and HIGGSFIELD_API_SECRET,
 * from https://console.higgsfield.ai). Each finished clip is charged to that account;
 * failed ones are not.
 */

const API = 'https://api.higgsfield.ai';
/**
 * Kling 2.5 Turbo Standard: the cheapest sharp option (720p, $0.0315 a second, so about
 * $0.16 a clip). PixVerse v6 at 360p is a little cheaper but blurry on a tablet; Kling 3.0
 * Standard is about $0.36 a clip. Set HIGGSFIELD_VIDEO_MODEL to use another endpoint.
 */
const DEFAULT_MODEL = 'kling-video/v2.5-turbo/standard/image-to-video';
const SECONDS = 5;
/** Pictures from Replicate are about 100 KB; this leaves plenty of room. */
const MAX_PICTURE_BYTES = 8 * 1024 * 1024;

/** Video costs real money, so each visitor gets a few clips a minute at most. */
const LIMIT = 4;
const WINDOW_MS = 60_000;
const recent = new Map<string, number[]>();
function tooMany(ip: string): boolean {
  const now = Date.now();
  const times = (recent.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  times.push(now);
  recent.set(ip, times);
  return times.length > LIMIT;
}

const fail = (status: number, error: string) => Response.json({ error }, { status });

function credentials(): string | null {
  const key = process.env.HIGGSFIELD_API_KEY;
  const secret = process.env.HIGGSFIELD_API_SECRET;
  return key && secret ? `Key ${key}:${secret}` : null;
}

/** Turns a Higgsfield error answer into something a parent can act on. */
async function problem(res: Response, what: string): Promise<Response> {
  const detail = (await res.text().catch(() => '')).slice(0, 300);
  console.warn(`[video] ${what}: ${res.status} ${detail}`);
  // Checked first: Higgsfield answers 403 "not_enough_credits" when the balance is empty.
  if (res.status === 402 || /balance|credit|insufficient|funds/i.test(detail)) {
    return fail(502, 'The Higgsfield account needs credit to make moving pictures. Add balance in the Higgsfield console (console.higgsfield.ai).');
  }
  if (res.status === 401 || res.status === 403) return fail(502, 'Higgsfield rejected the key. Check HIGGSFIELD_API_KEY and HIGGSFIELD_API_SECRET.');
  if (res.status === 429) return fail(429, 'Lots of pictures are coming to life right now. Try again in a minute.');
  return fail(502, `The animator had a problem (error ${res.status}).`);
}

/** Reads the picture: the app sends the copy it already has, so it isn't painted (and paid for) twice. */
async function readPicture(picture: string, origin: string): Promise<{ bytes: ArrayBuffer; type: string } | null> {
  const data = /^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(picture);
  if (data) {
    const bytes = Uint8Array.from(atob(data[2]), (c) => c.charCodeAt(0));
    return { bytes: bytes.buffer, type: data[1] };
  }
  // Otherwise only our own illustrator route, so this can't be used to fetch other sites.
  if (!picture.startsWith('/api/picture?')) return null;
  const res = await fetch(new URL(picture, origin), { signal: AbortSignal.timeout(90_000) });
  const type = res.headers.get('content-type')?.split(';')[0] ?? '';
  if (!res.ok || !type.startsWith('image/')) return null;
  return { bytes: await res.arrayBuffer(), type };
}

export async function POST(request: Request) {
  const auth = credentials();
  if (!auth) return fail(503, "Moving pictures aren't set up yet: add a Higgsfield key on the server.");

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooMany(ip)) return fail(429, 'That’s a lot of moving pictures! Wait a minute and try again.');

  let body: { picture?: unknown; prompt?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail(400, "The request wasn't readable.");
  }
  const picture = typeof body.picture === 'string' ? body.picture : '';
  const scene = typeof body.prompt === 'string' ? body.prompt.replace(/\s+/g, ' ').trim().slice(0, 400) : '';
  if (!picture) return fail(400, 'Which picture should move?');

  const image = await readPicture(picture, new URL(request.url).origin).catch(() => null);
  if (!image) return fail(400, '🎨 The picture is still being painted. Once it appears, tap Make it move and watch it come alive!');
  if (image.bytes.byteLength > MAX_PICTURE_BYTES) return fail(413, 'That picture is too big to animate.');

  // 1. Ask Higgsfield where to upload the picture, then upload it there.
  const slot = await fetch(`${API}/files/generate-upload-url`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ content_type: image.type }),
  });
  if (!slot.ok) return problem(slot, 'upload url');
  const { public_url, upload_url, upload_headers } = (await slot.json()) as {
    public_url: string;
    upload_url: string;
    upload_headers?: Record<string, string>;
  };
  // The upload address is pre-signed: no Higgsfield key goes there.
  const put = await fetch(upload_url, { method: 'PUT', headers: upload_headers ?? { 'Content-Type': image.type }, body: image.bytes });
  if (!put.ok) return problem(put, 'upload');

  // 2. Ask for the clip: gentle movement only, like a picture book coming to life.
  const prompt = [
    scene,
    'Static camera: the camera does not move, pan or zoom, and the framing stays exactly as in the picture, with every character staying in place. Only small, gentle movements inside the picture: twinkling stars and lights, softly falling snow or drifting sparkles, hair and fabric swaying a little, characters blinking and breathing calmly. Keep exactly the same cute 2D cartoon picture-book style as the picture: soft flat colors, gouache and colored-pencil texture, simple round faces with small black dot eyes and rosy cheeks. Calm bedtime mood, no new characters, no text.',
  ]
    .filter(Boolean)
    .join(' ');
  const model = process.env.HIGGSFIELD_VIDEO_MODEL || DEFAULT_MODEL;
  const job = await fetch(`${API}/${model}`, {
    method: 'POST',
    headers: { Authorization: auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      image_url: public_url,
      prompt,
      duration: SECONDS,
      // The app plays clips silently; only Kling 3.0 makes (and charges for) sound unless told not to.
      ...(model.includes('v3.0') ? { sound: 'off' } : {}),
      ...(model.includes('kling') ? { negative_prompt: 'realistic, photorealistic, 3D render, detailed realistic eyes, camera movement, panning, zooming, tracking shot, characters leaving the frame, fast motion, sudden changes, distorted faces, extra limbs, text, words, scary' } : {}),
    }),
  });
  if (!job.ok) return problem(job, 'submit');
  const { request_id } = (await job.json()) as { request_id?: string };
  if (!request_id) return fail(502, "The animator didn't start. Try again.");
  console.log(`[video] started ${request_id}`);
  return Response.json({ id: request_id });
}

export async function GET(request: Request) {
  const auth = credentials();
  if (!auth) return fail(503, "Moving pictures aren't set up yet: add a Higgsfield key on the server.");

  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[\w-]{6,80}$/.test(id)) return fail(400, 'Which clip?');

  const res = await fetch(`${API}/requests/${id}/status`, { headers: { Authorization: auth } });
  if (!res.ok) return problem(res, 'status');
  const data = (await res.json()) as { status?: string; video?: { url?: string } };
  switch (data.status) {
    case 'completed':
      return data.video?.url ? Response.json({ status: 'done', url: data.video.url }) : fail(502, 'The clip came back empty. Try again.');
    case 'nsfw':
      return fail(422, "The animator wouldn't make this one. Try another page.");
    case 'failed':
    case 'canceled':
      return fail(502, "This picture couldn't come to life. Try again.");
    default:
      return Response.json({ status: 'working' });
  }
}
