import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, Fonts } from '@/constants/book';
import { apiUrl } from '@/lib/api';
import { getPicture, keepPicture } from '@/lib/library';

type Picture =
  | { state: 'painting' }
  | { state: 'resting'; seconds: number }
  | { state: 'done'; src: string }
  | { state: 'failed' };

/** Gives up after this many "come back later" answers in a row. */
const MAX_WAITS = 6;

/** Turns a downloaded image into a data: URI, which works on web, iOS and Android and can be saved. */
function toDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Gets one chapter's picture: from this device if it was painted before, otherwise from
 * our /api/picture route. When the illustrator is busy, the route answers "come back in
 * N seconds" (HTTP 429 with Retry-After), so we wait and ask again with a countdown.
 */
/** The same picture prompt with another seed, for "Paint it again". */
function withNewSeed(uri: string, repaint: number) {
  if (!repaint) return uri;
  return uri.replace(/([?&]seed=)(\d+)/, (_, key: string, seed: string) => `${key}${Number(seed) + repaint * 7919}`);
}

function usePicture(storyId: string, page: number, uri: string, attempt: number, repaint: number): Picture {
  const [picture, setPicture] = useState<Picture>({ state: 'painting' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // A repaint skips the copy on this device and paints a new one.
      const kept = repaint ? undefined : await getPicture(storyId, page);
      if (kept) {
        if (!cancelled) setPicture({ state: 'done', src: kept });
        return;
      }
      for (let waits = 0; waits <= MAX_WAITS && !cancelled; waits++) {
        setPicture({ state: 'painting' });
        try {
          const address = withNewSeed(uri, repaint);
          const res = await fetch(address.startsWith('/') ? apiUrl(address) : address);
          if (res.ok && (res.headers.get('content-type') ?? '').startsWith('image/')) {
            const src = await toDataUri(await res.blob());
            keepPicture(storyId, page, src);
            if (!cancelled) setPicture({ state: 'done', src });
            return;
          }
          // Only "busy, come back later" answers are worth waiting for; anything else shows "Paint it again".
          if (res.status !== 429 && res.status !== 503 && res.status !== 504) break;
          const retryAfter = Number(res.headers.get('retry-after'));
          let seconds = Math.min(Math.max(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 10, 2), 60);
          while (seconds > 0 && !cancelled) {
            setPicture({ state: 'resting', seconds });
            await sleep(1000);
            seconds--;
          }
        } catch {
          await sleep(3000);
        }
      }
      if (!cancelled) setPicture({ state: 'failed' });
    })();
    return () => {
      cancelled = true;
    };
  }, [storyId, page, uri, attempt, repaint]);

  return picture;
}

/** The illustrator's picture for one chapter, with a "painting…" placeholder while it's drawn. */
export function ScenePicture({
  storyId,
  page,
  uri,
  caption,
  style,
  children,
  bleed,
}: {
  storyId: string;
  page: number;
  uri: string;
  caption: string;
  style?: StyleProp<ViewStyle>;
  /** Drawn over the finished picture (the moving clip). */
  children?: ReactNode;
  /** Fill the box it is in, edge to edge, with no frame (the storybook’s picture pages). */
  bleed?: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const [repaint, setRepaint] = useState(0);
  const picture = usePicture(storyId, page, uri, attempt, repaint);

  return (
    <View style={[styles.frame, bleed && styles.bleed, style]} accessibilityLabel={`Picture: ${caption}`} accessible>
      {picture.state === 'done' && (
        <Image source={{ uri: picture.src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={700} />
      )}
      {picture.state === 'done' && children}
      {picture.state === 'done' && (
        <Pressable
          onPress={() => setRepaint((n) => n + 1)}
          accessibilityRole="button"
          accessibilityLabel="Paint this picture again"
          hitSlop={8}
          style={({ pressed }) => [styles.repaint, pressed && { opacity: 0.7 }]}>
          <Ionicons name="brush" size={18} color={Colors.moonlight} />
        </Pressable>
      )}

      {(picture.state === 'painting' || picture.state === 'resting') && (
        <View style={styles.overlay}>
          <Text style={styles.brush}>🎨</Text>
          <ActivityIndicator color={Colors.gold} />
          <Text style={styles.note}>
            {picture.state === 'painting'
              ? '✨ Painting a little magic…'
              : `🖌️ The magic paintbrush is resting. Back in ${picture.seconds}s…`}
          </Text>
          <Text style={styles.prompt} numberOfLines={3}>
            “{caption}”
          </Text>
        </View>
      )}

      {picture.state === 'failed' && (
        <View style={styles.overlay}>
          <Text style={styles.brush}>🖌️</Text>
          <Text style={styles.note}>Oops, the paint got smudged.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAttempt((a) => a + 1)}
            style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}>
            <Text style={styles.retryText}>Paint it again</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    aspectRatio: 3 / 2,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: Colors.nightCard,
    borderWidth: 3,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  bleed: { aspectRatio: undefined, width: '100%', height: '100%', borderRadius: 0, borderWidth: 0 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  brush: { fontSize: 34 },
  note: { fontFamily: Fonts.bodyBold, color: Colors.moonlight, fontSize: 16, textAlign: 'center' },
  prompt: { fontFamily: Fonts.body, color: Colors.moonSoft, fontSize: 13, textAlign: 'center', opacity: 0.85, maxWidth: 440 },
  repaint: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27, 26, 61, 0.55)',
  },
  retry: { borderWidth: 2, borderColor: Colors.gold, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 9 },
  retryText: { fontFamily: Fonts.bodyExtra, color: Colors.gold, fontSize: 15 },
});
