import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { apiUrl } from '@/lib/api';

export type ListenerState = 'idle' | 'starting' | 'recording' | 'thinking';

/** Shorter than this, it was a tap, not talking. */
const MIN_MS = 700;
/** A spark is a sentence or two; stop by itself after this. */
export const MAX_RECORD_MS = 30_000;

/** Sends the recording to /api/listen (Groq Whisper) and returns the words, or throws a friendly message. */
async function transcribe(uri: string): Promise<string> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('audio', blob, blob.type.includes('mp4') ? 'spark.m4a' : 'spark.webm');
  } else {
    // React Native's FormData reads the file from this description.
    form.append('audio', { uri, name: 'spark.m4a', type: 'audio/m4a' } as unknown as Blob);
  }
  let res: Response;
  try {
    res = await fetch(apiUrl('/api/listen'), { method: 'POST', body: form });
  } catch {
    throw new Error("Couldn't reach the story magic. Check the internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!res.ok || !data.text) throw new Error(data.error || `Something went wrong (error ${res.status}).`);
  return data.text;
}

/**
 * Hold-to-talk: start() when the button goes down, finish() when it comes up.
 * The words arrive through onText.
 */
export function useSparkListener(onText: (text: string) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder, 250);
  const [state, setState] = useState<ListenerState>('idle');
  const [error, setError] = useState('');
  // Set while start() is still getting the microphone ready, so a quick release waits for it.
  const starting = useRef<Promise<boolean> | null>(null);
  const startedAt = useRef(0);
  const released = useRef(false);

  const finish = useCallback(async () => {
    released.current = true;
    const ready = starting.current ? await starting.current : false;
    starting.current = null;
    if (!ready) return;
    const heldFor = Date.now() - startedAt.current;
    try {
      await recorder.stop();
    } catch {
      // Already stopped.
    }
    if (Platform.OS !== 'web') setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    if (heldFor < MIN_MS) {
      setState('idle');
      setError('Keep holding the button while you talk, then let go.');
      return;
    }
    const uri = recorder.uri;
    if (!uri) {
      setState('idle');
      setError("We didn't hear anything. Try again.");
      return;
    }
    setState('thinking');
    try {
      onText(await transcribe(uri));
      setState('idle');
    } catch (e) {
      setState('idle');
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    }
  }, [recorder, onText]);

  const start = useCallback(() => {
    if (starting.current || state === 'thinking') return;
    released.current = false;
    setError('');
    setState('starting');
    starting.current = (async () => {
      try {
        const permission = await AudioModule.requestRecordingPermissionsAsync();
        if (!permission.granted) {
          setError('Moonbeam needs the microphone to hear your idea. You can allow it in Settings, or type instead.');
          setState('idle');
          return false;
        }
        if (Platform.OS !== 'web') await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
        startedAt.current = Date.now();
        setState('recording');
        // Stop by itself if the button is held for a very long time.
        setTimeout(() => {
          if (!released.current && startedAt.current && Date.now() - startedAt.current >= MAX_RECORD_MS - 50) finish();
        }, MAX_RECORD_MS);
        return true;
      } catch {
        setError("Couldn't start the microphone. You can type your idea instead.");
        setState('idle');
        return false;
      }
    })();
  }, [recorder, state, finish]);

  return { state, error, seconds: Math.floor((recorderState.durationMillis ?? 0) / 1000), start, finish };
}
