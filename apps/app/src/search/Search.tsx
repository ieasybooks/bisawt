// Search: surahs and reciters only, by number or by name in any spelling,
// either language. A surah and a reciter together put the pair first, and
// Return plays the top result.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import type { State } from "@bisawt/player";
import { search, type Match } from "@bisawt/quran";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { digits, t, type Lang } from "../i18n";
import { useFade } from "../listen/fade";
import { alpha, MUTED, SECONDARY, useTheme } from "../theme";
import { captionSize, MADINA, madinaName, uiFont } from "../ui/fonts";
import { SearchIcon } from "../ui/icons";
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
  onChoose(match: Match): void;
}) {
  const { palette } = useTheme();
  const insets = useSafeAreaInsets();
  const shown = useFade(open, 220);
  const [query, setQuery] = useState("");
  const input = useRef<TextInputInstance>(null);
  const matches = useMemo(() => (query.trim() ? search(query, reciters).slice(0, SHOWN) : []), [query, reciters]);

  useEffect(() => {
    if (!open) return setQuery("");
    const focus = setTimeout(() => input.current?.focus(), 50);
    if (web) {
      const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
      window.addEventListener("keydown", key);
      return () => (clearTimeout(focus), window.removeEventListener("keydown", key));
    }
    const back = BackHandler.addEventListener("hardwareBackPress", () => (onClose(), true));
    return () => (clearTimeout(focus), back.remove());
  }, [open, onClose]);

  if (!open) return null;
  const rtl = lang === "ar";
  const ink = palette.ink;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: shown }]}>
      <Page style={{ paddingTop: insets.top + 12 }}>
        <View style={styles.bar}>
          <View style={[styles.field, { backgroundColor: palette.fill }]}>
            <SearchIcon color={ink} size={18} />
            <TextInput
              ref={input}
              value={query}
              onChangeText={setQuery}
              placeholder={t(lang, "searchHint")}
              placeholderTextColor={alpha(ink, MUTED)}
              returnKeyType="go"
              autoCorrect={false}
              autoCapitalize="none"
              onSubmitEditing={() => matches[0] && onChoose(matches[0])}
              accessibilityLabel={t(lang, "search")}
              style={[styles.input, { color: ink, fontFamily: uiFont(lang), textAlign: rtl ? "right" : "left" }, web && NO_OUTLINE]}
            />
          </View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.cancel, { fontFamily: uiFont(lang), color: ink }]}>{t(lang, "cancel")}</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.list} contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
          {matches.map((match, i) => (
            <Result key={i} match={match} top={i === 0} lang={lang} state={state} reciters={reciters} onPress={() => onChoose(match)} />
          ))}
          {query.trim() !== "" && matches.length === 0 && (
            <Text style={[styles.none, { fontFamily: uiFont(lang), color: ink }]}>{t(lang, "noResults")}</Text>
          )}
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
  onPress(): void;
}) {
  const { palette } = useTheme();
  const name = (id: string) => reciters.find((r) => r.id === id)?.name[lang] ?? id;
  const place = (surah: number) => state.places[surah];
  const from = (ayah: number | undefined) => (ayah ? t(lang, "fromAyah", { n: ayah }) : null);
  const font = { fontFamily: uiFont(lang), color: palette.ink };

  let title: string;
  let line: string;
  let surahTitle = false;
  if (match.kind === "reciter") {
    title = name(match.reciter);
    const surah = SURAHS[state.surah - 1]![lang];
    const ayah = state.ayah !== null && state.ayah >= 1 ? state.ayah : undefined;
    line = ayah ? t(lang, "carriesOn", { surah, n: ayah }) : t(lang, "startsSurah", { surah });
  } else {
    surahTitle = true;
    title = lang === "ar" ? madinaName(SURAHS[match.surah - 1]!.ar) : SURAHS[match.surah - 1]!.en;
    const voice = t(lang, "byReciter", { reciter: name(match.kind === "pair" ? match.reciter : state.reciter) });
    const parts = match.kind === "pair" ? [voice] : [digits(match.surah, lang), voice];
    line = [...parts, from(place(match.surah))].filter(Boolean).join(" · ");
  }
  const arabicTitle = surahTitle && lang === "ar";
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.result, { borderBottomColor: palette.sep }]}>
      {top && <View style={[styles.mark, { backgroundColor: palette.ink }]} />}
      <Text
        style={[
          arabicTitle ? styles.surah : surahTitle ? styles.english : styles.reciter,
          arabicTitle ? { color: palette.ink } : { ...font, fontFamily: uiFont(lang, "medium") },
        ]}
      >
        {title}
      </Text>
      <Text style={[styles.line, font, { fontSize: captionSize(lang) }]}>{line}</Text>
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
  result: { minHeight: 64, justifyContent: "center", paddingVertical: 6, paddingHorizontal: 4, borderBottomWidth: 1 },
  mark: { position: "absolute", start: -10, top: 14, bottom: 14, width: 2, borderRadius: 2 },
  surah: { fontFamily: MADINA, fontSize: 23, lineHeight: 34 },
  english: { fontSize: 17, lineHeight: 26 },
  reciter: { fontSize: 16, lineHeight: 26 },
  line: { opacity: SECONDARY, marginTop: 1 },
  none: { fontSize: 14, opacity: SECONDARY, textAlign: "center", marginTop: 24 },
});
