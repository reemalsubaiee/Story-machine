import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import Constants from 'expo-constants';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import type { VoiceId } from '@/lib/voices';

export type NarratorState = 'idle' | 'loading' | 'playing' | 'paused' | 'done';

/** Where /api/speak lives: the same site on the web; the dev server's address on a phone. */
function speechUrl(text: string, voice: VoiceId) {
  const query = `/api/speak?${new URLSearchParams({ voice, text })}`;
  if (Platform.OS === 'web') return query;
  const host = Constants.expoConfig?.hostUri;
  return host ? `http://${host}${query}` : query;
}

/** If no sound has started after this long, something went wrong. */
const START_TIMEOUT_MS = 25_000;

let audioModeSet = false;

/**
 * Reads text aloud with the chosen ElevenLabs voice, through our /api/speak route.
 * The player streams the audio as it arrives, so the voice starts within about a second.
 * One narrator per screen: starting a new text stops the old one.
 */
export function useNarrator(voice: VoiceId) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState('');
  const request = useRef(0);
  const started = useRef(false);

  useEffect(() => {
    // Play even when an iPhone's silent switch is on: this is the whole point of the button.
    if (!audioModeSet && Platform.OS !== 'web') {
      audioModeSet = true;
      setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (status.playing) started.current = true;
  }, [status.playing]);

  const play = useCallback(
    (text: string, withVoice?: VoiceId) => {
      const id = ++request.current;
      const url = speechUrl(text, withVoice ?? voice);
      started.current = false;
      setCurrent(text);
      setError('');
      player.replace({ uri: url });
      player.play();

      // If nothing plays, ask the route what went wrong (an error answer costs nothing).
      setTimeout(async () => {
        if (id !== request.current || started.current) return;
        player.pause();
        let message = "Couldn't read that aloud. Try again.";
        try {
          const res = await fetch(url, { method: 'GET' });
          if (!res.ok) message = ((await res.json().catch(() => ({}))) as { error?: string }).error || message;
        } catch {
          message = "Couldn't reach the narrator. Check the internet and try again.";
        }
        if (id !== request.current) return;
        setError(message);
        setCurrent(null);
      }, START_TIMEOUT_MS);
    },
    [player, voice],
  );

  const stop = useCallback(() => {
    request.current++;
    player.pause();
    setCurrent(null);
  }, [player]);

  const pause = useCallback(() => player.pause(), [player]);
  const resume = useCallback(() => {
    // After the end, "play" starts again from the top.
    if (status.duration > 0 && status.currentTime >= status.duration - 0.3) player.seekTo(0);
    player.play();
  }, [player, status.currentTime, status.duration]);

  const finished = status.duration > 0 && status.currentTime >= status.duration - 0.3 && !status.playing;
  const state: NarratorState = !current
    ? 'idle'
    : status.playing
      ? 'playing'
      : finished
        ? 'done'
        : status.currentTime > 0
          ? 'paused'
          : 'loading';

  return { state, current, error, play, stop, pause, resume };
}

export type Narrator = ReturnType<typeof useNarrator>;
