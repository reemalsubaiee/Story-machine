import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { apiUrl } from '@/lib/api';
import { VILLAIN_VOICE, type VoiceId } from '@/lib/voices';

export type NarratorState = 'idle' | 'loading' | 'playing' | 'paused' | 'done';

/** Where /api/speak lives. */
function speechUrl(text: string, voice: VoiceId) {
  return apiUrl(`/api/speak?${new URLSearchParams({ voice, text })}`);
}

/** The ElevenLabs voice normally starts within 1 to 3 seconds. After this long without sound, ask the route why. */
const FIRST_CHECK_MS = 3_000;
const CHECK_EVERY_MS = 4_000;
const CHECKS = 4;

let audioModeSet = false;

/**
 * Once ElevenLabs has failed (most often: this month's characters are used up), the rest of
 * this visit reads with the device's own voice straight away, instead of waiting each time.
 */
let elevenLabsOut = false;

// ---- The backup: the phone's or browser's own voice (expo-speech) ------------------

/** The nicest built-in voice for the story's language, picked once. */
let deviceVoice: string | undefined | null = null;
async function pickDeviceVoice(): Promise<string | undefined> {
  if (deviceVoice !== null) return deviceVoice;
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    const english = voices.filter((v) => v.language?.toLowerCase().startsWith('en'));
    // Better-sounding voices first: "enhanced" ones, then well-known natural-sounding names.
    const score = (v: Speech.Voice) =>
      (v.quality === Speech.VoiceQuality.Enhanced ? 4 : 0) +
      (/natural|neural|premium|samantha|google uk english female|google us english|aria|jenny|sonia|libby/i.test(v.name) ? 2 : 0) +
      (/en-gb|en-us/i.test(v.language) ? 1 : 0);
    deviceVoice = english.sort((a, b) => score(b) - score(a))[0]?.identifier;
  } catch {
    deviceVoice = undefined;
  }
  return deviceVoice;
}

/**
 * Browsers can stop long speech partway through, so the text is read a paragraph at a time
 * (each part is queued behind the last).
 */
function parts(text: string): string[] {
  const paragraphs = text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const limit = Math.min(Speech.maxSpeechInputLength || 4000, 1500);
  return paragraphs.flatMap((p) => (p.length <= limit ? [p] : (p.match(new RegExp(`.{1,${limit}}(\\s|$)`, 'g')) ?? [p])));
}

type DeviceState = 'speaking' | 'paused' | 'done' | null;

/**
 * Reads text aloud with the chosen ElevenLabs voice, through our /api/speak route. The player
 * streams the audio as it arrives, so the voice starts within about a second.
 *
 * If ElevenLabs can't read it (for example this month's characters are used up), the same text
 * is read with the device's own built-in voice: free and unlimited, a little more robotic.
 * One narrator per screen: starting a new text stops the old one.
 */
export function useNarrator(voice: VoiceId) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [device, setDevice] = useState<DeviceState>(null);
  // True while the built-in voice is standing in for ElevenLabs.
  const [backup, setBackup] = useState(elevenLabsOut);
  const request = useRef(0);
  const started = useRef(false);
  const lastText = useRef<{ text: string; villain: boolean } | null>(null);

  useEffect(() => {
    // Play even when an iPhone's silent switch is on: this is the whole point of the button.
    if (!audioModeSet && Platform.OS !== 'web') {
      audioModeSet = true;
      setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    }
    // Stop the built-in voice when leaving the page.
    return () => {
      Speech.stop().catch(() => {});
    };
  }, []);

  // Started only once sound has really moved forward: on the web the player says "playing"
  // the moment it is asked to, even if the audio then fails to load.
  const progressed = status.playing && status.currentTime > 0;
  useEffect(() => {
    if (progressed) started.current = true;
  }, [progressed]);

  /** Reads with the device's own voice. The villain gets a lower, growlier pitch. */
  const speakOnDevice = useCallback(async (id: number, text: string, villain: boolean) => {
    await Speech.stop().catch(() => {});
    if (id !== request.current) return;
    const chosen = await pickDeviceVoice();
    if (id !== request.current) return;
    const pieces = parts(text);
    setDevice('speaking');
    pieces.forEach((piece, i) => {
      const last = i === pieces.length - 1;
      Speech.speak(piece, {
        voice: chosen,
        rate: 0.9,
        pitch: villain ? 0.75 : 1.05,
        onDone: last
          ? () => {
              if (id === request.current) setDevice('done');
            }
          : undefined,
        onError: () => {
          if (id !== request.current) return;
          setDevice(null);
          setCurrent(null);
          setError("This device couldn't read the story aloud.");
        },
      });
    });
  }, []);

  const switchToBackup = useCallback(
    (id: number, text: string, villain: boolean) => {
      elevenLabsOut = true;
      setBackup(true);
      player.pause();
      speakOnDevice(id, text, villain);
    },
    [player, speakOnDevice],
  );

  const play = useCallback(
    (text: string, withVoice?: VoiceId) => {
      const id = ++request.current;
      const chosenVoice = withVoice ?? voice;
      const villain = chosenVoice === VILLAIN_VOICE.id;
      lastText.current = { text, villain };
      started.current = false;
      setCurrent(text);
      setError('');
      setDevice(null);
      Speech.stop().catch(() => {});

      // ElevenLabs already said no this visit: go straight to the built-in voice.
      if (elevenLabsOut) {
        player.pause();
        speakOnDevice(id, text, villain);
        return;
      }

      const url = speechUrl(text, chosenVoice);
      player.replace({ uri: url });
      player.play();

      // If nothing plays, ask the route what went wrong. The check never makes new audio, so it
      // costs nothing. "No error yet" means the voice is just slow, so keep waiting a little;
      // any error (most often: the month's characters are used up) switches to the built-in voice.
      const check = async (tries: number) => {
        if (id !== request.current || started.current) return;
        try {
          const res = await fetch(`${url}&check=1`);
          if (id !== request.current || started.current) return;
          if (res.status === 204) {
            if (tries > 1) setTimeout(() => check(tries - 1), CHECK_EVERY_MS);
            else switchToBackup(id, text, villain);
            return;
          }
          if (!res.ok) {
            const why = ((await res.json().catch(() => ({}))) as { error?: string }).error;
            console.warn(`[narrator] ElevenLabs couldn't read this (${res.status}): ${why ?? ''}. Using the device's voice.`);
            switchToBackup(id, text, villain);
          }
        } catch {
          // No internet to the narrator at all: the device's voice still works offline.
          if (id === request.current && !started.current) switchToBackup(id, text, villain);
        }
      };
      setTimeout(() => check(CHECKS), FIRST_CHECK_MS);
    },
    [player, voice, speakOnDevice, switchToBackup],
  );

  const stop = useCallback(() => {
    request.current++;
    player.pause();
    Speech.stop().catch(() => {});
    setDevice(null);
    setCurrent(null);
  }, [player]);

  const pause = useCallback(() => {
    if (device) {
      // Android can't pause the built-in voice, so there it stops (play starts it again).
      if (Platform.OS === 'android') {
        request.current++;
        Speech.stop().catch(() => {});
        setDevice('done');
      } else {
        Speech.pause().catch(() => {});
        setDevice('paused');
      }
      return;
    }
    player.pause();
  }, [device, player]);

  const resume = useCallback(() => {
    if (device) {
      if (device === 'paused') {
        Speech.resume().catch(() => {});
        setDevice('speaking');
      } else if (lastText.current) {
        // Finished (or stopped on Android): read it again from the top.
        const id = ++request.current;
        speakOnDevice(id, lastText.current.text, lastText.current.villain);
      }
      return;
    }
    // After the end, "play" starts again from the top.
    if (status.duration > 0 && status.currentTime >= status.duration - 0.3) player.seekTo(0);
    player.play();
  }, [device, player, speakOnDevice, status.currentTime, status.duration]);

  const finished = status.duration > 0 && status.currentTime >= status.duration - 0.3 && !status.playing;
  const state: NarratorState = !current
    ? 'idle'
    : device === 'speaking'
      ? 'playing'
      : device === 'paused'
        ? 'paused'
        : device === 'done'
          ? 'done'
          : progressed
            ? 'playing'
            : finished
              ? 'done'
              : status.currentTime > 0
                ? 'paused'
                : 'loading';

  return { state, current, error, backup, play, stop, pause, resume };
}

export type Narrator = ReturnType<typeof useNarrator>;
