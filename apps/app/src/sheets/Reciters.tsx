// The reciter picker, from the reciter's name at the top: favourites first,
// then everyone A to Z. A faint star on every row makes a favourite; the bar
// marks who is reciting. With no connection, the other reciters who can't
// recite this surah from the phone dim.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import type { State } from "@bisawt/player";
import { useEffect, useMemo, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { t, type Lang } from "../i18n";
import { useConnection, useFavourites, useOnPhone } from "../player";
import { MUTED, SECONDARY, useTheme } from "../theme";
import { captionSize, uiFont } from "../ui/fonts";
import { StarIcon } from "../ui/icons";
import { GUTTER } from "../ui/Page";
import { Sheet } from "../ui/Sheet";

export function Reciters({
  open,
  onClose,
  lang,
  state,
  reciters,
  onPick,
}: {
  open: boolean;
  onClose(): void;
  lang: Lang;
  state: State;
  reciters: readonly Reciter[];
  onPick(reciter: string): void;
}) {
  const { palette } = useTheme();
  const { favourites, toggle } = useFavourites();
  const offline = useConnection() === "offline";
  const scroll = useRef<ScrollViewInstance>(null);
  const current = useRef(0);

  const sorted = useMemo(() => [...reciters].sort((a, b) => a.name[lang].localeCompare(b.name[lang], lang)), [reciters, lang]);
  const favoured = sorted.filter((r) => favourites.includes(r.id));
  const surah = SURAHS[state.surah - 1]![lang];
  const hint =
    state.ayah !== null && state.ayah >= 1 ? t(lang, "pickerCarryOn", { surah, n: state.ayah }) : t(lang, "pickerStart", { surah });

  // It opens with the reciter reciting now in view.
  useEffect(() => {
    if (open) requestAnimationFrame(() => scroll.current?.scrollTo({ y: Math.max(0, current.current - 160), animated: false }));
  }, [open]);

  const row = (reciter: Reciter, list: string) => (
    <Row
      key={`${list}:${reciter.id}`}
      reciter={reciter}
      lang={lang}
      surah={state.surah}
      current={reciter.id === state.reciter}
      favourite={favourites.includes(reciter.id)}
      offline={offline}
      onPick={() => onPick(reciter.id)}
      onStar={() => toggle(reciter.id)}
      onLayout={reciter.id === state.reciter && list === "all" ? (y) => (current.current = y) : undefined}
    />
  );

  const heading = (label: string) => (
    <Text style={[styles.heading, { fontFamily: uiFont(lang, "medium"), fontSize: captionSize(lang), color: palette.ink }]}>{label}</Text>
  );

  return (
    <Sheet open={open} onClose={onClose} lang={lang} tall>
      <Text style={[styles.hint, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink }]}>{hint}</Text>
      <ScrollView ref={scroll} style={styles.list} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {favoured.length > 0 && heading(t(lang, "favourites"))}
        {favoured.map((r) => row(r, "favourites"))}
        {favoured.length > 0 && heading(t(lang, "allReciters"))}
        {sorted.map((r) => row(r, "all"))}
      </ScrollView>
    </Sheet>
  );
}

function Row({
  reciter,
  lang,
  surah,
  current,
  favourite,
  offline,
  onPick,
  onStar,
  onLayout,
}: {
  reciter: Reciter;
  lang: Lang;
  surah: number;
  current: boolean;
  favourite: boolean;
  offline: boolean;
  onPick(): void;
  onStar(): void;
  onLayout?: (y: number) => void;
}) {
  const { palette } = useTheme();
  const here = useOnPhone(reciter.id).has(surah);
  // Dimming is for what a tap can't play: the reciter reciting now is the player's already.
  const dim = offline && !current && !here;
  const name = reciter.name[lang];
  return (
    <View style={[styles.row, { borderBottomColor: palette.sep }]} onLayout={onLayout && ((e) => onLayout(e.nativeEvent.layout.y))}>
      {current && <View style={[styles.bar, { backgroundColor: palette.ink }]} />}
      <Pressable
        onPress={onPick}
        style={[styles.who, dim && styles.dim]}
        accessibilityRole="button"
        accessibilityState={{ selected: current }}
        accessibilityLabel={`${name}${lang === "ar" ? "، " : ", "}${t(lang, reciter.style)}`}
      >
        <Text style={[styles.name, { fontFamily: uiFont(lang, "medium"), color: palette.ink }]}>{name}</Text>
        <Text style={[styles.style, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink }]}>
          {t(lang, reciter.style)}
        </Text>
      </Pressable>
      <Pressable
        onPress={onStar}
        hitSlop={14}
        style={[styles.star, !favourite && styles.faint]}
        accessibilityRole="button"
        accessibilityLabel={`${t(lang, favourite ? "unfavourite" : "favourite")}: ${name}`}
      >
        <StarIcon color={palette.ink} on={favourite} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  hint: { opacity: SECONDARY, textAlign: "center", paddingBottom: 10 },
  list: { flex: 1, marginHorizontal: -GUTTER },
  content: { paddingHorizontal: GUTTER, paddingBottom: 40 },
  heading: { opacity: MUTED, paddingTop: 16, paddingBottom: 4, paddingHorizontal: 4 },
  row: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 4, borderBottomWidth: 1 },
  bar: { position: "absolute", start: -10, top: 16, bottom: 16, width: 2, borderRadius: 2 },
  who: { flex: 1, paddingVertical: 6 },
  name: { fontSize: 16, lineHeight: 25 },
  style: { opacity: SECONDARY, marginTop: 1 },
  star: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  faint: { opacity: 0.32 },
  dim: { opacity: 0.5 },
});
