/*
 * POST /api/story
 * Writes the next chapter of a choose-your-own-adventure bedtime story with a free AI
 * model through OpenRouter (https://openrouter.ai), then turns the scene's
 * one-line illustration prompt into a picture URL.
 *
 * Two AIs work together: the writer (an OpenRouter :free model) writes the
 * scene, three choices and a prompt for the illustrator; the illustrator
 * (Replicate, or free Pollinations without a token) paints that prompt,
 * through our own /api/picture route.
 *
 * The OpenRouter key stays here on the server (OPENROUTER_API_KEY); the app
 * only ever talks to this route.
 *
 * Body:    StoryRequest   (see src/lib/story.ts)
 * Replies: StoryResponse  or  { error: string } with an HTTP error status
 */

import { SPARK_KINDS, STORY_LENGTH, type SparkKind, type StoryRequest, type StoryResponse } from '@/lib/story';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Free models get rate-limited often, so we try these in order until one answers.
 * Set OPENROUTER_MODEL (one id, or several separated by commas) to use others.
 */
const DEFAULT_MODELS = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3.5-lightning:free',
  'z-ai/glm-5.3:free',
  'google/gemma-4-31b-it:free',
];
/** Stop trying more models after this long, so the reader isn't left waiting forever. */
const TOTAL_BUDGET_MS = 110_000;
const PER_MODEL_TIMEOUT_MS = 75_000;

/** Every picture gets the same style, so the story looks like one picture book. */
const ART_STYLE =
  "whimsical children's picture book illustration, soft pastel colors, cute rounded characters with big friendly eyes, dreamy glow, cozy, gentle light, painterly, no text, no words";

// A small per-visitor limit, so the key can't be drained by one person.
const LIMIT = 12;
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
const clean = (s: unknown, max = 4000) =>
  typeof s === 'string' ? s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max) : '';

/** The hidden instructions: the reader never sees these. */
const SYSTEM_PROMPT = `You are Moonbeam, a gentle storyteller who writes choose-your-own-adventure BEDTIME stories for young children (ages 3 to 8). A parent reads each chapter aloud at bedtime, and the child picks what happens next.

The family gives you a spark (a character, a place, a feeling or a first line), and sometimes the child's first name. If you have the child's name, the child is the hero of the story, alongside the spark. Write in the third person ("Emma tiptoed…"), in the past tense, so it reads aloud beautifully.

Each chapter:
- 90 to 140 words, in 2 or 3 short paragraphs separated by a blank line.
- Simple words a young child understands, short sentences, a little rhythm and repetition, gentle sounds ("swish", "hush").
- Warm, magical and kind: friendly creatures, wonder, small brave moments, helping others. A tiny bit of mystery is fine, but nothing scary: no monsters that hurt, no danger, no getting lost alone, no sadness that isn't soothed.
- Follows on directly from the last choice, so the choice really matters.
- Ends with a simple question about what to do next (except the last chapter).

Choices (every chapter except the last): exactly 3, each at most 7 easy words, each starting with one fitting emoji, then a verb (for example "🐢 Ask the turtle for help"). Make them clearly different (one curious, one kind, one playful). Never "go back" or "do nothing".

The story has ${STORY_LENGTH} chapters. As it goes on it gets calmer and sleepier: softer light, slower moments, yawns. On chapter ${STORY_LENGTH - 1}, every choice leads towards home and bed. Chapter ${STORY_LENGTH} is the ending: everything turns out well, everyone is safe and cozy, and the hero drifts off to sleep; end with a soft goodnight line. Set "ending" to true and give no choices.

"illustration": one line (at most 30 words) for an illustrator, describing the single loveliest moment of this chapter: who is there, what they are doing, where, and the light. Describe what can be seen, not names or feelings. Never ask for text or words in the picture.

"look": on the first chapter, one line (at most 30 words) describing how the hero and the world look (a young child's age, hair, pajamas or clothes, colours; the setting), so every picture matches. On later chapters, repeat the look you were given.

"title": a short, magical title for the whole story (at most 6 words). On later chapters, repeat the title you were given.

If the spark is not suitable for a young child's bedtime story (violent, scary, hateful, sexual, or about a real private person), set "ok" to false and give a short, kind "reason" for the parent; otherwise "ok" is true and "reason" is "".

Write in the same language as the spark.

Answer with JSON only, using exactly these fields: "ok", "reason", "title", "scene" (the full chapter text), "illustration", "look", "choices", "ending".`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    reason: { type: 'string' },
    title: { type: 'string' },
    scene: { type: 'string' },
    illustration: { type: 'string' },
    look: { type: 'string' },
    choices: { type: 'array', items: { type: 'string' } },
    ending: { type: 'boolean' },
  },
  required: ['ok', 'reason', 'title', 'scene', 'illustration', 'look', 'choices', 'ending'],
  additionalProperties: false,
};

type AiReply = {
  ok?: boolean;
  reason?: string;
  title?: string;
  scene?: string;
  // Some models use their own name for the chapter text.
  chapter?: string;
  text?: string;
  story?: string;
  illustration?: string;
  look?: string;
  choices?: string[];
  ending?: boolean;
};

/** Reads the JSON even if a model wraps it in ``` fences or adds a sentence around it. */
function parseReply(content: string): AiReply | null {
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(content.slice(start, end + 1)) as AiReply;
  } catch {
    return null;
  }
}

/** The picture for one scene: our illustrator route (src/app/api/picture+api.ts) paints this prompt. */
function pictureUrl(illustration: string, look: string, seed: number): string {
  const prompt = [illustration, look, ART_STYLE]
    .map((part) => part.replace(/[.\s]+$/, ''))
    .filter(Boolean)
    .join('. ')
    .slice(0, 900);
  return `/api/picture?${new URLSearchParams({ prompt, seed: String(seed) })}`;
}

type Attempt = { reply: AiReply } | { status: number; error: string };

async function askModel(model: string, key: string, messages: object[], referer: string, signal: AbortSignal): Promise<Attempt> {
  let res: Response;
  try {
    res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': referer,
        'X-Title': 'Moonbeam',
      },
      body: JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_schema', json_schema: { name: 'story_scene', strict: true, schema: RESPONSE_SCHEMA } },
        temperature: 0.9,
        max_tokens: 4000,
      }),
    });
  } catch (e) {
    const timedOut = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { status: 504, error: timedOut ? 'The storyteller took too long to answer. Try again.' : "Couldn't reach the storyteller." };
  }

  if (res.status === 401 || res.status === 403) return { status: 502, error: 'OpenRouter rejected the key.' };
  if (res.status === 402) return { status: 502, error: 'The OpenRouter account needs credits for this model.' };
  if (res.status === 429) return { status: 429, error: 'The free storytellers are busy right now. Wait a few seconds and try again.' };
  if (!res.ok) return { status: 502, error: `The storyteller had a problem (error ${res.status}).` };

  try {
    const data = (await res.json()) as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
    const reply = parseReply(data.choices?.[0]?.message?.content ?? '');
    if (!reply) return { status: 502, error: "The storyteller's answer couldn't be read. Try again." };
    return { reply };
  } catch {
    return { status: 502, error: "The storyteller's answer couldn't be read. Try again." };
  }
}

export async function POST(request: Request) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return fail(503, "Moonbeam isn't set up yet: the OpenRouter key is missing on the server.");

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  if (tooMany(ip)) return fail(429, "That's a lot of pages in a row. Wait a minute and try again.");

  let body: Partial<StoryRequest>;
  try {
    body = await request.json();
  } catch {
    return fail(400, "The request wasn't readable.");
  }

  const spark = clean(body.spark, 300);
  const kind: SparkKind = SPARK_KINDS.some((k) => k.kind === body.kind) ? (body.kind as SparkKind) : 'character';
  const seed = Number.isInteger(body.seed) ? Number(body.seed) : Math.floor(Math.random() * 1e6);
  const look = clean(body.look, 300);
  const pages = (Array.isArray(body.pages) ? body.pages : [])
    .slice(0, STORY_LENGTH - 1)
    .map((p) => ({ text: clean(p?.text, 2000), choice: clean(p?.choice, 200) }))
    .filter((p) => p.text && p.choice);
  // Only a plain first name, so nothing else can be slipped into the instructions this way.
  const childName = clean(body.childName, 30).replace(/[^\p{L}\p{M}' -]/gu, '').trim();
  if (spark.length < 2) return fail(400, 'Give Moonbeam a spark: a few words is enough.');

  const sceneNumber = pages.length + 1;
  const kindLabel = SPARK_KINDS.find((k) => k.kind === kind)!.label.toLowerCase();

  // The story so far goes in as a conversation: our chapters, then the child's choices.
  const opening = [
    `Our spark is ${kindLabel}: ${spark}`,
    childName ? `The child's name is ${childName}. ${childName} is the hero of the story.` : '',
    `Write chapter 1 of ${STORY_LENGTH}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const messages: object[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: opening },
  ];
  pages.forEach((p, i) => {
    messages.push({ role: 'assistant', content: p.text });
    const next = i + 2;
    messages.push({
      role: 'user',
      content: `We choose: ${p.choice}\n\nWrite chapter ${next} of ${STORY_LENGTH}.${next === STORY_LENGTH ? ' This is the sleepy ending.' : ''}${look ? `\nThe look: ${look}` : ''}`,
    });
  });

  const envModels = (process.env.OPENROUTER_MODEL ?? '').split(',').map((m: string) => m.trim()).filter(Boolean);
  const models = envModels.length ? envModels : DEFAULT_MODELS;
  const referer = new URL(request.url).origin;
  const deadline = Date.now() + TOTAL_BUDGET_MS;

  let last: { status: number; error: string } = { status: 502, error: "Couldn't reach the storyteller." };
  // A model that answered but wrote something unusable gets one more go before we move on.
  const queue = [...models];
  const retried = new Set<string>();
  const tryAgain = (model: string) => {
    if (!retried.has(model)) {
      retried.add(model);
      queue.unshift(model);
    }
  };
  while (queue.length) {
    const model = queue.shift()!;
    const left = deadline - Date.now();
    if (left < 5_000) break;
    const attempt = await askModel(model, key, messages, referer, AbortSignal.timeout(Math.min(left, PER_MODEL_TIMEOUT_MS)));
    if ('status' in attempt) {
      console.warn(`[story] ${model}: ${attempt.error}`);
      last = attempt;
      if (attempt.error.includes('key')) break; // a bad key won't work on any model
      continue;
    }

    const reply = attempt.reply;
    if (reply.ok === false) {
      return fail(422, reply.reason ? `Moonbeam can't write that one: ${reply.reason}` : 'Try a different spark.');
    }
    // Models sometimes add markdown (*sings*, **bold**); the page shows plain prose.
    const text = clean(reply.scene || reply.chapter || reply.text || reply.story).replace(/(\*{1,2}|_{1,2})(\S[^*_\n]*?\S|\S)\1/g, '$2').replace(/^#+\s*/gm, '');
    // A real chapter is at least ~35 words. Sometimes a model puts the short "look"
    // description (or nothing) where the chapter should be; ask again instead of showing that.
    const words = text.split(/\s+/).filter(Boolean).length;
    const lookStart = (look || clean(reply.look)).toLowerCase().slice(0, 30);
    if (words < 35 || (lookStart.length > 10 && text.toLowerCase().startsWith(lookStart))) {
      console.warn(`[story] ${model}: unusable chapter (${words} words), asking again`);
      last = { status: 502, error: 'The storyteller lost its place. Try again.' };
      tryAgain(model);
      continue;
    }

    const ending = sceneNumber >= STORY_LENGTH;
    const choices = ending ? [] : (reply.choices ?? [])
          // Some models number or bullet their choices ("1.", "A)", "- ", "/ "); the app adds its own letters.
          .map((c) => clean(c, 120).replace(/^\s*(?:[-*/•]+|\(?[A-Ca-c1-3][.):]|\d+[.)])\s*/, ''))
          .filter(Boolean).slice(0, 3);
    if (!ending && choices.length < 2) {
      last = { status: 502, error: 'The storyteller forgot the choices. Try again.' };
      tryAgain(model);
      continue;
    }

    const storyLook = look || clean(reply.look, 300);
    const illustration = clean(reply.illustration, 300) || text.slice(0, 200);
    const result: StoryResponse = {
      title: clean(reply.title, 80) || 'An Untold Tale',
      text,
      illustration,
      imageUrl: pictureUrl(illustration, storyLook, seed),
      choices,
      ending,
      look: storyLook,
    };
    return Response.json(result);
  }

  return fail(last.status, last.error);
}
