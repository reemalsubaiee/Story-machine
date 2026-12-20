import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useReducedMotion } from '@/components/book/candy';
import { CoverPage, pageNumbers, PicturePage, ReadAloudBar, sceneMood, WordsPage } from '@/components/book/pages';
import { PAPER, PageCorner } from '@/components/book/paper';
import { NightBackground, PillButton, RoundButton } from '@/components/ui';
import { Colors, Fonts } from '@/constants/book';
import { saveProfile, useLibrary } from '@/lib/library';
import { narrationFor } from '@/lib/narration';
import { STORY_LENGTH, type Mood } from '@/lib/story';
import { useMoodMusic } from '@/lib/use-mood-music';
import { useNarrator } from '@/lib/use-narrator';
import { useStoryWriter } from '@/lib/use-story-writer';
import { VILLAIN_VOICE } from '@/lib/voices';

/**
 * The story reader, made like a real picture book. It opens on the cover; each chapter is a
 * spread (picture on the left, words and choices on the right) on wide screens, or one page on
 * phones; and the pages turn in 3D. Page -1 is the cover.
 */

const TURN_MS = 850;
const nativeDriver = Platform.OS !== 'web';
type Turn = { from: number; to: number; dir: 'next' | 'prev' };

/** Turns from the page on show to `target`, one page-turn at a time. */
function usePageTurn(target: number) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(target);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (turn || target === shown) return;
    if (reduce) {
      Promise.resolve().then(() => setShown(target));
      return;
    }
    const next: Turn = { from: shown, to: target, dir: target > shown ? 'next' : 'prev' };
    Promise.resolve().then(() => {
      progress.setValue(0);
      setTurn(next);
      Animated.timing(progress, { toValue: 1, duration: TURN_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: nativeDriver }).start(() => {
        setShown(next.to);
        setTurn(null);
      });
    });
  }, [target, shown, turn, reduce, progress]);
  return { shown, turn, progress };
}

export default function StoryReader() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { stories, ready, profile } = useLibrary();
  const story = stories.find((s) => s.id === id);
  const writer = useStoryWriter(story);
  const { width, height } = useWindowDimensions();
  const wide = width >= 900 && height >= 600;

  // The book opens on its cover. viewing: null follows the newest chapter; a number is a page the reader went back to.
  const [opened, setOpened] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const last = (story?.scenes.length ?? 0) - 1;
  const target = opened && last >= 0 ? (viewing === null ? last : Math.min(viewing, last)) : -1;
  const { shown, turn, progress } = usePageTurn(target);
  const shownScene = shown >= 0 ? story?.scenes[shown] : undefined;

  // "Read it to me": once it's on, every page the reader lands on is read aloud.
  const narrator = useNarrator(profile.voice);
  const [readAloud, setReadAloud] = useState(false);
  const lastRead = useRef(-1);
  const spoken = shownScene
    ? narrationFor(shownScene, shown, { askChoices: shown === last && !story?.chosen[shown], childName: story?.childName ?? '' })
    : '';
  // The villain’s chapters are read by the villain’s own voice.
  const voiceFor = shownScene?.author === 'villain' ? VILLAIN_VOICE.id : undefined;

  // Background music that fits the mood of the page on show, quieter while the narrator talks.
  const mood: Mood = shownScene ? sceneMood(shownScene) : 'magical';
  useMoodMusic(ready && story ? mood : undefined, profile.music !== false, narrator.state === 'playing' || narrator.state === 'loading');

  useEffect(() => {
    if (readAloud && shownScene && lastRead.current !== shown) {
      lastRead.current = shown;
      Promise.resolve().then(() => narrator.play(spoken, voiceFor));
    }
  }, [readAloud, shown, shownScene, spoken, narrator, voiceFor]);

  const startReading = () => {
    lastRead.current = shown;
    setReadAloud(true);
    narrator.play(spoken, voiceFor);
  };
  const stopReading = () => {
    setReadAloud(false);
    narrator.stop();
  };

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const goTo = (p: number) => {
    if (turn) return;
    if (p < 0) {
      narrator.stop();
      setOpened(false);
      return;
    }
    setOpened(true);
    setViewing(p >= last ? null : p);
  };
  const choose = (c: string) => {
    // Stop this chapter's reading; the next chapter is read when it arrives and its page has turned.
    narrator.stop();
    setViewing(null);
    writer.choose(c);
  };
  const restart = () => {
    narrator.stop();
    setReadAloud(false);
    setViewing(0);
    setOpened(false);
  };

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

  const readBar = (
    <ReadAloudBar
      state={narrator.state}
      error={narrator.error}
      onStart={startReading}
      onPause={narrator.pause}
      onResume={narrator.resume}
      onStop={stopReading}
      small={!wide}
    />
  );

  /** The cover (page -1). */
  const cover = (compact: boolean) => (
    <CoverPage
      story={story}
      busy={writer.busy}
      error={last < 0 ? writer.error : ''}
      onOpen={() => goTo(0)}
      onRetry={writer.retry}
      onBack={close}
      compact={compact}
    />
  );

  // ---- Wide screens: an open book, two pages side by side ----
  const pageH = Math.min(780, Math.max(540, height - 170));
  const pageW = Math.min(640, Math.round(pageH * 0.84), Math.floor((width - 64) / 2));

  const leftPage = (p: number, still?: boolean) => {
    const scene = story.scenes[p];
    if (p < 0 || !scene) return null;
    return (
      <View style={[styles.paper, styles.paperLeft]} pointerEvents={still ? 'none' : 'auto'}>
        <PicturePage story={story} scene={scene} page={p} pictureHeight={Math.round(pageH * 0.62)} still={still} />
        <Text style={styles.pageNo}>{pageNumbers(p).left}</Text>
        {!still && <PageCorner side="left" onPress={() => goTo(p - 1)} label={p === 0 ? 'Back to the cover' : 'Turn back a page'} />}
      </View>
    );
  };

  const rightPage = (p: number, still?: boolean) => {
    if (p < 0) return <View style={styles.coverHolder}>{cover(false)}</View>;
    const scene = story.scenes[p];
    if (!scene) return null;
    return (
      <View style={[styles.paper, styles.paperRight]} pointerEvents={still ? 'none' : 'auto'}>
        <ScrollView contentContainerStyle={styles.rightScroll} showsVerticalScrollIndicator={false}>
          <WordsPage
            story={story}
            scene={scene}
            page={p}
            isLatest={p === last}
            writer={writer}
            readBar={readBar}
            onChoose={choose}
            onRestart={restart}
            onHome={() => router.replace('/')}
            still={still}
          />
          <Text style={[styles.pageNo, styles.pageNoInline]}>{pageNumbers(p).right}</Text>
        </ScrollView>
        {!still && p < last && <PageCorner side="right" onPress={() => goTo(p + 1)} label="Turn the page" />}
      </View>
    );
  };

  // ---- Phones: one page, the picture on top ----
  const phonePage = (p: number, still?: boolean) => {
    if (p < 0) return cover(true);
    const scene = story.scenes[p];
    if (!scene) return null;
    return (
      <View style={[styles.paper, styles.paperPhone]} pointerEvents={still ? 'none' : 'auto'}>
        <ScrollView contentContainerStyle={styles.phoneScroll} showsVerticalScrollIndicator={false}>
          <PicturePage story={story} scene={scene} page={p} pictureHeight={Math.round(Math.min(width, 620) * 0.72)} still={still} phone />
          <View style={styles.phoneWords}>
            <WordsPage
              story={story}
              scene={scene}
              page={p}
              isLatest={p === last}
              writer={writer}
              readBar={readBar}
              onChoose={choose}
              onRestart={restart}
              onHome={() => router.replace('/')}
              still={still}
              phone
            />
            <Text style={[styles.pageNo, styles.pageNoPhone]}>Page {p + 1}</Text>
          </View>
        </ScrollView>
        {!still && <PageCorner side="left" size={58} onPress={() => goTo(p - 1)} label={p === 0 ? 'Back to the cover' : 'Turn back a page'} />}
        {!still && p < last && <PageCorner side="right" size={66} onPress={() => goTo(p + 1)} label="Turn the page" />}
      </View>
    );
  };

  /** A leaf face that turns: the first half of a turn lifts one face up to its edge, the second half lays the other face down. */
  const face = (hinge: 'left' | 'right', from: string, to: string, half: 'first' | 'second') => ({
    transformOrigin: hinge === 'left' ? ('left center' as const) : ('right center' as const),
    opacity: progress.interpolate(
      half === 'first' ? { inputRange: [0, 0.5, 0.501, 1], outputRange: [1, 1, 0, 0] } : { inputRange: [0, 0.499, 0.5, 1], outputRange: [0, 0, 1, 1] },
    ),
    transform: [
      { perspective: 2200 },
      { rotateY: progress.interpolate(half === 'first' ? { inputRange: [0, 0.5], outputRange: [from, to], extrapolate: 'clamp' } : { inputRange: [0.5, 1], outputRange: [from, to], extrapolate: 'clamp' }) },
    ],
  });
  /** The page darkens a little as it lifts, like a real page catching the light. */
  const shade = (half: 'first' | 'second') => ({
    opacity: progress.interpolate(half === 'first' ? { inputRange: [0, 0.5], outputRange: [0, 0.35], extrapolate: 'clamp' } : { inputRange: [0.5, 1], outputRange: [0.35, 0], extrapolate: 'clamp' }),
  });

  const dots = (
    <View style={styles.dots}>
      {Array.from({ length: STORY_LENGTH }, (_, i) => {
        const written = i < story.scenes.length;
        return (
          <Pressable
            key={i}
            disabled={!written}
            onPress={() => goTo(i)}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={`Chapter ${i + 1}${written ? '' : ' (not written yet)'}`}>
            <View style={[styles.dot, written && styles.dotWritten, i === target && styles.dotOn]} />
          </Pressable>
        );
      })}
    </View>
  );
  const musicButton = (
    <RoundButton onPress={() => saveProfile({ music: profile.music === false })} label={profile.music !== false ? 'Turn the music off' : 'Turn the music on'} dark>
      <Ionicons name={profile.music !== false ? 'musical-notes' : 'volume-mute'} size={21} color={profile.music !== false ? Colors.gold : Colors.moonSoft} />
    </RoundButton>
  );

  if (wide) {
    const L = turn?.dir === 'prev' ? turn.to : shown;
    const R = turn?.dir === 'next' ? turn.to : shown;
    const bookOpen = L >= 0 || !!turn;
    return (
      <NightBackground>
        <StatusBar style="light" />
        <SafeAreaView style={styles.fill}>
          <View style={styles.topBar}>
            <RoundButton onPress={close} label="Close the story" dark>
              <Ionicons name="close" size={22} color={Colors.moonlight} />
            </RoundButton>
            <View style={styles.topCenter}>
              <Text style={styles.topTitle} numberOfLines={1}>
                {story.title || 'Once upon a time…'}
              </Text>
              {dots}
            </View>
            {musicButton}
          </View>

          <View style={styles.stage}>
            <View style={{ width: pageW * 2, height: pageH, flexDirection: 'row' }}>
              <View style={{ width: pageW, height: pageH }}>{leftPage(L)}</View>
              <View style={{ width: pageW, height: pageH }}>{rightPage(R)}</View>
              {bookOpen && <View pointerEvents="none" style={[styles.spine, { left: pageW - 24, height: pageH - 8 }]} />}

              {turn?.dir === 'next' && (
                <>
                  <Animated.View pointerEvents="none" style={[styles.leaf, { left: pageW, width: pageW, height: pageH }, face('left', '0deg', '-90deg', 'first')]}>
                    {rightPage(turn.from, true)}
                    <Animated.View style={[styles.leafShade, shade('first')]} />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.leaf, { left: 0, width: pageW, height: pageH }, face('right', '90deg', '0deg', 'second')]}>
                    {leftPage(turn.to, true)}
                    <Animated.View style={[styles.leafShade, shade('second')]} />
                  </Animated.View>
                </>
              )}
              {turn?.dir === 'prev' && (
                <>
                  <Animated.View pointerEvents="none" style={[styles.leaf, { left: 0, width: pageW, height: pageH }, face('right', '0deg', '90deg', 'first')]}>
                    {leftPage(turn.from, true)}
                    <Animated.View style={[styles.leafShade, shade('first')]} />
                  </Animated.View>
                  <Animated.View pointerEvents="none" style={[styles.leaf, { left: pageW, width: pageW, height: pageH }, face('left', '-90deg', '0deg', 'second')]}>
                    {rightPage(turn.to, true)}
                    <Animated.View style={[styles.leafShade, shade('second')]} />
                  </Animated.View>
                </>
              )}
            </View>
          </View>

          <View style={styles.bottomBar}>
            <Pressable onPress={() => goTo(target - 1)} disabled={target < 0} accessibilityRole="button" accessibilityLabel="Previous page" style={[styles.arrow, target < 0 && styles.arrowOff]}>
              <Ionicons name="chevron-back" size={20} color={Colors.moonSoft} />
            </Pressable>
            <Text style={styles.hint}>{target < 0 ? 'Open the book to begin' : 'Pick a choice or tap the folded corner to turn the page'}</Text>
            <Pressable
              onPress={() => goTo(target + 1)}
              disabled={target >= last}
              accessibilityRole="button"
              accessibilityLabel="Next page"
              style={[styles.arrow, target >= last && styles.arrowOff]}>
              <Ionicons name="chevron-forward" size={20} color={Colors.moonSoft} />
            </Pressable>
          </View>
        </SafeAreaView>
      </NightBackground>
    );
  }

  // Phones and narrow screens.
  const base = turn?.dir === 'next' ? turn.to : turn?.dir === 'prev' ? turn.from : shown;
  return (
    <NightBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.fill}>
        <View style={styles.phoneStage}>
          <View style={styles.phoneBook}>
            {phonePage(base)}
            {turn?.dir === 'next' && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.leafFull,
                  {
                    transformOrigin: 'left center',
                    opacity: progress.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
                    transform: [{ perspective: 1600 }, { rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-92deg'] }) }],
                  },
                ]}>
                {phonePage(turn.from, true)}
                <Animated.View style={[styles.leafShade, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.4] }) }]} />
              </Animated.View>
            )}
            {turn?.dir === 'prev' && (
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.leafFull,
                  {
                    transformOrigin: 'left center',
                    opacity: progress.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 1] }),
                    transform: [{ perspective: 1600 }, { rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['-92deg', '0deg'] }) }],
                  },
                ]}>
                {phonePage(turn.to, true)}
                <Animated.View style={[styles.leafShade, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 0] }) }]} />
              </Animated.View>
            )}
          </View>
          <View style={styles.phoneTop} pointerEvents="box-none">
            <RoundButton onPress={close} label="Close the story" dark>
              <Ionicons name="close" size={22} color={Colors.moonlight} />
            </RoundButton>
            <View style={styles.phoneDots}>{dots}</View>
            {musicButton}
          </View>
        </View>
      </SafeAreaView>
    </NightBackground>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  bigNote: { fontFamily: Fonts.title, fontSize: 24, color: Colors.moonlight, textAlign: 'center' },

  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingTop: 10, gap: 12 },
  topCenter: { flex: 1, alignItems: 'center', gap: 8 },
  topTitle: { fontFamily: Fonts.title, fontSize: 20, color: Colors.moonlight },
  dots: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.22)' },
  dotWritten: { backgroundColor: 'rgba(255,200,87,0.6)' },
  dotOn: { width: 26, backgroundColor: Colors.gold },

  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  paper: { flex: 1, backgroundColor: PAPER, overflow: 'hidden' },
  paperLeft: {
    borderTopLeftRadius: 22,
    borderBottomLeftRadius: 22,
    borderTopRightRadius: 6,
    borderBottomRightRadius: 6,
    boxShadow: '0 30px 60px rgba(0,0,0,0.35), inset -22px 0 26px -20px rgba(70,45,20,0.28)',
  },
  paperRight: {
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    boxShadow: '0 30px 60px rgba(0,0,0,0.35), inset 22px 0 26px -20px rgba(70,45,20,0.28)',
  },
  coverHolder: { flex: 1 },
  rightScroll: { paddingTop: 34, paddingBottom: 96, paddingLeft: 44, paddingRight: 48 },
  pageNo: { position: 'absolute', bottom: 18, left: 0, right: 0, textAlign: 'center', fontFamily: Fonts.bodyBold, fontSize: 13, color: '#8E8AB5' },
  spine: { position: 'absolute', top: 4, width: 48, experimental_backgroundImage: 'linear-gradient(90deg, rgba(70,45,20,0) 0%, rgba(70,45,20,0.18) 46%, rgba(70,45,20,0.26) 50%, rgba(70,45,20,0.18) 54%, rgba(70,45,20,0) 100%)' },
  leaf: { position: 'absolute', top: 0 },
  leafFull: { ...StyleSheet.absoluteFill },
  leafShade: { ...StyleSheet.absoluteFill, backgroundColor: '#2D2A5A' },

  bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingBottom: 16, paddingTop: 6 },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: Colors.nightLine, alignItems: 'center', justifyContent: 'center' },
  arrowOff: { opacity: 0.35 },
  hint: { fontFamily: Fonts.body, fontSize: 14, color: Colors.moonSoft },

  phoneStage: { flex: 1, alignItems: 'center' },
  phoneBook: { flex: 1, width: '100%', maxWidth: 620 },
  paperPhone: {
    borderTopLeftRadius: 6,
    borderBottomLeftRadius: 6,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    boxShadow: 'inset 16px 0 20px -14px rgba(70,45,20,0.3)',
  },
  phoneScroll: { paddingBottom: 90 },
  phoneWords: { paddingHorizontal: 22, paddingTop: 6, gap: 14 },
  pageNoPhone: { position: 'relative', bottom: 0, marginTop: 6 },
  pageNoInline: { position: 'relative', bottom: 0, marginTop: 22 },
  phoneTop: { position: 'absolute', top: 10, left: 0, right: 0, width: '100%', maxWidth: 620, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 },
  phoneDots: { backgroundColor: 'rgba(22,21,58,0.6)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 9 },
});
