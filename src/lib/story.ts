/** Shared between the app and the server route (src/app/api/story+api.ts). */

export type SparkKind = 'character' | 'place' | 'mood' | 'first-line';

export const SPARK_KINDS: {
  kind: SparkKind;
  label: string;
  emoji: string;
  hint: string;
  placeholder: string;
}[] = [
  { kind: 'character', label: 'A character', emoji: '🦊', hint: 'Who is the story about?', placeholder: 'A little fox who is afraid of the dark' },
  { kind: 'place', label: 'A place', emoji: '🏰', hint: 'Where does it happen?', placeholder: 'A castle made of clouds' },
  { kind: 'mood', label: 'A feeling', emoji: '🌙', hint: 'How should it feel?', placeholder: 'Cozy and calm, like a warm blanket' },
  { kind: 'first-line', label: 'A first line', emoji: '✏️', hint: 'How does it begin?', placeholder: 'One night, the stars started to whisper…' },
];

/** How many chapters a bedtime story has. The last one is the sleepy ending, with no choices. */
export const STORY_LENGTH = 5;

/**
 * Hero and villain mode: two different AIs take turns. The hero’s storyteller writes
 * chapters 1, 3 and 5; the villain’s storyteller writes 2 and 4.
 */
export type Author = 'solo' | 'hero' | 'villain';

export function authorOf(chapter: number, duel: boolean): Author {
  if (!duel) return 'solo';
  return chapter % 2 === 0 ? 'villain' : 'hero';
}

/** The tone of a chapter, which picks its background music. */
export const MOODS = ['cozy', 'magical', 'adventurous', 'mysterious', 'silly', 'sleepy'] as const;
export type Mood = (typeof MOODS)[number];

/** One page of the story, as the server sends it back. */
export type Scene = {
  title: string;
  text: string;
  /** The one-line prompt the writer wrote for the illustrator. */
  illustration: string;
  imageUrl: string;
  choices: string[];
  ending: boolean;
  /** Which storyteller wrote it (older stories don’t say). */
  author?: Author;
  /** The tone the writer detected, for the background music. */
  mood?: Mood;
  /** "Make it move": the Higgsfield clip of this page (expires after about a week), or the clip being made. */
  videoUrl?: string;
  videoMadeAt?: number;
  videoJob?: string;
};

/** What the app sends: the spark, plus every scene so far and the choice made after it. */
export type StoryRequest = {
  spark: string;
  kind: SparkKind;
  /** Optional: the child's first name, so they can be the hero. */
  childName?: string;
  /** A random number per story, so every picture in one story shares a look. */
  seed: number;
  /** Set by the first scene: what the hero and world look like, reused in every picture. */
  look?: string;
  /** Hero and villain mode: two AIs take turns writing. */
  duel?: boolean;
  /** Set by the villain’s first chapter: who the villain is, kept for the rest of the story. */
  villain?: string;
  pages: { text: string; choice: string; author?: Author }[];
};

export type StoryResponse = Scene & { look: string; villain: string };

/**
 * The storyteller ends each chapter with its own question ("What should Emma do next?").
 * The app only asks "What should happen next?" itself when a chapter doesn't, so the
 * question is never asked twice.
 */
export function asksQuestion(text: string): boolean {
  return /\?\s*["'”’)]*\s*$/u.test(text.trim());
}
