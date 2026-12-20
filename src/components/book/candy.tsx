import { Ionicons } from '@expo/vector-icons';
import { type ComponentProps, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, type StyleProp, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Colors, Fonts } from '@/constants/book';

/**
 * The storybook's playful pieces: chunky "candy" buttons that wiggle up when you hover
 * and squish down when pressed, and little stars that twinkle. All motion stops when the
 * device asks for reduced motion.
 */

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Whether the device asks for less motion (kept up to date). */
export function useReducedMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => alive && setReduce(on))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

const nativeDriver = Platform.OS !== 'web';

/** A little star that twinkles (still, when reduced motion is on). */
export function Sparkle({ size = 14, color = '#FFFFFF', delay = 0, style }: { size?: number; color?: string; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const [glow] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce) {
      glow.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(glow, { toValue: 0, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: nativeDriver }),
        Animated.timing(glow, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: nativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, delay, glow]);
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      style={[
        style,
        {
          opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
          transform: [
            { scale: glow.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1] }) },
            { rotate: glow.interpolate({ inputRange: [0, 1], outputRange: ['25deg', '0deg'] }) },
          ],
        },
      ]}>
      <Ionicons name="star" size={size} color={color} />
    </Animated.View>
  );
}

/** Gently bobs its children up and down (for the one button that should call out, like "Open the book"). */
export function Bob({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReducedMotion();
  const [y] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      y.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(y, { toValue: -6, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
        Animated.timing(y, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: nativeDriver }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, y]);
  return <Animated.View style={[style, { transform: [{ translateY: y }] }]}>{children}</Animated.View>;
}

/** The three choice looks, in button order: color, darker "edge" (the 3D bottom and the icon) and icon. */
export const CHOICE_LOOKS: { color: string; edge: string; icon: IconName }[] = [
  { color: '#FFC857', edge: '#D9962B', icon: 'star' },
  { color: '#FF9EC1', edge: '#DE6F9A', icon: 'heart' },
  { color: '#7ED9C3', edge: '#3FAE95', icon: 'moon' },
];

const SIZES = {
  large: { font: 21, bubble: 42, icon: 22, pad: 8, edge: 7 },
  medium: { font: 18, bubble: 38, icon: 20, pad: 6, edge: 6 },
  small: { font: 15, bubble: 30, icon: 16, pad: 4, edge: 4 },
};

/**
 * A chunky candy button: white rim, glossy top, a deep colored edge underneath, an icon in a
 * white bubble and a twinkling sparkle. Hover lifts and tilts it; pressing squishes it down.
 */
export function CandyButton({
  label,
  icon,
  onPress,
  color = Colors.gold,
  edge = '#D9962B',
  size = 'medium',
  sparkle = true,
  sparkleDelay = 0,
  disabled,
  stretch,
  accessibilityLabel,
  style,
}: {
  label: string;
  icon: IconName;
  onPress?: () => void;
  color?: string;
  edge?: string;
  size?: keyof typeof SIZES;
  sparkle?: boolean;
  sparkleDelay?: number;
  disabled?: boolean;
  /** Fill the width (choices); otherwise as wide as its words. */
  stretch?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(false);
  const s = SIZES[size];
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      style={StyleSheet.flatten([stretch ? styles.stretch : styles.hug, style])}>
      {({ pressed }) => {
        const lift = reduce || disabled ? 0 : pressed ? s.edge - 2 : hover ? -3 : 0;
        return (
          <View
            style={[
              styles.candy,
              {
                backgroundColor: color,
                paddingVertical: s.pad,
                paddingLeft: s.pad,
                paddingRight: s.font + 4,
                opacity: disabled ? 0.6 : 1,
                boxShadow: `0 ${pressed && !reduce ? 2 : s.edge}px 0 ${edge}, 0 12px 20px rgba(45,42,90,0.22), inset 0 4px 0 rgba(255,255,255,0.5)`,
                transform: [
                  { translateY: lift },
                  { rotate: hover && !pressed && !reduce && !disabled ? '-1.5deg' : '0deg' },
                  { scale: pressed && !reduce ? 0.97 : 1 },
                ],
              },
            ]}>
            <View style={[styles.bubble, { width: s.bubble, height: s.bubble, borderRadius: s.bubble / 2 }]}>
              <Ionicons name={icon} size={s.icon} color={edge} />
            </View>
            <Text style={[styles.label, { fontSize: s.font }, stretch && styles.labelStretch]}>{label}</Text>
            {sparkle && <Sparkle size={size === 'small' ? 11 : 14} delay={sparkleDelay} style={styles.sparkle} />}
          </View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hug: { alignSelf: 'flex-start' },
  stretch: { alignSelf: 'stretch' },
  candy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 999,
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  bubble: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: Fonts.title, color: Colors.ink },
  labelStretch: { flex: 1 },
  sparkle: { position: 'absolute', right: 22, top: -9 },
});
