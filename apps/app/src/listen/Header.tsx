// The top bar. On the listen page: search, the reciter with his style, and ⋯.
// On the ayat page it turns into the surah's name over the reciter's, with a
// back arrow that closes the page, and keeps ⋯ in its corner.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import { useRef } from "react";
import { Animated, Pressable, StyleSheet, Text, View, type ViewInstance } from "react-native";
import { t, type Lang } from "../i18n";
import { SECONDARY, useTheme } from "../theme";
import { hidden, spoken } from "../ui/a11y";
import { captionSize, FIXED_SCALE, madinaName, madinaText, uiFont } from "../ui/fonts";
import { BackIcon, ChevronIcon, DotsIcon, SearchIcon } from "../ui/icons";
import { BAR_BUTTON, GUTTER } from "../ui/Page";

export function Header({
  lang,
  reciter,
  surah,
  reading,
  shown,
  onSearch,
  onReciter,
  onMenu,
  onClose,
}: {
  lang: Lang;
  reciter: Reciter | undefined;
  surah: number;
  reading: boolean;
  /** The ayat page's 1 to the listen page's 0, as the page fades or a finger swipes it back. */
  shown: Animated.Value;
  /** Each is given the button pressed, which a screen reader's focus goes back to. */
  onSearch(from: ViewInstance | null): void;
  onReciter(from: ViewInstance | null): void;
  onMenu(from: ViewInstance | null): void;
  onClose(): void;
}) {
  const { palette } = useTheme();
  const ink = palette.ink;
  const name = reciter?.name[lang] ?? "";
  const under = [styles.under, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: ink }];
  const who = useRef<ViewInstance>(null);
  // Only the bar in view can be reached: the faded one is hidden, and its buttons are out of the keyboard's order,
  // which on Android a hidden view doesn't take them out of.
  return (
    <View style={styles.bar}>
      <Animated.View
        style={[styles.head, { opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
        pointerEvents={reading ? "none" : "box-none"}
        {...hidden(reading)}
      >
        <Button label={t(lang, "search")} onPress={onSearch} reachable={!reading}>
          <SearchIcon color={ink} />
        </Button>
        <Pressable
          ref={who}
          onPress={() => onReciter(who.current)}
          tabIndex={reading ? -1 : 0}
          style={styles.who}
          accessibilityRole="button"
          accessibilityLabel={`${t(lang, "chooseReciter")}: ${spoken(lang, name, reciter && t(lang, reciter.style))}`}
        >
          <View>
            <Text
              style={[styles.name, { fontFamily: uiFont(lang, "medium"), color: ink }]}
              numberOfLines={1}
              maxFontSizeMultiplier={FIXED_SCALE}
            >
              {name}
            </Text>
            <Text style={under} maxFontSizeMultiplier={FIXED_SCALE}>
              {reciter && t(lang, reciter.style)}
            </Text>
          </View>
          <ChevronIcon color={ink} />
        </Pressable>
        <Button label={t(lang, "more")} onPress={onMenu} reachable={!reading}>
          <DotsIcon color={ink} />
        </Button>
      </Animated.View>
      <Animated.View style={[styles.head, { opacity: shown }]} pointerEvents={reading ? "box-none" : "none"} {...hidden(!reading)}>
        <Button label={t(lang, "back")} onPress={onClose} reachable={reading}>
          <BackIcon color={ink} rtl={lang === "ar"} />
        </Button>
        <View style={styles.title} accessible accessibilityRole="header" accessibilityLabel={spoken(lang, SURAHS[surah - 1]![lang], name)}>
          {lang === "ar" ? (
            <Text style={[styles.surah, { color: ink }]} numberOfLines={1} maxFontSizeMultiplier={FIXED_SCALE}>
              {madinaName(SURAHS[surah - 1]!.ar)}
            </Text>
          ) : (
            <Text
              style={[styles.name, { fontFamily: uiFont(lang, "medium"), color: ink }]}
              numberOfLines={1}
              maxFontSizeMultiplier={FIXED_SCALE}
            >
              {SURAHS[surah - 1]!.en}
            </Text>
          )}
          <Text style={under} numberOfLines={1} maxFontSizeMultiplier={FIXED_SCALE}>
            {name}
          </Text>
        </View>
        <Button label={t(lang, "more")} onPress={onMenu} reachable={reading}>
          <DotsIcon color={ink} />
        </Button>
      </Animated.View>
    </View>
  );
}

function Button({
  label,
  onPress,
  reachable,
  children,
}: {
  label: string;
  onPress(from: ViewInstance | null): void;
  reachable: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<ViewInstance>(null);
  return (
    <Pressable
      ref={ref}
      onPress={() => onPress(ref.current)}
      tabIndex={reachable ? 0 : -1}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={14}
      style={BAR_BUTTON}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { height: BAR_BUTTON.height },
  head: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: GUTTER,
  },
  who: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  name: { fontSize: 16, textAlign: "center" },
  under: { opacity: SECONDARY, textAlign: "center" },
  title: { alignItems: "center", flexShrink: 1 },
  surah: madinaText(22, 30),
});
