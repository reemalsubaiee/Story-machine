import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { getPicture, type SavedStory } from '@/lib/library';

/** A story's cover: the newest picture already painted for it, or a soft night gradient. */
export function StoryCover({ story, style, page }: { story: SavedStory; style?: StyleProp<ViewStyle>; page?: number }) {
  const [src, setSrc] = useState<string>();
  const want = page ?? story.scenes.length - 1;

  useEffect(() => {
    let alive = true;
    (async () => {
      // The chosen page, or the nearest earlier page that has a picture.
      for (let p = want; p >= 0; p--) {
        const pic = await getPicture(story.id, p);
        if (pic) {
          if (alive) setSrc(pic);
          return;
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [story.id, want]);

  return (
    <View style={[styles.cover, style]}>
      {src ? (
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" transition={300} />
      ) : (
        <LinearGradient colors={['#3B358F', '#6C63FF', '#FF9EC1']} style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={styles.moon}>🌙</Text>
        </LinearGradient>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', backgroundColor: '#3B358F' },
  center: { alignItems: 'center', justifyContent: 'center' },
  moon: { fontSize: 38 },
});
