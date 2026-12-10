// The ayat page's middle: the surah's ayat, with the one being recited lit and
// held still in the clear middle of the page. Only an ayah taller than that
// scrolls, slowly, while it is recited. Scroll anywhere: four seconds after you
// stop, it goes back to the ayah being recited, gliding when it is near and
// fading across when it is far. Tap an ayah to play from its first word.
// With a screen reader the page stays where the reader takes it: each ayah is
// a button that says its number and text, and the one recited reads as the
// chosen one, but on Android (Block).
import { passes, type Pass, type Timing } from "@bisawt/catalog";
import type { Widths } from "@bisawt/justify";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { t, type Lang } from "../i18n";
import type { Position } from "../player/api";
import { useTheme } from "../theme";
import { chosen, focusOn, useScreenReader } from "../ui/a11y";
import { MADINA } from "../ui/fonts";
import { ease, FADE_MS, RETURN_MS, useReduceMotion } from "../ui/motion";
import { Faded } from "../ui/Faded";
import { lineBreaks, litBlock, useBlocks, type Block } from "./layout";
import { blockHeight, PITCH } from "./pitch";
import type { Drawing } from "./draw";
import { useDrawing, type Drawn } from "./useDrawing";

const web = Platform.OS === "web";
/** The text size the mocks read at, before the phone's own text size. */
const TEXT_SIZE = 25;
/** The column's side margins, and its widest on a wide screen. */
const MARGIN = 28;
const MAX_COLUMN = 600;
/** The clear middle of the page, as fractions of its height: the lit ayah sits in it. */
const CLEAR_TOP = 0.09;
const CLEAR_BOTTOM = 0.87;
/** The return fades instead of gliding past more than this many page heights. */
const FAR = 1.5;
/** Two critically damped springs in series, so a glide eases in and out (the mocks'). */
const SPRING = 4.6;

/** The keys a browser scrolls a page with. */
const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"]);

/** The ayat while the web loads a surah's text. */
const NO_BLOCKS: Block[] = [];

const DIM = 0.3;
const BROWSING = 0.55;

/** The ayat's text size: the mocks' 25 px, a little larger in a wide column, scaled by the phone's text size setting. */
function useTextSize(column: number): number {
  const { fontScale } = useWindowDimensions();
  return Math.round(TEXT_SIZE * (column >= MAX_COLUMN ? 1.12 : 1) * fontScale);
}

/** The column the ayat are set in, for a page `width` wide. */
const columnWidth = (width: number) => Math.min(MAX_COLUMN, width - 2 * MARGIN);

/**
 * Sets the playing surah ahead, so its ayat open at once: on the phones it
 * takes the place the ayat will, to set them at their width; the web, which
 * loads Skia's 3 MB only to show the ayat, loads the surah's text.
 */
export function SetAhead({ surah }: { surah: number }) {
  const [width, setWidth] = useState(0);
  const column = columnWidth(width);
  const fontSize = useTextSize(column);
  const { palette } = useTheme();
  useDrawing(surah, useBlocks(surah), web ? 0 : column, fontSize, palette.ink);
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setWidth(e.nativeEvent.layout.width)} />;
}

/** Where the recitation is, between the player's few updates a second: the ayat page scrolls by it. */
function useClock(position: Position, playing: boolean): () => number {
  const at = useRef({ ms: position.ms, time: performance.now(), playing });
  useEffect(() => {
    at.current = { ms: position.ms, time: performance.now(), playing };
  }, [position.ms, playing]);
  return useCallback(() => {
    const { ms, time, playing } = at.current;
    return playing ? ms + Math.min(1000, performance.now() - time) : ms;
  }, []);
}

export function Ayat({
  surah,
  ayah,
  playing,
  timing,
  position,
  onPlayAyah,
  lang,
  active,
  opened,
}: {
  surah: number;
  /** The player's ayah: 0 for the basmala, null before it. */
  ayah: number | null;
  playing: boolean;
  timing: (Timing & { duration: number }) | undefined;
  /** Where the player last said it is. */
  position: Position;
  onPlayAyah(ayah: number): void;
  lang: Lang;
  /** False while the page is closing, or another page covers it. */
  active: boolean;
  /** Opened over the dial: a screen reader's focus goes to the ayah being recited once it is in place. */
  opened: boolean;
}) {
  const { palette } = useTheme();
  const reduce = useReduceMotion();
  // VoiceOver and TalkBack scroll the page to the ayah they read: following the recitation would take it away.
  const reader = useScreenReader();
  const clock = useClock(position, playing);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const column = columnWidth(box.width);
  const fontSize = useTextSize(column);
  const loaded = useBlocks(surah);
  const blocks = loaded ?? NO_BLOCKS;
  const recited = useMemo(() => timing && passes(timing), [timing]);
  const lit = Math.max(
    0,
    blocks.findIndex((b) => b.ayah === litBlock(surah, ayah, timing)),
  );

  const drawn = useDrawing(surah, loaded, box.width > 0 ? column : 0, fontSize, palette.ink);
  /** The drawing on the page, which a drawing of a new size replaces only once the old has faded out. */
  const [shown, setShown] = useState<Drawn | null>(drawn);
  const drawing = shown?.surah === surah ? shown.drawing : null;
  // The drawing on the page keeps the gaps of its own text size: while a new size is set, the old lines
  // stay where they were instead of the gaps above the lit ayah adding up to push it off the page.
  const gap = (drawing ? shown!.fontSize : fontSize) * 0.8;
  /** Room above the first block and below the last, so either can come to the middle. */
  const pad = box.height * 0.45;

  const scroll = useRef<ScrollViewInstance>(null);
  const laid = useRef<{ top: number; height: number }[]>([]);
  const tops = useMemo(() => {
    if (!drawing) return null;
    const tops = [pad];
    for (let i = 1; i < blocks.length; i++) tops.push(tops[i - 1]! + drawing.height(i - 1) + gap);
    return tops;
  }, [drawing, pad, gap, blocks.length]);
  // One callback for every block, so a block that didn't change isn't drawn again.
  const placed = useCallback((i: number, top: number, height: number) => (laid.current[i] = { top, height }), []);
  const geometry = useCallback(
    (i: number): { top: number; height: number } | undefined =>
      tops && drawing ? { top: tops[i]!, height: drawing.height(i) } : laid.current[i],
    [tops, drawing],
  );

  // The motion's state lives in refs: the frame loop reads it sixty times a second.
  const m = useRef({
    y: 0,
    v: 0,
    g: 0,
    gv: 0,
    follow: true,
    dragging: false,
    lastUser: 0,
    offset: 0,
    fading: false,
    placed: false,
    /** The lines the page is set in: a drawing's surah and size, or null for the web's plain text. */
    shape: null as string | null,
    /** The focus is to go to the lit ayah once it is placed. */
    focusing: false,
    /** The page itself moved the focus, which isn't the keyboard taking the page over. */
    ownFocus: false,
  }).current;
  const litPress = useRef<ViewInstance>(null);
  const focusLit = useCallback(() => {
    m.focusing = false;
    m.ownFocus = true;
    focusOn(litPress.current);
    m.ownFocus = false;
  }, [m]);
  useEffect(() => {
    if (!opened) return;
    if (m.placed) focusLit();
    else m.focusing = true;
  }, [opened, m, focusLit]);
  const [browsing, setBrowsing] = useState(false);
  const [range, setRange] = useState<[number, number]>([lit - 3, lit + 6]);
  const fade = useRef(new Animated.Value(0)).current;
  const litRef = useRef(lit);
  litRef.current = lit;

  const setScroll = useCallback(
    (y: number) => {
      m.offset = y;
      scroll.current?.scrollTo({ y, animated: false });
    },
    [m],
  );

  /** Which blocks to draw: those within a page of the screen. */
  const reach = useCallback(
    (offset: number) => {
      if (!drawing) return;
      let from = -1;
      let to = blocks.length - 1;
      for (let i = 0; i < blocks.length; i++) {
        const g = geometry(i)!;
        if (from < 0 && g.top + g.height >= offset - box.height) from = i;
        if (g.top > offset + 2 * box.height) {
          to = i - 1;
          break;
        }
      }
      setRange((old) => (old[0] === from && old[1] === to ? old : [from, to]));
    },
    [drawing, blocks.length, geometry, box.height],
  );

  /** Where the page's top should be for the recitation at `ms`. */
  const goal = useCallback(
    (ms: number) => {
      const i = litRef.current;
      const g = geometry(i);
      if (!g) return null;
      const h = box.height;
      const clear = (CLEAR_BOTTOM - CLEAR_TOP) * h;
      if (g.height <= clear) return g.top + g.height / 2 - (h * (CLEAR_TOP + CLEAR_BOTTOM)) / 2;
      // Taller than the clear middle: its first line at the top as it starts, its last at the bottom as it ends.
      const span = timing && recited ? spanOf(blocks[i]!.ayah, recited, ms, timing.duration) : null;
      const p = span ? Math.min(1, Math.max(0, (ms - span[0]) / (span[1] - span[0]))) : 0;
      return g.top - h * CLEAR_TOP + p * (g.height - clear);
    },
    [geometry, box.height, blocks, recited, timing],
  );

  // A new surah: place its lit ayah at once, then show the column. Where the old surah's blocks lay
  // says nothing of the new one's, whose text the web may still be loading.
  useEffect(() => {
    m.placed = false;
    laid.current = [];
    fade.setValue(0);
  }, [surah, fade, m]);
  // A drawing of a new size waits for the old to fade out. Any other takes the page's place at once: the
  // drawing of the web's plain text, set in the same font, or the same lines in another ink.
  useEffect(() => {
    if (drawn === shown) return;
    const onPage = shown?.surah === drawn?.surah ? shown : null;
    if (!drawn || !onPage || !m.placed || onPage.size === drawn.size) return setShown(drawn);
    let live = true;
    // Swapped even if the far return's fade cut this one short, as that one ends shown.
    Animated.timing(fade, { toValue: 0, duration: reduce ? 0 : 150, useNativeDriver: !web }).start(() => live && setShown(drawn));
    return () => {
      live = false;
    };
  }, [drawn, shown, fade, m, reduce]);
  // New lines on the page. In place of the web's plain text, the page keeps what it showed in the frame they
  // come in: the lit ayah while it follows the recitation, else the ayah in the middle of the screen. Otherwise
  // the lit ayah is placed among them, which fades them in; not before they are there, so the old lines are
  // never placed again.
  const drawnShape = drawing ? `${surah}|${shown!.size}` : null;
  useLayoutEffect(() => {
    const was = m.shape;
    m.shape = drawnShape;
    if (!drawnShape || drawnShape === was) return;
    const y = web && m.placed && was === null ? (m.follow ? goal(clock()) : kept()) : null;
    if (y === null) return void (m.placed = false);
    m.y = m.g = y;
    m.v = m.gv = 0;
    setScroll(y);
    reach(y);

    /** Where the page's top goes for the ayah in the middle of the screen to stay there. */
    function kept(): number | null {
      const middle = m.offset + box.height / 2;
      const at = laid.current.findIndex((g) => g && middle < g.top + g.height + gap);
      const i = at < 0 ? blocks.length - 1 : at;
      const [before, after] = [laid.current[i], geometry(i)];
      if (!before || !after) return null;
      return after.top + Math.min(1, Math.max(0, (middle - before.top) / before.height)) * after.height - box.height / 2;
    }
  }, [drawnShape, m, goal, clock, setScroll, reach, box.height, gap, blocks.length, geometry]);

  useEffect(() => {
    if (!active || box.height === 0) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = goal(clock());
      if (target !== null && (web || drawing)) {
        if (!m.placed) {
          m.placed = true;
          m.y = m.g = target;
          m.v = m.gv = 0;
          setScroll(target);
          reach(target);
          Animated.timing(fade, { toValue: 1, duration: reduce ? 0 : FADE_MS, easing: ease, useNativeDriver: !web }).start();
          if (m.focusing) focusLit();
        }
        if (!m.follow && !m.dragging && now - m.lastUser > RETURN_MS) {
          m.follow = true;
          m.y = m.g = m.offset;
          m.v = m.gv = 0;
          setBrowsing(false);
        }
        if (m.follow && !m.fading && !reader) {
          if (reduce) {
            m.y = target;
          } else if (Math.abs(target - m.y) > FAR * box.height) {
            // Far away: fade across rather than scroll past dozens of ayat.
            m.fading = true;
            Animated.timing(fade, { toValue: 0, duration: 180, useNativeDriver: !web }).start(() => {
              const there = goal(clock()) ?? target;
              m.y = m.g = there;
              m.v = m.gv = 0;
              setScroll(there);
              reach(there);
              Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: !web }).start(() => (m.fading = false));
            });
          } else {
            m.gv += (-2 * SPRING * m.gv - SPRING * SPRING * (m.g - target)) * dt;
            m.g += m.gv * dt;
            m.v += (-2 * SPRING * m.v - SPRING * SPRING * (m.y - m.g)) * dt;
            m.y += m.v * dt;
          }
          if (!m.fading && Math.abs(m.y - m.offset) > 0.3) {
            setScroll(m.y);
            reach(m.y);
          }
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [active, box.height, goal, clock, drawing, reduce, reader, setScroll, reach, fade, m, focusLit]);

  // The screen stays on while the ayat are open and recited.
  useEffect(() => {
    if (web) return;
    if (active && playing) void activateKeepAwakeAsync("ayat");
    else void deactivateKeepAwake("ayat");
    return () => void deactivateKeepAwake("ayat");
  }, [active, playing]);

  const touched = useCallback(() => {
    m.follow = false;
    m.lastUser = performance.now();
    setBrowsing(true);
  }, [m]);

  // The keyboard takes the page over as a finger does: its focus on an ayah scrolls the page to it, as
  // do its arrow and page keys. A click focuses an ayah too, to play it, and doesn't.
  const focused = useCallback(() => {
    if (!m.ownFocus && (!web || document.querySelector(":focus-visible"))) touched();
  }, [touched, m]);
  const root = useRef<ViewInstance>(null);
  useEffect(() => {
    if (!web || !active) return;
    // Before the page sees them: React Native Web's pressables keep their keys from bubbling.
    const key = (e: KeyboardEvent) => {
      const column = root.current as unknown as HTMLElement | null;
      if (SCROLL_KEYS.has(e.key) && column?.contains(document.activeElement)) touched();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [active, touched]);

  // While it follows, the page scrolls itself; a finger, a wheel or the keyboard takes it over first
  // (grab, touched). A phone reports its own scrolling a frame or two late, so the offsets can't tell
  // the two apart. Whoever scrolls, what comes into view is drawn.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    reach(y);
    if (m.follow) return;
    m.offset = y;
    m.lastUser = performance.now();
  };
  const grab = () => {
    m.dragging = true;
    touched();
  };
  const letGo = () => {
    m.dragging = false;
    m.lastUser = performance.now();
  };

  const tap = useCallback(
    (i: number) => {
      const block = blocks[i]!;
      onPlayAyah(Math.max(1, block.ayah));
      m.follow = true;
      m.y = m.g = m.offset;
      m.v = m.gv = 0;
      setBrowsing(false);
    },
    [blocks, onPlayAyah, m],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((old) => (old.width === width && old.height === height ? old : { width, height }));
  };

  return (
    <View ref={root} style={styles.area} onLayout={onLayout}>
      {/* The column fades outside the clear middle, as in the mocks. */}
      <Faded fade={[CLEAR_TOP * box.height, (1 - CLEAR_BOTTOM) * box.height]} style={styles.area}>
        <Animated.View style={[styles.area, { opacity: fade }]}>
          {box.width > 0 && (web || drawing) && (
            <ScrollView
              ref={scroll}
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              onScrollBeginDrag={grab}
              onScrollEndDrag={letGo}
              onMomentumScrollEnd={letGo}
              onTouchStart={web ? grab : undefined}
              onTouchEnd={web ? letGo : undefined}
              {...(web ? { onWheel: touched } : {})}
              contentContainerStyle={{ paddingTop: pad, paddingBottom: pad, alignItems: "center" }}
              style={web ? ({ scrollbarWidth: "none" } as object) : undefined}
            >
              {blocks.map((block, i) => (
                <Block
                  key={`${surah}:${i}`}
                  i={i}
                  text={block.text}
                  widths={block.widths}
                  label={block.ayah === 0 ? block.spoken : t(lang, "ayahLabel", { n: block.ayah, text: block.spoken })}
                  state={i === lit ? "lit" : browsing ? "browsing" : "dim"}
                  width={column}
                  gap={gap}
                  fontSize={fontSize}
                  ink={palette.ink}
                  drawing={drawing}
                  visible={i >= range[0] && i <= range[1]}
                  pressRef={i === lit ? litPress : undefined}
                  onPress={tap}
                  onFocus={focused}
                  onLayout={drawing ? undefined : placed}
                />
              ))}
            </ScrollView>
          )}
        </Animated.View>
      </Faded>
    </View>
  );
}

/** When block `ayah` (0: the basmala) is recited around `ms`, among a recording's passes: the pass of it that started
 *  last by then, or its first, until the next pass starts or the file ends. Null if the reciter doesn't say it. */
function spanOf(ayah: number, recited: Pass[], ms: number, duration: number): [number, number] | null {
  const last = recited.findLastIndex((p) => p.ayah === ayah && p.start <= ms);
  const i = last >= 0 ? last : recited.findIndex((p) => p.ayah === ayah);
  return i < 0 ? null : [recited[i]!.start, recited[i + 1]?.start ?? duration];
}

const Block = memo(function Block({
  i,
  text,
  widths,
  label,
  state,
  width,
  gap,
  fontSize,
  ink,
  drawing,
  visible,
  pressRef,
  onPress,
  onFocus,
  onLayout,
}: {
  i: number;
  text: string;
  widths: Widths;
  label: string;
  state: "lit" | "dim" | "browsing";
  width: number;
  gap: number;
  fontSize: number;
  ink: string;
  drawing: Drawing | null;
  visible: boolean;
  pressRef?: Ref<ViewInstance>;
  onPress(i: number): void;
  /** A keyboard reaching the ayah, which scrolls the page to it. */
  onFocus(): void;
  /** Where the block was laid out, while the plain text stands in for Skia. */
  onLayout?: (i: number, top: number, height: number) => void;
}) {
  const opacity = useRef(new Animated.Value(state === "lit" ? 1 : DIM)).current;
  const reduce = useReduceMotion();
  const target = state === "lit" ? 1 : state === "browsing" ? BROWSING : DIM;
  // Only blocks near the screen fade; the rest change at once, unseen.
  const near = useRef(visible);
  near.current = visible;
  useEffect(() => {
    if (reduce || !near.current) return opacity.setValue(target);
    const animation = Animated.timing(opacity, {
      toValue: target,
      duration: state === "browsing" ? 300 : 900,
      easing: ease,
      useNativeDriver: !web,
    });
    animation.start();
    return () => animation.stop();
  }, [target, state, reduce, opacity]);

  const press = () => {
    // Tapping the lit ayah plays it again: it dips and comes back, so the tap shows.
    if (state === "lit" && !reduce)
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 210, useNativeDriver: !web }),
        Animated.timing(opacity, { toValue: 1, duration: 390, useNativeDriver: !web }),
      ]).start();
    onPress(i);
  };

  let content: ReactNode;
  if (drawing) content = visible ? drawing.draw(i) : <View style={{ height: drawing.height(i) }} />;
  else content = <Plain text={text} widths={widths} width={width} fontSize={fontSize} ink={ink} />;
  return (
    <Animated.View
      style={{ opacity, marginBottom: gap, width }}
      onLayout={onLayout && ((e) => onLayout(i, e.nativeEvent.layout.y, e.nativeEvent.layout.height))}
    >
      <Pressable
        ref={pressRef}
        onPress={press}
        onFocus={onFocus}
        accessibilityRole="button"
        accessibilityLabel={label}
        // Not on Android, which says "unselected" over the recitation as the lit ayah moves on from the one in focus.
        {...(Platform.OS === "android" ? {} : chosen(state === "lit"))}
      >
        {/* A touch is the button's, not its text's: a browser sends a touch's end to the element it began on, and the
            drawing replacing the plain text, or a block coming near the screen, would take that away mid-tap. */}
        <View pointerEvents="none">{content}</View>
      </Pressable>
    </Animated.View>
  );
});

/**
 * The web's plain text while Skia loads, set as the drawing will be: its lines,
 * PITCH apart in a block as tall, each across the column but an ayah's last,
 * which is centred. When the drawing takes its place, only the spacing within
 * its lines changes, from wider spaces to the drawing's stretched letters.
 */
function Plain({ text, widths, width, fontSize, ink }: { text: string; widths: Widths; width: number; fontSize: number; ink: string }) {
  const lines = useMemo(() => {
    const { words, breaks } = lineBreaks({ text, widths }, width, fontSize);
    return breaks.map(([start, end]) => words.text.slice(start, end).join(" "));
  }, [text, widths, width, fontSize]);
  // Centred, the lines sit as the drawing's do: each PITCH tall, in the middle of New Madina's own line.
  return (
    <View style={{ height: blockHeight(lines.length, fontSize), justifyContent: "center" }}>
      {lines.map((line, n) => (
        <Text
          key={n}
          style={[styles.plain, { width, fontSize, lineHeight: PITCH * fontSize, color: ink }, n < lines.length - 1 && styles.across]}
        >
          {line}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  area: { flex: 1, overflow: "hidden" },
  // Each letter at its own width, as Skia sets it: a browser that hints the font (Chrome on Linux) rounds each to whole
  // pixels, which widens a line past the column. A line that still comes out wider runs past rather than breaking again.
  plain: {
    fontFamily: MADINA,
    textAlign: "center",
    writingDirection: "rtl",
    ...({ textRendering: "geometricPrecision", whiteSpace: "nowrap" } as object),
  },
  across: { textAlign: "justify", ...({ textAlignLast: "justify" } as object) },
});
