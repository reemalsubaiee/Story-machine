import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PillButton } from '@/components/ui';
import { Colors, Fonts, Radius } from '@/constants/book';
import { saveProfile } from '@/lib/library';

const PAGES = [
  {
    image: require('@/assets/images/art/welcome-1.jpg'),
    title: 'Welcome to Moonbeam',
    text: 'Meet Luma! Together you’ll dream up brand-new bedtime stories, every single night.',
    button: 'Start exploring',
    tint: ['rgba(43,36,104,0)', 'rgba(43,36,104,0.75)', '#2B2468'] as const,
  },
  {
    image: require('@/assets/images/art/welcome-2.jpg'),
    title: 'Choose your adventure',
    text: 'At the end of every chapter, your little one picks what happens next.',
    button: 'Next',
    tint: ['rgba(46,74,58,0)', 'rgba(46,74,58,0.75)', '#2E4A3A'] as const,
  },
  {
    image: require('@/assets/images/art/welcome-3.jpg'),
    title: 'Sweet dreams',
    text: 'Each story has its own pictures and ends cozy and sleepy, ready for bed.',
    button: 'Let’s begin',
    tint: ['rgba(27,26,61,0)', 'rgba(27,26,61,0.8)', '#1B1A3D'] as const,
  },
];

export default function Welcome() {
  const [page, setPage] = useState(0);
  const [name, setName] = useState('');
  const { width, height } = useWindowDimensions();
  const artHeight = Math.min(height * 0.82, 760);
  const wide = width >= 820;
  const p = PAGES[page];
  const last = page === PAGES.length - 1;

  const finish = () => saveProfile({ onboarded: true, childName: name.trim().slice(0, 30) });
  const next = () => (last ? finish() : setPage(page + 1));

  const content = (
    <View style={[styles.content, wide && styles.contentWide]}>
      <Text style={styles.title}>{p.title}</Text>
      <Text style={styles.text}>{p.text}</Text>

      {last && (
        <View style={styles.nameBox}>
          <Text style={styles.nameLabel}>Who are the stories for? (optional)</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Your child’s first name"
            placeholderTextColor="rgba(255,255,255,0.55)"
            style={styles.nameInput}
            maxLength={30}
            autoCapitalize="words"
            returnKeyType="done"
            onSubmitEditing={finish}
            accessibilityLabel="Your child's first name"
          />
          <Text style={styles.nameHint}>They’ll be the hero of every story. You can change it later.</Text>
        </View>
      )}

      <PillButton label={p.button} onPress={next} tone="glass" style={styles.button} />

      <View style={styles.dots} accessibilityLabel={`Page ${page + 1} of ${PAGES.length}`}>
        {PAGES.map((_, i) => (
          <Pressable key={i} onPress={() => setPage(i)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Go to page ${i + 1}`}>
            <View style={[styles.dot, i === page && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
    </View>
  );

  if (wide) {
    return (
      <LinearGradient colors={[p.tint[2], '#14132E']} style={styles.fill}>
        <SafeAreaView style={styles.wideRow}>
          <View style={[styles.wideArt, { height: artHeight, width: (artHeight * 2) / 3 }]}>
            <Image source={p.image} style={styles.fill} contentFit="cover" contentPosition="top" transition={400} />
          </View>
          {content}
        </SafeAreaView>
        {!last && <SkipButton onPress={finish} />}
      </LinearGradient>
    );
  }

  return (
    <View style={[styles.fill, { backgroundColor: p.tint[2] }]}>
      <Image source={p.image} style={StyleSheet.absoluteFill} contentFit="cover" contentPosition="top" transition={400} />
      <LinearGradient colors={p.tint} locations={[0.35, 0.62, 0.85]} style={StyleSheet.absoluteFill} />
      <SafeAreaView style={styles.phone}>{content}</SafeAreaView>
      {!last && <SkipButton onPress={finish} />}
    </View>
  );
}

function SkipButton({ onPress }: { onPress: () => void }) {
  return (
    <SafeAreaView style={styles.skipWrap} pointerEvents="box-none">
      <Pressable onPress={onPress} accessibilityRole="button" style={styles.skip} hitSlop={8}>
        <Text style={styles.skipText}>Skip</Text>
        <Ionicons name="chevron-forward" size={16} color="#FFFFFF" />
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  phone: { flex: 1, justifyContent: 'flex-end' },
  content: { paddingHorizontal: 28, paddingBottom: 28, alignItems: 'center', width: '100%', maxWidth: 520, alignSelf: 'center' },
  contentWide: { flex: 1, justifyContent: 'center', maxWidth: 460, paddingBottom: 0 },
  title: { fontFamily: Fonts.title, fontSize: 34, color: '#FFFFFF', textAlign: 'center' },
  text: { fontFamily: Fonts.body, fontSize: 18, lineHeight: 26, color: 'rgba(255,255,255,0.9)', textAlign: 'center', marginTop: 10 },
  button: { marginTop: 26, alignSelf: 'stretch', borderWidth: 1, borderColor: 'rgba(255,255,255,0.35)' },
  dots: { flexDirection: 'row', gap: 8, marginTop: 22 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.4)' },
  dotOn: { width: 26, backgroundColor: Colors.gold },
  nameBox: { alignSelf: 'stretch', marginTop: 22 },
  nameLabel: { fontFamily: Fonts.bodyBold, fontSize: 15, color: '#FFFFFF', marginBottom: 8 },
  nameInput: {
    fontFamily: Fonts.bodyBold,
    fontSize: 18,
    color: '#FFFFFF',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderColor: 'rgba(255,255,255,0.35)',
    borderWidth: 1,
    borderRadius: Radius.small,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  nameHint: { fontFamily: Fonts.body, fontSize: 13, color: 'rgba(255,255,255,0.7)', marginTop: 8 },
  wideRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 56, padding: 40 },
  wideArt: { borderRadius: 36, overflow: 'hidden' },
  skipWrap: { position: 'absolute', top: 0, right: 0 },
  skip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    margin: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.button,
    backgroundColor: 'rgba(0,0,0,0.25)',
  },
  skipText: { fontFamily: Fonts.bodyBold, color: '#FFFFFF', fontSize: 15 },
});
