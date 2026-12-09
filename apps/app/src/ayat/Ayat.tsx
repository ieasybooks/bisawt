// The ayat page's middle: the surah's ayat, with the one being recited lit and
// held still in the clear middle of the page. Only an ayah taller than that
// scrolls, slowly, while it is recited. Scroll anywhere: four seconds after you
// stop, it goes back to the ayah being recited, gliding when it is near and
// fading across when it is far. Tap an ayah to play from its first word.
import type { Timing } from "@bisawt/catalog";
import { BASMALA } from "@bisawt/quran";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  Dimensions,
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
} from "react-native";
import { t, type Lang } from "../i18n";
import { alpha, colourAt, useTheme } from "../theme";
import { MADINA } from "../ui/fonts";
import { ease, useReduceMotion } from "../ui/motion";
import { LinearGradient } from "expo-linear-gradient";
import { blocksOf } from "./layout";
import { SkiaLayer } from "./skiaLoader";
import type { Drawing } from "./SkiaLayer";

const web = Platform.OS === "web";
/** The text size the mocks read at, before the phone's own text size. */
const TEXT_SIZE = 25;
/** The column's side margins, and its widest on a wide screen. */
const MARGIN = 28;
const MAX_COLUMN = 600;
/** The clear middle of the page, as fractions of its height: the lit ayah sits in it. */
const CLEAR_TOP = 0.09;
const CLEAR_BOTTOM = 0.87;
const RETURN_MS = 4000;
/** The return fades instead of gliding past more than this many page heights. */
const FAR = 1.5;
/** Two critically damped springs in series, so a glide eases in and out (the mocks'). */
const SPRING = 4.6;

const DIM = 0.3;
const BROWSING = 0.55;

/** The ayat's text size: the mocks' 25 px, a little larger in a wide column, scaled by the phone's text size setting. */
export function useTextSize(column: number): number {
  const { fontScale } = useWindowDimensions();
  return Math.round(TEXT_SIZE * (column >= MAX_COLUMN ? 1.12 : 1) * (web ? 1 : fontScale));
}

/** The column the ayat are set in, for a page `width` wide. */
export const columnWidth = (width: number) => Math.min(MAX_COLUMN, width - 2 * MARGIN);

/** Sets the playing surah ahead, on the phones, so its ayat open at once. Skia isn't loaded on the web's listen page. */
export function SetAhead({ surah, width }: { surah: number; width: number }) {
  const fontSize = useTextSize(columnWidth(width));
  const { palette } = useTheme();
  const ignore = useCallback(() => {}, []);
  if (web) return null;
  return <SkiaLayer surah={surah} width={columnWidth(width)} fontSize={fontSize} ink={palette.ink} onReady={ignore} />;
}

export function Ayat({
  surah,
  ayah,
  playing,
  timing,
  clock,
  onPlayAyah,
  lang,
  active,
}: {
  surah: number;
  /** The player's ayah: 0 for the basmala, null before it. */
  ayah: number | null;
  playing: boolean;
  timing: (Timing & { duration: number }) | undefined;
  /** Where the recitation is now, in ms. */
  clock(): number;
  onPlayAyah(ayah: number): void;
  lang: Lang;
  /** False while the page is closing. */
  active: boolean;
}) {
  const { palette } = useTheme();
  const reduce = useReduceMotion();
  const [box, setBox] = useState({ width: 0, height: 0 });
  const column = columnWidth(box.width);
  const fontSize = useTextSize(column);
  const blocks = useMemo(() => blocksOf(surah), [surah]);
  const lit = Math.max(
    0,
    blocks.findIndex((b) => b.ayah === (ayah ?? blocks[0]!.ayah)),
  );

  // The Skia drawing for this surah and size; until it's ready the web shows plain text and the phones wait.
  // A new colour (another theme) swaps in a new drawing of the same shape, in place.
  const shape = `${surah}|${column}|${fontSize}`;
  const [drawn, setDrawn] = useState<{ shape: string; drawing: Drawing } | null>(null);
  const onReady = useCallback((drawing: Drawing) => setDrawn({ shape, drawing }), [shape]);
  const drawing = drawn?.shape === shape ? drawn.drawing : null;
  const gap = fontSize * 0.8;

  const scroll = useRef<ScrollViewInstance>(null);
  const laid = useRef<{ top: number; height: number }[]>([]);
  const tops = useMemo(() => {
    if (!drawing) return null;
    const tops = [box.height * 0.45];
    for (let i = 1; i < blocks.length; i++) tops.push(tops[i - 1]! + drawing.height(i - 1) + gap);
    return tops;
  }, [drawing, box.height, gap, blocks.length]);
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
  }).current;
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
      const span = spanOf(blocks[i]!.ayah, timing);
      const p = span ? Math.min(1, Math.max(0, (ms - span[0]) / (span[1] - span[0]))) : 0;
      return g.top - h * CLEAR_TOP + p * (g.height - clear);
    },
    [geometry, box.height, blocks, timing],
  );

  // A new surah: place its lit ayah at once, then show the column.
  useEffect(() => {
    m.placed = false;
    fade.setValue(0);
  }, [surah, fade, m]);
  // Skia's lines replace the plain text, or a new size sets them again: fade across, placing the lit ayah again.
  const drawnShape = drawing ? shape : null;
  useEffect(() => {
    if (!drawnShape || !m.placed) return;
    Animated.timing(fade, { toValue: 0, duration: reduce ? 0 : 150, useNativeDriver: !web }).start(() => (m.placed = false));
  }, [drawnShape, fade, m, reduce]);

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
          Animated.timing(fade, { toValue: 1, duration: reduce ? 0 : 350, easing: ease, useNativeDriver: !web }).start();
        }
        if (!m.follow && !m.dragging && now - m.lastUser > RETURN_MS) {
          m.follow = true;
          m.y = m.g = m.offset;
          m.v = m.gv = 0;
          setBrowsing(false);
        }
        if (m.follow && !m.fading) {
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
  }, [active, box.height, goal, clock, drawing, reduce, setScroll, reach, fade, m]);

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

  // While it follows, the page scrolls itself; a finger or a wheel takes it over first (grab, touched).
  // A phone reports its own scrolling a frame or two late, so the offsets can't tell the two apart.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (m.follow) return;
    const y = e.nativeEvent.contentOffset.y;
    m.offset = y;
    m.lastUser = performance.now();
    reach(y);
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

  const area = useRef<{ measureInWindow(found: (x: number, y: number, width: number, height: number) => void): void }>(null);
  const [place, setPlace] = useState<{ top: number; bottom: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox((old) => (old.width === width && old.height === height ? old : { width, height }));
    if (!web)
      area.current?.measureInWindow((_, y, __, h) => {
        const screen = Dimensions.get("window").height;
        setPlace({ top: y / screen, bottom: (y + h) / screen });
      });
  };

  const pad = box.height * 0.45;
  return (
    <View ref={area as never} style={styles.area} onLayout={onLayout}>
      {box.width > 0 && (
        <Suspense fallback={null}>
          <SkiaLayer surah={surah} width={column} fontSize={fontSize} ink={palette.ink} onReady={onReady} />
        </Suspense>
      )}
      <Animated.View style={[styles.area, { opacity: fade }, web && EDGES]}>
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
                label={block.ayah === 0 ? BASMALA : t(lang, "ayahLabel", { n: block.ayah, text: block.text.replace(/ ۝.*$/, "") })}
                state={i === lit ? "lit" : browsing ? "browsing" : "dim"}
                width={column}
                gap={gap}
                fontSize={fontSize}
                ink={palette.ink}
                drawing={drawing}
                visible={i >= range[0] && i <= range[1]}
                onPress={tap}
                onLayout={drawing ? undefined : (top, height) => (laid.current[i] = { top, height })}
              />
            ))}
          </ScrollView>
        )}
      </Animated.View>
      {place && <Edges place={place} height={box.height} />}
    </View>
  );
}

/**
 * The phones' version of the web's mask (EDGES): the page's own colours fade
 * the column out at its top and bottom, so a line isn't cut off above the ring.
 */
function Edges({ place, height }: { place: { top: number; bottom: number }; height: number }) {
  const { palette } = useTheme();
  const at = (f: number) => colourAt(palette, place.top + f * (place.bottom - place.top));
  const band = (from: number, to: number) => [from, to].map((f) => at(f)) as [string, string];
  const [top0, top1] = band(0, CLEAR_TOP);
  const [bottom0, bottom1] = band(CLEAR_BOTTOM, 1);
  return (
    <>
      <LinearGradient pointerEvents="none" colors={[top0, alpha(top1, 0)]} style={[styles.edge, { top: 0, height: height * CLEAR_TOP }]} />
      <LinearGradient
        pointerEvents="none"
        colors={[alpha(bottom0, 0), bottom1]}
        style={[styles.edge, { bottom: 0, height: height * (1 - CLEAR_BOTTOM) }]}
      />
    </>
  );
}

/** When block `ayah` (0: the basmala) is recited in `timing`, if known. */
function spanOf(ayah: number, timing: (Timing & { duration: number }) | undefined): [number, number] | null {
  if (!timing) return null;
  if (ayah === 0) return timing.basmala === null ? null : [timing.basmala, timing.ayat[0]!];
  return [timing.ayat[ayah - 1]!, timing.ayat[ayah] ?? timing.duration];
}

const Block = memo(function Block({
  i,
  text,
  label,
  state,
  width,
  gap,
  fontSize,
  ink,
  drawing,
  visible,
  onPress,
  onLayout,
}: {
  i: number;
  text: string;
  label: string;
  state: "lit" | "dim" | "browsing";
  width: number;
  gap: number;
  fontSize: number;
  ink: string;
  drawing: Drawing | null;
  visible: boolean;
  onPress(i: number): void;
  onLayout?: (top: number, height: number) => void;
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
      duration: state === "browsing" || target === BROWSING ? 300 : 900,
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
  else
    content = (
      <Text style={[styles.plain, { width, fontSize, lineHeight: fontSize * 1.95, color: ink }]}>
        {/* The end mark stays with the ayah's last word. */}
        {text.replace(/ (?=۝)/, " ")}
      </Text>
    );
  return (
    <Animated.View
      style={{ opacity, marginBottom: gap, width }}
      onLayout={onLayout && ((e) => onLayout(e.nativeEvent.layout.y, e.nativeEvent.layout.height))}
    >
      <Pressable onPress={press} accessibilityRole="button" accessibilityLabel={label}>
        {content}
      </Pressable>
    </Animated.View>
  );
});

/** On the web the page's edges fade, as in the mocks. */
const EDGES = {
  maskImage: `linear-gradient(to bottom, transparent, #000 ${CLEAR_TOP * 100}%, #000 ${CLEAR_BOTTOM * 100}%, transparent)`,
  WebkitMaskImage: `linear-gradient(to bottom, transparent, #000 ${CLEAR_TOP * 100}%, #000 ${CLEAR_BOTTOM * 100}%, transparent)`,
} as object;

const styles = StyleSheet.create({
  area: { flex: 1 },
  edge: { position: "absolute", left: 0, right: 0 },
  plain: { fontFamily: MADINA, textAlign: "center", writingDirection: "rtl" },
});
