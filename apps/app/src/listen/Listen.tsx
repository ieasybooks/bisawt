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
import { paths } from "../paths";
import { useConnection, useDownloads, useOnPhone, usePlayer, usePosition, useReciters } from "../player";
import type { Position } from "../player/api";
import { Page } from "../ui/Page";
import { useTitle } from "../ui/title";
import { useWindowWidth, WIDE } from "../ui/viewport";
import { useAddress } from "./address";
import { Dial } from "./Dial";
import { useFade } from "./fade";
import { Header } from "./Header";
import { Ring } from "./Ring";

/** How long the note under the ring stays. */
const NOTE_MS = 3000;

/** Whether an address is a surah's: /<lang>/<reciter>/<surah>[/<ayah>]. */
export const isSurahPath = (pathname: string) => pathname.split("/").filter(Boolean).length >= 3;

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

/** True while `on`, and for the fade after it turns off. */
function useLingering(on: boolean, ms = 400): boolean {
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
  // On a wide screen the ayat are always beside the dial.
  const pathname = usePathname();
  const reading = !wide && isSurahPath(pathname);
  const { state, send } = usePlayer();
  const position = usePosition();
  const reciters = useReciters();
  const reciter = reciters.find((r) => r.id === state.reciter);
  useAddress({ lang, state, reciters, send, reading: isSurahPath(pathname) });
  const shown = useFade(reading);
  const ayatShown = useLingering(reading);
  const clockNow = useClock(position, state.playing);
  const downloads = useDownloads();
  const [sheet, setSheet] = useState<"menu" | "reciters" | "downloads" | "search" | null>(null);
  const closeSheet = useCallback(() => setSheet(null), []);

  const duration = reciter?.surahs[state.surah - 1]?.duration ?? position.duration;
  const ms = Math.min(position.ms, duration);
  const line: [string, string] = [
    state.ayah === 0 ? t(lang, "basmala") : t(lang, "ayahOf", { n: state.ayah ?? 1, count: SURAHS[state.surah - 1]!.ayat }),
    t(lang, "timeOf", { t: clock(ms, lang), d: clock(duration, lang) }),
  ];

  // With no connection, surahs that aren't on the phone dim in place, and tapping one says why for a few seconds.
  // Dimming is for what a tap can't play: the surah in hand is the player's already, so it never dims.
  const connection = useConnection();
  const here = useOnPhone(state.reciter);
  const dimmed = useCallback(
    (surah: number) => connection === "offline" && surah !== state.surah && !here.has(surah),
    [connection, here, state.surah],
  );
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);
  const play = useCallback(
    (surah: number) => {
      if (dimmed(surah)) return setNote(t(lang, "needsConnection", { surah: SURAHS[surah - 1]![lang] }));
      send({ type: "playSurah", surah, now: Date.now() });
    },
    [send, dimmed, lang],
  );
  const open = useCallback(() => router.push(paths.surah(lang, state.reciter, state.surah)), [router, lang, state.reciter, state.surah]);
  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace(paths.listen(lang))), [router, lang]);
  const playAyah = useCallback((ayah: number) => send({ type: "playAyah", ayah, now: Date.now() }), [send]);
  const timing = reciter?.surahs[state.surah - 1];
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
    <View style={{ paddingTop: insets.top + 14 }}>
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
  const dial = <Dial surah={state.surah} lang={lang} onPlay={play} onOpen={open} dimmed={dimmed} active={!reading} />;
  const ayat = (
    <Ayat
      surah={state.surah}
      ayah={state.ayah}
      playing={state.playing}
      timing={timing}
      clock={clockNow}
      onPlayAyah={playAyah}
      lang={lang}
      active={wide || reading}
    />
  );
  const ring = (
    <View style={{ paddingBottom: Math.max(insets.bottom, 24) + 10 }}>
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

  useTitle(
    isSurahPath(pathname)
      ? [SURAHS[state.surah - 1]![lang], reciter?.name[lang] ?? "", t(lang, "appName")].join(" · ")
      : t(lang, "appName"),
  );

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
              <SetAhead surah={state.surah} width={width} />
            )}
          </View>
          {ring}
        </>
      )}
      {downloads && (
        <Downloads
          open={sheet === "downloads"}
          onClose={closeSheet}
          lang={lang}
          reciters={reciters}
          downloads={downloads}
          connection={connection}
        />
      )}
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
        downloads={downloads !== null}
        onDownloads={() => setSheet("downloads")}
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
