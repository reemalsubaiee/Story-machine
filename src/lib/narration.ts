import { asksQuestion, type Scene } from '@/lib/story';
import { MAX_SPEECH_CHARS } from '@/lib/voices';

/** The colour of each choice button, in the order they're shown (see ChoiceColors). */
const BUTTON_NAMES = ['yellow', 'pink', 'green'];

/** Emojis read badly out loud, so they're left out of the spoken text. */
const plain = (s: string) =>
  s
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * What the narrator says for one page: the chapter, then (if the child still has to choose)
 * the choices by button colour, so children who can't read yet can still pick.
 */
export function narrationFor(scene: Scene, page: number, opts: { askChoices: boolean; childName: string }): string {
  const parts: string[] = [];
  parts.push(scene.ending ? 'The last chapter.' : `Chapter ${page + 1}.`);
  parts.push(
    scene.text
      .split(/\n\s*\n|\n/)
      .map(plain)
      .filter(Boolean)
      .join('\n\n'),
  );

  if (opts.askChoices && scene.choices.length) {
    const said = scene.choices.map((c, i) => {
      const choice = plain(c).replace(/[.!?]+$/, '');
      const first = choice.charAt(0).toLowerCase() + choice.slice(1);
      const lead = i === scene.choices.length - 1 && i > 0 ? 'Or the' : 'The';
      return `${lead} ${BUTTON_NAMES[i] ?? 'next'} button: ${first}.`;
    });
    // The chapter usually ends with its own question; only ask one if it doesn’t.
    parts.push(`${asksQuestion(scene.text) ? '' : 'What should happen next?\n'}${said.join('\n')}`);
  }

  if (scene.ending) {
    parts.push(`The End.\n\nSweet dreams${opts.childName ? `, ${opts.childName}` : ''}.`);
  }

  return parts.join('\n\n').slice(0, MAX_SPEECH_CHARS);
}
