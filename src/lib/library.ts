/**
 * Everything Moonbeam remembers on this device: the child's name, and every story
 * (finished or not) with its chapters. Kept in AsyncStorage (localStorage on the web).
 *
 * Screens read it with useLibrary(), which re-renders them whenever it changes.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import type { Scene, SparkKind } from '@/lib/story';
import { DEFAULT_VOICE, type VoiceId } from '@/lib/voices';

export type SavedStory = {
  id: string;
  createdAt: number;
  updatedAt: number;
  spark: string;
  kind: SparkKind;
  childName: string;
  seed: number;
  title: string;
  look: string;
  scenes: Scene[];
  /** The choice made after each scene (one fewer than scenes while a choice is pending). */
  chosen: string[];
  /** Hero and villain mode: two AIs take turns writing. */
  duel?: boolean;
  /** Who the villain is, once the villain’s storyteller has invented them. */
  villain?: string;
};

/** voice: the narrator for "Read it to me"; music: background music in the reader. */
export type Profile = { childName: string; onboarded: boolean; voice: VoiceId; music: boolean };

type State = { ready: boolean; profile: Profile; stories: SavedStory[] };

const KEY = 'moonbeam:v1';
let state: State = { ready: false, profile: { childName: '', onboarded: false, voice: DEFAULT_VOICE, music: true }, stories: [] };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function save() {
  const { profile, stories } = state;
  AsyncStorage.setItem(KEY, JSON.stringify({ profile, stories })).catch(() => {
    // Storage full or unavailable: the app keeps working for this visit.
  });
}

function update(next: Partial<State>) {
  state = { ...state, ...next };
  emit();
  save();
}

/** Reads what was saved last time. Called once when the app starts. */
export async function loadLibrary() {
  if (state.ready) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<State>) : {};
    state = {
      ready: true,
      profile: { childName: '', onboarded: false, voice: DEFAULT_VOICE, music: true, ...saved.profile },
      stories: Array.isArray(saved.stories) ? saved.stories : [],
    };
  } catch {
    state = { ...state, ready: true };
  }
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const snapshot = () => state;

export function useLibrary() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

export function saveProfile(profile: Partial<Profile>) {
  update({ profile: { ...state.profile, ...profile } });
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function createStory(spark: string, kind: SparkKind, childName: string, duel = false): SavedStory {
  const story: SavedStory = {
    id: newId(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    spark,
    kind,
    childName,
    seed: Math.floor(Math.random() * 1_000_000),
    title: '',
    look: '',
    scenes: [],
    chosen: [],
    duel,
    villain: '',
  };
  update({ stories: [story, ...state.stories] });
  return story;
}

export function updateStory(id: string, change: Partial<SavedStory>) {
  update({
    stories: state.stories.map((s) => (s.id === id ? { ...s, ...change, updatedAt: Date.now() } : s)),
  });
}

export function deleteStory(id: string) {
  update({ stories: state.stories.filter((s) => s.id !== id) });
  AsyncStorage.getAllKeys()
    .then((keys) => AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(`${PICTURE_KEY}${id}:`))))
    .catch(() => {});
}

export function getStory(id: string) {
  return state.stories.find((s) => s.id === id);
}

export const isFinished = (s: SavedStory) => s.scenes.some((scene) => scene.ending);

/** The newest story that isn't finished yet, for "Continue your story". */
export function unfinishedStory(stories: SavedStory[]) {
  return stories.find((s) => s.scenes.length > 0 && !isFinished(s));
}

// ---- Pictures ---------------------------------------------------------------
// Each painted picture is kept, so going back a page or reopening a story
// doesn't paint (and pay for) it again.

const PICTURE_KEY = 'moonbeam:pic:';
const pictureMemory = new Map<string, string>();

export async function getPicture(storyId: string, page: number): Promise<string | undefined> {
  const key = `${PICTURE_KEY}${storyId}:${page}`;
  if (pictureMemory.has(key)) return pictureMemory.get(key);
  try {
    const saved = await AsyncStorage.getItem(key);
    if (saved) pictureMemory.set(key, saved);
    return saved ?? undefined;
  } catch {
    return undefined;
  }
}

export function keepPicture(storyId: string, page: number, dataUri: string) {
  const key = `${PICTURE_KEY}${storyId}:${page}`;
  pictureMemory.set(key, dataUri);
  AsyncStorage.setItem(key, dataUri).catch(() => {
    // Too big for storage: it still shows for this visit.
  });
}
