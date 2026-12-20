import { Pressable, StyleSheet, View } from 'react-native';

import { Sparkle } from '@/components/book/candy';

/** The storybook's paper. */
export const PAPER = '#FFF6E5';
/** Words printed on the paper, and softer words (both pass contrast on PAPER). */
export const PAPER_INK = '#2D2A5A';
export const PAPER_SOFT = '#615E8C';
/** Small labels on the paper ("CHAPTER 2 OF 5"). */
export const PAPER_LABEL = '#8A5A00';

const SCALLOPS = Array.from({ length: 48 }, (_, i) => i);

/** A soft scalloped paper edge along the bottom of a picture, like a printed picture book. */
export function Scallops() {
  return (
    <View pointerEvents="none" accessible={false} style={styles.scallops}>
      {SCALLOPS.map((i) => (
        <View key={i} style={styles.scallop} />
      ))}
    </View>
  );
}

const FLAP = '#FBF3E4';
const UNDER = '#E3D3B3';

/**
 * A folded page corner: tap it to turn the page (bottom right) or turn back (bottom left).
 * A gold star twinkles on the fold so children know it can be tapped.
 */
export function PageCorner({ side, size = 80, onPress, label }: { side: 'left' | 'right'; size?: number; onPress: () => void; label: string }) {
  const right = side === 'right';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [
        styles.corner,
        { width: size, height: size },
        right ? styles.cornerRight : styles.cornerLeft,
        pressed && styles.cornerPressed,
      ]}>
      {/* The page underneath, peeking out where the corner folds up. */}
      <View
        style={[
          styles.triangle,
          right
            ? { borderLeftWidth: size, borderLeftColor: 'transparent', borderBottomWidth: size, borderBottomColor: UNDER }
            : { borderRightWidth: size, borderRightColor: 'transparent', borderBottomWidth: size, borderBottomColor: UNDER },
        ]}
      />
      {/* The folded-over flap. */}
      <View
        style={[
          styles.triangle,
          right
            ? { borderRightWidth: size, borderRightColor: 'transparent', borderTopWidth: size, borderTopColor: FLAP }
            : { borderLeftWidth: size, borderLeftColor: 'transparent', borderTopWidth: size, borderTopColor: FLAP },
        ]}
      />
      <Sparkle size={Math.round(size / 4.2)} color="#FFC857" style={[styles.cornerStar, right ? { left: size * 0.17 } : { right: size * 0.17 }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scallops: { position: 'absolute', left: -8, right: 0, bottom: -16, height: 32, flexDirection: 'row', overflow: 'hidden' },
  scallop: { width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER, marginRight: -6 },
  corner: { position: 'absolute', bottom: 0 },
  cornerRight: { right: 0, borderBottomRightRadius: 18, overflow: 'hidden' },
  cornerLeft: { left: 0, borderBottomLeftRadius: 18, overflow: 'hidden' },
  cornerPressed: { transform: [{ scale: 0.94 }] },
  triangle: { position: 'absolute', left: 0, top: 0, width: 0, height: 0 },
  cornerStar: { position: 'absolute', top: 12 },
});
