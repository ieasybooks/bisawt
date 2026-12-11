// The listen page, and the ayat page that swaps in for its middle: the top bar,
// the dial (or the ayat) and the ring, which never moves.
import { SURAHS } from "@bisawt/catalog";
import type { Event } from "@bisawt/player";
import type { Match } from "@bisawt/quran";
import { usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Platform, StyleSheet, View, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ayat, LoadAhead } from "../ayat/Ayat";
import { litBlock } from "../ayat/layout";
import { Downloads } from "../sheets/Downloads";
import { Menu } from "../sheets/Menu";
import { Reciters } from "../sheets/Reciters";
import { Search } from "../search/Search";
import { clock, t } from "../i18n";
import { useLang, web } from "../lang";
import { pageAt, titleOf, type WebPage } from "../pages";
import { goBack, isListenPath, isSurahPath, paths } from "../paths";
import { usePlayer, usePosition, useReciters } from "../player";
import { announce, focusOn, hidden } from "../ui/a11y";
import { FADE_MS, useFade } from "../ui/motion";
import { BAR_TOP, Page } from "../ui/Page";
import { useTitle } from "../ui/title";
import { useWindowWidth, WIDE } from "../ui/viewport";
import { useAddress } from "./address";
import { Dial } from "./Dial";
import { Header } from "./Header";
import { useNote, usePlayable } from "./recitation";
import { Ring } from "./Ring";
import { stoppedOffline } from "./stopped";
import { SwipeBack } from "./SwipeBack";
import { footPadding } from "./ringInks";

/** True while `on`, and until its fade has run after it turns off. */
function useLingering(on: boolean): boolean {
  const [shown, setShown] = useState(on);
  useEffect(() => {
    if (on) return setShown(true);
    const timer = setTimeout(() => setShown(false), FADE_MS + 50);
    return () => clearTimeout(timer);
  }, [on]);
  return on || shown;
}

export function Listen() {
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const width = useWindowWidth();
  const wide = width >= WIDE;
  const pathname = usePathname();
  // About and the policies open over this screen without unmounting it: under them it keeps the page it
  // showed, and its ayat rest.
  const covered = !isListenPath(pathname) && !isSurahPath(pathname);
  const [shownPath, setShownPath] = useState(pathname);
  if (!covered && shownPath !== pathname) setShownPath(pathname);
  const surahPage = isSurahPath(shownPath);
  // On a wide screen the ayat are always beside the dial.
  const reading = !wide && surahPage;
  const { state, send } = usePlayer();
  const position = usePosition();
  const reciters = useReciters();
  const reciter = reciters.find((r) => r.id === state.reciter);
  useAddress({ lang, path: covered ? null : pathname, state, reciters, send });
  const shown = useFade(reading);
  const ayatShown = useLingering(reading);
  /** Ayat a link opened the app on, which keep the focus where any page starts: only ayat opened from the dial take it. */
  const linked = useRef(reading);
  useEffect(() => {
    if (!reading) linked.current = false;
  }, [reading]);
  /** The dial, which a screen reader's focus goes back to once the ayat over it are gone. */
  const dialRef = useRef<ViewInstance>(null);
  const hadAyat = useRef(ayatShown);
  useEffect(() => {
    if (hadAyat.current && !ayatShown) focusOn(dialRef.current);
    hadAyat.current = ayatShown;
  }, [ayatShown]);
  /** How far a finger has carried the ayat back across, on the iPhone. */
  const swipe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reading) swipe.setValue(0);
  }, [reading, swipe]);
  const [sheet, setSheet] = useState<"menu" | "reciters" | "downloads" | "search" | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);
  /** The button that opened the sheet or search: a screen reader's focus goes back to it as they close. */
  const opener = useRef<ViewInstance | null>(null);
  const openFrom = (which: "menu" | "reciters" | "search") => (from: ViewInstance | null) => {
    opener.current = from;
    setSheet(which);
  };
  useEffect(() => {
    if (sheet || !opener.current) return;
    focusOn(opener.current);
    opener.current = null;
  }, [sheet]);

  const audio = reciter?.surahs[state.surah - 1];
  const duration = audio?.duration ?? position.duration;
  const ms = Math.min(position.ms, duration);
  // The line names the block the ayat page lights, so the two agree before the recitation reaches an ayah.
  const lit = litBlock(state.surah, state.ayah, audio);
  const line: [string, string] = [
    lit === 0 ? t(lang, "basmala") : t(lang, "ayahOf", { n: lit, count: SURAHS[state.surah - 1]!.ayat }),
    t(lang, "timeOf", { t: clock(ms, lang), d: clock(duration, lang) }),
  ];

  // A surah that can't play now dims in place, and tapping it, or the ring when it's the surah in hand, says why for
  // a few seconds.
  const playable = usePlayable(state.reciter);
  const [note, setNote] = useNote<string>();
  const cantPlay = useCallback(
    (surah: number) => {
      const why = t(lang, "needsConnection", { surah: SURAHS[surah - 1]![lang] });
      setNote(why);
      announce(why);
    },
    [lang, setNote],
  );
  /** Sends what would play `surah`, or says why it can't play now: the rules would leave it alone. */
  const playing = useCallback(
    (surah: number, event: Event) => (playable(surah) ? send(event) : cantPlay(surah)),
    [send, playable, cantPlay],
  );
  const play = useCallback((surah: number) => playing(surah, { type: "playSurah", surah, now: Date.now() }), [playing]);
  const toggle = useCallback(() => {
    const event = { type: "toggle", now: Date.now() } as const;
    if (state.playing) send(event);
    else playing(state.surah, event);
  }, [send, playing, state.playing, state.surah]);
  // Playing on into a surah that can't play now, as at a surah's end with no connection when the next isn't on the
  // phone, the player opens it paused, and the note says why.
  const before = useRef(state);
  useEffect(() => {
    const was = before.current;
    before.current = state;
    if (stoppedOffline(was, state, pathname, reciters, playable)) cantPlay(state.surah);
  }, [state, playable, cantPlay, pathname, reciters]);
  // On a wide screen the ayat are open already, and the address follows them once it is a surah's.
  const open = useCallback(() => {
    if (!isSurahPath(pathname)) router.push(paths.surah(lang, state.reciter, state.surah));
  }, [router, pathname, lang, state.reciter, state.surah]);
  // On the phones the ayat lie over the dial rather than in a history, so closing them, by the back arrow,
  // the iPhone's swipe or Android's back, shows the dial. Going back would land on whatever page a link
  // opened them over, and that surah's address would open it again. The web keeps its history, where each
  // address is a page.
  const close = useCallback(() => (web ? goBack(router, lang) : router.dismissTo(paths.listen(lang))), [router, lang]);
  useEffect(() => {
    if (web || !surahPage || covered) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => (close(), true));
    return () => back.remove();
  }, [surahPage, covered, close]);
  // Read when an ayah is tapped, so the ayat keep one tap as what can play changes, and don't draw again.
  const latest = useRef({ playing, surah: state.surah });
  latest.current = { playing, surah: state.surah };
  const playAyah = useCallback(
    (ayah: number) => latest.current.playing(latest.current.surah, { type: "playAyah", ayah, now: Date.now() }),
    [],
  );
  const choose = useCallback(
    (match: Match) => {
      setSheet(null);
      // Whether another voice's surah can play now isn't known here: the rules leave it alone if it can't.
      if (match.kind === "pair" && match.reciter !== state.reciter)
        send({ type: "playSurah", surah: match.surah, reciter: match.reciter, now: Date.now() });
      else if (match.kind === "reciter" && match.reciter !== state.reciter) send({ type: "switchReciter", reciter: match.reciter });
      else if (match.kind !== "reciter") play(match.surah);
    },
    [send, play, state.reciter],
  );

  const header = (
    <View style={{ paddingTop: insets.top + BAR_TOP }}>
      <Header
        lang={lang}
        reciter={reciter}
        surah={state.surah}
        reading={reading}
        shown={shown}
        onSearch={openFrom("search")}
        onReciter={openFrom("reciters")}
        onMenu={openFrom("menu")}
        onClose={close}
      />
    </View>
  );
  const dial = (
    <Dial
      ref={dialRef}
      surah={state.surah}
      playing={state.playing}
      lang={lang}
      onPlay={play}
      onOpen={open}
      playable={playable}
      active={!reading}
    />
  );
  const ayat = (
    <Ayat
      surah={state.surah}
      ayah={state.ayah}
      playing={state.playing}
      timing={audio}
      position={position}
      onPlayAyah={playAyah}
      lang={lang}
      active={!covered && (wide || reading)}
      opened={reading && !linked.current}
    />
  );
  const ring = (
    <View style={{ paddingBottom: footPadding(insets.bottom) }}>
      <Ring lang={lang} playing={state.playing} progress={duration ? ms / duration : 0} onToggle={toggle} line={line} note={note} />
    </View>
  );

  // The address names the page from the start, as the site's head does, before the player has reached the surah
  // it names; the player names it while a link's reciter waits for the catalog to list him.
  const named = pageAt(shownPath, reciters);
  const page: WebPage =
    named && "kind" in named
      ? named
      : surahPage && reciter
        ? { kind: "surah", lang, reciter, surah: state.surah, ayah: null }
        : { kind: "listen", lang };
  useTitle(titleOf(page));

  return (
    <Page>
      {/* Under a sheet or search the page is hidden. */}
      <View
        style={styles.fill}
        // Always a view of its own: hiding it would otherwise make it one, moving the ayat's canvases on Android.
        collapsable={false}
        {...hidden(sheet !== null)}
        // VoiceOver's two-finger scrub closes the ayat, as the back arrow does.
        onAccessibilityEscape={reading ? close : undefined}
      >
        {header}
        {wide ? (
          <View style={styles.wide}>
            <View style={styles.tuner}>
              <View style={styles.middle}>{dial}</View>
              {ring}
            </View>
            <View style={styles.reading}>{ayat}</View>
          </View>
        ) : (
          <>
            <View style={styles.middle}>
              <Animated.View
                style={[
                  styles.fill,
                  {
                    opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
                    transform: [{ scale: shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }],
                  },
                ]}
              >
                {dial}
              </Animated.View>
              {ayatShown ? (
                <Animated.View
                  style={[StyleSheet.absoluteFill, styles.read, { opacity: shown, transform: [{ translateX: swipe }] }]}
                  pointerEvents={reading ? "auto" : "none"}
                >
                  {ayat}
                </Animated.View>
              ) : (
                <LoadAhead surah={state.surah} />
              )}
              {Platform.OS === "ios" && reading && <SwipeBack rtl={lang === "ar"} shown={shown} swipe={swipe} onBack={close} />}
            </View>
            {ring}
          </>
        )}
      </View>
      <Downloads open={sheet === "downloads"} onClose={closeSheet} lang={lang} reciters={reciters} />
      <Search open={sheet === "search"} onClose={closeSheet} lang={lang} state={state} reciters={reciters} onChoose={choose} />
      <Reciters
        open={sheet === "reciters"}
        onClose={closeSheet}
        lang={lang}
        state={state}
        reciters={reciters}
        onPick={(id) => {
          setSheet(null);
          if (id !== state.reciter) send({ type: "switchReciter", reciter: id });
        }}
      />
      <Menu
        open={sheet === "menu"}
        onClose={closeSheet}
        lang={lang}
        state={state}
        reciter={reciter}
        setSleep={(sleep) => send({ type: "setSleep", sleep })}
        onDownloads={() => setSheet("downloads")}
        onAbout={() => {
          // About covers the page, so the focus stays on it.
          opener.current = null;
          setSheet(null);
          router.push(paths.about(lang));
        }}
      />
    </Page>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, marginTop: 10, marginBottom: 10 },
  fill: { flex: 1 },
  read: { top: 6 },
  wide: { flex: 1, flexDirection: "row" },
  tuner: { width: 380 },
  reading: { flex: 1, marginTop: 16, marginBottom: 24 },
});
