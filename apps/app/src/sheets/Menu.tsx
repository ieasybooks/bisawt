// The ⋯ sheet, on the listen and ayat pages alike: Sleep, Theme and Language
// are chosen in place; Downloads (on the phones) and About open; Share hands
// the phone a link to the surah, the reciter and the ayah being recited.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import { timerDone, type Sleep, type State } from "@bisawt/player";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, Pressable, Share, StyleSheet, Text, View, type TextInstance, type ViewInstance } from "react-native";
import { clock, LANG_NAMES, LANGS, t, type Lang } from "../i18n";
import { useSetLang } from "../lang";
import { TEXTS } from "../about/texts";
import { ayahReached } from "../listen/recitation";
import { paths } from "../paths";
import { SITE } from "../site";
import { FLAT, SECONDARY, THEMES, useTheme, type ThemeName } from "../theme";
import { SKIES } from "../theme/sky";
import { announce, focusOn, spoken } from "../ui/a11y";
import { Chip } from "../ui/Chip";
import { captionSize, FIXED_SCALE, uiFont } from "../ui/fonts";
import { Sheet } from "../ui/Sheet";

const MINUTE = 60_000;
const TIMERS = [
  ["sleep15", 15],
  ["sleep30", 30],
  ["sleep60", 60],
] as const;

/** What Share sends: the surah, from the ayah being recited, in this reciter's voice, and its address. */
function shareOf(state: State, reciter: Reciter | undefined, lang: Lang) {
  const surah = SURAHS[state.surah - 1]![lang];
  const name = reciter?.name[lang] ?? "";
  const ayah = ayahReached(state);
  return {
    text: ayah ? t(lang, "shareWhat", { surah, n: ayah, reciter: name }) : t(lang, "shareSurah", { surah, reciter: name }),
    url: SITE + paths.surah(lang, state.reciter, state.surah, ayah),
  };
}

export function Menu({
  open,
  onClose,
  lang,
  state,
  reciter,
  setSleep,
  onDownloads,
  onAbout,
}: {
  open: boolean;
  onClose(): void;
  lang: Lang;
  state: State;
  reciter: Reciter | undefined;
  setSleep(sleep: Sleep): void;
  onDownloads(): void;
  onAbout(): void;
}) {
  const { theme, setTheme } = useTheme();
  const setLang = useSetLang();
  // Only the phones download. useDownloads would say so too, but would draw this sheet, which is always mounted, again
  // with each progress report.
  const downloadable = Platform.OS !== "web";
  const share = shareOf(state, reciter, lang);
  const [copied, setCopied] = useState(false);

  const send = async () => {
    try {
      // Android shares only a message, so the link goes in it.
      await Share.share(Platform.OS === "android" ? { message: `${share.text}\n${share.url}` } : { message: share.text, url: share.url });
    } catch (error) {
      // A share sheet put away has done what was asked. A browser that can't share copies the link instead.
      if ((error as Error).name === "AbortError" || !navigator.clipboard) return;
      await navigator.clipboard.writeText(share.url);
      setCopied(true);
      announce(t(lang, "linkCopied"));
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} lang={lang} label={t(lang, "more")}>
      <Group label={t(lang, "sleep")} lang={lang} first>
        <SleepRow lang={lang} state={state} setSleep={setSleep} />
      </Group>
      {downloadable && <Item label={t(lang, "downloads")} lang={lang} onPress={onDownloads} />}
      <Item label={t(lang, "share")} note={copied ? t(lang, "linkCopied") : share.text} lang={lang} onPress={send} />
      <Group label={t(lang, "theme")} lang={lang}>
        <View style={styles.chips}>
          {THEMES.map((name) => (
            <Chip key={name} label={t(lang, name)} lang={lang} on={name === theme} onPress={() => setTheme(name)}>
              <Swatch theme={name} />
            </Chip>
          ))}
        </View>
      </Group>
      <Group label={t(lang, "language")} lang={lang}>
        <View style={styles.chips}>
          {LANGS.map((name) => (
            <Chip key={name} label={LANG_NAMES[name]} lang={name} on={name === lang} onPress={() => setLang(name)} />
          ))}
        </View>
      </Group>
      <Item label={TEXTS.about[lang].title} lang={lang} onPress={onAbout} />
    </Sheet>
  );
}

function SleepRow({ lang, state, setSleep }: { lang: Lang; state: State; setSleep(sleep: Sleep): void }) {
  const { palette } = useTheme();
  const [now, setNow] = useState(Date.now());
  const sleep = state.sleep;
  useEffect(() => {
    if (sleep.kind !== "timer") return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sleep.kind]);
  const text = { fontFamily: uiFont(lang), color: palette.ink };
  // Setting a timer or cancelling it replaces the chips pressed: a screen reader's focus moves to what takes their place.
  const said = useRef<TextInstance>(null);
  const first = useRef<ViewInstance>(null);
  const chose = useRef(false);
  const pick = (next: Sleep) => {
    chose.current = true;
    setSleep(next);
  };

  // A timer that has run out stops the player at the end of the ayah it's reciting; while paused it's off, as playing
  // turns it off.
  let line: ReactNode = null;
  if (sleep.kind === "surahEnd") line = t(lang, "sleepAtEnd", { surah: SURAHS[state.surah - 1]![lang] });
  else if (sleep.kind === "timer" && !timerDone(sleep, now)) {
    const [before, after] = t(lang, "sleepIn", { t: "\u0000" }).split("\u0000");
    line = (
      <>
        {before}
        <Text style={{ fontFamily: uiFont(lang, "medium"), fontVariant: ["tabular-nums"] }}>{clock(sleep.endsAt - now, lang)}</Text>
        {after}
      </>
    );
  } else if (timerDone(sleep, now) && state.playing) line = t(lang, "sleepAyahEnd");

  const set = line !== null;
  useEffect(() => {
    if (!chose.current) return;
    chose.current = false;
    focusOn(set ? said.current : first.current);
  }, [set]);

  if (line)
    return (
      <View style={styles.sleeping}>
        <Text
          ref={said}
          style={[styles.sleepText, text]}
          maxFontSizeMultiplier={FIXED_SCALE}
          {...(Platform.OS === "web" ? { tabIndex: -1 } : {})}
        >
          {line}
        </Text>
        <Chip label={t(lang, "cancel")} lang={lang} quiet onPress={() => pick({ kind: "off" })} />
      </View>
    );
  return (
    <View style={[styles.chips, styles.fill]}>
      <Chip ref={first} label={t(lang, "sleepEnd")} lang={lang} onPress={() => pick({ kind: "surahEnd" })} style={styles.grow} />
      {TIMERS.map(([key, minutes]) => (
        <Chip
          key={key}
          label={t(lang, key)}
          lang={lang}
          onPress={() => pick({ kind: "timer", endsAt: Date.now() + minutes * MINUTE })}
          style={styles.grow}
        />
      ))}
    </View>
  );
}

function Swatch({ theme }: { theme: ThemeName }) {
  const { palette } = useTheme();
  if (theme === "sky")
    return (
      <LinearGradient
        colors={[SKIES.duha.t, SKIES.duha.m, SKIES.asr.l]}
        locations={[0, 0.55, 1]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={styles.swatch}
      />
    );
  return <View style={[styles.swatch, { backgroundColor: FLAT[theme].ground.t, borderColor: palette.line, borderWidth: 1 }]} />;
}

function Group({ label, lang, first, children }: { label: string; lang: Lang; first?: boolean; children: ReactNode }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.group, !first && { borderTopWidth: 1, borderTopColor: palette.sep }]}>
      <Text style={[styles.label, { fontFamily: uiFont(lang), color: palette.ink }]}>{label}</Text>
      {children}
    </View>
  );
}

function Item({ label, note, lang, onPress }: { label: string; note?: string; lang: Lang; onPress(): void }) {
  const { palette } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={spoken(lang, label, note)}
      style={[styles.item, { borderTopColor: palette.sep, minHeight: lang === "ar" ? 54 : 58 }]}
    >
      <Text style={[styles.itemLabel, { fontFamily: uiFont(lang), color: palette.ink }]}>{label}</Text>
      {note ? (
        <Text style={[styles.note, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink }]} numberOfLines={1}>
          {note}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { paddingTop: 11, paddingBottom: 14 },
  label: { fontSize: 16, marginBottom: 10, textAlign: "auto" },
  chips: { flexDirection: "row", gap: 8 },
  fill: { gap: 6 },
  grow: { flexGrow: 1, paddingHorizontal: 9 },
  sleeping: { height: 34, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  sleepText: { fontSize: 14, flexShrink: 1 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  item: { justifyContent: "center", borderTopWidth: 1, paddingVertical: 6 },
  itemLabel: { fontSize: 16 },
  note: { opacity: SECONDARY, marginTop: 1 },
});
