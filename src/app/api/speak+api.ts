/*
 * GET /api/speak?voice=...&text=...
 * "Read it to me": turns a chapter into spoken audio with ElevenLabs
 * (https://elevenlabs.io) and sends back an MP3.
 *
 * It's a GET so the app's audio player can stream it straight from the URL,
 * on the web and on phones: ElevenLabs streams the audio as it speaks, so
 * the narrator starts within about a second. The ElevenLabs key stays here (ELEVENLABS_API_KEY).
 *
 * Every character spoken costs ElevenLabs credits, so finished audio is kept
 * in memory and the browser is told to cache it: reading a chapter again is free.
 */

import { ALL_VOICES, MAX_SPEECH_CHARS } from '@/lib/voices';

/** eleven_v3 is ElevenLabs' most expressive, human-sounding model. Set ELEVENLABS_MODEL to use another. */
const DEFAULT_MODEL = 'eleven_v3';
const TIMEOUT_MS = 60_000;

// Recently made audio, so replays don't pay again (memory only; about 30 chapters).
const CACHE_SIZE = 30;
const cache = new Map<string, ArrayBuffer>();

// A small per-visitor limit, so the key can't be drained by one person.
const LIMIT = 20;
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

const sendAudio = (audio: ArrayBuffer) =>
  new Response(audio, {
    headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });

export async function GET(request: Request) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return fail(503, "Reading aloud isn't set up yet: the ElevenLabs key is missing on the server.");

  const url = new URL(request.url);
  const voice = ALL_VOICES.find((v) => v.id === url.searchParams.get('voice'))?.id ?? ALL_VOICES[0].id;
  const text = (url.searchParams.get('text') ?? '').replace(/\s+\n/g, '\n').trim();
  if (text.length < 2) return fail(400, 'Nothing to read.');
  if (text.length > MAX_SPEECH_CHARS) return fail(400, 'That is too long to read in one go.');

  const model = process.env.ELEVENLABS_MODEL || DEFAULT_MODEL;
  const cacheKey = `${model}|${voice}|${text}`;
  console.log(`[speak] ${ALL_VOICES.find((v) => v.id === voice)?.name}, ${text.length} characters`);
  const kept = cache.get(cacheKey);
  if (kept) return sendAudio(kept);

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooMany(ip)) return fail(429, "That's a lot of reading in a row. Wait a minute and try again.");

  let res: Response;
  try {
    res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/stream?output_format=mp3_44100_128`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: model,
        // Calm and steady for bedtime, but still expressive.
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    });
  } catch {
    return fail(504, 'The narrator took too long. Try again.');
  }

  if (res.status === 401 || res.status === 403) {
    console.warn(`[speak] ElevenLabs refused: ${(await res.text()).slice(0, 200)}`);
    return fail(502, 'ElevenLabs refused the key (check it can use text to speech).');
  }
  if (res.status === 402) return fail(502, 'The ElevenLabs account is out of credits.');
  if (res.status === 429) return fail(429, 'The narrator is busy. Try again in a moment.');
  if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) {
    console.warn(`[speak] ElevenLabs answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return fail(502, `The narrator had a problem (error ${res.status}).`);
  }

  // Stream the audio on as it is made, so the narrator starts talking within a second,
  // and keep a copy for replays once it has all arrived.
  if (!res.body) return fail(502, "The narrator didn't say anything. Try again.");
  const [toApp, toCache] = res.body.tee();
  new Response(toCache)
    .arrayBuffer()
    .then((audio) => {
      cache.set(cacheKey, audio);
      if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
    })
    .catch(() => {});
  return new Response(toApp, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
