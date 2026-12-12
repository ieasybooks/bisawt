// /ar/app and /en/app, the page the address to share for the apps leads to: the
// stores that list them. A phone leaves for its own store before the page shows
// (stores.ts, app/+html.tsx), so this is what a computer sees, and a phone whose
// store we can't tell: the stores' own badges, in its language, and on wide
// windows a QR code of the page for the listener's phone (scripts/store-qr.ts).
// The site serves it only once a store lists the apps (worker/serve.ts).
import { Image, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TitleBar } from "../about/TextPage";
import { t, type Lang } from "../i18n";
import { useLang } from "../lang";
import { titleOf } from "../pages";
import { MUTED, useTheme } from "../theme";
import { uiFont } from "../ui/fonts";
import { GUTTER, Page } from "../ui/Page";
import { useTitle } from "../ui/title";
import { LISTED, STORES, type Store } from "./stores";

/** The badges' height; each keeps its own proportions. */
const HEIGHT = 48;

const BADGES: Record<Store, { label: Parameters<typeof t>[1]; ratio: number; image: Record<Lang, ImageSourcePropType> }> = {
  appStore: {
    label: "appStoreBadge",
    ratio: 119.66408 / 40,
    image: { ar: require("../../assets/stores/app-store-ar.svg"), en: require("../../assets/stores/app-store-en.svg") },
  },
  googlePlay: {
    label: "googlePlayBadge",
    ratio: 564 / 168,
    image: { ar: require("../../assets/stores/google-play-ar.webp"), en: require("../../assets/stores/google-play-en.webp") },
  },
  appGallery: {
    label: "appGalleryBadge",
    ratio: 400 / 120,
    image: { ar: require("../../assets/stores/appgallery-ar.webp"), en: require("../../assets/stores/appgallery-en.webp") },
  },
};

const QR: Record<Lang, ImageSourcePropType> = {
  ar: require("../../assets/stores/qr-ar.svg"),
  en: require("../../assets/stores/qr-en.svg"),
};

export function AppPage() {
  const lang = useLang();
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const font = { fontFamily: uiFont(lang), color: palette.ink };
  useTitle(titleOf({ kind: "app", lang }));
  return (
    <Page>
      <TitleBar title={t(lang, "appTitle")} />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 60 }]}>
        <View style={styles.column}>
          <Text style={[styles.lead, font]}>{t(lang, "appLead")}</Text>
          <View style={styles.badges}>
            {/* Plain anchors, each opening its store in a tab of its own. */}
            {LISTED.map((store) => (
              <a
                key={store}
                href={STORES[store]}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t(lang, BADGES[store].label)}
                style={anchor}
              >
                <Image source={BADGES[store].image[lang]} style={{ width: Math.round(HEIGHT * BADGES[store].ratio), height: HEIGHT }} />
              </a>
            ))}
          </View>
          {/* A phone has no use for a code it would scan itself: the page's CSS shows it from WIDE (app/+html.tsx). */}
          <View style={styles.scan} {...({ dataSet: { wideOnly: "" } } as object)}>
            <Image source={QR[lang]} accessibilityLabel={t(lang, "appQr")} style={[styles.qr, { borderColor: palette.line }]} />
            <Text style={[styles.scanText, font, { opacity: MUTED }]}>{t(lang, "appScan")}</Text>
          </View>
        </View>
      </ScrollView>
    </Page>
  );
}

const anchor = { display: "block", borderRadius: 8 } as const;

const styles = StyleSheet.create({
  body: { paddingHorizontal: GUTTER, paddingTop: 18, alignItems: "center" },
  column: { width: "100%", maxWidth: 640, gap: 28 },
  lead: { fontSize: 16, lineHeight: 30 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  scan: { flexDirection: "row", alignItems: "center", gap: 24, paddingTop: 12 },
  qr: { width: 160, height: 160, borderRadius: 12, borderWidth: 1 },
  scanText: { flex: 1, maxWidth: 320, fontSize: 14, lineHeight: 27 },
});
