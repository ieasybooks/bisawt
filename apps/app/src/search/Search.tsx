// Search: surahs and reciters only, by number or by name in any spelling,
// either language. A surah and a reciter together put the pair first, and
// Return plays the top result.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import type { State } from "@bisawt/player";
import { search, type Match } from "@bisawt/quran";
import { useEffect, useMemo, useState } from "react";
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { digits, t, type Lang } from "../i18n";
import { ayahReached, useMatchPlayable } from "../listen/recitation";
import { alpha, MUTED, SECONDARY, useTheme } from "../theme";
import { announce, spoken } from "../ui/a11y";
import { captionSize, FIXED_SCALE, madinaName, madinaText, uiFont } from "../ui/fonts";
import { useDismiss } from "../ui/dismiss";
import { SearchIcon } from "../ui/icons";
import { useFade } from "../ui/motion";
import { list } from "../ui/List";
import { GUTTER, Page } from "../ui/Page";

const web = Platform.OS === "web";
const SHOWN = 12;

export function Search({
  open,
  onClose,
  lang,
  state,
  reciters,
  onChoose,
}: {
  open: boolean;
  onClose(): void;
  lang: Lang;
  state: State;
  reciters: readonly Reciter[];
  /** With whether the surah it names can play now. */
  onChoose(match: Match, playable: boolean): void;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const shown = useFade(open, 220);
  const [query, setQuery] = useState("");
  const matches = useMemo(() => (query.trim() ? search(query, reciters).slice(0, SHOWN) : []), [query, reciters]);
  const topPlayable = useMatchPlayable(matches[0], state.reciter);
  useDismiss(open, onClose);
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);
  // A screen reader typing hears when nothing matches; the results themselves follow the field.
  const none = query.trim() !== "" && matches.length === 0;
  useEffect(() => {
    if (none) announce(t(lang, "noResults"));
  }, [none, lang]);

  if (!open) return null;
  const rtl = lang === "ar";
  const ink = palette.ink;
  return (
    // A page of its own over the listen page: VoiceOver's two-finger scrub puts it away, as Cancel does.
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: shown }]}
      accessibilityViewIsModal
      onAccessibilityEscape={onClose}
      {...(web ? { role: "dialog", "aria-label": t(lang, "search") } : {})}
    >
      <Page style={{ paddingTop: insets.top + 12 }}>
        <View style={styles.bar}>
          <View style={[styles.field, { backgroundColor: palette.fill }]}>
            <SearchIcon color={ink} size={18} />
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder={t(lang, "searchHint")}
              placeholderTextColor={alpha(ink, MUTED)}
              returnKeyType="go"
              autoCorrect={false}
              autoCapitalize="none"
              onSubmitEditing={() => matches[0] && onChoose(matches[0], topPlayable)}
              accessibilityLabel={t(lang, "search")}
              maxFontSizeMultiplier={FIXED_SCALE}
              style={[styles.input, { color: ink, fontFamily: uiFont(lang), textAlign: rtl ? "right" : "left" }, web && NO_OUTLINE]}
            />
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.cancel, { fontFamily: uiFont(lang), color: ink }]} maxFontSizeMultiplier={FIXED_SCALE}>
              {t(lang, "cancel")}
            </Text>
          </Pressable>
        </View>
        <ScrollView style={styles.list} contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
          {matches.map((match, i) => (
            <Result
              key={i}
              match={match}
              top={i === 0}
              lang={lang}
              state={state}
              reciters={reciters}
              onPress={(playable) => onChoose(match, playable)}
            />
          ))}
          {none && <Text style={[styles.none, { fontFamily: uiFont(lang), color: ink }]}>{t(lang, "noResults")}</Text>}
        </ScrollView>
      </Page>
    </Animated.View>
  );
}

function Result({
  match,
  top,
  lang,
  state,
  reciters,
  onPress,
}: {
  match: Match;
  top: boolean;
  lang: Lang;
  state: State;
  reciters: readonly Reciter[];
  onPress(playable: boolean): void;
}) {
  const { palette } = useTheme();
  const playable = useMatchPlayable(match, state.reciter);
  const name = (id: string) => reciters.find((r) => r.id === id)?.name[lang] ?? id;
  /** The style of the recording a row picks, as the picker shows it: it tells a reciter's two recordings apart. */
  const style = (id: string) => {
    const reciter = reciters.find((r) => r.id === id);
    return reciter && t(lang, reciter.style);
  };
  const place = (surah: number) => state.places[surah];
  const from = (ayah: number | undefined) => (ayah ? t(lang, "fromAyah", { n: ayah }) : null);
  const font = { fontFamily: uiFont(lang), color: palette.ink };

  let title: string;
  let line: string;
  /** What a screen reader says: the surah's plain name and its number spelled out, where the row shows New Madina and a bare figure. */
  let label: string;
  let surahTitle = false;
  if (match.kind === "reciter") {
    title = name(match.reciter);
    const surah = SURAHS[state.surah - 1]![lang];
    const ayah = ayahReached(state);
    line = [style(match.reciter), ayah ? t(lang, "carriesOn", { surah, n: ayah }) : t(lang, "startsSurah", { surah })]
      .filter(Boolean)
      .join(" · ");
    label = spoken(lang, title, line);
  } else {
    surahTitle = true;
    title = lang === "ar" ? madinaName(SURAHS[match.surah - 1]!.ar) : SURAHS[match.surah - 1]!.en;
    const voice = t(lang, "byReciter", { reciter: name(match.kind === "pair" ? match.reciter : state.reciter) });
    const recording = match.kind === "pair" ? style(match.reciter) : undefined;
    const parts = match.kind === "pair" ? [voice, recording] : [digits(match.surah, lang), voice];
    line = [...parts, from(place(match.surah))].filter(Boolean).join(" · ");
    label = spoken(
      lang,
      SURAHS[match.surah - 1]![lang],
      match.kind === "surah" && t(lang, "surahNumber", { n: match.surah }),
      voice,
      recording,
      from(place(match.surah)),
    );
  }
  const arabicTitle = surahTitle && lang === "ar";
  return (
    <Pressable
      onPress={() => onPress(playable)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[list.row, styles.result, { borderBottomColor: palette.sep }]}
    >
      {top && <View style={[styles.mark, { backgroundColor: palette.ink }]} />}
      <Text
        style={[
          arabicTitle ? styles.surah : surahTitle ? styles.english : styles.reciter,
          arabicTitle ? { color: palette.ink } : { ...font, fontFamily: uiFont(lang, "medium") },
        ]}
      >
        {title}
      </Text>
      <Text style={[list.caption, font, { fontSize: captionSize(lang) }]}>{line}</Text>
    </Pressable>
  );
}

const NO_OUTLINE = { outlineStyle: "none" } as object;

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: GUTTER },
  field: { flex: 1, height: 44, borderRadius: 22, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14 },
  input: { flex: 1, minWidth: 0, fontSize: 16, height: 44, padding: 0 },
  cancel: { fontSize: 15 },
  list: { flex: 1, marginTop: 14 },
  // On the content, not the scroll view: iOS shifts a right-to-left scroll view's content by its own padding.
  results: { paddingHorizontal: GUTTER },
  result: { justifyContent: "center", paddingVertical: 6 },
  mark: { position: "absolute", start: -10, top: 14, bottom: 14, width: 2, borderRadius: 2 },
  surah: madinaText(23, 34),
  english: { fontSize: 17, lineHeight: 26 },
  reciter: { fontSize: 16, lineHeight: 26 },
  none: { fontSize: 14, opacity: SECONDARY, textAlign: "center", marginTop: 24 },
});
