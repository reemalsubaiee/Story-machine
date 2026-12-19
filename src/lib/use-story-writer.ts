import { useCallback, useEffect, useRef, useState } from 'react';

import { apiUrl } from '@/lib/api';
import { getStory, updateStory, type SavedStory } from '@/lib/library';
import type { StoryRequest, StoryResponse } from '@/lib/story';

/** Which stories are being written right now, so leaving and coming back doesn't ask twice. */
const writing = new Set<string>();

/** When the storytellers are busy, ask again by itself this many times, this far apart. */
const BUSY_RETRIES = 1;
const BUSY_WAIT_MS = 8_000;

/** Asks the server for the next chapter, quietly asking again a couple of times if every storyteller is busy. */
async function writeNext(story: SavedStory): Promise<string | null> {
  let problem: string | null = null;
  for (let attempt = 0; attempt <= BUSY_RETRIES; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, BUSY_WAIT_MS));
    const result = await askOnce(story);
    if (result === 'busy') {
      problem = 'So many stories are being written right now! ✨ Tap Try again in a moment.';
      continue;
    }
    return result;
  }
  return problem;
}

/** One request for the next chapter: null when it was saved, 'busy', or a message to show. */
async function askOnce(story: SavedStory): Promise<string | null | 'busy'> {
  const body: StoryRequest = {
    spark: story.spark,
    kind: story.kind,
    childName: story.childName || undefined,
    seed: story.seed,
    look: story.look || undefined,
    duel: !!story.duel,
    villain: story.villain || undefined,
    pages: story.scenes.map((s, i) => ({ text: s.text, choice: story.chosen[i] })).filter((p) => p.choice),
  };
  try {
    const res = await fetch(apiUrl('/api/story'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<StoryResponse> & { error?: string };
    if (res.status === 429) return 'busy';
    if (!res.ok || !data.text) return data.error || `Something went wrong (error ${res.status}).`;
    const latest = getStory(story.id) ?? story;
    updateStory(story.id, {
      title: latest.title || data.title || 'A Bedtime Story',
      look: latest.look || data.look || '',
      villain: latest.villain || data.villain || '',
      scenes: [...latest.scenes, data as StoryResponse],
    });
    return null;
  } catch {
    return "Couldn't reach the storyteller. Check the internet and try again.";
  }
}

/**
 * Drives one story: writes chapter 1 when it's new, and the next chapter after
 * each choice. Returns what the reader needs to show.
 */
export function useStoryWriter(story: SavedStory | undefined) {
  const [busy, setBusy] = useState(() => !!story && writing.has(story.id));
  const [error, setError] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (s: SavedStory) => {
    if (writing.has(s.id)) return;
    writing.add(s.id);
    setBusy(true);
    setError('');
    const problem = await writeNext(s);
    writing.delete(s.id);
    if (!mounted.current) return;
    setBusy(false);
    if (problem) setError(problem);
  }, []);

  // A brand-new story: write chapter 1 straight away.
  const needsFirst = !!story && story.scenes.length === 0;
  useEffect(() => {
    // Started just after this render, so the "dreaming up your story" screen shows first.
    if (needsFirst && story && !writing.has(story.id)) Promise.resolve().then(() => run(story));
    // Only when the story first opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story?.id, needsFirst]);

  const choose = useCallback(
    (choice: string) => {
      if (!story || writing.has(story.id)) return;
      const next = { ...story, chosen: [...story.chosen.slice(0, story.scenes.length - 1), choice] };
      updateStory(story.id, { chosen: next.chosen });
      run(next);
    },
    [story, run],
  );

  const retry = useCallback(() => {
    if (story) run(story);
  }, [story, run]);

  /** After an error, lets the reader pick a different choice instead. */
  const undoChoice = useCallback(() => {
    if (!story) return;
    updateStory(story.id, { chosen: story.chosen.slice(0, story.scenes.length - 1) });
    setError('');
  }, [story]);

  return { busy, error, choose, retry, undoChoice };
}
