/** The narrators a parent can choose for "Read it to me" (ElevenLabs built-in voices). Shared by app and server. */
export const VOICES = [
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda', about: 'Warm and gentle' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', about: 'A classic storyteller' },
] as const;

/**
 * In hero and villain mode, the villain's chapters are read by a different voice
 * (ElevenLabs' built-in "Callum", a husky trickster), so you can hear whose turn it is.
 */
export const VILLAIN_VOICE = { id: 'N2lVS1w4EtoT3dr4eOWO', name: 'Callum', about: 'A cheeky trickster' } as const;

/** Every voice the server will speak with. */
export const ALL_VOICES = [...VOICES, VILLAIN_VOICE] as const;

export type VoiceId = (typeof ALL_VOICES)[number]['id'];
export const DEFAULT_VOICE: VoiceId = VOICES[0].id;

/** The longest text one request may read (a chapter plus its choices fits easily). */
export const MAX_SPEECH_CHARS = 2500;
