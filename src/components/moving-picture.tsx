import { Ionicons } from '@expo/vector-icons';
import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/book';
import { apiUrl } from '@/lib/api';
import { getPicture, getStory, updateStory } from '@/lib/library';
import type { Scene } from '@/lib/story';

/**
 * "Make it move": turns a page's picture into a 5-second clip with Higgsfield,
 * through our /api/video route. The clip plays silently on a loop in place of the picture.
 */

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
    const picture = (await getPicture(storyId, page)) ?? scene.imageUrl;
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
export function MakeItMove({ storyId, page, scene, again }: { storyId: string; page: number; scene: Scene; again?: boolean }) {
  const clip = useClip(storyId, page, scene);
  if (scene.videoUrl && !again) return null;

  if (clip.busy) {
    return (
      <View style={styles.row} accessibilityLiveRegion="polite">
        <ActivityIndicator color={Colors.gold} size="small" />
        <Text style={styles.working}>Luma is bringing this picture to life… (about a minute)</Text>
      </View>
    );
  }
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => makeClip(storyId, page, scene)}
        accessibilityRole="button"
        accessibilityLabel="Make the picture move"
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]}>
        <Ionicons name="film-outline" size={18} color={Colors.moonlight} />
        <Text style={styles.buttonText}>{again ? 'Make it move again' : 'Make it move'}</Text>
      </Pressable>
      {!!clip.error && <Text style={styles.error}>{clip.error}</Text>}
    </View>
  );
}

/** Plays a page's clip silently on a loop, filling the picture frame. Reports if the clip can't load (they expire after about a week). */
export function ClipLayer({ url, onError }: { url: string; onError: () => void }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  const { status } = useEvent(player, 'statusChange', { status: player.status });
  useEffect(() => {
    if (status === 'error') onError();
  }, [status, onError]);
  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      playsInline
      accessibilityLabel="The picture, moving"
    />
  );
}

const styles = StyleSheet.create({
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
});
