// The surah dial: a vertical tuner whose middle row is the surah in hand. Rows
// grow and brighten as they near the middle, like a lens; the playing surah
// stays bright wherever it is, and underlined when it isn't in the middle.
// Screen readers and the keyboard turn it as one control, a surah at a time.
import { SURAHS } from "@bisawt/catalog";
import * as Haptics from "expo-haptics";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type Ref } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewInstance,
} from "react-native";
import { digits, t, type Lang } from "../i18n";
import { useTheme } from "../theme";
import { announce, spoken } from "../ui/a11y";
import { captionSize, madinaName, madinaText, uiFont } from "../ui/fonts";
import { glide, RETURN_MS, useReduceMotion } from "../ui/motion";

const web = Platform.OS === "web";
/** A row's height, and how far one surah is from the next. English rows carry two names. */
const rowHeight = (lang: Lang) => (lang === "ar" ? 54 : 64);
/** How far either side of a row the lens reaches, in rows. */
const REACH = 7;

/** A row's size at `d` rows from the middle, as the mocks' 40 px name at the middle over a 24 px one. */
const scaleAt = (d: number) => (d <= 1 ? 40 - 16.2 * d : Math.max(12, 26 - 2.2 * d)) / 24;
/** Where scaleAt reaches its smallest. */
const SMALLEST_AT = (26 - 12) / 2.2;
/** How near the middle a playing surah's row shows no mark under it. */
const MARKED_PAST = 0.5;
const opacityAt = (d: number, playing: boolean) => (playing ? Math.max(0.92, 1 - 0.21 * d) : Math.max(0.07, 1 - 0.21 * d));
/** On the web, rows snap to the middle with CSS (snapToInterval is the phones'). */
const SNAP = { scrollSnapAlign: "center" } as object;
/** The lens's points, in rows either side of the middle: each row, and either side of where scaleAt and the mark turn. */
const SIDE = [MARKED_PAST, MARKED_PAST + 0.01, 1, 2, 3, 4, 5, 6, SMALLEST_AT, REACH];
const DISTANCES = [...SIDE.map((d) => -d).reverse(), 0, ...SIDE];
/** A screen reader's swipes turn the dial; on Android it has to be told they can. iOS asks for no list. */
const ACTIONS = Platform.OS === "android" ? [{ name: "increment" }, { name: "decrement" }, { name: "activate" }] : [];
/** The keyboard turns it as it looks: down the list to the surahs after. */
const KEYS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, PageDown: 10, PageUp: -10, Home: -SURAHS.length, End: SURAHS.length };

export function Dial({
  ref,
  surah,
  playing,
  lang,
  onPlay,
  onOpen,
  playable,
  active,
}: {
  ref?: Ref<ViewInstance>;
  /** The playing surah. */
  surah: number;
  /** Whether it is playing or paused. */
  playing: boolean;
  lang: Lang;
  onPlay(surah: number): void;
  onOpen(): void;
  /** Whether a surah can play now; those that can't dim in place. */
  playable: (surah: number) => boolean;
  /** False while the ayat page covers the dial. */
  active: boolean;
}) {
  const row = rowHeight(lang);
  const reduceMotion = useReduceMotion();
  const scroll = useRef<{ scrollTo(o: { y: number; animated: boolean }): void } | null>(null);
  const y = useRef(new Animated.Value((surah - 1) * row)).current;
  const offset = useRef((surah - 1) * row);
  /** The glide in progress, if any: scrolling then is the dial's own. */
  const frame = useRef(0);
  /** A finger on the dial. */
  const dragging = useRef(false);
  /** The dial still turning after a finger let go. */
  const coasting = useRef(false);
  const timers = useRef({ end: 0 as ReturnType<typeof setTimeout> | 0, back: 0 as ReturnType<typeof setTimeout> | 0 });
  const centre = useRef(surah);
  /** The surah in the middle, as screen readers are told it. */
  const [middle, setMiddle] = useState(surah);
  /** Where the dial is headed: the surah it rests on once still. A screen reader's swipe or a key steps on from it. */
  const aim = useRef(surah);
  /** The same, as the web's screen readers are told it: the middle would name every surah a glide passes. */
  const [aimed, setAimed] = useState(surah);
  const aimAt = useCallback((n: number) => {
    aim.current = n;
    if (web) setAimed(n);
  }, []);
  /** Turned by a screen reader or the keyboard: it stays where they left it rather than going back by itself. */
  const held = useRef(false);
  const [height, setHeight] = useState(0);
  const [placed, setPlaced] = useState(false);
  // The web snaps with CSS, which a glide has to turn off; the phones' snapToInterval only acts on a finger.
  const [snapping, setSnappingState] = useState(true);
  const setSnapping = useCallback((on: boolean) => web && setSnappingState(on), []);
  const surahNow = useRef(surah);
  surahNow.current = surah;

  const set = useCallback((to: number) => {
    offset.current = to;
    scroll.current?.scrollTo({ y: to, animated: false });
  }, []);

  const stop = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }, []);

  const glideTo = useCallback(
    (n: number) => {
      stop();
      clearTimeout(timers.current.back);
      aimAt(n);
      const from = offset.current;
      const distance = (n - 1) * row - from;
      if (Math.abs(distance) < 1) return;
      if (reduceMotion) return set((n - 1) * row);
      const ms = Math.min(1200, 480 + 90 * Math.sqrt(Math.abs(distance) / row));
      const start = performance.now();
      setSnapping(false);
      const step = (now: number) => {
        const k = Math.min(1, (now - start) / ms);
        set(from + distance * glide(k));
        if (k < 1) frame.current = requestAnimationFrame(step);
        else {
          frame.current = 0;
          setSnapping(true);
        }
      };
      frame.current = requestAnimationFrame(step);
    },
    [row, reduceMotion, set, stop, setSnapping],
  );

  // The playing surah changed (tapped, found, or the next one began): the dial follows it.
  useEffect(() => {
    if (placed && !dragging.current) glideTo(surah);
  }, [surah, placed, glideTo]);

  useEffect(
    () => () => {
      stop();
      clearTimeout(timers.current.end);
      clearTimeout(timers.current.back);
    },
    [stop],
  );

  const settle = useCallback(() => {
    clearTimeout(timers.current.end);
    timers.current.end = setTimeout(() => {
      if (dragging.current || held.current) return;
      const n = Math.round(offset.current / row) + 1;
      if (n !== surahNow.current) timers.current.back = setTimeout(() => glideTo(surahNow.current), RETURN_MS);
    }, 160);
  }, [row, glideTo]);

  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: !web,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const at = e.nativeEvent.contentOffset.y;
          offset.current = at;
          const n = Math.min(SURAHS.length, Math.max(1, Math.round(at / row) + 1));
          if (n !== centre.current) {
            centre.current = n;
            setMiddle(n);
            if (!web && (dragging.current || coasting.current)) void Haptics.selectionAsync();
          }
          // A glide's own scrolling. (A phone reports it a frame or two late, so it can't be told by its offset.)
          if (frame.current) return;
          aimAt(n);
          setSnapping(true);
          clearTimeout(timers.current.back);
          settle();
        },
      }),
    [y, row, setSnapping, settle],
  );

  const onLayout = (e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height);
  const pad = Math.max(0, (height - row) / 2);

  const press = useCallback(
    (n: number) => {
      clearTimeout(timers.current.back);
      if (n !== surahNow.current) return onPlay(n);
      if (Math.round(offset.current / row) + 1 === n) onOpen();
      else glideTo(n);
    },
    [onPlay, onOpen, glideTo, row],
  );

  const grab = () => {
    dragging.current = true;
    held.current = false;
    stop();
    clearTimeout(timers.current.back);
  };
  const letGo = () => {
    dragging.current = false;
    settle();
  };
  /** A mouse wheel takes the dial from a glide, as a finger does. */
  const wheel = () => {
    held.current = false;
    stop();
    setSnapping(true);
  };

  /** What a screen reader says of surah `n`: its name and number, and whether it is the one playing or can't play now. */
  const about = (n: number) =>
    spoken(
      lang,
      SURAHS[n - 1]![lang],
      t(lang, "surahNumber", { n }),
      n === surah && t(lang, playing ? "reciting" : "paused"),
      !playable(n) && t(lang, "needsNet"),
    );
  /**
   * Turns the dial `by` surahs from where it is headed. iOS says where it lands only if told: VoiceOver reads
   * the value before the turn reaches JavaScript. TalkBack and the web's screen readers read the new value.
   */
  const step = (by: number) => {
    const n = Math.min(SURAHS.length, Math.max(1, aim.current + by));
    held.current = true;
    glideTo(n);
    if (Platform.OS === "ios") announce(about(n), true);
  };
  const keys = {
    onKeyDown: (e: { key: string; preventDefault(): void }) => {
      if (e.key in KEYS) step(KEYS[e.key]!);
      else if (e.key === "Enter" || e.key === " ") press(aim.current);
      else return;
      e.preventDefault();
    },
    // Let go, it goes back to the playing surah as after a finger.
    onBlur: () => {
      held.current = false;
      settle();
    },
  } as object;

  return (
    // Under the ayat the dial is hidden from screen readers and the keyboard too.
    <View
      ref={ref}
      style={styles.dial}
      onLayout={onLayout}
      pointerEvents={active ? "auto" : "none"}
      aria-hidden={!active}
      accessible={active}
      accessibilityRole="adjustable"
      accessibilityLabel={t(lang, "surahs")}
      accessibilityHint={t(lang, middle === surah ? "opensAyat" : "playsSurah")}
      accessibilityActions={ACTIONS}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === "increment") step(1);
        else if (e.nativeEvent.actionName === "decrement") step(-1);
        else if (e.nativeEvent.actionName === "activate") press(aim.current);
      }}
      onAccessibilityTap={() => press(aim.current)}
      {...(web
        ? {
            tabIndex: active ? 0 : -1,
            "aria-valuemin": 1,
            "aria-valuemax": SURAHS.length,
            "aria-valuenow": aimed,
            "aria-valuetext": about(aimed),
            "aria-orientation": "vertical",
            ...keys,
          }
        : { accessibilityValue: { text: about(middle) } })}
    >
      {height > 0 && (
        <Animated.ScrollView
          ref={scroll as never}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          // A flick coasts as far as it would on any list, as iOS's own pickers do, then lands on a surah.
          snapToInterval={row}
          decelerationRate="normal"
          onScrollBeginDrag={grab}
          onScrollEndDrag={letGo}
          onMomentumScrollBegin={() => (coasting.current = true)}
          onMomentumScrollEnd={() => {
            coasting.current = false;
            settle();
          }}
          onTouchStart={web ? grab : undefined}
          onTouchEnd={web ? letGo : undefined}
          {...(web ? { onWheel: wheel } : {})}
          onContentSizeChange={() => {
            if (placed) return;
            set((surah - 1) * row);
            setPlaced(true);
          }}
          contentContainerStyle={{ paddingTop: pad, paddingBottom: pad }}
          style={web ? ({ scrollSnapType: snapping ? "y mandatory" : "none", scrollbarWidth: "none" } as object) : undefined}
          // Its rows are for fingers and the mouse; the dial itself is the one control. (A scroll view takes
          // aria-hidden on the web only.)
          aria-hidden
          importantForAccessibility="no-hide-descendants"
          tabIndex={-1}
        >
          {SURAHS.map((_, i) => (
            <Row key={i} n={i + 1} y={y} row={row} lang={lang} playing={i + 1 === surah} dim={!playable(i + 1)} onPress={press} />
          ))}
        </Animated.ScrollView>
      )}
    </View>
  );
}

const Row = memo(function Row({
  n,
  y,
  row,
  lang,
  playing,
  dim,
  onPress,
}: {
  n: number;
  y: Animated.Value;
  row: number;
  lang: Lang;
  playing: boolean;
  dim: boolean;
  onPress(n: number): void;
}) {
  const { palette } = useTheme();
  const surah = SURAHS[n - 1]!;
  const lens = useMemo(() => {
    const at = (n - 1) * row;
    const inputRange = DISTANCES.map((d) => at + d * row);
    const by = (f: (d: number) => number) =>
      y.interpolate({ inputRange, outputRange: DISTANCES.map((d) => f(Math.abs(d))), extrapolate: "clamp" });
    return {
      scale: by(scaleAt),
      opacity: by((d) => opacityAt(Math.min(d, REACH), playing)),
      number: by((d) => Math.min(1, d) * 0.6),
      mark: by((d) => (playing && d > MARKED_PAST ? 1 : 0)),
    };
  }, [n, y, row, playing]);
  return (
    <View style={[{ height: row }, dim && styles.dim, web && SNAP]}>
      <Animated.View style={[styles.lit, { opacity: lens.opacity }]}>
        <Pressable onPress={() => onPress(n)} tabIndex={-1} style={styles.row}>
          <Animated.Text
            style={[styles.number, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink, opacity: lens.number }]}
            allowFontScaling={false}
          >
            {digits(n, lang)}
          </Animated.Text>
          <Animated.View style={[styles.names, { transform: [{ scale: lens.scale }] }]}>
            <View style={styles.name}>
              {lang === "ar" ? (
                <Text style={[styles.arabic, { color: palette.ink }]} allowFontScaling={false} numberOfLines={1}>
                  {madinaName(surah.ar)}
                </Text>
              ) : (
                <>
                  <Text style={[styles.english, { color: palette.ink }]} allowFontScaling={false} numberOfLines={1}>
                    {surah.en}
                  </Text>
                  <Text style={[styles.under, { color: palette.ink }]} allowFontScaling={false} numberOfLines={1}>
                    {madinaName(surah.ar)}
                  </Text>
                </>
              )}
              <Animated.View style={[styles.mark, { backgroundColor: palette.ink, opacity: lens.mark }]} />
            </View>
          </Animated.View>
          <View style={styles.side} />
        </Pressable>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  dial: { flex: 1, overflow: "hidden" },
  row: { flex: 1, flexDirection: "row", alignItems: "center" },
  number: { width: 56, textAlign: "center" },
  side: { width: 56 },
  lit: { flex: 1 },
  names: { flex: 1, alignItems: "center" },
  name: { alignItems: "center" },
  arabic: madinaText(24, 40),
  english: { fontFamily: uiFont("en"), fontSize: 17, lineHeight: 22 },
  under: { ...madinaText(13, 22), opacity: 0.75 },
  mark: { position: "absolute", left: 0, right: 0, bottom: 1, height: 1 },
  dim: { opacity: 0.3 },
});
