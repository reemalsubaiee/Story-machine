import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/book';
import { apiUrl } from '@/lib/api';
import { getPicture, getStory, updateStory } from '@/lib/library';
import type { Scene } from '@/lib/story';

/**
 * "Make it move": turns a page's picture into a 5-second clip with Higgsfield,
 * through our /api/video route. The clip plays silently on a loop in place of the picture.
 */

/** Shown if the picture still hasn’t appeared after waiting for it. */
const READY_SOON = '🎨 The picture is taking a little longer to paint. Once it appears, tap Make it move again and watch it come alive!';

const PICTURE_WAIT_MS = 120_000;

/** Check on the clip this often; it usually takes a minute or two. */
const POLL_MS = 5_000;
const GIVE_UP_MS = 10 * 60_000;

/**
 * Clips being made right now and their last error, by "story:page", so leaving the
 * page and coming back doesn’t start another. Replaced (never changed in place) on
 * every update, so screens re-render.
 */
type ClipState = { busy: boolean; error: string };
let clips: Record<string, ClipState> = {};
const listeners = new Set<() => void>();
function setClip(key: string, state: ClipState) {
  clips = { ...clips, [key]: state };
  listeners.forEach((l) => l());
}
const isMaking = (key: string) => !!clips[key]?.busy;
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const snapshot = () => clips;

function saveScene(storyId: string, page: number, change: Partial<Scene>) {
  const story = getStory(storyId);
  if (!story?.scenes[page]) return;
  updateStory(storyId, { scenes: story.scenes.map((s, i) => (i === page ? { ...s, ...change } : s)) });
}

async function readError(res: Response) {
  return ((await res.json().catch(() => ({}))) as { error?: string }).error || `Something went wrong (error ${res.status}).`;
}

/** Waits for Higgsfield to finish the clip with this id, then saves its address on the page. */
async function waitForClip(storyId: string, page: number, id: string) {
  const until = Date.now() + GIVE_UP_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    let res: Response;
    try {
      res = await fetch(apiUrl(`/api/video?${new URLSearchParams({ id })}`));
    } catch {
      continue; // a network blip: keep waiting
    }
    if (!res.ok) {
      saveScene(storyId, page, { videoJob: undefined });
      throw new Error(await readError(res));
    }
    const data = (await res.json()) as { status: string; url?: string };
    if (data.status === 'done' && data.url) {
      saveScene(storyId, page, { videoUrl: data.url, videoJob: undefined, videoMadeAt: Date.now() });
      return;
    }
  }
  saveScene(storyId, page, { videoJob: undefined });
  throw new Error('The moving picture is taking too long. Try again later.');
}

function track(key: string, work: () => Promise<void>) {
  setClip(key, { busy: true, error: '' });
  work().then(
    () => setClip(key, { busy: false, error: '' }),
    (e: unknown) => setClip(key, { busy: false, error: e instanceof Error ? e.message : 'Something went wrong. Try again.' }),
  );
}

/** Starts a clip for one page. */
function makeClip(storyId: string, page: number, scene: Scene) {
  const key = `${storyId}:${page}`;
  if (isMaking(key)) return;
  track(key, async () => {
    saveScene(storyId, page, { videoUrl: undefined });
    // The copy of the picture already on this device, so it isn't painted again.
    // Tapped while the picture is still being painted: wait for it (up to 2 minutes), then carry on by
    // itself, so the picture isn’t painted (and paid for) a second time.
    let picture = await getPicture(storyId, page);
    for (let waited = 0; !picture && waited < PICTURE_WAIT_MS; waited += 2_000) {
      await new Promise((r) => setTimeout(r, 2_000));
      picture = await getPicture(storyId, page);
    }
    if (!picture) throw new Error(READY_SOON);
    let res: Response;
    try {
      res = await fetch(apiUrl('/api/video'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ picture, prompt: scene.illustration }),
      });
    } catch {
      throw new Error("Couldn't reach the animator. Check the internet and try again.");
    }
    if (!res.ok) throw new Error(await readError(res));
    const { id } = (await res.json()) as { id: string };
    saveScene(storyId, page, { videoJob: id });
    await waitForClip(storyId, page, id);
  });
}

/** The state of one page's clip, kept up to date. */
function useClip(storyId: string, page: number, scene: Scene) {
  const key = `${storyId}:${page}`;
  const state = useSyncExternalStore(subscribe, snapshot, snapshot)[key];
  // A clip was still being made when the app was closed: carry on waiting for it.
  useEffect(() => {
    if (scene.videoJob && !scene.videoUrl && !isMaking(key)) {
      const id = scene.videoJob;
      Promise.resolve().then(() => track(key, () => waitForClip(storyId, page, id)));
    }
  }, [key, storyId, page, scene.videoJob, scene.videoUrl]);
  return { busy: !!state?.busy || !!scene.videoJob, error: state?.error ?? '' };
}

/** The "Make it move" button, or its progress, under the picture. */
/** again: the old clip has expired, so offer to make a new one. */
/** paper: drawn on the storybook’s cream paper (dark words) instead of the night sky. */
export function MakeItMove({ storyId, page, scene, again, paper }: { storyId: string; page: number; scene: Scene; again?: boolean; paper?: boolean }) {
  const clip = useClip(storyId, page, scene);
  if (scene.videoUrl && !again) return null;

  if (clip.busy) {
    return (
      <View style={styles.row} accessibilityLiveRegion="polite">
        <ActivityIndicator color={Colors.gold} size="small" />
        <Text style={[styles.working, paper && styles.workingPaper]}>🪄 Making magic happen: the picture is coming to life… (about a minute)</Text>
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => makeClip(storyId, page, scene)}
        accessibilityRole="button"
        accessibilityLabel="Make the picture move"
        style={({ pressed }) => [styles.button, paper && styles.buttonPaper, pressed && { opacity: 0.8 }]}>
        <Ionicons name="film-outline" size={18} color={paper ? '#2D2A5A' : Colors.moonlight} />
        <Text style={[styles.buttonText, paper && styles.buttonTextPaper]}>{again ? 'Make it move again' : 'Make it move'}</Text>
      </Pressable>
      {!!clip.error && <Text style={[styles.error, paper && styles.errorPaper]}>{clip.error}</Text>}
    </View>
  );
}

/** How long the clip takes to melt back into the still picture before it starts again. */
const FADE_S = 0.8;

/**
 * Plays a page's clip silently, over and over, filling the picture frame. The clip starts
 * from the picture, so just before each end it fades back into the still picture (the
 * clip's own first frame) and starts again: a gentle, endless loop with no jump.
 * Reports if the clip can't load (they expire after about a week).
 */
export function ClipLayer({ url, onError }: { url: string; onError: () => void }) {
  const player = useVideoPlayer(url, (p) => {
    p.muted = true;
    p.loop = false;
    p.timeUpdateEventInterval = 0.1;
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  const { currentTime } = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const [opacity] = useState(() => new Animated.Value(0));
  // Set the moment a fade starts, so quick time updates can't start a second one.
  const fading = useRef(false);

  useEffect(() => {
    if (status === 'error') onError();
  }, [status, onError]);

  // Start (browsers ignore "play" before the clip has loaded) and fade in once the first frame is ready.
  useEffect(() => {
    if (status !== 'readyToPlay') return;
    player.play();
    Animated.timing(opacity, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [status, opacity, player]);

  // Near the end: fade into the still picture, then start again from the top and fade back in.
  const duration = player.duration;
  useEffect(() => {
    if (fading.current || !duration || currentTime < duration - FADE_S) return;
    fading.current = true;
    Animated.timing(opacity, { toValue: 0, duration: FADE_S * 1000, useNativeDriver: true }).start(() => {
      player.replay();
      Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }).start(() => {
        fading.current = false;
      });
    });
  }, [currentTime, duration, opacity, player]);

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <VideoView
        player={player}
        style={styles.clip}
        contentFit="cover"
        nativeControls={false}
        playsInline
        accessibilityLabel="The picture, moving"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // A web <video> pinned to all four edges keeps its own size, so it also needs 100% width and height.
  clip: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  wrap: { gap: 6, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  working: { fontFamily: Fonts.bodyBold, color: Colors.moonSoft, fontSize: 14, flexShrink: 1 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: Colors.nightLine,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  buttonText: { fontFamily: Fonts.bodyExtra, color: Colors.moonlight, fontSize: 15 },
  error: { fontFamily: Fonts.bodyBold, color: Colors.pink, fontSize: 14 },
  workingPaper: { color: '#615E8C' },
  buttonPaper: { borderColor: '#D9CBB0', backgroundColor: '#FFFFFF' },
  buttonTextPaper: { color: '#2D2A5A' },
  errorPaper: { color: '#B4316A' },
});
