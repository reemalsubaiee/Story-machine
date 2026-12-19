/*
 * GET /api/speak?voice=...&text=...
 * "Read it to me": turns a chapter into spoken audio.
 *
 * The voices, best first:
 * 1. ElevenLabs (https://elevenlabs.io), eleven_v3: the most human-sounding. It streams the
 *    audio as it speaks, so the narrator starts within about a second. Paid by the character,
 *    with a monthly allowance.
 * 2. Groq (https://groq.com), Canopy Labs' Orpheus: used when ElevenLabs can't read it (most
 *    often because the month's characters are used up). Free, but small: about 3,600
 *    characters a day (4 or 5 chapters), at most 200 characters a request, WAV only.
 * 3. If both say no, this route answers with an error and the app reads the chapter with the
 *    device's own built-in voice (src/lib/use-narrator.ts), which has no limits.
 *
 * It's a GET so the app's audio player can play it straight from the URL, on the web and on
 * phones. The keys stay here (ELEVENLABS_API_KEY, GROQ_API_KEY).
 *
 * Finished audio is kept in memory and the browser is told to cache it: reading a chapter
 * again is free.
 */

import { ALL_VOICES, MAX_SPEECH_CHARS, VILLAIN_VOICE, VOICES, type VoiceId } from '@/lib/voices';

/** eleven_v3 is ElevenLabs' most expressive, human-sounding model. Set ELEVENLABS_MODEL to use another. */
const DEFAULT_MODEL = 'eleven_v3';
const TIMEOUT_MS = 60_000;

// ---- Groq (Orpheus) --------------------------------------------------------------

const GROQ_SPEECH_URL = 'https://api.groq.com/openai/v1/audio/speech';
const GROQ_MODEL = 'canopylabs/orpheus-v1-english';
/** Orpheus reads at most 200 characters a request. */
const GROQ_MAX_CHARS = 190;
/** A few pieces at a time: fast, and well inside Groq's 10 requests a minute. */
const GROQ_AT_ONCE = 3;
/** Each ElevenLabs narrator's closest Orpheus voice. */
const GROQ_VOICE: Record<VoiceId, string> = {
  [VOICES[0].id]: 'hannah', // Matilda: warm and gentle
  [VOICES[1].id]: 'daniel', // George: a classic storyteller
  [VILLAIN_VOICE.id]: 'troy', // Callum: the cheeky villain
};
/** A short, natural pause between the pieces of a chapter. */
const PAUSE_SECONDS = 0.25;

// Recently made audio, so replays don't pay again (memory only; about 30 chapters).
const CACHE_SIZE = 30;
type Audio = { bytes: ArrayBuffer; type: string };
const cache = new Map<string, Audio>();

// A small per-visitor limit, so the keys can't be drained by one person.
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

/**
 * Kept on the server process (not just this file), because the dev server reloads this file
 * per request:
 * - recent failures by request, so the app can learn why its audio never started;
 * - when ElevenLabs last said its month is used up, so it isn't asked again for a while.
 */
type KnownError = { status: number; error: string; at: number };
const shared = globalThis as typeof globalThis & {
  __moonbeamSpeakErrors?: Map<string, KnownError>;
  __moonbeamElevenLabsOutUntil?: number;
};
const recentErrors = (shared.__moonbeamSpeakErrors ??= new Map<string, KnownError>());
/** After "this month is used up", skip ElevenLabs for this long and go straight to Groq. */
const SKIP_ELEVENLABS_MS = 15 * 60_000;

const OUT_OF_TIME =
  'The storyteller’s voice has used up its reading time for now. You can still read the story yourself, or add more ElevenLabs credits.';

const sendAudio = ({ bytes, type }: Audio) =>
  new Response(bytes, { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable' } });

function keep(key: string, audio: Audio) {
  cache.set(key, audio);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
}

/** Splits a chapter into pieces of at most `max` characters, at sentence ends where possible. */
function pieces(text: string, max: number): string[] {
  const sentences = text.match(/[^.!?…\n]+[.!?…]*["”’)]*\s*|\n+/g) ?? [text];
  const out: string[] = [];
  let piece = '';
  const push = () => {
    if (piece.trim()) out.push(piece.trim());
    piece = '';
  };
  for (const raw of sentences) {
    const sentence = raw.replace(/\s+/g, ' ');
    if (!sentence.trim()) {
      push(); // a paragraph break ends a piece
      continue;
    }
    if ((piece + sentence).length <= max) {
      piece += sentence;
      continue;
    }
    push();
    // A very long sentence: break it at commas, then at spaces.
    let rest = sentence.trim();
    while (rest.length > max) {
      const cut = Math.max(rest.lastIndexOf(', ', max), rest.lastIndexOf(' ', max));
      const at = cut > max / 3 ? cut + 1 : max;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at);
    }
    piece = rest;
  }
  push();
  return out;
}

/** Reads the format and sound data out of a WAV file. */
function readWav(buffer: ArrayBuffer): { fmt: Uint8Array; data: Uint8Array; bytesPerSecond: number; blockAlign: number } | null {
  const view = new DataView(buffer);
  if (buffer.byteLength < 44 || view.getUint32(0, false) !== 0x52494646 /* RIFF */) return null;
  let fmt: Uint8Array | null = null;
  let data: Uint8Array | null = null;
  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const id = String.fromCharCode(...new Uint8Array(buffer, offset, 4));
    let size = view.getUint32(offset + 4, true);
    // Streamed WAVs sometimes leave the size unset; take everything that is there.
    if (id === 'data' && (size === 0 || size === 0xffffffff || offset + 8 + size > buffer.byteLength)) size = buffer.byteLength - offset - 8;
    if (id === 'fmt ') fmt = new Uint8Array(buffer, offset + 8, size);
    if (id === 'data') data = new Uint8Array(buffer, offset + 8, size);
    offset += 8 + size + (size % 2);
  }
  if (!fmt || !data) return null;
  const fmtView = new DataView(fmt.buffer, fmt.byteOffset, fmt.byteLength);
  return { fmt, data, bytesPerSecond: fmtView.getUint32(8, true), blockAlign: fmtView.getUint16(12, true) };
}

/** Joins WAV pieces (all in the same format) into one, with a short pause between them. */
function joinWavs(parts: ArrayBuffer[]): ArrayBuffer | null {
  const wavs = parts.map(readWav);
  if (!wavs.length || wavs.some((w) => !w)) return null;
  const first = wavs[0]!;
  const pause = new Uint8Array(Math.round((first.bytesPerSecond * PAUSE_SECONDS) / first.blockAlign) * first.blockAlign);
  const dataLength = wavs.reduce((sum, w) => sum + w!.data.byteLength, 0) + pause.byteLength * (wavs.length - 1);
  const out = new Uint8Array(12 + 8 + first.fmt.byteLength + 8 + dataLength);
  const view = new DataView(out.buffer);
  const text = (at: number, s: string) => [...s].forEach((c, i) => (out[at + i] = c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, out.byteLength - 8, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, first.fmt.byteLength, true);
  out.set(first.fmt, 20);
  let at = 20 + first.fmt.byteLength;
  text(at, 'data');
  view.setUint32(at + 4, dataLength, true);
  at += 8;
  wavs.forEach((w, i) => {
    if (i > 0) at += pause.byteLength; // silence is already zero
    out.set(w!.data, at);
    at += w!.data.byteLength;
  });
  return out.buffer;
}

/** Reads the text with Groq's Orpheus voice. Returns the audio, or why it couldn't. */
async function speakWithGroq(text: string, voice: VoiceId): Promise<Audio | { status: number; error: string }> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return { status: 503, error: 'No backup voice is set up.' };
  const parts = pieces(text, GROQ_MAX_CHARS);
  const audio: ArrayBuffer[] = new Array(parts.length);
  let problem: { status: number; error: string } | null = null;
  let next = 0;
  const worker = async () => {
    while (!problem && next < parts.length) {
      const i = next++;
      try {
        const res = await fetch(GROQ_SPEECH_URL, {
          method: 'POST',
          signal: AbortSignal.timeout(30_000),
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: GROQ_MODEL, voice: GROQ_VOICE[voice] ?? 'hannah', input: parts[i], response_format: 'wav' }),
        });
        if (!res.ok) {
          const detail = (await res.text()).slice(0, 300);
          console.warn(`[speak] Groq answered ${res.status}: ${detail}`);
          problem = res.status === 429 ? { status: 429, error: OUT_OF_TIME } : { status: 502, error: `The backup voice had a problem (error ${res.status}).` };
          return;
        }
        audio[i] = await res.arrayBuffer();
      } catch {
        problem = { status: 504, error: 'The backup voice took too long.' };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(GROQ_AT_ONCE, parts.length) }, worker));
  if (problem) return problem;
  const joined = joinWavs(audio);
  if (!joined) return { status: 502, error: "The backup voice's audio couldn't be read." };
  console.log(`[speak] read by Groq (${GROQ_VOICE[voice]}), ${parts.length} pieces`);
  return { bytes: joined, type: 'audio/wav' };
}

export async function GET(request: Request) {
  const elevenKey = process.env.ELEVENLABS_API_KEY;
  if (!elevenKey && !process.env.GROQ_API_KEY) return fail(503, "Reading aloud isn't set up yet: no voice key on the server.");

  const url = new URL(request.url);
  const voice = ALL_VOICES.find((v) => v.id === url.searchParams.get('voice'))?.id ?? ALL_VOICES[0].id;
  const text = (url.searchParams.get('text') ?? '').replace(/\s+\n/g, '\n').trim();
  if (text.length < 2) return fail(400, 'Nothing to read.');
  if (text.length > MAX_SPEECH_CHARS) return fail(400, 'That is too long to read in one go.');

  const model = process.env.ELEVENLABS_MODEL || DEFAULT_MODEL;
  const cacheKey = `${model}|${voice}|${text}`;

  // The app asks "what went wrong?" (with check=1) when the voice hasn't started. Answer from
  // what happened to this same request, without asking for (and paying for) new audio.
  const failFor = (status: number, error: string) => {
    recentErrors.set(cacheKey, { status, error, at: Date.now() });
    return fail(status, error);
  };
  if (url.searchParams.get('check') === '1') {
    const known = recentErrors.get(cacheKey);
    if (known && Date.now() - known.at < 120_000) return fail(known.status, known.error);
    return new Response(null, { status: 204 });
  }
  console.log(`[speak] ${ALL_VOICES.find((v) => v.id === voice)?.name}, ${text.length} characters`);
  const kept = cache.get(cacheKey);
  if (kept) return sendAudio(kept);

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooMany(ip)) return failFor(429, "That's a lot of reading in a row. Wait a minute and try again.");

  /** ElevenLabs couldn't read it: try Groq, and only if that fails too, tell the app (which then uses the device's voice). */
  const tryBackupVoice = async (status: number, error: string) => {
    const groq = await speakWithGroq(text, voice);
    if ('bytes' in groq) {
      keep(cacheKey, groq);
      return sendAudio(groq);
    }
    // Both voices are out of time: the app reads it with the device's voice.
    return failFor(status === 402 || groq.status === 429 ? 402 : status, status === 402 ? OUT_OF_TIME : error);
  };

  if (!elevenKey || Date.now() < (shared.__moonbeamElevenLabsOutUntil ?? 0)) {
    return tryBackupVoice(402, OUT_OF_TIME);
  }

  let res: Response;
  try {
    res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/stream?output_format=mp3_44100_128`, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'xi-api-key': elevenKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({
        text,
        model_id: model,
        // Calm and steady for bedtime, but still expressive.
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    });
  } catch {
    return tryBackupVoice(504, 'The narrator took too long. Try again.');
  }

  if (res.status === 401 || res.status === 403 || res.status === 402) {
    const detail = (await res.text()).slice(0, 300);
    console.warn(`[speak] ElevenLabs refused: ${detail}`);
    // The monthly character allowance is used up (ElevenLabs answers 401 "quota_exceeded").
    if (res.status === 402 || /quota_exceeded|credits/i.test(detail)) {
      shared.__moonbeamElevenLabsOutUntil = Date.now() + SKIP_ELEVENLABS_MS;
      return tryBackupVoice(402, OUT_OF_TIME);
    }
    return tryBackupVoice(502, 'ElevenLabs refused the key (check it can use text to speech).');
  }
  if (res.status === 429) return tryBackupVoice(429, 'The narrator is busy. Try again in a moment.');
  if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) {
    console.warn(`[speak] ElevenLabs answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return tryBackupVoice(502, `The narrator had a problem (error ${res.status}).`);
  }

  // Stream the audio on as it is made, so the narrator starts talking within a second,
  // and keep a copy for replays once it has all arrived.
  if (!res.body) return tryBackupVoice(502, "The narrator didn't say anything. Try again.");
  const [toApp, toCache] = res.body.tee();
  new Response(toCache)
    .arrayBuffer()
    .then((bytes) => keep(cacheKey, { bytes, type: 'audio/mpeg' }))
    .catch(() => {});
  return new Response(toApp, {
    headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
