import { type AudioPlayer, useAudioPlayer } from 'expo-audio';
import { useEffect, useRef } from 'react';

import type { Mood } from '@/lib/story';

/** One looping piece per mood, composed by scripts/make-music.mjs. */
const MUSIC: Record<Mood, number> = {
  cozy: require('@/assets/audio/mood-cozy.wav'),
  magical: require('@/assets/audio/mood-magical.wav'),
  adventurous: require('@/assets/audio/mood-adventurous.wav'),
  mysterious: require('@/assets/audio/mood-mysterious.wav'),
  silly: require('@/assets/audio/mood-silly.wav'),
  sleepy: require('@/assets/audio/mood-sleepy.wav'),
};

/** Quiet enough to sit under a parent's voice. */
const VOLUME = 0.2;
/** While the narrator reads, the music drops right down so every word is clear. */
const DUCKED = 0.05;
const FADE_MS = 900;

// The player is a native object we control from effects, not React state.
const setVolume = (p: AudioPlayer, v: number) => {
  p.volume = Math.max(0, Math.min(1, v));
};
const startLoop = (p: AudioPlayer, source: number) => {
  p.replace(source);
  p.loop = true;
  p.volume = 0;
  p.play();
};

/**
 * Plays soft background music that fits the scene's mood, looping, and cross-fades
 * when the mood changes. `duck` turns it down (while "Read it to me" is talking).
 */
export function useMoodMusic(mood: Mood | undefined, on: boolean, duck: boolean) {
  const player = useAudioPlayer(null);
  const playing = useRef<Mood | null>(null);
  const fade = useRef<ReturnType<typeof setInterval> | null>(null);
  const job = useRef(0);

  /** Glides the volume to `to`, then runs `then`. A newer glide cancels this one. */
  const glide = (to: number, then?: () => void) => {
    if (fade.current) clearInterval(fade.current);
    const id = ++job.current;
    const from = player.volume;
    const steps = Math.max(1, Math.round(FADE_MS / 50));
    let step = 0;
    fade.current = setInterval(() => {
      if (id !== job.current) return;
      step++;
      setVolume(player, from + ((to - from) * step) / steps);
      if (step >= steps) {
        if (fade.current) clearInterval(fade.current);
        fade.current = null;
        then?.();
      }
    }, 50);
  };

  useEffect(() => {
    const target = duck ? DUCKED : VOLUME;
    if (!on || !mood) {
      if (playing.current) glide(0, () => player.pause());
      playing.current = null;
      return;
    }
    if (playing.current === mood) {
      glide(target);
      return;
    }
    const start = () => {
      startLoop(player, MUSIC[mood]);
      glide(target);
    };
    // Fade the old piece out first, if there is one.
    if (playing.current) glide(0, start);
    else start();
    playing.current = mood;
    // glide only touches the player and refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, on, duck, player]);

  useEffect(
    () => () => {
      if (fade.current) clearInterval(fade.current);
    },
    [],
  );
}
