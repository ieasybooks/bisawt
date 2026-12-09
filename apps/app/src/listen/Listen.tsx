// The listen page, and the ayat page that swaps in for its middle: the top bar,
// the dial (or the ayat) and the ring, which never moves.
import { SURAHS } from "@bisawt/catalog";
import type { Match } from "@bisawt/quran";
import { usePathname, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ayat, SetAhead } from "../ayat/Ayat";
import { Downloads } from "../sheets/Downloads";
import { Menu } from "../sheets/Menu";
import { Reciters } from "../sheets/Reciters";
import { Search } from "../search/Search";
import { clock, t } from "../i18n";
import { useLang } from "../lang";
import { goBack, isSurahPath, paths } from "../paths";
import { useDownloads, usePlayer, usePosition, useReciters } from "../player";
import type { Position } from "../player/api";
import { FADE_MS, useFade } from "../ui/motion";
import { BAR_TOP, Page } from "../ui/Page";
import { useTitle } from "../ui/title";
import { useWindowWidth, WIDE } from "../ui/viewport";
import { useAddress } from "./address";
import { Dial } from "./Dial";
import { Header } from "./Header";
import { usePlayable } from "./recitation";
import { Ring } from "./Ring";
import { footPadding } from "./ringInks";

/** How long the note under the ring stays. */
const NOTE_MS = 3000;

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

/** True while `on`, and until its fade has run after it turns off. */
function useLingering(on: boolean, ms = FADE_MS + 50): boolean {
  const [shown, setShown] = useState(on);
  useEffect(() => {
    if (on) return setShown(true);
    const timer = setTimeout(() => setShown(false), ms);
    return () => clearTimeout(timer);
  }, [on, ms]);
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
  const covered = pathname !== paths.listen(lang) && !isSurahPath(pathname);
  const [shownPath, setShownPath] = useState(pathname);
  if (!covered && shownPath !== pathname) setShownPath(pathname);
  const surahPage = isSurahPath(shownPath);
  // On a wide screen the ayat are always beside the dial.
  const reading = !wide && surahPage;
  const { state, send } = usePlayer();
  const position = usePosition();
  const reciters = useReciters();
  const reciter = reciters.find((r) => r.id === state.reciter);
  useAddress({ lang, state, reciters, send });
  const shown = useFade(reading);
  const ayatShown = useLingering(reading);
  const clockNow = useClock(position, state.playing);
  const downloads = useDownloads();
  const [sheet, setSheet] = useState<"menu" | "reciters" | "downloads" | "search" | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);

  const audio = reciter?.surahs[state.surah - 1];
  const duration = audio?.duration ?? position.duration;
  const ms = Math.min(position.ms, duration);
  const line: [string, string] = [
    state.ayah === 0 ? t(lang, "basmala") : t(lang, "ayahOf", { n: state.ayah ?? 1, count: SURAHS[state.surah - 1]!.ayat }),
    t(lang, "timeOf", { t: clock(ms, lang), d: clock(duration, lang) }),
  ];

  // A surah that can't play now dims in place, and tapping one says why for a few seconds.
  const playable = usePlayable(state.reciter);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);
  const play = useCallback(
    (surah: number) => {
      if (!playable(surah)) return setNote(t(lang, "needsConnection", { surah: SURAHS[surah - 1]![lang] }));
      send({ type: "playSurah", surah, now: Date.now() });
    },
    [send, playable, lang],
  );
  // On a wide screen the ayat are open already, and the address follows them once it is a surah's.
  const open = useCallback(() => {
    if (!isSurahPath(pathname)) router.push(paths.surah(lang, state.reciter, state.surah));
  }, [router, pathname, lang, state.reciter, state.surah]);
  const close = useCallback(() => goBack(router, lang), [router, lang]);
  const playAyah = useCallback((ayah: number) => send({ type: "playAyah", ayah, now: Date.now() }), [send]);
  const choose = useCallback(
    (match: Match) => {
      setSheet(null);
      if (match.kind !== "surah" && match.reciter !== state.reciter) send({ type: "switchReciter", reciter: match.reciter });
      if (match.kind === "pair") send({ type: "playSurah", surah: match.surah, now: Date.now() });
      if (match.kind === "surah") play(match.surah);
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
        onSearch={() => setSheet("search")}
        onReciter={() => setSheet("reciters")}
        onMenu={() => setSheet("menu")}
        onClose={close}
      />
    </View>
  );
  const dial = <Dial surah={state.surah} lang={lang} onPlay={play} onOpen={open} playable={playable} active={!reading} />;
  const ayat = (
    <Ayat
      surah={state.surah}
      ayah={state.ayah}
      playing={state.playing}
      timing={audio}
      clock={clockNow}
      onPlayAyah={playAyah}
      lang={lang}
      active={!covered && (wide || reading)}
    />
  );
  const ring = (
    <View style={{ paddingBottom: footPadding(insets.bottom) }}>
      <Ring
        lang={lang}
        playing={state.playing}
        progress={duration ? ms / duration : 0}
        onToggle={() => send({ type: "toggle", now: Date.now() })}
        line={line}
        note={note}
      />
    </View>
  );

  useTitle(surahPage ? [SURAHS[state.surah - 1]![lang], reciter?.name[lang] ?? "", t(lang, "appName")].join(" · ") : t(lang, "appName"));

  return (
    <Page>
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
              <Animated.View style={[StyleSheet.absoluteFill, styles.read, { opacity: shown }]} pointerEvents={reading ? "auto" : "none"}>
                {ayat}
              </Animated.View>
            ) : (
              <SetAhead surah={state.surah} />
            )}
          </View>
          {ring}
        </>
      )}
      {downloads && <Downloads open={sheet === "downloads"} onClose={closeSheet} lang={lang} reciters={reciters} downloads={downloads} />}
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
        onDownloads={downloads ? () => setSheet("downloads") : undefined}
        onAbout={() => {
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
