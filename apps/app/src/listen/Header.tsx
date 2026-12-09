// The top bar. On the listen page: search, the reciter with his style, and ⋯.
// On the ayat page it turns into the surah's name over the reciter's, with a
// chevron that closes the page, and keeps ⋯ in its corner.
import { SURAHS, type Reciter } from "@bisawt/catalog";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { t, type Lang } from "../i18n";
import { SECONDARY, useTheme } from "../theme";
import { captionSize, MADINA, madinaName, uiFont } from "../ui/fonts";
import { ChevronIcon, DotsIcon, DownIcon, SearchIcon } from "../ui/icons";
import { useFade } from "../ui/motion";
import { GUTTER } from "../ui/Page";

export function Header({
  lang,
  reciter,
  surah,
  reading,
  onSearch,
  onReciter,
  onMenu,
  onClose,
}: {
  lang: Lang;
  reciter: Reciter | undefined;
  surah: number;
  reading: boolean;
  onSearch(): void;
  onReciter(): void;
  onMenu(): void;
  onClose(): void;
}) {
  const { palette } = useTheme();
  const shown = useFade(reading);
  const ink = palette.ink;
  const name = reciter?.name[lang] ?? "";
  const under = [styles.under, { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: ink }];
  return (
    <View style={styles.bar}>
      <Animated.View
        style={[styles.head, { opacity: shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
        pointerEvents={reading ? "none" : "box-none"}
      >
        <Button label={t(lang, "search")} onPress={onSearch}>
          <SearchIcon color={ink} />
        </Button>
        <Pressable
          onPress={onReciter}
          style={styles.who}
          accessibilityRole="button"
          accessibilityLabel={`${t(lang, "chooseReciter")}: ${name}`}
        >
          <View>
            <Text style={[styles.name, { fontFamily: uiFont(lang, "medium"), color: ink }]} numberOfLines={1}>
              {name}
            </Text>
            <Text style={under}>{reciter && t(lang, reciter.style)}</Text>
          </View>
          <ChevronIcon color={ink} />
        </Pressable>
        <Button label={t(lang, "more")} onPress={onMenu}>
          <DotsIcon color={ink} />
        </Button>
      </Animated.View>
      <Animated.View style={[styles.head, { opacity: shown }]} pointerEvents={reading ? "box-none" : "none"}>
        <Button label={t(lang, "back")} onPress={onClose}>
          <DownIcon color={ink} />
        </Button>
        <View style={styles.title}>
          {lang === "ar" ? (
            <Text style={[styles.surah, { color: ink }]} numberOfLines={1}>
              {madinaName(SURAHS[surah - 1]!.ar)}
            </Text>
          ) : (
            <Text style={[styles.name, { fontFamily: uiFont(lang, "medium"), color: ink }]} numberOfLines={1}>
              {SURAHS[surah - 1]!.en}
            </Text>
          )}
          <Text style={under} numberOfLines={1}>
            {name}
          </Text>
        </View>
        <Button label={t(lang, "more")} onPress={onMenu}>
          <DotsIcon color={ink} />
        </Button>
      </Animated.View>
    </View>
  );
}

function Button({ label, onPress, children }: { label: string; onPress(): void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={14} style={styles.button}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { height: 44 },
  head: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: GUTTER,
  },
  button: { width: 22, height: 44, alignItems: "center", justifyContent: "center" },
  who: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  name: { fontSize: 16, textAlign: "center" },
  under: { opacity: SECONDARY, textAlign: "center" },
  title: { alignItems: "center", flexShrink: 1 },
  surah: { fontFamily: MADINA, fontSize: 22, lineHeight: 30 },
});
