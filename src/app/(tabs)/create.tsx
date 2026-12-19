import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { TalkButton } from '@/components/talk-button';
import { Logo, PillButton, SkyBackground } from '@/components/ui';
import { Colors, Fonts, Radius, Shadow } from '@/constants/book';
import { createStory, useLibrary } from '@/lib/library';
import { SPARK_KINDS, STORY_LENGTH, type SparkKind } from '@/lib/story';

/** A few sparks for the "Surprise me" button. */
const SURPRISES: Record<SparkKind, string[]> = {
  character: [
    'A little fox who is afraid of the dark',
    'A tiny robot who collects lost socks',
    'A sleepy bear who forgot how to yawn',
    'A penguin who wants to see the rainbow',
  ],
  place: [
    'A castle made of clouds',
    'A night market on the back of a giant turtle',
    'A secret garden where the flowers glow',
    'A bakery on the moon',
  ],
  mood: [
    'Cozy and calm, like a warm blanket',
    'Silly and giggly, with a happy ending',
    'Quiet wonder, like the first snowfall',
    'Brave and kind, like a true friend',
  ],
  'first-line': [
    'One night, the stars started to whisper…',
    'Nobody knew the teddy bear could fly.',
    'The puddle outside was a door to another world.',
    'Every night at eight, the moon knocked on the window.',
  ],
};

export default function Create() {
  const { profile } = useLibrary();
  const [kind, setKind] = useState<SparkKind>('character');
  const [spark, setSpark] = useState('');
  const [starring, setStarring] = useState(true);
  const [duel, setDuel] = useState(true);
  const chosen = SPARK_KINDS.find((k) => k.kind === kind)!;
  const ready = spark.trim().length >= 2;
  // Laptops and tablets on their side: two columns, so the whole form fits on one screen.
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  // A smaller header on laptops and on phones, so more of the form fits on screen.
  const compact = wide || width < 500;

  const begin = () => {
    if (!ready) return;
    const story = createStory(spark.trim(), kind, starring ? profile.childName : '', duel);
    setSpark('');
    router.push(`/story/${story.id}`);
  };

  const surprise = () => {
    const list = SURPRISES[kind].filter((s) => s !== spark);
    setSpark(list[Math.floor(Math.random() * list.length)]);
  };

  return (
    <SkyBackground>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.page, wide && styles.pageWide]}>
            <Logo />

            <View style={[styles.intro, compact && styles.introWide]}>
              <Image
                source={require('@/assets/images/art/welcome-1.jpg')}
                style={[styles.luma, compact && styles.lumaWide]}
                contentFit="cover"
                contentPosition={{ top: '18%', left: '50%' }}
                accessibilityLabel="Luma the owl"
              />
              <View style={styles.introText}>
                <Text style={[styles.title, compact && styles.titleWide]}>Let’s make a story!</Text>
                <Text style={styles.sub}>Give Luma a little idea, and she’ll spin it into a {STORY_LENGTH}-chapter bedtime adventure.</Text>
              </View>
            </View>

            <View style={[styles.card, Shadow, wide && styles.cardWide]}>
              <View style={wide && styles.left}>
                <Text style={styles.step}>1 · Pick a spark</Text>
                <View style={styles.kinds}>
                  {SPARK_KINDS.map((k) => {
                    const on = k.kind === kind;
                    return (
                      <Pressable
                        key={k.kind}
                        onPress={() => setKind(k.kind)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={({ pressed }) => [styles.kind, wide && styles.kindWide, on && styles.kindOn, pressed && { opacity: 0.85 }]}>
                        <Text style={styles.kindEmoji}>{k.emoji}</Text>
                        <Text style={[styles.kindLabel, on && styles.kindLabelOn]}>{k.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.step}>2 · {chosen.hint}</Text>
                <TalkButton onText={setSpark} />
              </View>

              <View style={wide && styles.right}>
                <Text style={styles.or}>{wide ? 'Or type it' : 'or type it'}</Text>
                <TextInput
                  value={spark}
                  onChangeText={setSpark}
                  placeholder={chosen.placeholder}
                  placeholderTextColor="#A9A5CF"
                  multiline
                  maxLength={300}
                  style={styles.input}
                  accessibilityLabel="Your story idea"
                  onKeyPress={(e) => {
                    // On the web, Enter makes the story; Shift+Enter adds a new line.
                    const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
                    if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
                      (e as unknown as { preventDefault: () => void }).preventDefault();
                      begin();
                    }
                  }}
                />
                <Pressable onPress={surprise} accessibilityRole="button" style={styles.surprise} hitSlop={6}>
                  <Ionicons name="shuffle" size={18} color={Colors.primary} />
                  <Text style={styles.surpriseText}>Surprise me</Text>
                </Pressable>

                {!!profile.childName && (
                  <View style={styles.starRow}>
                    <View style={styles.starText}>
                      <Text style={styles.starTitle}>⭐ Star {profile.childName} in the story</Text>
                      <Text style={styles.starSub}>{profile.childName} will be the hero.</Text>
                    </View>
                    <Switch
                      value={starring}
                      onValueChange={setStarring}
                      trackColor={{ true: Colors.primary, false: Colors.line }}
                      thumbColor="#FFFFFF"
                      accessibilityLabel={`Star ${profile.childName} in the story`}
                    />
                  </View>
                )}

                <View style={[styles.starRow, styles.duelRow]}>
                  <View style={styles.starText}>
                    <Text style={styles.starTitle}>🦸 Hero vs 😈 villain</Text>
                    <Text style={styles.starSub}>Two different AIs take turns: one writes the hero, one writes a cheeky (never scary) villain.</Text>
                  </View>
                  <Switch
                    value={duel}
                    onValueChange={setDuel}
                    trackColor={{ true: Colors.primary, false: Colors.line }}
                    thumbColor="#FFFFFF"
                    accessibilityLabel="Hero versus villain: two storytellers take turns"
                  />
                </View>

                <PillButton
                  label="Create the story"
                  onPress={begin}
                  disabled={!ready}
                  icon={<Ionicons name="sparkles" size={20} color="#FFFFFF" />}
                  style={styles.go}
                />
              </View>
            </View>

            <Text style={styles.footnote}>🌙 {STORY_LENGTH} chapters · 3 choices at every turn · a new picture on every page</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </SkyBackground>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 130 },
  page: { width: '100%', maxWidth: 720, alignSelf: 'center' },
  pageWide: { maxWidth: 1120 },
  introWide: { marginTop: 8, marginBottom: 14, gap: 14 },
  lumaWide: { width: 68, height: 68, borderRadius: 34, borderWidth: 3 },
  titleWide: { fontSize: 28, lineHeight: 34 },
  cardWide: { flexDirection: 'row', gap: 28, paddingVertical: 20 },
  left: { flex: 1 },
  right: { flex: 1.1 },
  kindWide: { flexBasis: '45%', paddingVertical: 10, gap: 4 },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 18, marginBottom: 20 },
  luma: { width: 96, height: 96, borderRadius: 48, borderWidth: 4, borderColor: '#FFFFFF' },
  introText: { flex: 1 },
  title: { fontFamily: Fonts.title, fontSize: 34, color: Colors.ink, lineHeight: 40 },
  sub: { fontFamily: Fonts.body, fontSize: 17, lineHeight: 24, color: Colors.inkSoft, marginTop: 4 },
  card: { backgroundColor: '#FFFFFF', borderRadius: Radius.card, padding: 22 },
  step: { fontFamily: Fonts.title, fontSize: 18, color: Colors.ink, marginBottom: 12, marginTop: 4 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 20 },
  kind: {
    flexGrow: 1,
    flexBasis: 130,
    alignItems: 'center',
    gap: 6,
    paddingVertical: 16,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: Colors.line,
    backgroundColor: Colors.skyLight,
  },
  kindOn: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  kindEmoji: { fontSize: 30 },
  kindLabel: { fontFamily: Fonts.bodyBold, fontSize: 15, color: Colors.inkSoft },
  kindLabelOn: { color: Colors.primaryDark },
  input: {
    fontFamily: Fonts.bodyBold,
    fontSize: 19,
    lineHeight: 27,
    color: Colors.ink,
    backgroundColor: Colors.skyLight,
    borderWidth: 2,
    borderColor: Colors.line,
    borderRadius: 20,
    padding: 18,
    minHeight: 110,
    textAlignVertical: 'top',
  },
  or: { fontFamily: Fonts.bodyBold, fontSize: 14, color: Colors.inkSoft, marginBottom: 8 },
  surprise: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 12 },
  surpriseText: { fontFamily: Fonts.bodyExtra, color: Colors.primary, fontSize: 15 },
  starRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFF7E1',
    borderRadius: 18,
    padding: 14,
    marginTop: 4,
  },
  duelRow: { backgroundColor: Colors.primarySoft, marginTop: 10 },
  starText: { flex: 1 },
  starTitle: { fontFamily: Fonts.bodyExtra, fontSize: 16, color: Colors.ink },
  starSub: { fontFamily: Fonts.body, fontSize: 14, color: Colors.inkSoft },
  go: { marginTop: 20 },
  footnote: { fontFamily: Fonts.bodyBold, color: Colors.inkSoft, fontSize: 14, textAlign: 'center', marginTop: 20 },
});
