import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/book';
import { useSparkListener } from '@/lib/use-spark-listener';

/**
 * Hold to talk: the reader holds the microphone, describes the story they want,
 * and lets go. Their words come back through onText and become the spark.
 */
export function TalkButton({ onText }: { onText: (text: string) => void }) {
  const listener = useSparkListener(onText);
  const { state } = listener;
  const listening = state === 'recording' || state === 'starting';
  const thinking = state === 'thinking';

  // A soft glow that breathes while it listens.
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!listening) {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [listening, pulse]);

  const label = thinking
    ? '✨ Turning your words into magic…'
    : state === 'starting'
      ? '🎙️ Get ready…'
      : listening
      ? `👂 Listening… let go when you're done${listener.seconds ? ` · 0:${String(listener.seconds).padStart(2, '0')}` : ''}`
      : 'Hold and tell your story idea';

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.buttonBox}>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.glow,
              { opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.25, 0.6] }) },
              { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] }) }] },
            ]}
          />
          <Pressable
            onPressIn={listener.start}
            onPressOut={listener.finish}
            disabled={thinking}
            accessibilityRole="button"
            accessibilityLabel="Hold to say your story idea out loud"
            accessibilityHint="Hold the button while you talk, then let go"
            accessibilityState={{ busy: thinking }}
            style={({ pressed }) => [styles.button, listening && styles.buttonOn, pressed && !listening && { opacity: 0.85 }]}>
            {thinking ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Ionicons name={listening ? 'mic' : 'mic-outline'} size={34} color="#FFFFFF" />
            )}
          </Pressable>
        </View>
        <View style={styles.textBox}>
          <Text style={styles.label} accessibilityLiveRegion="polite">
            {label}
          </Text>
          {!listening && !thinking && <Text style={styles.sub}>Say who it’s about, where it happens, or how it begins.</Text>}
        </View>
      </View>
      {!!listener.error && (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {listener.error}
        </Text>
      )}
    </View>
  );
}

const SIZE = 72;
const styles = StyleSheet.create({
  wrap: { marginBottom: 18 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  buttonBox: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  glow: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2, backgroundColor: Colors.pink },
  button: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    // Holding a button shouldn't select text or show a menu on the web.
    userSelect: 'none',
  },
  buttonOn: { backgroundColor: '#FF6FA3' },
  textBox: { flex: 1 },
  label: { fontFamily: Fonts.title, fontSize: 18, color: Colors.ink },
  sub: { fontFamily: Fonts.body, fontSize: 14, color: Colors.inkSoft, marginTop: 2 },
  error: { fontFamily: Fonts.bodyBold, fontSize: 14, color: '#C2416F', marginTop: 10 },
});
