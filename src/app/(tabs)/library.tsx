import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoryCover } from '@/components/story-cover';
import { Logo, PillButton, SkyBackground } from '@/components/ui';
import { Colors, Fonts, Radius, Shadow } from '@/constants/book';
import { deleteStory, isFinished, useLibrary, type SavedStory } from '@/lib/library';
import { STORY_LENGTH } from '@/lib/story';

/** Every story made on this device, newest first. */
export default function Library() {
  const { stories } = useLibrary();
  const started = stories.filter((s) => s.scenes.length > 0);

  return (
    <SkyBackground>
      <SafeAreaView style={styles.fill} edges={['top', 'left', 'right']}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.page}>
            <Logo />
            <Text style={styles.title}>My library</Text>
            <Text style={styles.sub}>
              {started.length === 0
                ? 'Your stories will live here.'
                : `${started.length} ${started.length === 1 ? 'story' : 'stories'} made with Luma`}
            </Text>

            {started.length === 0 ? (
              <View style={[styles.empty, Shadow]}>
                <Image
                  source={require('@/assets/images/art/welcome-3.jpg')}
                  style={styles.emptyArt}
                  contentFit="cover"
                  contentPosition="top"
                />
                <Text style={styles.emptyTitle}>No stories yet</Text>
                <Text style={styles.emptyText}>Make your first bedtime story, and it will be saved here to read again.</Text>
                <PillButton label="Create a story" onPress={() => router.push('/create')} />
              </View>
            ) : (
              <View style={styles.grid}>
                {started.map((story) => (
                  <StoryCard key={story.id} story={story} />
                ))}
              </View>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </SkyBackground>
  );
}

function StoryCard({ story }: { story: SavedStory }) {
  const done = isFinished(story);

  const remove = () => {
    const message = `Delete “${story.title || 'this story'}”? This can’t be undone.`;
    if (Platform.OS === 'web') {
      if (window.confirm(message)) deleteStory(story.id);
      return;
    }
    Alert.alert('Delete story', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteStory(story.id) },
    ]);
  };

  // The delete button sits beside the card's button, not inside it (a button can't hold another button).
  return (
    <View style={[styles.card, Shadow]}>
      <Pressable
        onPress={() => router.push(`/story/${story.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`Open ${story.title}`}
        style={({ pressed }) => [pressed && styles.pressed]}>
        <StoryCover story={story} page={0} style={styles.cover} />
        <View style={[styles.badge, done ? styles.badgeDone : styles.badgeGoing]}>
          <Text style={styles.badgeText}>{done ? '✓ The End' : `Chapter ${story.scenes.length} of ${STORY_LENGTH}`}</Text>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {story.title || 'A bedtime story'}
          </Text>
          <Text style={styles.cardSpark} numberOfLines={1}>
            {story.childName ? `Starring ${story.childName} · ` : ''}
            {new Date(story.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </Text>
        </View>
      </Pressable>
      <Pressable onPress={remove} accessibilityRole="button" accessibilityLabel={`Delete ${story.title}`} hitSlop={10} style={styles.delete}>
        <Ionicons name="trash-outline" size={18} color={Colors.inkSoft} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 130 },
  page: { width: '100%', maxWidth: 1100, alignSelf: 'center' },
  title: { fontFamily: Fonts.title, fontSize: 36, color: Colors.ink, marginTop: 18 },
  sub: { fontFamily: Fonts.bodyBold, fontSize: 16, color: Colors.inkSoft, marginBottom: 22 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 18 },
  card: { flexGrow: 1, flexBasis: 280, maxWidth: 520, backgroundColor: '#FFFFFF', borderRadius: Radius.card, overflow: 'hidden' },
  cover: { width: '100%', aspectRatio: 1.5 },
  badge: { position: 'absolute', top: 14, left: 14, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  badgeDone: { backgroundColor: Colors.mint },
  badgeGoing: { backgroundColor: Colors.gold },
  badgeText: { fontFamily: Fonts.bodyExtra, fontSize: 13, color: Colors.ink },
  cardBody: { padding: 16, paddingRight: 64, gap: 2 },
  cardTitle: { fontFamily: Fonts.title, fontSize: 19, color: Colors.ink },
  cardSpark: { fontFamily: Fonts.body, fontSize: 14, color: Colors.inkSoft },
  delete: { position: 'absolute', right: 14, bottom: 16, width: 38, height: 38, borderRadius: 19, backgroundColor: Colors.skyLight, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.985 }], opacity: 0.94 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: Radius.card, padding: 24, alignItems: 'center', gap: 10, maxWidth: 520, alignSelf: 'center', width: '100%' },
  emptyArt: { width: 150, height: 150, borderRadius: 75, marginBottom: 6 },
  emptyTitle: { fontFamily: Fonts.title, fontSize: 24, color: Colors.ink },
  emptyText: { fontFamily: Fonts.body, fontSize: 16, color: Colors.inkSoft, textAlign: 'center', marginBottom: 10 },
});
