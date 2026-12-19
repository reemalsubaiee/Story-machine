/*
 * POST /api/story
 * Writes the next chapter of a choose-your-own-adventure bedtime story with a free AI
 * model through OpenRouter (https://openrouter.ai), then turns the scene's
 * one-line illustration prompt into a picture URL.
 *
 * Several AIs work together:
 * - the writer (an OpenRouter :free model) writes the scene, three choices, a prompt
 *   for the illustrator, and the scene's mood (which picks the background music);
 * - in hero and villain mode there are two writers, each a different model with its
 *   own hidden instructions, and they take turns: the hero's storyteller writes
 *   chapters 1, 3 and 5, the villain's storyteller writes 2 and 4;
 * - the illustrator (Replicate, or free Pollinations) paints the prompt, through our
 *   own /api/picture route.
 *
 * The OpenRouter key stays here on the server (OPENROUTER_API_KEY); the app
 * only ever talks to this route.
 *
 * Body:    StoryRequest   (see src/lib/story.ts)
 * Replies: StoryResponse  or  { error: string } with an HTTP error status
 */

import {
  authorOf,
  MOODS,
  SPARK_KINDS,
  STORY_LENGTH,
  type Author,
  type Mood,
  type SparkKind,
  type StoryRequest,
  type StoryResponse,
} from '@/lib/story';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Free models get rate-limited often, so we try these in order until one answers.
 * Set OPENROUTER_MODEL (one id, or several separated by commas) to use others.
 */
const DEFAULT_MODELS = [
  'nvidia/nemotron-3.5-super-vl:free',
  'z-ai/glm-5.3:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'prime-intellect/intellect-4:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  // Often slow to answer, so it comes last.
  'recursive/flint-v1.1:free',
];
/**
 * The villain's storyteller is a different AI from the hero's: it starts with these,
 * then falls back to the rest. Set OPENROUTER_VILLAIN_MODEL to choose others.
 */
const VILLAIN_FIRST = ['z-ai/glm-5.3:free', 'google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free'];

/** Stop trying more models after this long, so the reader isn't left waiting forever. */
const TOTAL_BUDGET_MS = 110_000;
const PER_MODEL_TIMEOUT_MS = 45_000;
/** How many times to go round all the models when they are all busy. */
const ROUNDS = 3;

/**
 * The backup: when every free model is busy or fails, a cheap paid model writes the chapter,
 * so the story doesn't stop. About $0.0001 a chapter from the OpenRouter credit, and only used
 * when the free ones fail. Set OPENROUTER_BACKUP_MODEL to another model, or to "none" to stay
 * free-only.
 */
const DEFAULT_BACKUP_MODEL = 'mistralai/mistral-nemo';
/** The free models get this long in all; after that the backup writes the chapter, so nobody waits too long. */
const FREE_BUDGET_MS = 45_000;

function backupModel(): string | null {
  const chosen = (process.env.OPENROUTER_BACKUP_MODEL ?? '').trim();
  if (chosen.toLowerCase() === 'none') return null;
  return chosen || DEFAULT_BACKUP_MODEL;
}

/** Every picture gets the same style, so the story looks like one picture book. */
const ART_STYLE =
  "whimsical children's picture book illustration, soft pastel colors, cute rounded characters with simple sweet faces, small friendly eyes and gentle smiles, dreamy glow, cozy, gentle light, painterly, no text, no words";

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

// ---- The hidden instructions: the reader never sees these ----------------------

const AUDIENCE = `You write choose-your-own-adventure BEDTIME stories for young children (ages 3 to 8). A parent reads each chapter aloud at bedtime, and the child picks what happens next.

The family gives a spark (a character, a place, a feeling or a first line), and sometimes the child's first name. If you have the child's name, the child is the hero of the story, alongside the spark. Write in the third person ("Emma tiptoed…"), in the past tense, so it reads aloud beautifully.`;

const CHAPTER_RULES = `Each chapter:
- 90 to 140 words, in 2 or 3 short paragraphs separated by a blank line.
- Simple words a young child understands, short sentences, a little rhythm and repetition, gentle sounds ("swish", "hush").
- Warm, magical and kind. A tiny bit of mystery or mischief is fine, but nothing truly scary: nobody gets hurt, no real danger, no getting lost alone, no sadness that isn't soothed.
- Follows on directly from the last choice, so the choice really matters.
- Ends with a simple question about what to do next (except the last chapter).

Choices (every chapter except the last): exactly 3, each at most 7 easy words, each starting with one fitting emoji, then a verb (for example "🐢 Ask the turtle for help"). Make them clearly different (one curious, one kind, one playful). Never "go back" or "do nothing".

The story has ${STORY_LENGTH} chapters. As it goes on it gets calmer and sleepier: softer light, slower moments, yawns. On chapter ${STORY_LENGTH - 1}, every choice leads towards home and bed. Chapter ${STORY_LENGTH} is the ending: everything turns out well, everyone is safe and cozy, and the hero drifts off to sleep; end with a soft goodnight line. Set "ending" to true and give no choices.`;

const FIELDS = `"illustration": one line (at most 30 words) for an illustrator, describing the single loveliest moment of this chapter: who is there, what they are doing, where, and the light. Describe what can be seen, not names or feelings. Never ask for text or words in the picture.

"look": on the first chapter, one line (at most 30 words) describing how the hero and the world look (a young child's age, hair, pajamas or clothes, colours; the setting), so every picture matches. On later chapters, repeat the look you were given.

"title": a short, magical title for the whole story (at most 6 words). On later chapters, repeat the title you were given.

"mood": the tone of THIS chapter, which picks its background music. One of: "cozy" (warm, safe, homely), "magical" (wonder, sparkles, enchantment), "adventurous" (a journey, bravery, excitement), "mysterious" (secrets, shadows, a puzzle), "silly" (giggles, mischief, funny moments), "sleepy" (yawns, lullaby, drifting off).

If the spark is not suitable for a young child's bedtime story (violent, scary, hateful, sexual, or about a real private person), set "ok" to false and give a short, kind "reason" for the parent; otherwise "ok" is true and "reason" is "".

Write in the same language as the spark.`;

const answerWith = (villain: boolean) =>
  `Answer with JSON only, using exactly these fields: "ok", "reason", "title", "scene" (the full chapter text), "illustration", "look", "mood", ${villain ? '"villain", ' : ''}"choices", "ending".`;

function systemPrompt(author: Author, villain: string): string {
  if (author === 'solo') {
    return [`You are Moonbeam, a gentle storyteller.`, AUDIENCE, CHAPTER_RULES, FIELDS, answerWith(false)].join('\n\n');
  }
  if (author === 'hero') {
    return [
      `You are the HERO'S STORYTELLER. Another storyteller, the villain's, writes every other chapter, and you take turns. You write chapters 1, 3 and ${STORY_LENGTH}.`,
      AUDIENCE,
      `Your side of the story is the hero's: brave, kind, clever and curious. On chapter 1, set the scene and the hero's wish or adventure. On chapter 3, the hero finds a gentle, clever way past the villain's mischief from the chapter before (with help from friends), and wonders why the villain is so grumpy. On the last chapter, the hero turns the villain into a friend (a hug, a shared blanket, a lullaby) and everyone falls asleep.${villain ? `\n\nThe villain in this story: ${villain}` : ''}`,
      CHAPTER_RULES,
      FIELDS,
      answerWith(false),
    ].join('\n\n');
  }
  return [
    `You are the VILLAIN'S STORYTELLER. Another storyteller, the hero's, writes every other chapter, and you take turns. You write chapters 2 and 4.`,
    AUDIENCE,
    `Your side of the story is the villain's: a cheeky, harmless bedtime villain, more grumpy and mischievous than mean (for example a sulky cloud who hides the stars, a sneaky sock goblin, a grumbling moon-moth who tangles the paths). Villains in these stories are never cruel, never frightening, and nobody is ever in danger.

${villain ? `The villain in this story: ${villain}. Keep the same villain.` : 'On chapter 2, invent the villain: a name and how it looks, fitting the story so far. Put that in "villain" (one line, at most 25 words, for example "Grumbleweed, a small purple storm cloud with a frowny face and tiny lightning sparks").'}

In your chapters, the villain makes their move: a funny, gentle problem or twist that gets in the hero's way (something hidden, tangled, swapped, stolen or switched off), told with humour and a little of the villain's grumpy voice. On chapter 4, the villain's mischief runs out of steam: show a hint that the villain is actually lonely, tired or wants to join in. The choices are three ways the hero could respond, at least one of them kind to the villain.`,
    CHAPTER_RULES,
    FIELDS,
    `"villain": ${villain ? 'repeat the villain you were given.' : 'the villain you invented.'}`,
    answerWith(true),
  ].join('\n\n');
}

function responseSchema(withVillain: boolean) {
  const properties: Record<string, object> = {
    ok: { type: 'boolean' },
    reason: { type: 'string' },
    title: { type: 'string' },
    scene: { type: 'string' },
    illustration: { type: 'string' },
    look: { type: 'string' },
    mood: { type: 'string', enum: [...MOODS] },
    choices: { type: 'array', items: { type: 'string' } },
    ending: { type: 'boolean' },
  };
  if (withVillain) properties.villain = { type: 'string' };
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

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
  mood?: string;
  villain?: string;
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

async function askModel(
  model: string,
  key: string,
  messages: object[],
  schema: object,
  referer: string,
  signal: AbortSignal,
): Promise<Attempt> {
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
        response_format: { type: 'json_schema', json_schema: { name: 'story_scene', strict: true, schema } },
        temperature: 0.9,
        // Thinking models (like Nemotron) can spend the whole allowance thinking and never finish
        // the chapter: ask for a short think, and leave plenty of room for the answer.
        reasoning: { effort: 'low' },
        max_tokens: 8000,
      }),
    });
  } catch (e) {
    const timedOut = e instanceof DOMException && (e.name === 'TimeoutError' || e.name === 'AbortError');
    return { status: 504, error: timedOut ? 'The storyteller took too long to answer. Try again.' : "Couldn't reach the storyteller." };
  }

  if (res.status === 401 || res.status === 403) return { status: 502, error: 'OpenRouter rejected the key.' };
  if (res.status === 402) return { status: 502, error: 'The OpenRouter account needs credits for this model.' };
  if (res.status === 429) return { status: 429, error: 'So many stories are being written right now! ✨ Try again in a moment.' };
  if (!res.ok) return { status: 502, error: `The storyteller had a problem (error ${res.status}).` };

  try {
    const data = (await res.json()) as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
    const reply = parseReply(data.choices?.[0]?.message?.content ?? '');
    if (!reply) console.warn(`[story] ${model}: unreadable answer (finish: ${data.choices?.[0]?.finish_reason ?? 'none'})`);
    if (!reply) return { status: 502, error: "The storyteller's answer couldn't be read. Try again." };
    return { reply };
  } catch {
    return { status: 502, error: "The storyteller's answer couldn't be read. Try again." };
  }
}

const AUTHOR_LABEL: Record<Author, string> = { solo: 'Moonbeam', hero: "the hero's storyteller", villain: "the villain's storyteller" };

/** Which models to try, in order: the villain's storyteller starts with a different AI. */
function modelQueue(author: Author): string[] {
  const list = (name: string) => (process.env[name] ?? '').split(',').map((m: string) => m.trim()).filter(Boolean);
  const main = list('OPENROUTER_MODEL').length ? list('OPENROUTER_MODEL') : DEFAULT_MODELS;
  if (author !== 'villain') return main;
  const first = list('OPENROUTER_VILLAIN_MODEL').length ? list('OPENROUTER_VILLAIN_MODEL') : VILLAIN_FIRST;
  // The hero’s favourite model goes last, so the villain is a different AI whenever another one is free.
  const heroFirst = main[0];
  return [...first, ...main.filter((m: string) => !first.includes(m) && m !== heroFirst), ...(first.includes(heroFirst) ? [] : [heroFirst])];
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
  const duel = body.duel === true;
  const knownVillain = duel ? clean(body.villain, 200) : '';
  const pages = (Array.isArray(body.pages) ? body.pages : [])
    .slice(0, STORY_LENGTH - 1)
    .map((p) => ({ text: clean(p?.text, 2000), choice: clean(p?.choice, 200) }))
    .filter((p) => p.text && p.choice);
  // Only a plain first name, so nothing else can be slipped into the instructions this way.
  const childName = clean(body.childName, 30).replace(/[^\p{L}\p{M}' -]/gu, '').trim();
  if (spark.length < 2) return fail(400, 'Give Moonbeam a spark: a few words is enough.');

  const sceneNumber = pages.length + 1;
  const author = authorOf(sceneNumber, duel);
  const kindLabel = SPARK_KINDS.find((k) => k.kind === kind)!.label.toLowerCase();

  // The story so far, chapter by chapter, with who wrote each one and what the child chose.
  const sofar = pages
    .map((p, i) => {
      const by = duel ? ` (by ${AUTHOR_LABEL[authorOf(i + 1, duel)]})` : '';
      return `Chapter ${i + 1}${by}:\n${p.text}\n\nThe child chose: ${p.choice}`;
    })
    .join('\n\n---\n\n');
  const ask = [
    `Our spark is ${kindLabel}: ${spark}`,
    childName ? `The child's name is ${childName}. ${childName} is the hero of the story.` : '',
    sofar ? `The story so far:\n\n${sofar}` : '',
    look ? `The look: ${look}` : '',
    `Write chapter ${sceneNumber} of ${STORY_LENGTH}.${sceneNumber === STORY_LENGTH ? ' This is the sleepy ending.' : ''}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const messages: object[] = [
    { role: 'system', content: systemPrompt(author, knownVillain) },
    { role: 'user', content: ask },
  ];
  const schema = responseSchema(author === 'villain');

  const referer = new URL(request.url).origin;
  const deadline = Date.now() + TOTAL_BUDGET_MS;

  let last: { status: number; error: string } = { status: 502, error: "Couldn't reach the storyteller." };
  // A model that answered but wrote something unusable gets one more go before we move on.
  const queue = modelQueue(author);
  const retried = new Set<string>();
  const tryAgain = (model: string) => {
    if (!retried.has(model)) {
      retried.add(model);
      queue.unshift(model);
    }
  };
  // Free models are often busy for a few seconds at a time. When every one of them fails, the
  // paid backup writes the chapter; if that fails too, wait a moment and go round the free ones
  // again (up to ROUNDS times) instead of giving up straight away.
  const backup = backupModel();
  let usedBackup = false;
  const freeDeadline = Date.now() + FREE_BUDGET_MS;
  for (let round = 1; round <= ROUNDS; round++) {
    if (round > 1) {
      if (backup && !usedBackup) {
        usedBackup = true;
        console.warn(`[story] every free model failed, asking the backup (${backup})`);
        queue.push(backup);
      } else {
        if (deadline - Date.now() < 25_000) break;
        console.warn(`[story] every model was busy, trying again (round ${round})`);
        await new Promise((r) => setTimeout(r, 3_000 * round));
        queue.push(...modelQueue(author));
        retried.clear();
      }
    }
    while (queue.length) {
      const model = queue.shift()!;
      const left = deadline - Date.now();
      // While the backup is still unused, the free models only get FREE_BUDGET_MS in all.
      const limit = backup && !usedBackup ? Math.min(left, freeDeadline - Date.now()) : left;
      if (limit < 5_000) {
        queue.length = 0;
        break;
      }
      const attempt = await askModel(model, key, messages, schema, referer, AbortSignal.timeout(Math.min(limit, PER_MODEL_TIMEOUT_MS)));
      if ('status' in attempt) {
        console.warn(`[story] ${model}: ${attempt.error}`);
        last = attempt;
        if (attempt.error.includes('key')) return fail(attempt.status, attempt.error); // a bad key won't work on any model
        continue;
      }

      const reply = attempt.reply;
      if (reply.ok === false) {
        return fail(422, reply.reason ? `Moonbeam can't write that one: ${reply.reason}` : 'Try a different spark.');
      }
      // Models sometimes add markdown (*sings*, **bold**); the page shows plain prose.
      const text = clean(reply.scene || reply.chapter || reply.text || reply.story)
        .replace(/(\*{1,2}|_{1,2})(\S[^*_\n]*?\S|\S)\1/g, '$2')
        .replace(/^#+\s*/gm, '');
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
      const choices = ending
        ? []
        : (reply.choices ?? [])
            // Some models number or bullet their choices ("1.", "A)", "- ", "/ "); the app adds its own letters.
            .map((c) => clean(c, 120).replace(/^\s*(?:[-*/•]+|\(?[A-Ca-c1-3][.):]|\d+[.)])\s*/, ''))
            .filter(Boolean)
            .slice(0, 3);
      if (!ending && choices.length < 2) {
        last = { status: 502, error: 'The storyteller forgot the choices. Try again.' };
        tryAgain(model);
        continue;
      }

      const storyLook = look || clean(reply.look, 300);
      const illustration = clean(reply.illustration, 300) || text.slice(0, 200);
      const said = clean(reply.mood, 20).toLowerCase();
      const mood: Mood = ending ? 'sleepy' : (MOODS as readonly string[]).includes(said) ? (said as Mood) : 'cozy';
      const villain = knownVillain || (author === 'villain' ? clean(reply.villain, 200) : '');
      const result: StoryResponse = {
        title: clean(reply.title, 80) || 'An Untold Tale',
        text,
        illustration,
        imageUrl: pictureUrl(illustration, storyLook, seed),
        choices,
        ending,
        author,
        mood,
        look: storyLook,
        villain,
      };
      console.log(`[story] chapter ${sceneNumber} by ${author} (${model}), mood ${mood}`);
      return Response.json(result);
    }
  }

  return fail(last.status, last.error);
}
