import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Bob, CandyButton, CHOICE_LOOKS, Sparkle } from '@/components/book/candy';
import { PAPER_INK, PAPER_LABEL, PAPER_SOFT, Scallops } from '@/components/book/paper';
import { ClipLayer, MakeItMove } from '@/components/moving-picture';
import { ScenePicture } from '@/components/scene-picture';
import { Colors, Fonts } from '@/constants/book';
import type { SavedStory } from '@/lib/library';
import { asksQuestion, STORY_LENGTH, type Mood, type Scene } from '@/lib/story';
import type { NarratorState } from '@/lib/use-narrator';
import type { useStoryWriter } from '@/lib/use-story-writer';

/**
 * The storybook's pages. On a wide screen a chapter is a two-page spread (PicturePage on the
 * left, WordsPage on the right); on a phone both sit on one page. The cover comes first.
 */

export type Writer = ReturnType<typeof useStoryWriter>;

const WRITING_LINES = [
  '✨ Making magic happen…',
  '🌙 Sprinkling a little moon dust…',
  '⭐ Asking the stars what happens next…',
  '🪄 Stirring the story pot…',
  '💫 Almost there, the magic is working…',
];

/** Older chapters have no mood: the ending is sleepy, the rest cozy. */
export const sceneMood = (scene: Scene): Mood => scene.mood ?? (scene.ending ? 'sleepy' : 'cozy');

const MOOD_LABEL: Record<Mood, string> = {
  cozy: '🧸 Cozy',
  magical: '✨ Magical',
  adventurous: '🧭 Adventurous',
  mysterious: '🔮 Mysterious',
  silly: '🤪 Silly',
  sleepy: '😴 Sleepy',
};

/** The button already has its own icon, so the emoji the storyteller starts a choice with is left off. */
const withoutEmoji = (choice: string) => choice.replace(/^[\p{Extended_Pictographic}\u{FE0F}\u{200D}\s]+/u, '') || choice;

/** The printed page numbers: the cover is page 1, then two pages per chapter. */
export const pageNumbers = (chapter: number) => ({ left: chapter * 2 + 2, right: chapter * 2 + 3 });

function useSeconds() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return seconds;
}

// ---- The cover ---------------------------------------------------------------------

/** The book's cover: the first picture, the title, and "Open the book" (or the magic happening). */
export function CoverPage({
  story,
  busy,
  error,
  onOpen,
  onRetry,
  onBack,
  compact,
}: {
  story: SavedStory;
  busy: boolean;
  error: string;
  onOpen: () => void;
  onRetry: () => void;
  onBack: () => void;
  compact?: boolean;
}) {
  const seconds = useSeconds();
  const first = story.scenes[0];
  return (
    <View style={[styles.cover, compact && styles.coverCompact]}>
      <View pointerEvents="none" style={styles.coverFrame} />
      <View pointerEvents="none" style={styles.ribbon} />
      <View style={[styles.coverArt, compact && styles.coverArtCompact]}>
        {first ? (
          <ScenePicture storyId={story.id} page={0} uri={first.imageUrl} caption={first.illustration} bleed />
        ) : (
          <Image
            source={require('@/assets/images/art/welcome-1.jpg')}
            style={styles.fill}
            contentFit="cover"
            contentPosition={{ top: '30%', left: '50%' }}
            accessibilityLabel="Luma the owl reading a glowing book"
          />
        )}
      </View>
      <View style={styles.coverWords}>
        <Text style={styles.coverKicker}>A MOONBEAM BEDTIME STORY</Text>
        <Text style={[styles.coverTitle, compact && styles.coverTitleCompact]} accessibilityRole="header" numberOfLines={3}>
          {story.title || 'Once upon a time…'}
        </Text>
        {!!story.childName && <Text style={styles.coverFor}>Made for {story.childName}</Text>}
      </View>
      <View style={styles.coverAction}>
        {error ? (
          <View style={styles.coverError}>
            <Text style={styles.coverErrorText}>☁️ {error}</Text>
            <CandyButton label="Try again" icon="refresh" onPress={onRetry} size="medium" />
            <Pressable onPress={onBack} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.coverLink}>Change the idea</Text>
            </Pressable>
          </View>
        ) : busy || !first ? (
          <View style={styles.coverBusy} accessibilityLiveRegion="polite">
            <ActivityIndicator color={Colors.gold} />
            <Text style={styles.coverBusyText}>{WRITING_LINES[Math.floor(seconds / 4) % WRITING_LINES.length]}</Text>
            <Text style={styles.coverBusyNote}>{seconds < 12 ? 'This takes about half a minute.' : `Good stories take a moment · ${seconds}s`}</Text>
          </View>
        ) : (
          <Bob>
            <Sparkle size={16} color={Colors.moonlight} style={styles.coverSparkleA} />
            <Sparkle size={12} color={Colors.pink} delay={800} style={styles.coverSparkleB} />
            <CandyButton label="Open the book" icon="book" onPress={onOpen} size="large" sparkle={false} />
          </Bob>
        )}
      </View>
    </View>
  );
}

// ---- The picture page ----------------------------------------------------------------

/** A chapter's picture, edge to edge across the top of the page, with its caption. */
export function PicturePage({
  story,
  scene,
  page,
  pictureHeight,
  still,
  phone,
}: {
  story: SavedStory;
  scene: Scene;
  page: number;
  pictureHeight: number;
  /** A copy drawn on a turning page: no moving clip, no buttons. */
  still?: boolean;
  /** On a phone the words follow on the same page, so the caption and page number are left out. */
  phone?: boolean;
}) {
  const [brokenClip, setBrokenClip] = useState('');
  const clipBroken = !!scene.videoUrl && brokenClip === scene.videoUrl;
  return (
    <View>
      <View style={[styles.picture, { height: pictureHeight }]}>
        <ScenePicture storyId={story.id} page={page} uri={scene.imageUrl} caption={scene.illustration} bleed>
          {!still && !!scene.videoUrl && !clipBroken && (
            <ClipLayer key={scene.videoUrl} url={scene.videoUrl} onError={() => setBrokenClip(scene.videoUrl!)} />
          )}
        </ScenePicture>
        <Scallops />
      </View>
      {!phone && (
        <View style={styles.pictureBelow}>
          <Text style={styles.caption} numberOfLines={3}>
            {scene.illustration}
          </Text>
          <View style={styles.stars} accessible={false}>
            <Ionicons name="star" size={13} color="#E0B85C" />
            <Ionicons name="star" size={13} color={Colors.pink} />
            <Ionicons name="star" size={13} color={Colors.mint} />
          </View>
          {!still && <MakeItMove storyId={story.id} page={page} scene={scene} again={clipBroken} paper />}
        </View>
      )}
    </View>
  );
}

// ---- The words page ------------------------------------------------------------------

/** Whose turn it was (in hero and villain mode), and the mood the music follows. */
function Chips({ scene, villain }: { scene: Scene; villain?: string }) {
  const villainName = (villain || '').split(/[,(]/)[0].trim() || 'The villain';
  const who =
    scene.author === 'hero'
      ? { text: `🦸 The hero’s turn`, style: styles.chipHero }
      : scene.author === 'villain'
        ? { text: `😈 ${villainName}’s turn`, style: styles.chipVillain }
        : null;
  return (
    <View style={styles.chips}>
      {who && (
        <View style={[styles.chip, who.style]}>
          <Text style={styles.chipText}>{who.text}</Text>
        </View>
      )}
      <View style={[styles.chip, styles.chipMood]} accessibilityLabel={`Music: ${sceneMood(scene)}`}>
        <Text style={styles.chipText}>🎵 {MOOD_LABEL[sceneMood(scene)]}</Text>
      </View>
    </View>
  );
}

/** "Read it to me", and play / pause / stop while the narrator reads. */
export function ReadAloudBar({
  state,
  error,
  onStart,
  onPause,
  onResume,
  onStop,
  small,
}: {
  state: NarratorState;
  error: string;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  small?: boolean;
}) {
  if (state === 'idle') {
    return (
      <View style={styles.readRow}>
        <CandyButton label="Read it to me" icon="volume-high" onPress={onStart} size="small" sparkleDelay={300} />
        {!!error && <Text style={styles.readError}>{error}</Text>}
      </View>
    );
  }
  const playing = state === 'playing';
  return (
    <View style={styles.nowReading} accessibilityLiveRegion="polite">
      {state === 'loading' ? (
        <ActivityIndicator color="#C98A1E" size="small" />
      ) : (
        <Pressable
          onPress={playing ? onPause : onResume}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause reading' : state === 'done' ? 'Read it again' : 'Keep reading'}
          hitSlop={8}
          style={styles.playButton}>
          <Ionicons name={playing ? 'pause' : state === 'done' ? 'refresh' : 'play'} size={18} color={PAPER_INK} />
        </Pressable>
      )}
      <Text style={styles.nowReadingText} numberOfLines={1}>
        {state === 'loading' ? (small ? '✨ Warming up…' : '✨ Warming up the voice…') : playing ? 'Reading aloud…' : state === 'done' ? 'Read it again' : 'Paused'}
      </Text>
      <Pressable onPress={onStop} accessibilityRole="button" accessibilityLabel="Stop reading aloud" hitSlop={8} style={styles.stopButton}>
        <Ionicons name="stop" size={13} color={PAPER_INK} />
      </Pressable>
    </View>
  );
}

function Writing({ chapter }: { chapter: number }) {
  const seconds = useSeconds();
  return (
    <View style={styles.writing} accessibilityLiveRegion="polite">
      <ActivityIndicator color="#C98A1E" />
      <Text style={styles.writingText}>{WRITING_LINES[Math.floor(seconds / 4) % WRITING_LINES.length]}</Text>
      <Text style={styles.writingNote}>
        Chapter {chapter} is on its way{seconds >= 12 ? ` · ${seconds}s` : ''}
      </Text>
    </View>
  );
}

/** A chapter's words, its choices (as candy buttons), and what happens while the next one is written. */
export function WordsPage({
  story,
  scene,
  page,
  isLatest,
  writer,
  readBar,
  onChoose,
  onRestart,
  onHome,
  still,
  phone,
}: {
  story: SavedStory;
  scene: Scene;
  page: number;
  isLatest: boolean;
  writer: Writer;
  readBar?: React.ReactNode;
  onChoose: (choice: string) => void;
  onRestart: () => void;
  onHome: () => void;
  /** A copy drawn on a turning page: no buttons. */
  still?: boolean;
  phone?: boolean;
}) {
  const picked = story.chosen[page];
  const waitingForNext = isLatest && !!picked && !scene.ending;
  const paragraphs = scene.text
    .split(/\n\s*\n|\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <View style={styles.words}>
      <View style={styles.wordsTop}>
        <Text style={styles.label}>{scene.ending ? '🌙 THE LAST CHAPTER' : `CHAPTER ${page + 1} OF ${STORY_LENGTH}`}</Text>
        {!still && readBar}
      </View>
      <Chips scene={scene} villain={story.villain} />
      <View style={styles.paragraphs}>
        {paragraphs.map((p, i) => (
          <Text key={i} style={[styles.paragraph, phone && styles.paragraphPhone]}>
            {p}
          </Text>
        ))}
      </View>

      {!!picked && (
        <View style={styles.picked}>
          <Text style={styles.pickedLabel}>YOU CHOSE</Text>
          <Text style={styles.pickedText}>{picked}</Text>
        </View>
      )}

      {isLatest && !picked && !scene.ending && (
        <View style={styles.choices}>
          {!asksQuestion(scene.text) && <Text style={styles.whatNext}>What should happen next?</Text>}
          {scene.choices.map((c, n) => {
            const look = CHOICE_LOOKS[n % CHOICE_LOOKS.length];
            return (
              <CandyButton
                key={c}
                label={withoutEmoji(c)}
                icon={look.icon}
                color={look.color}
                edge={look.edge}
                size={phone ? 'small' : 'medium'}
                sparkleDelay={n * 700}
                stretch
                disabled={still}
                onPress={() => onChoose(c)}
              />
            );
          })}
        </View>
      )}

      {waitingForNext &&
        !still &&
        (writer.busy ? (
          <Writing chapter={page + 2} />
        ) : writer.error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>☁️ {writer.error}</Text>
            <View style={styles.endButtons}>
              <CandyButton label="Try again" icon="refresh" onPress={writer.retry} size="small" sparkle={false} />
              <Pressable onPress={writer.undoChoice} accessibilityRole="button" hitSlop={8} style={styles.textButton}>
                <Text style={styles.textButtonLabel}>Pick something else</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <CandyButton label={`Write chapter ${page + 2}`} icon="sparkles" onPress={writer.retry} size="medium" />
        ))}

      {scene.ending && (
        <View style={styles.theEnd}>
          <Ionicons name="moon" size={40} color={Colors.gold} />
          <Text style={styles.theEndTitle}>The End</Text>
          <Text style={styles.sweetDreams}>Sweet dreams{story.childName ? `, ${story.childName}` : ''}</Text>
          {!still && (
            <View style={styles.endButtons}>
              <CandyButton label="Read it again" icon="refresh" onPress={onRestart} size="medium" />
              <CandyButton label="Back home" icon="home" color="#C9C6EE" edge="#8E8AB5" onPress={onHome} size="medium" sparkle={false} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },

  cover: {
    flex: 1,
    backgroundColor: '#5149E0',
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    boxShadow: '0 30px 60px rgba(0,0,0,0.4), inset 14px 0 18px -12px rgba(20,10,60,0.5)',
    paddingHorizontal: 44,
    paddingTop: 40,
    paddingBottom: 36,
    alignItems: 'center',
    gap: 18,
  },
  coverCompact: { paddingHorizontal: 24, paddingTop: 76, paddingBottom: 32, gap: 16 },
  coverFrame: { position: 'absolute', top: 16, left: 16, right: 16, bottom: 16, borderWidth: 2, borderColor: 'rgba(255,200,87,0.55)', borderRadius: 14 },
  ribbon: { position: 'absolute', top: -6, right: 60, width: 26, height: 88, backgroundColor: Colors.gold, borderBottomLeftRadius: 4, borderBottomRightRadius: 4 },
  coverArt: { width: '100%', flex: 1, maxHeight: 400, borderRadius: 18, overflow: 'hidden', borderWidth: 5, borderColor: '#FFF6E5', backgroundColor: Colors.nightCard },
  coverArtCompact: { maxHeight: 340 },
  coverWords: { alignItems: 'center', gap: 6 },
  coverKicker: { fontFamily: Fonts.bodyExtra, fontSize: 12, letterSpacing: 3, color: Colors.gold },
  coverTitle: { fontFamily: Fonts.title, fontSize: 38, lineHeight: 44, color: Colors.moonlight, textAlign: 'center' },
  coverTitleCompact: { fontSize: 30, lineHeight: 36 },
  coverFor: { fontFamily: Fonts.bodyBold, fontSize: 15, color: '#E7E5FF' },
  coverAction: { minHeight: 70, alignItems: 'center', justifyContent: 'center' },
  coverSparkleA: { position: 'absolute', left: -24, top: -4 },
  coverSparkleB: { position: 'absolute', right: -18, top: -8 },
  coverBusy: { alignItems: 'center', gap: 6 },
  coverBusyText: { fontFamily: Fonts.title, fontSize: 19, color: Colors.moonlight, textAlign: 'center' },
  coverBusyNote: { fontFamily: Fonts.body, fontSize: 14, color: '#E7E5FF' },
  coverError: { alignItems: 'center', gap: 10, maxWidth: 420 },
  coverErrorText: { fontFamily: Fonts.bodyBold, fontSize: 15, lineHeight: 21, color: Colors.moonlight, textAlign: 'center' },
  coverLink: { fontFamily: Fonts.bodyExtra, fontSize: 15, color: '#E7E5FF', textDecorationLine: 'underline' },

  picture: { width: '100%', overflow: 'hidden', backgroundColor: Colors.nightCard },
  pictureBelow: { alignItems: 'center', gap: 10, paddingHorizontal: 44, paddingTop: 8 },
  caption: { fontFamily: Fonts.body, fontStyle: 'italic', fontSize: 16, lineHeight: 24, color: PAPER_SOFT, textAlign: 'center' },
  stars: { flexDirection: 'row', gap: 10 },

  words: { gap: 14 },
  wordsTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, minHeight: 44 },
  label: { fontFamily: Fonts.bodyExtra, fontSize: 13, letterSpacing: 2.2, color: PAPER_LABEL },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, paddingVertical: 5, paddingHorizontal: 11, borderWidth: 1 },
  chipHero: { backgroundColor: 'rgba(126,217,195,0.25)', borderColor: 'rgba(63,174,149,0.45)' },
  chipVillain: { backgroundColor: 'rgba(255,158,193,0.25)', borderColor: 'rgba(222,111,154,0.45)' },
  chipMood: { backgroundColor: 'rgba(108,99,255,0.1)', borderColor: 'rgba(108,99,255,0.3)' },
  chipText: { fontFamily: Fonts.bodyExtra, fontSize: 13, color: PAPER_INK },
  paragraphs: { gap: 12 },
  paragraph: { fontFamily: Fonts.body, fontSize: 18, lineHeight: 29, color: PAPER_INK },
  paragraphPhone: { fontSize: 16, lineHeight: 25 },

  readRow: { gap: 6, alignItems: 'flex-end' },
  readError: { fontFamily: Fonts.bodyBold, fontSize: 13, color: '#B4316A', maxWidth: 300, textAlign: 'right' },
  nowReading: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(45,42,90,0.08)', borderRadius: 999, paddingLeft: 5, paddingRight: 6, paddingVertical: 5, minHeight: 44 },
  playButton: { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.gold, alignItems: 'center', justifyContent: 'center' },
  stopButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: 'rgba(45,42,90,0.1)', alignItems: 'center', justifyContent: 'center' },
  nowReadingText: { fontFamily: Fonts.bodyBold, fontSize: 14, color: PAPER_INK, flexShrink: 1 },

  picked: { borderLeftWidth: 4, borderLeftColor: Colors.gold, paddingLeft: 12, paddingVertical: 2 },
  pickedLabel: { fontFamily: Fonts.bodyExtra, fontSize: 11, letterSpacing: 1.5, color: PAPER_LABEL },
  pickedText: { fontFamily: Fonts.title, fontSize: 18, color: PAPER_INK, marginTop: 2 },

  choices: { gap: 14, marginTop: 4 },
  whatNext: { fontFamily: Fonts.title, fontSize: 20, color: PAPER_INK },

  writing: { alignItems: 'center', gap: 6, paddingVertical: 18, backgroundColor: 'rgba(108,99,255,0.08)', borderRadius: 20 },
  writingText: { fontFamily: Fonts.title, fontSize: 18, color: PAPER_INK, textAlign: 'center', paddingHorizontal: 14 },
  writingNote: { fontFamily: Fonts.body, fontSize: 14, color: PAPER_SOFT },

  errorBox: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: 'rgba(255,158,193,0.18)' },
  errorText: { fontFamily: Fonts.bodyBold, fontSize: 15, lineHeight: 22, color: PAPER_INK },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
  textButtonLabel: { fontFamily: Fonts.bodyExtra, fontSize: 15, color: PAPER_INK, textDecorationLine: 'underline' },

  theEnd: { alignItems: 'center', gap: 4, marginTop: 6 },
  theEndTitle: { fontFamily: Fonts.title, fontSize: 50, lineHeight: 56, color: '#5149E0' },
  sweetDreams: { fontFamily: Fonts.bodyBold, fontSize: 19, color: PAPER_SOFT },
  endButtons: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 14, marginTop: 12 },
});
