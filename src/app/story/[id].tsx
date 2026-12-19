import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ClipLayer, MakeItMove } from '@/components/moving-picture';
import { ScenePicture } from '@/components/scene-picture';
import { NightBackground, PillButton, RoundButton } from '@/components/ui';
import { ChoiceColors, Colors, Fonts, Radius } from '@/constants/book';
import { saveProfile, useLibrary, type SavedStory } from '@/lib/library';
import { asksQuestion, STORY_LENGTH, type Mood, type Scene } from '@/lib/story';
import { narrationFor } from '@/lib/narration';
import { useNarrator, type NarratorState } from '@/lib/use-narrator';
import { useMoodMusic } from '@/lib/use-mood-music';
import { useStoryWriter } from '@/lib/use-story-writer';
import { VILLAIN_VOICE } from '@/lib/voices';

const WRITING_LINES = [
  '✨ Making magic happen…',
  '🌙 Sprinkling a little moon dust…',
  '⭐ Asking the stars what happens next…',
  '🪄 Stirring the story pot…',
  '💫 Almost there, the magic is working…',
];

export default function StoryReader() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { stories, ready, profile } = useLibrary();
  const story = stories.find((s) => s.id === id);
  const writer = useStoryWriter(story);
  // null = follow the newest chapter; a number = the reader went back to that page.
  const [viewing, setViewing] = useState<number | null>(null);

  // "Read it to me": once it's on, every page the reader lands on is read aloud.
  const narrator = useNarrator(profile.voice);
  const [readAloud, setReadAloud] = useState(false);
  const lastRead = useRef(-1);
  const lastIndex = (story?.scenes.length ?? 0) - 1;
  const shownPage = viewing === null ? lastIndex : Math.min(viewing, lastIndex);
  const shownScene = story?.scenes[shownPage];
  const spoken = shownScene
    ? narrationFor(shownScene, shownPage, {
        askChoices: shownPage === lastIndex && !story?.chosen[shownPage],
        childName: story?.childName ?? '',
      })
    : '';

  // The villain’s chapters are read by the villain’s own voice.
  const voiceFor = shownScene?.author === 'villain' ? VILLAIN_VOICE.id : undefined;

  // Background music that fits the mood of the page on screen, quieter while the narrator talks.
  const mood: Mood = shownScene ? sceneMood(shownScene) : 'magical';
  useMoodMusic(ready && story ? mood : undefined, profile.music !== false, narrator.state === 'playing' || narrator.state === 'loading');

  useEffect(() => {
    // A new page (a new chapter arrived, or the reader turned the page) while reading aloud: read it.
    if (readAloud && shownScene && lastRead.current !== shownPage) {
      lastRead.current = shownPage;
      Promise.resolve().then(() => narrator.play(spoken, voiceFor));
    }
  }, [readAloud, shownPage, shownScene, spoken, narrator, voiceFor]);

  const startReading = () => {
    lastRead.current = shownPage;
    setReadAloud(true);
    narrator.play(spoken, voiceFor);
  };
  const stopReading = () => {
    setReadAloud(false);
    narrator.stop();
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (!ready) return null;
  if (!story) {
    return (
      <NightBackground>
        <SafeAreaView style={styles.center}>
          <Text style={styles.bigNote}>This story has floated away. 🎈</Text>
          <PillButton label="Back home" onPress={() => router.replace('/')} tone="gold" />
        </SafeAreaView>
      </NightBackground>
    );
  }

  const last = story.scenes.length - 1;
  const page = viewing === null ? last : Math.min(viewing, last);
  const scene = story.scenes[page];

  return (
    <NightBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.fill}>
        <TopBar
          story={story}
          page={page}
          onClose={close}
          onPage={(p) => setViewing(p === last ? null : p)}
          music={profile.music !== false}
          onMusic={() => saveProfile({ music: profile.music === false })}
        />

        {!scene ? (
          writer.error ? (
            <ErrorCard error={writer.error} onRetry={writer.retry} onBack={close} backLabel="Change the idea" />
          ) : (
            <FirstChapterWait />
          )
        ) : (
          <ChapterPage
            key={page}
            story={story}
            scene={scene}
            page={page}
            isLatest={page === last}
            writer={writer}
            readBar={
              <ReadAloudBar
                state={narrator.state}
                error={narrator.error}
                backup={narrator.backup}
                onStart={startReading}
                onPause={narrator.pause}
                onResume={narrator.resume}
                onStop={stopReading}
              />
            }
            onChoose={(c) => {
              // Stop this chapter's reading; the next chapter is read when it arrives.
              narrator.stop();
              setViewing(null);
              writer.choose(c);
            }}
            onPage={(p) => setViewing(p >= last ? null : p)}
            onHome={() => router.replace('/')}
          />
        )}
      </SafeAreaView>
    </NightBackground>
  );
}

/** Older chapters have no mood: the ending is sleepy, the rest cozy. */
const sceneMood = (scene: Scene): Mood => scene.mood ?? (scene.ending ? 'sleepy' : 'cozy');

const MOOD_LABEL: Record<Mood, string> = {
  cozy: '🧸 Cozy',
  magical: '✨ Magical',
  adventurous: '🧭 Adventurous',
  mysterious: '🔮 Mysterious',
  silly: '🤪 Silly',
  sleepy: '😴 Sleepy',
};

function TopBar({
  story,
  page,
  onClose,
  onPage,
  music,
  onMusic,
}: {
  story: SavedStory;
  page: number;
  onClose: () => void;
  onPage: (p: number) => void;
  music: boolean;
  onMusic: () => void;
}) {
  return (
    <View style={styles.topBar}>
      <RoundButton onPress={onClose} label="Close the story" dark>
        <Ionicons name="close" size={22} color={Colors.moonlight} />
      </RoundButton>
      <View style={styles.topCenter}>
        <Text style={styles.topTitle} numberOfLines={1}>
          {story.title || 'Once upon a time…'}
        </Text>
        <View style={styles.dots}>
          {Array.from({ length: STORY_LENGTH }, (_, i) => {
            const written = i < story.scenes.length;
            return (
              <Pressable
                key={i}
                disabled={!written}
                onPress={() => onPage(i)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Chapter ${i + 1}${written ? '' : ' (not written yet)'}`}>
                <View style={[styles.dot, written && styles.dotWritten, i === page && styles.dotOn]} />
              </Pressable>
            );
          })}
        </View>
      </View>
      <RoundButton onPress={onMusic} label={music ? 'Turn the music off' : 'Turn the music on'} dark>
        <Ionicons name={music ? 'musical-notes' : 'volume-mute'} size={21} color={music ? Colors.gold : Colors.moonSoft} />
      </RoundButton>
    </View>
  );
}

type Writer = ReturnType<typeof useStoryWriter>;

function ChapterPage({
  story,
  scene,
  page,
  isLatest,
  writer,
  readBar,
  onChoose,
  onPage,
  onHome,
}: {
  story: SavedStory;
  scene: Scene;
  page: number;
  isLatest: boolean;
  writer: Writer;
  readBar: ReactNode;
  onChoose: (choice: string) => void;
  onPage: (p: number) => void;
  onHome: () => void;
}) {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const picked = story.chosen[page];
  // A choice was made but the next chapter isn't here (still writing, failed, or the app was closed meanwhile).
  const waitingForNext = isLatest && !!picked && !scene.ending;
  // A clip that won’t load any more (they expire after about a week) falls back to the picture.
  const [brokenClip, setBrokenClip] = useState('');
  const clipBroken = !!scene.videoUrl && brokenClip === scene.videoUrl;

  const picture = (
    <ScenePicture
      storyId={story.id}
      page={page}
      uri={scene.imageUrl}
      caption={scene.illustration}
      style={wide ? styles.pictureWide : undefined}>
      {!!scene.videoUrl && !clipBroken && <ClipLayer key={scene.videoUrl} url={scene.videoUrl} onError={() => setBrokenClip(scene.videoUrl!)} />}
    </ScenePicture>
  );

  const words = (
    <View style={[styles.words, wide && styles.wordsWide]}>
      {readBar}
      <MakeItMove storyId={story.id} page={page} scene={scene} again={clipBroken} />
      <Turn scene={scene} villain={story.villain} />
      <Text style={styles.chapterLabel}>{scene.ending ? '🌙 THE LAST CHAPTER' : `CHAPTER ${page + 1} OF ${STORY_LENGTH}`}</Text>
      {scene.text
        .split(/\n\s*\n|\n/)
        .map((p) => p.trim())
        .filter(Boolean)
        .map((p, i) => (
          <Text key={i} style={styles.paragraph}>
            {p}
          </Text>
        ))}

      {picked && (
        <View style={styles.picked}>
          <Text style={styles.pickedLabel}>YOU CHOSE</Text>
          <Text style={styles.pickedText}>{picked}</Text>
        </View>
      )}

      {isLatest && !picked && !scene.ending && (
        <View style={styles.choices}>
          {!asksQuestion(scene.text) && <Text style={styles.whatNext}>What should happen next?</Text>}
          {scene.choices.map((c, n) => (
            <Pressable
              key={c}
              onPress={() => onChoose(c)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.choice,
                { backgroundColor: ChoiceColors[n % ChoiceColors.length] },
                pressed && styles.choicePressed,
              ]}>
              <Text style={styles.choiceText}>{c}</Text>
              <Ionicons name="chevron-forward" size={20} color={Colors.ink} />
            </Pressable>
          ))}
        </View>
      )}

      {waitingForNext &&
        (writer.busy ? (
          <Writing chapter={page + 2} />
        ) : writer.error ? (
          <ErrorCard error={writer.error} onRetry={writer.retry} onBack={writer.undoChoice} backLabel="Pick something else" inline />
        ) : (
          <View style={styles.resume}>
            <PillButton label={`Write chapter ${page + 2}`} onPress={writer.retry} tone="gold" />
          </View>
        ))}

      {scene.ending && (
        <View style={styles.theEnd}>
          <Text style={styles.theEndTitle}>The End</Text>
          <Text style={styles.sweetDreams}>Sweet dreams{story.childName ? `, ${story.childName}` : ''} 🌙</Text>
          <View style={styles.endButtons}>
            <PillButton label="Read it again" onPress={() => onPage(0)} tone="gold" size="medium" />
            <PillButton label="Back home" onPress={onHome} tone="glass" size="medium" />
          </View>
        </View>
      )}

      <View style={styles.pager}>
        {page > 0 ? (
          <Pressable onPress={() => onPage(page - 1)} style={styles.pagerButton} accessibilityRole="button">
            <Ionicons name="chevron-back" size={18} color={Colors.moonSoft} />
            <Text style={styles.pagerText}>Chapter {page}</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {!isLatest && (
          <Pressable onPress={() => onPage(page + 1)} style={styles.pagerButton} accessibilityRole="button">
            <Text style={styles.pagerText}>Chapter {page + 2}</Text>
            <Ionicons name="chevron-forward" size={18} color={Colors.moonSoft} />
          </Pressable>
        )}
      </View>
    </View>
  );

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={[styles.chapter, wide && styles.chapterWide]}>
        {picture}
        {words}
      </View>
    </ScrollView>
  );
}

/** Whose turn it was (in hero and villain mode), and the mood the music follows. */
function Turn({ scene, villain }: { scene: Scene; villain?: string }) {
  const villainName = (villain || '').split(/[,(]/)[0].trim() || 'The villain';
  const who =
    scene.author === 'hero'
      ? { emoji: '🦸', text: 'The hero’s turn', style: styles.turnHero }
      : scene.author === 'villain'
        ? { emoji: '😈', text: `${villainName}’s turn`, style: styles.turnVillain }
        : null;
  return (
    <View style={styles.turnRow}>
      {who && (
        <View style={[styles.turn, who.style]}>
          <Text style={styles.turnText}>
            {who.emoji} {who.text}
          </Text>
        </View>
      )}
      <View style={[styles.turn, styles.moodChip]} accessibilityLabel={`Music: ${sceneMood(scene)}`}>
        <Text style={styles.turnText}>🎵 {MOOD_LABEL[sceneMood(scene)]}</Text>
      </View>
    </View>
  );
}

/** "Read it to me", and play / pause / stop while the narrator reads. */
/** Shown while the device’s own voice reads instead of the storyteller’s voice. */
const BACKUP_NOTE = '📱 Reading with this device’s own voice: the storyteller’s voice has used up this month’s reading time.';

function ReadAloudBar({
  state,
  error,
  backup,
  onStart,
  onPause,
  onResume,
  onStop,
}: {
  state: NarratorState;
  error: string;
  /** The device’s own voice is standing in for ElevenLabs. */
  backup: boolean;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
}) {
  if (state === 'idle') {
    return (
      <View style={styles.readRow}>
        <Pressable
          onPress={onStart}
          accessibilityRole="button"
          accessibilityLabel="Read it to me"
          style={({ pressed }) => [styles.readButton, pressed && styles.choicePressed]}>
          <Ionicons name="volume-high" size={20} color={Colors.ink} />
          <Text style={styles.readText}>Read it to me</Text>
        </Pressable>
        {!!error && <Text style={styles.readError}>{error}</Text>}
        {!error && backup && <Text style={styles.backupNote}>{BACKUP_NOTE}</Text>}
      </View>
    );
  }

  const playing = state === 'playing';
  return (
    <View style={styles.readRow} accessibilityLiveRegion="polite">
      <View style={styles.nowReading}>
        {state === 'loading' ? (
          <ActivityIndicator color={Colors.gold} size="small" />
        ) : (
          <Pressable
            onPress={playing ? onPause : onResume}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause reading' : state === 'done' ? 'Read it again' : 'Keep reading'}
            hitSlop={8}
            style={styles.playButton}>
            <Ionicons name={playing ? 'pause' : state === 'done' ? 'refresh' : 'play'} size={18} color={Colors.ink} />
          </Pressable>
        )}
        <Text style={styles.nowReadingText}>
          {state === 'loading'
            ? '✨ Warming up the storyteller’s voice…'
            : playing
              ? 'Reading aloud…'
              : state === 'done'
                ? 'Read it again'
                : 'Paused'}
        </Text>
        {playing && <SoundWaves />}
        <Pressable onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop reading aloud" hitSlop={8} style={styles.stopButton}>
          <Ionicons name="stop" size={14} color={Colors.moonlight} />
        </Pressable>
      </View>
      {backup && <Text style={styles.backupNote}>{BACKUP_NOTE}</Text>}
    </View>
  );
}

/** Three little bars that bob while the narrator speaks. */
function SoundWaves() {
  const seconds = useTicks(220);
  return (
    <View style={styles.waves} accessible={false}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.wave, { height: 6 + ((seconds + i * 2) % 4) * 4 }]} />
      ))}
    </View>
  );
}

function useTicks(ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
  return n;
}

/** Shown while chapter 1 is written: a gentle "making magic" note that changes every few seconds. */
function FirstChapterWait() {
  const seconds = useSeconds();
  return (
    <View style={styles.center}>
      <Image
        source={require('@/assets/images/art/welcome-1.jpg')}
        style={styles.waitLuma}
        contentFit="cover"
        contentPosition={{ top: '18%', left: '50%' }}
      />
      <Text style={styles.bigNote}>✨ Making magic happen…</Text>
      <ActivityIndicator color={Colors.gold} size="large" />
      <Text style={styles.smallNote}>
        {seconds < 12 ? 'This takes about half a minute.' : `Good stories take a moment. ${seconds}s`}
      </Text>
    </View>
  );
}

function Writing({ chapter }: { chapter: number }) {
  const seconds = useSeconds();
  return (
    <View style={styles.writing} accessibilityLiveRegion="polite">
      <ActivityIndicator color={Colors.gold} />
      <Text style={styles.writingText}>{WRITING_LINES[Math.floor(seconds / 4) % WRITING_LINES.length]}</Text>
      <Text style={styles.smallNote}>Chapter {chapter} is on its way{seconds >= 12 ? ` · ${seconds}s` : ''}</Text>
    </View>
  );
}

function ErrorCard({
  error,
  onRetry,
  onBack,
  backLabel,
  inline,
}: {
  error: string;
  onRetry: () => void;
  onBack: () => void;
  backLabel: string;
  inline?: boolean;
}) {
  return (
    <View style={inline ? styles.errorInline : styles.center}>
      <View style={styles.errorCard}>
        <Text style={styles.errorEmoji}>☁️</Text>
        <Text style={styles.errorText}>{error}</Text>
        <View style={styles.endButtons}>
          <PillButton label="Try again" onPress={onRetry} tone="gold" size="medium" />
          <PillButton label={backLabel} onPress={onBack} tone="glass" size="medium" />
        </View>
      </View>
    </View>
  );
}

function useSeconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return seconds;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  bigNote: { fontFamily: Fonts.title, fontSize: 24, color: Colors.moonlight, textAlign: 'center' },
  smallNote: { fontFamily: Fonts.body, fontSize: 14, color: Colors.moonSoft, textAlign: 'center' },
  waitLuma: { width: 160, height: 160, borderRadius: 80, borderWidth: 4, borderColor: 'rgba(255,255,255,0.25)' },

  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  topCenter: { flex: 1, alignItems: 'center', gap: 8 },
  topTitle: { fontFamily: Fonts.title, fontSize: 18, color: Colors.moonlight },
  turnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  turn: { borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  turnHero: { backgroundColor: 'rgba(126, 217, 195, 0.18)', borderWidth: 1, borderColor: 'rgba(126, 217, 195, 0.5)' },
  turnVillain: { backgroundColor: 'rgba(255, 158, 193, 0.18)', borderWidth: 1, borderColor: 'rgba(255, 158, 193, 0.5)' },
  moodChip: { backgroundColor: 'rgba(255, 255, 255, 0.08)', borderWidth: 1, borderColor: Colors.nightLine },
  turnText: { fontFamily: Fonts.bodyExtra, fontSize: 14, color: Colors.moonlight },
  dots: { flexDirection: 'row', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.18)' },
  dotWritten: { backgroundColor: 'rgba(255,200,87,0.55)' },
  dotOn: { width: 26, backgroundColor: Colors.gold },

  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 40 },
  chapter: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 22 },
  chapterWide: { maxWidth: 1240, flexDirection: 'row', alignItems: 'flex-start', gap: 40 },
  pictureWide: { flex: 1.15, aspectRatio: 3 / 2 },
  words: { gap: 16 },
  wordsWide: { flex: 1 },
  readRow: { gap: 8, alignItems: 'flex-start' },
  readButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.gold,
    borderRadius: Radius.button,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  readText: { fontFamily: Fonts.title, fontSize: 17, color: Colors.ink },
  backupNote: { fontFamily: Fonts.body, fontSize: 13, color: Colors.moonSoft },
  readError: { fontFamily: Fonts.bodyBold, fontSize: 14, color: Colors.pink },
  nowReading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: Radius.button,
    paddingLeft: 6,
    paddingRight: 8,
    paddingVertical: 6,
    minHeight: 46,
  },
  playButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  stopButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  nowReadingText: { fontFamily: Fonts.bodyBold, fontSize: 15, color: Colors.moonlight },
  waves: { flexDirection: 'row', alignItems: 'center', gap: 3, height: 20 },
  wave: { width: 4, borderRadius: 2, backgroundColor: Colors.gold },
  chapterLabel: { fontFamily: Fonts.bodyExtra, fontSize: 13, letterSpacing: 2, color: Colors.gold },
  paragraph: { fontFamily: Fonts.bodyBold, fontSize: 21, lineHeight: 33, color: Colors.moonlight },

  picked: { borderLeftWidth: 4, borderLeftColor: Colors.gold, paddingLeft: 14, paddingVertical: 4, marginTop: 4 },
  pickedLabel: { fontFamily: Fonts.bodyExtra, fontSize: 12, letterSpacing: 1.5, color: Colors.gold },
  pickedText: { fontFamily: Fonts.title, fontSize: 19, color: Colors.moonlight, marginTop: 2 },

  choices: { gap: 12, marginTop: 8 },
  whatNext: { fontFamily: Fonts.title, fontSize: 22, color: Colors.moonlight, marginBottom: 2 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: Radius.button,
    paddingVertical: 16,
    paddingHorizontal: 22,
  },
  choicePressed: { transform: [{ scale: 0.98 }], opacity: 0.9 },
  choiceText: { flex: 1, fontFamily: Fonts.title, fontSize: 18, color: Colors.ink },

  writing: { alignItems: 'center', gap: 8, paddingVertical: 24, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: Radius.card },
  writingText: { fontFamily: Fonts.title, fontSize: 18, color: Colors.moonlight, textAlign: 'center', paddingHorizontal: 16 },
  resume: { alignItems: 'flex-start', marginTop: 6 },

  theEnd: { alignItems: 'center', gap: 6, marginTop: 14, paddingVertical: 20, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: Radius.card },
  theEndTitle: { fontFamily: Fonts.title, fontSize: 40, color: Colors.gold },
  sweetDreams: { fontFamily: Fonts.title, fontSize: 22, color: Colors.moonlight },
  endButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginTop: 12 },

  pager: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  pagerButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 4 },
  pagerText: { fontFamily: Fonts.bodyBold, fontSize: 15, color: Colors.moonSoft },

  errorInline: { marginTop: 6 },
  errorCard: { backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: Radius.card, padding: 22, alignItems: 'center', gap: 8, maxWidth: 520 },
  errorEmoji: { fontSize: 34 },
  errorText: { fontFamily: Fonts.bodyBold, fontSize: 16, lineHeight: 23, color: Colors.moonlight, textAlign: 'center' },
});
