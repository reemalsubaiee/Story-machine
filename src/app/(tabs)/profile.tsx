import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Logo, PillButton, SkyBackground } from '@/components/ui';
import { Colors, Fonts, Radius, Shadow } from '@/constants/book';
import { saveProfile, useLibrary } from '@/lib/library';
import { useNarrator } from '@/lib/use-narrator';
import { VOICES, type VoiceId } from '@/lib/voices';

/** For parents: the child's name, and how Moonbeam works. */
export default function Profile() {
  const { profile, stories } = useLibrary();
  const [name, setName] = useState(profile.childName);
  const [saved, setSaved] = useState(false);
  const changed = name.trim() !== profile.childName;

  const save = () => {
    saveProfile({ childName: name.trim().slice(0, 30) });
    setSaved(true);
  };

  return (
    <SkyBackground>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.page}>
            <Logo />
            <View style={styles.top}>
              <Image
                source={require('@/assets/images/art/welcome-1.jpg')}
                style={styles.avatar}
                contentFit="cover"
                contentPosition={{ top: '18%', left: '50%' }}
              />
              <Text style={styles.title}>{profile.childName ? `${profile.childName}’s stories` : 'Your profile'}</Text>
              <Text style={styles.sub}>
                {stories.filter((s) => s.scenes.length).length} stories made · {stories.filter((s) => s.scenes.some((x) => x.ending)).length} read to the end
              </Text>
            </View>

            <View style={[styles.card, Shadow]}>
              <Text style={styles.label}>Child’s first name</Text>
              <TextInput
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  setSaved(false);
                }}
                placeholder="Leave empty to skip"
                placeholderTextColor="#A9A5CF"
                maxLength={30}
                autoCapitalize="words"
                style={styles.input}
                accessibilityLabel="Child's first name"
              />
              <Text style={styles.hint}>When it’s set, your child can be the hero of every new story.</Text>
              <PillButton label={saved && !changed ? 'Saved ✓' : 'Save'} onPress={save} disabled={!changed} size="medium" style={styles.save} />
            </View>

            <VoicePicker />

            <View style={[styles.card, Shadow]}>
              <Text style={styles.cardTitle}>For grown-ups</Text>
              <Text style={styles.p}>
                Moonbeam writes each story with an AI storyteller and paints its pictures with an AI illustrator. Stories are gentle and
                made for ages 3 to 8, and they always end calm and cozy.
              </Text>
              <Text style={styles.p}>
                AI can make mistakes, so it’s best enjoyed together: read each chapter aloud and let your child choose what happens next.
                Stories are saved only on this device.
              </Text>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </SkyBackground>
  );
}

/** Choose who reads the stories aloud, with a short sample of each voice. */
function VoicePicker() {
  const { profile } = useLibrary();
  const narrator = useNarrator(profile.voice);
  const [sampling, setSampling] = useState<VoiceId | null>(null);

  const sample = (voice: VoiceId, name: string) => {
    saveProfile({ voice });
    setSampling(voice);
    narrator.play(`Hello${profile.childName ? `, ${profile.childName}` : ''}! I'm ${name}. Snuggle in, and I'll read you a story.`, voice);
  };

  return (
    <View style={[styles.card, Shadow]}>
      <Text style={styles.cardTitle}>Who reads the stories?</Text>
      <Text style={styles.hint}>Tap “Read it to me” in any story. Tap a voice here to hear it.</Text>
      {VOICES.map((v) => {
        const on = profile.voice === v.id;
        const busy = sampling === v.id && (narrator.state === 'loading' || narrator.state === 'playing');
        return (
          <Pressable
            key={v.id}
            onPress={() => (busy ? narrator.stop() : sample(v.id, v.name))}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            aria-checked={on}
            style={({ pressed }) => [styles.voice, on && styles.voiceOn, pressed && { opacity: 0.85 }]}>
            <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
            <View style={styles.voiceText}>
              <Text style={styles.voiceName}>{v.name}</Text>
              <Text style={styles.voiceAbout}>{v.about}</Text>
            </View>
            {busy ? (
              narrator.state === 'loading' ? (
                <ActivityIndicator color={Colors.primary} />
              ) : (
                <Ionicons name="stop-circle" size={26} color={Colors.primary} />
              )
            ) : (
              <Ionicons name="play-circle" size={26} color={Colors.primary} />
            )}
          </Pressable>
        );
      })}
      {!!narrator.error && <Text style={styles.error}>{narrator.error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  voice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 2,
    borderColor: Colors.line,
    borderRadius: 18,
    padding: 14,
    marginTop: 4,
  },
  voiceOn: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: Colors.inkSoft, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: Colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Colors.primary },
  voiceText: { flex: 1 },
  voiceName: { fontFamily: Fonts.title, fontSize: 18, color: Colors.ink },
  voiceAbout: { fontFamily: Fonts.body, fontSize: 14, color: Colors.inkSoft },
  error: { fontFamily: Fonts.bodyBold, fontSize: 14, color: '#C2410C' },
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 130 },
  page: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: 18 },
  top: { alignItems: 'center', gap: 6, marginTop: 8 },
  avatar: { width: 110, height: 110, borderRadius: 55, borderWidth: 4, borderColor: '#FFFFFF' },
  title: { fontFamily: Fonts.title, fontSize: 30, color: Colors.ink, marginTop: 6 },
  sub: { fontFamily: Fonts.bodyBold, fontSize: 15, color: Colors.inkSoft },
  card: { backgroundColor: '#FFFFFF', borderRadius: Radius.card, padding: 22, gap: 8 },
  label: { fontFamily: Fonts.title, fontSize: 18, color: Colors.ink },
  input: {
    fontFamily: Fonts.bodyBold,
    fontSize: 18,
    color: Colors.ink,
    backgroundColor: Colors.skyLight,
    borderWidth: 2,
    borderColor: Colors.line,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  hint: { fontFamily: Fonts.body, fontSize: 14, color: Colors.inkSoft },
  save: { alignSelf: 'flex-start', marginTop: 6 },
  cardTitle: { fontFamily: Fonts.title, fontSize: 20, color: Colors.ink },
  p: { fontFamily: Fonts.body, fontSize: 16, lineHeight: 24, color: Colors.inkSoft },
});
