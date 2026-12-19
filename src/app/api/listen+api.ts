/*
 * POST /api/listen
 * Turns a spoken story idea into text with Groq's hosted Whisper
 * (https://console.groq.com/docs/speech-to-text). The app records the child or
 * parent while they hold the microphone button and sends the recording here.
 *
 * The Groq key stays on the server (GROQ_API_KEY).
 *
 * Body:    multipart form with "audio" (the recording; webm on the web, m4a on phones)
 * Replies: { text: string }  or  { error: string } with an HTTP error status
 */

const GROQ_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
/** Fast and cheap; set GROQ_MODEL=whisper-large-v3 for a little more accuracy. */
const DEFAULT_MODEL = 'whisper-large-v3-turbo';
/** A spoken spark is a few seconds; this is about 2 minutes of phone audio. */
const MAX_BYTES = 4 * 1024 * 1024;

const LIMIT = 15;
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

/** Whisper sometimes "hears" these in silence; they are not a real idea. */
const SILENCE = /^(?:thank you\.?|thanks for watching!?|you|bye\.?|\.+|…)$/i;

export async function POST(request: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return fail(503, "Talking isn't set up yet: the Groq key is missing on the server. You can still type your idea.");

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooMany(ip)) return fail(429, "That's a lot of talking! Wait a minute and try again.");

  let audio: File | null = null;
  try {
    // (RN typings describe FormData without get(); on the server it is the web FormData.)
    const form = (await request.formData()) as unknown as { get(name: string): unknown };
    const part = form.get('audio');
    if (part && typeof part !== 'string') audio = part as File;
  } catch {
    return fail(400, "The recording wasn't readable.");
  }
  if (!audio || audio.size < 800) return fail(400, "Luma didn't hear anything. Hold the button while you talk.");
  if (audio.size > MAX_BYTES) return fail(413, 'That was a long one! Keep your idea to a few sentences.');

  // Groq works out the format from the file name, so keep a sensible extension.
  const type = audio.type || 'audio/webm';
  const ext = type.includes('mp4') || type.includes('m4a') || type.includes('aac') ? 'm4a' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : type.includes('mpeg') ? 'mp3' : 'webm';
  const upload = new FormData();
  upload.append('file', new File([await audio.arrayBuffer()], `spark.${ext}`, { type }));
  upload.append('model', process.env.GROQ_MODEL || DEFAULT_MODEL);
  upload.append('response_format', 'json');
  upload.append('temperature', '0');
  // A hint about what's being said makes Whisper spell story words better.
  upload.append('prompt', 'A child or parent describing a bedtime story idea: a character, a place, a feeling, or a first line.');

  let res: Response;
  try {
    res = await fetch(GROQ_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}` },
      body: upload,
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    return fail(504, "Couldn't reach the listener. Check the internet and try again.");
  }
  if (res.status === 401 || res.status === 403) return fail(502, 'Groq rejected the key.');
  if (res.status === 429) return fail(429, 'The listener is busy right now. Wait a few seconds and try again.');
  if (!res.ok) {
    console.warn('[listen]', res.status, (await res.text().catch(() => '')).slice(0, 300));
    return fail(502, `The listener had a problem (error ${res.status}).`);
  }

  const data = (await res.json().catch(() => ({}))) as { text?: string };
  const text = (data.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!text || SILENCE.test(text)) return fail(422, "Luma didn't catch that. Try again, a little closer to the microphone.");
  return Response.json({ text });
}
