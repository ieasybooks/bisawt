// The reciter picker, from the reciter's name at the top: favourites first,
// then everyone A to Z. A faint star on every row makes a favourite; the bar
// marks who is reciting. Reciters who can't recite this surah now dim, and
// tapping one says why in place of his style, as the dial does for a surah.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import type { State } from "@bisawt/player";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from "react-native";
import { t, type Lang } from "../i18n";
import { ayahReached, useNote, usePlayable } from "../listen/recitation";
import { useFavourites } from "../player";
import { SECONDARY, useTheme } from "../theme";
import { announce, chosen } from "../ui/a11y";
import { captionSize, uiFont } from "../ui/fonts";
import { StarIcon } from "../ui/icons";
import { list, ListHeading } from "../ui/List";
import { Sheet } from "../ui/Sheet";
import { useByName } from "./byName";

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
  const scroll = useRef<ScrollViewInstance>(null);
  /** Where the reciter reciting now sits in the list, once his row is laid out. */
  const current = useRef<number | null>(null);
  /** Opened, and not yet scrolled to him. */
  const pending = useRef(false);
  /** The list is at him, so the sheet can rise with it in place. */
  const [placed, setPlaced] = useState(false);
  // While the sheet is put away its list is gone, and with it where his row was.
  const setScroll = useCallback((view: ScrollViewInstance | null) => {
    scroll.current = view;
    if (!view) current.current = null;
  }, []);

  /** The dimmed reciter last tapped, whose row says why for a few seconds. */
  const [said, say] = useNote<string>();

  const sorted = useByName(reciters, lang);
  const favoured = sorted.filter((r) => favourites.includes(r.id));
  const surah = SURAHS[state.surah - 1]![lang];
  const ayah = ayahReached(state);
  const hint = ayah ? t(lang, "pickerCarryOn", { surah, n: ayah }) : t(lang, "pickerStart", { surah });

  // It opens with the reciter reciting now in view, before it rises: at once if his row is still laid
  // out from the last opening, or as soon as it is. Rows laid out again later (a favourite starred)
  // don't move the list.
  const toCurrent = () => {
    if (current.current === null || !scroll.current) return;
    pending.current = false;
    scroll.current.scrollTo({ y: Math.max(0, current.current - 160), animated: false });
    setPlaced(true);
  };
  useEffect(() => {
    if (!open) return setPlaced(false);
    pending.current = true;
    toCurrent();
  }, [open]);

  const row = (reciter: Reciter, section: "favourites" | "all") => (
    <Row
      key={`${section}:${reciter.id}`}
      reciter={reciter}
      lang={lang}
      surah={state.surah}
      current={reciter.id === state.reciter}
      favourite={favourites.includes(reciter.id)}
      why={said === reciter.id}
      onPick={() => onPick(reciter.id)}
      onDimmed={() => say(reciter.id)}
      onStar={() => {
        toggle(reciter.id);
        // A screen reader doesn't read the star's new label again by itself.
        announce(t(lang, favourites.includes(reciter.id) ? "unfavourited" : "favourited"));
      }}
      onLayout={
        reciter.id === state.reciter && section === "all"
          ? (y) => {
              current.current = y;
              if (pending.current) toCurrent();
            }
          : undefined
      }
    />
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      lang={lang}
      label={t(lang, "chooseReciter")}
      tall
      ready={placed || !reciters.some((r) => r.id === state.reciter)}
    >
      <Text style={[styles.hint, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink }]}>{hint}</Text>
      <ScrollView ref={setScroll} style={list.scroll} contentContainerStyle={list.content} showsVerticalScrollIndicator={false}>
        {favoured.length > 0 && <ListHeading label={t(lang, "favourites")} lang={lang} />}
        {favoured.map((r) => row(r, "favourites"))}
        {favoured.length > 0 && <ListHeading label={t(lang, "allReciters")} lang={lang} />}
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
  why,
  onPick,
  onDimmed,
  onStar,
  onLayout,
}: {
  reciter: Reciter;
  lang: Lang;
  surah: number;
  current: boolean;
  favourite: boolean;
  /** Says why he can't recite the surah now, in place of his style. */
  why: boolean;
  onPick(): void;
  onDimmed(): void;
  onStar(): void;
  onLayout?: (y: number) => void;
}) {
  const { palette } = useTheme();
  const dim = !usePlayable(reciter.id)(surah);
  const name = reciter.name[lang];
  const reason = t(lang, "needsConnection", { surah: SURAHS[surah - 1]![lang] });
  const comma = lang === "ar" ? "، " : ", ";
  return (
    <View
      style={[list.row, styles.row, { borderBottomColor: palette.sep }]}
      onLayout={onLayout && ((e) => onLayout(e.nativeEvent.layout.y))}
    >
      {current && <View style={[styles.bar, { backgroundColor: palette.ink }]} />}
      <Pressable
        onPress={dim ? onDimmed : onPick}
        style={styles.who}
        accessibilityRole="button"
        {...chosen(current)}
        // A screen reader hears why at once, as it can't see the row dim.
        accessibilityLabel={[name, t(lang, reciter.style), ...(dim ? [reason] : [])].join(comma)}
      >
        <Text style={[list.name, { fontFamily: uiFont(lang, "medium"), color: palette.ink }, dim && styles.dim]}>{name}</Text>
        {/* The reason isn't dimmed with the row, so it reads as said. */}
        <Text
          style={[
            list.caption,
            { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink },
            dim && !why && styles.dimCaption,
          ]}
          numberOfLines={1}
        >
          {dim && why ? reason : t(lang, reciter.style)}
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
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  bar: { position: "absolute", start: -10, top: 16, bottom: 16, width: 2, borderRadius: 2 },
  who: { flex: 1, paddingVertical: 6 },
  star: { width: 28, height: 28, alignItems: "center", justifyContent: "center" },
  faint: { opacity: 0.32 },
  dim: { opacity: 0.5 },
  // A caption is SECONDARY already: dimmed as the row's name is.
  dimCaption: { opacity: 0.5 * SECONDARY },
});
