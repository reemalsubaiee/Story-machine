import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Colors, Fonts, Radius, Shadow } from '@/constants/book';

type ButtonProps = {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  tone?: 'primary' | 'light' | 'gold' | 'glass';
  size?: 'large' | 'medium';
  style?: StyleProp<ViewStyle>;
};

/** The big rounded "pill" button used everywhere. */
export function PillButton({ label, onPress, icon, disabled, tone = 'primary', size = 'large', style }: ButtonProps) {
  const palette = {
    primary: { bg: Colors.primary, pressed: Colors.primaryDark, text: '#FFFFFF' },
    light: { bg: '#FFFFFF', pressed: Colors.primarySoft, text: Colors.ink },
    gold: { bg: Colors.gold, pressed: '#F2B53B', text: Colors.ink },
    glass: { bg: 'rgba(255,255,255,0.22)', pressed: 'rgba(255,255,255,0.32)', text: '#FFFFFF' },
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.pill,
        size === 'medium' && styles.pillMedium,
        { backgroundColor: pressed ? palette.pressed : palette.bg },
        tone !== 'glass' && Shadow,
        disabled && { opacity: 0.45 },
        style,
      ]}>
      <Text style={[styles.pillText, size === 'medium' && styles.pillTextMedium, { color: palette.text }]}>{label}</Text>
      {icon}
    </Pressable>
  );
}

/** A small round icon button (back, close, delete). */
export function RoundButton({
  onPress,
  label,
  children,
  dark,
}: {
  onPress: () => void;
  label: string;
  children: ReactNode;
  dark?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => [
        styles.round,
        dark ? styles.roundDark : Shadow,
        pressed && { opacity: 0.7 },
      ]}>
      {children}
    </Pressable>
  );
}

/** The soft twilight sky behind the daytime screens. */
export function SkyBackground({ children }: { children: ReactNode }) {
  return (
    <LinearGradient colors={['#E4E0FF', '#F3EEFF', '#FFF5EE']} locations={[0, 0.55, 1]} style={styles.fill}>
      <Stars color="#FFFFFF" count={26} />
      {children}
    </LinearGradient>
  );
}

/** The deep night sky behind the story reader. */
export function NightBackground({ children }: { children: ReactNode }) {
  return (
    <LinearGradient colors={[Colors.nightDeep, Colors.night, '#2B2468']} locations={[0, 0.5, 1]} style={styles.fill}>
      <Stars color="#FFF6E5" count={40} />
      {children}
    </LinearGradient>
  );
}

/** Little twinkling dots, always in the same places so they don't jump around. */
function Stars({ color, count }: { color: string; count: number }) {
  const stars = Array.from({ length: count }, (_, i) => {
    const x = (i * 73.13) % 100;
    const y = (i * 41.7 + (i % 3) * 13) % 100;
    const size = 1.5 + ((i * 7) % 3);
    return { x, y, size, opacity: 0.35 + ((i * 11) % 5) / 10 };
  });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {stars.map((s, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            borderRadius: s.size,
            backgroundColor: color,
            opacity: s.opacity,
          }}
        />
      ))}
    </View>
  );
}

/** The app's name with a little sparkle, as in the top corner of every screen. */
export function Logo({ light }: { light?: boolean }) {
  return (
    <Text style={[styles.logo, light && { color: '#FFFFFF' }]} accessibilityRole="header">
      Moonbeam<Text style={styles.logoStar}> ✦</Text>
    </Text>
  );
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{children}</Text>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderRadius: Radius.button,
    paddingHorizontal: 28,
    paddingVertical: 16,
  },
  pillMedium: { paddingHorizontal: 20, paddingVertical: 11 },
  pillText: { fontFamily: Fonts.titleMedium, fontSize: 19 },
  pillTextMedium: { fontSize: 16 },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundDark: { backgroundColor: 'rgba(255,255,255,0.12)' },
  logo: { fontFamily: Fonts.title, fontSize: 26, color: Colors.primary, letterSpacing: 0.3 },
  logoStar: { color: Colors.gold, fontSize: 20 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionTitle: { fontFamily: Fonts.title, fontSize: 21, color: Colors.ink },
});
