import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { t } from "../i18n";
import { useLang } from "../lang";
import { goBack } from "../paths";
import { useTheme } from "../theme";
import { headingLevel } from "../ui/a11y";
import { uiFont } from "../ui/fonts";
import { BackIcon } from "../ui/icons";
import { BAR_BUTTON, BAR_TOP, GUTTER } from "../ui/Page";

/**
 * A page's title, the page's one heading on the web, beside the back arrow: back where the listener came from, or
 * to the listen page. The text pages have it, and so does the app page (stores/AppPage.web.tsx).
 */
export function TitleBar({ title }: { title: string }) {
  const lang = useLang();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  return (
    <View style={[styles.head, { paddingTop: insets.top + BAR_TOP }]}>
      <Pressable
        onPress={() => goBack(router, lang)}
        hitSlop={14}
        accessibilityRole="button"
        accessibilityLabel={t(lang, "back")}
        style={BAR_BUTTON}
      >
        <BackIcon color={palette.ink} rtl={lang === "ar"} />
      </Pressable>
      <Text
        style={[styles.title, { fontFamily: uiFont(lang, "medium"), color: palette.ink }]}
        accessibilityRole="header"
        {...headingLevel(1)}
      >
        {title}
      </Text>
      <View style={BAR_BUTTON} />
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: GUTTER, paddingBottom: 12 },
  title: { fontSize: 16, textAlign: "center", flexShrink: 1 },
});
