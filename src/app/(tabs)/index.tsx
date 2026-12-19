import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoryCover } from '@/components/story-cover';
import { Logo, PillButton, SectionTitle, SkyBackground } from '@/components/ui';
import { Colors, Fonts, Radius, Shadow } from '@/constants/book';
import { STORY_IDEAS } from '@/lib/ideas';
import { createStory, unfinishedStory, useLibrary, type SavedStory } from '@/lib/library';
import { STORY_LENGTH } from '@/lib/story';

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function Home() {
  const { profile, stories } = useLibrary();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const current = unfinishedStory(stories);

  const startIdea = (idea: (typeof STORY_IDEAS)[number]) => {
    const story = createStory(idea.spark, idea.kind, profile.childName);
    router.push(`/story/${story.id}`);
  };

  const hello = profile.childName ? `Hi, ${profile.childName}!` : `${greeting()}!`;

  const hero = (
    <View style={[styles.hero, wide && styles.heroWide]}>
      <Image
        source={require('@/assets/images/art/home-hero.jpg')}
        style={styles.heroImage}
        contentFit="cover"
        contentPosition={{ top: '30%', left: '50%' }}
        accessibilityLabel="Luma the owl standing on a grassy hill by the sea"
      />
      <LinearGradient
        colors={['rgba(238,235,255,0.95)', 'rgba(238,235,255,0)', 'rgba(108,99,255,0)', 'rgba(60,52,160,0.55)']}
        locations={[0, 0.35, 0.6, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.heroTop}>
        <Text style={styles.hello}>{hello}</Text>
        <Text style={styles.sub}>Ready for a bedtime adventure?</Text>
      </View>
      <View style={styles.heroBottom}>
        <PillButton
          label="Create a new story"
          onPress={() => router.push('/create')}
          icon={<Ionicons name="arrow-forward" size={20} color="#FFFFFF" />}
        />
      </View>
    </View>
  );

  const side = (
    <View style={[styles.side, wide && styles.sideWide]}>
      {current && <ContinueCard story={current} />}

      <View>
        <SectionTitle
          action={
            <Link href="/create" asChild>
              <Pressable hitSlop={8}>
                <Text style={styles.seeAll}>Make your own</Text>
              </Pressable>
            </Link>
          }>
          Story ideas for tonight
        </SectionTitle>
        <View style={styles.ideas}>
          {STORY_IDEAS.map((idea) => (
            <Pressable
              key={idea.id}
              onPress={() => startIdea(idea)}
              accessibilityRole="button"
              accessibilityLabel={`Start the story ${idea.title}`}
              style={({ pressed }) => [styles.idea, wide ? styles.ideaWide : styles.ideaPhone, Shadow, pressed && styles.pressed]}>
              <Image source={idea.image} style={styles.ideaImage} contentFit="cover" contentPosition="top" />
              <View style={styles.ideaBody}>
                <Text style={styles.ideaTitle} numberOfLines={2}>
                  {idea.title}
                </Text>
                <Text style={styles.ideaTag}>{idea.tag}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );

  return (
    <SkyBackground>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.page}>
            <View style={styles.header}>
              <Logo />
              <Link href="/library" asChild>
                <Pressable style={StyleSheet.flatten([styles.bell, Shadow])} accessibilityLabel="Your library" hitSlop={6}>
                  <Ionicons name="moon" size={18} color={Colors.primary} />
                  <Text style={styles.bellText}>{stories.length}</Text>
                </Pressable>
              </Link>
            </View>
            <View style={[styles.columns, wide && styles.columnsWide]}>
              {hero}
              {side}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </SkyBackground>
  );
}

/** The "pick up where you left off" card, dark like the night sky. */
function ContinueCard({ story }: { story: SavedStory }) {
  return (
    <Pressable
      onPress={() => router.push(`/story/${story.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`Keep reading ${story.title}`}
      style={({ pressed }) => [styles.continue, Shadow, pressed && styles.pressed]}>
      <StoryCover story={story} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(20,18,50,0.85)', 'rgba(20,18,50,0.25)', 'rgba(20,18,50,0.7)']} style={StyleSheet.absoluteFill} />
      <View style={styles.continueBody}>
        <Text style={styles.continueEyebrow}>CONTINUE YOUR STORY</Text>
        <Text style={styles.continueTitle} numberOfLines={2}>
          {story.title || 'Your story'}
        </Text>
        <Text style={styles.continueChapter}>
          Chapter {Math.min(story.scenes.length, STORY_LENGTH)} of {STORY_LENGTH}
        </Text>
      </View>
      <View style={styles.keepReading}>
        <Text style={styles.keepReadingText}>Keep reading</Text>
        <View style={styles.play}>
          <Ionicons name="play" size={14} color="#FFFFFF" />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 120 },
  page: { width: '100%', maxWidth: 1180, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  bell: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 9 },
  bellText: { fontFamily: Fonts.bodyExtra, color: Colors.ink, fontSize: 15 },
  columns: { gap: 24 },
  columnsWide: { flexDirection: 'row', alignItems: 'stretch' },

  hero: { borderRadius: Radius.card + 8, overflow: 'hidden', aspectRatio: 0.92, backgroundColor: Colors.primarySoft, maxHeight: 620 },
  heroWide: { flex: 1.1, aspectRatio: undefined, minHeight: 600, maxHeight: undefined },
  heroImage: { ...StyleSheet.absoluteFill, bottom: -40 }, // crops the corner watermark
  heroTop: { padding: 28 },
  hello: { fontFamily: Fonts.title, fontSize: 44, color: Colors.ink, lineHeight: 52 },
  sub: { fontFamily: Fonts.bodyBold, fontSize: 18, color: Colors.inkSoft, marginTop: 4 },
  heroBottom: { position: 'absolute', left: 24, right: 24, bottom: 24, alignItems: 'flex-start' },

  side: { gap: 26 },
  sideWide: { flex: 1 },
  seeAll: { fontFamily: Fonts.bodyBold, color: Colors.primary, fontSize: 15 },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  idea: { backgroundColor: '#FFFFFF', borderRadius: 22, overflow: 'hidden' },
  ideaPhone: { width: '47%', flexGrow: 1 },
  ideaWide: { width: '47%', flexGrow: 1 },
  ideaImage: { width: '100%', aspectRatio: 1.45 },
  ideaBody: { padding: 14, gap: 3 },
  ideaTitle: { fontFamily: Fonts.title, fontSize: 16, color: Colors.ink },
  ideaTag: { fontFamily: Fonts.body, fontSize: 13, color: Colors.inkSoft },
  pressed: { transform: [{ scale: 0.98 }], opacity: 0.92 },

  continue: { borderRadius: Radius.card, overflow: 'hidden', minHeight: 230, padding: 24, justifyContent: 'space-between', backgroundColor: Colors.night },
  continueBody: { gap: 4 },
  continueEyebrow: { fontFamily: Fonts.bodyExtra, fontSize: 12, letterSpacing: 1.5, color: 'rgba(255,255,255,0.75)' },
  continueTitle: { fontFamily: Fonts.title, fontSize: 28, color: '#FFFFFF', lineHeight: 34 },
  continueChapter: { fontFamily: Fonts.bodyBold, fontSize: 15, color: 'rgba(255,255,255,0.85)' },
  keepReading: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingLeft: 18,
    paddingRight: 6,
    paddingVertical: 6,
    marginTop: 18,
  },
  keepReadingText: { fontFamily: Fonts.bodyExtra, color: Colors.ink, fontSize: 15 },
  play: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
});
