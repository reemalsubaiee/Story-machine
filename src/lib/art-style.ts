/**
 * Moonbeam's one art style, used for every story picture (src/app/api/story+api.ts,
 * src/app/api/picture+api.ts) and every moving clip (src/app/api/video+api.ts): a cozy 2D
 * cartoon picture-book look with simple dot-eyed faces. scripts/make-art.mjs keeps a copy
 * for the app's own artwork; change both together.
 */
export const ART_STYLE =
  "cute 2D cartoon picture book illustration, soft flat colors with gouache and colored-pencil texture, round faces with small black dot eyes, rosy cheeks and tiny smiles, chubby rounded characters, pastel blues, creams and pinks, warm cozy glowing light, no text";

/** Higgsfield's painter fails on prompts much longer than this, so every prompt is kept within it. */
export const MAX_PROMPT_CHARS = 850;

/** How older stories described the style; their pictures are repainted in ART_STYLE instead. */
const OLD_STYLES = ["whimsical children's picture book illustration", "cute 2D cartoon children's picture book illustration", ART_STYLE.slice(0, 40)];

/**
 * The same scene in today's style: whatever style a saved prompt asked for is replaced with
 * ART_STYLE, and the scene is trimmed (at a word) so the whole prompt fits MAX_PROMPT_CHARS.
 */
export function inMoonbeamStyle(prompt: string): string {
  const at = OLD_STYLES.map((s) => prompt.indexOf(s)).filter((i) => i >= 0);
  let scene = (at.length ? prompt.slice(0, Math.min(...at)) : prompt).replace(/[.,\s]+$/, '');
  const room = MAX_PROMPT_CHARS - ART_STYLE.length - 2;
  if (scene.length > room) scene = scene.slice(0, scene.lastIndexOf(' ', room)).replace(/[.,\s]+$/, '');
  return `${scene}. ${ART_STYLE}`;
}
