/** The narrators a parent can choose for "Read it to me" (ElevenLabs built-in voices). Shared by app and server. */
export const VOICES = [
  { id: 'XrExE9yKIg1WjnnlVkGX', name: 'Matilda', about: 'Warm and gentle' },
  { id: 'JBFqnCBsd6RMkjVDRZzb', name: 'George', about: 'A classic storyteller' },
] as const;

export type VoiceId = (typeof VOICES)[number]['id'];
export const DEFAULT_VOICE: VoiceId = VOICES[0].id;

/** The longest text one request may read (a chapter plus its choices fits easily). */
export const MAX_SPEECH_CHARS = 2500;
