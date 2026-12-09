import { SURAHS } from "@bisawt/catalog";
import { StyleSheet, Text, View } from "react-native";
import { t } from "../i18n";
import { useLang } from "../lang";
import { usePlayer, useReciters } from "../player";
import { useTheme } from "../theme";
import { MADINA, uiFont } from "../ui/fonts";
import { Page } from "../ui/Page";

export function Listen() {
  const lang = useLang();
  const { palette } = useTheme();
  const { state } = usePlayer();
  const reciter = useReciters().find((r) => r.id === state.reciter);
  return (
    <Page>
      <View style={styles.middle}>
        <Text style={{ fontFamily: uiFont(lang, "medium"), fontSize: 16, color: palette.ink }}>{reciter?.name[lang]}</Text>
        <Text style={{ fontFamily: uiFont(lang), fontSize: 12, color: palette.ink, opacity: 0.6 }}>
          {reciter && t(lang, reciter.style)}
        </Text>
        <Text style={{ fontFamily: MADINA, fontSize: 40, color: palette.ink }}>{SURAHS[state.surah - 1]!.ar}</Text>
      </View>
    </Page>
  );
}

const styles = StyleSheet.create({
  middle: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
});
