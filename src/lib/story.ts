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

/** One page of the story, as the server sends it back. */
export type Scene = {
  title: string;
  text: string;
  /** The one-line prompt the writer wrote for the illustrator. */
  illustration: string;
  imageUrl: string;
  choices: string[];
  ending: boolean;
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
  pages: { text: string; choice: string }[];
};

export type StoryResponse = Scene & { look: string };
