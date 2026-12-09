// A page of prose, from About in the ⋯ sheet: its title over a back arrow,
// a lead and the line under it, its sections, then the other three pages.
import Constants from "expo-constants";
import { Link, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { digits, t, type Lang } from "../i18n";
import { useLang } from "../lang";
import { paths } from "../paths";
import { MUTED, useTheme } from "../theme";
import { captionSize, uiFont } from "../ui/fonts";
import { edgeMask, Edges } from "../ui/Edges";
import { BackIcon } from "../ui/icons";
import { GUTTER, Page } from "../ui/Page";
import { useTitle } from "../ui/title";
import { PAGES, TEXTS, UPDATED, runs, type PageName } from "./texts";

/** How far the prose fades in under the top bar, and out at the bottom of the screen, as in the mocks. */
const FADE_TOP = 24;
const FADE_BOTTOM = 48;

export function TextPage({ page }: { page: PageName }) {
  const lang = useLang();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const text = TEXTS[page][lang];
  const ink = palette.ink;
  // The apps say which version they are, for reports of a problem; the policies say when they last changed.
  const version = Platform.OS === "web" ? undefined : Constants.expoConfig?.version;
  const note =
    page === "about"
      ? version && t(lang, "version", { v: digits(version, lang) })
      : page === "support"
        ? null
        : t(lang, "updated", { date: UPDATED[lang] });
  useTitle(`${text.title} · ${t(lang, "appName")}`);
  const back = () => (router.canGoBack() ? router.back() : router.replace(paths.listen(lang)));
  const font = (weight: "regular" | "medium" = "regular") => ({ fontFamily: uiFont(lang, weight), color: ink });

  const area = useRef<{ measureInWindow(found: (x: number, y: number, width: number, height: number) => void): void }>(null);
  const [box, setBox] = useState<{ top: number; bottom: number; width: number } | null>(null);
  const measure = () =>
    area.current?.measureInWindow((_, top, width, height) =>
      setBox((old) =>
        old?.top === top && old.bottom === top + height && old.width === width ? old : { top, bottom: top + height, width },
      ),
    );
  const fade: [number, number] | null =
    box && box.bottom > box.top ? [FADE_TOP / (box.bottom - box.top), FADE_BOTTOM / (box.bottom - box.top)] : null;

  return (
    <Page>
      <View style={[styles.head, { paddingTop: insets.top + 14 }]}>
        <Pressable onPress={back} hitSlop={14} accessibilityRole="button" accessibilityLabel={t(lang, "back")} style={styles.side}>
          <BackIcon color={ink} rtl={lang === "ar"} />
        </Pressable>
        <Text style={[styles.title, font("medium")]} accessibilityRole="header">
          {text.title}
        </Text>
        <View style={styles.side} />
      </View>
      <View ref={area as never} style={styles.area} onLayout={measure}>
        <ScrollView style={fade && edgeMask(fade)} contentContainerStyle={[styles.prose, { paddingBottom: insets.bottom + 60 }]}>
          <View style={styles.column}>
            <Paragraph text={text.lead} lang={lang} style={[styles.lead, font()]} />
            {note ? <Text style={[styles.meta, font(), { fontSize: captionSize(lang) }]}>{note}</Text> : <View style={styles.gap} />}
            {text.sections.map((section) => (
              <View key={section.title}>
                <Text style={[styles.h3, font("medium")]} accessibilityRole="header">
                  {section.title}
                </Text>
                {section.body.map((p) => (
                  <Paragraph key={p} text={p} lang={lang} style={[styles.p, font()]} />
                ))}
              </View>
            ))}
            <View style={[styles.pages, { borderTopColor: palette.sep }]}>
              {PAGES.filter((other) => other !== page).map((other) => (
                <Link
                  key={other}
                  href={paths[other](lang)}
                  style={[styles.link, styles.pageLink, font("medium"), { textDecorationColor: palette.line }]}
                >
                  {t(lang, other)}
                </Link>
              ))}
            </View>
          </View>
        </ScrollView>
        {box && fade && <Edges top={box.top} bottom={box.bottom} width={box.width} fade={fade} />}
      </View>
    </Page>
  );
}

/** A paragraph whose links sit in its text: a page of Bisawt's opens in the reader's language, an address in the browser or the mail app. */
function Paragraph({ text, lang, style }: { text: string; lang: Lang; style: StyleProp<TextStyle> }) {
  const { palette } = useTheme();
  return (
    <Text style={style}>
      {runs(text).map((run, i) =>
        run.href === undefined ? (
          run.text
        ) : (
          <Link
            key={i}
            href={run.href.startsWith("/") ? `/${lang}${run.href}` : run.href}
            {...(run.href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            style={[styles.link, { textDecorationColor: palette.line }]}
          >
            {run.text}
          </Link>
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: GUTTER, paddingBottom: 12 },
  side: { width: 22, height: 44, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, textAlign: "center", flexShrink: 1 },
  area: { flex: 1 },
  prose: { paddingHorizontal: GUTTER, paddingTop: 18, alignItems: "center" },
  column: { width: "100%", maxWidth: 640 },
  lead: { fontSize: 16, lineHeight: 30, marginBottom: 8 },
  meta: { opacity: MUTED, marginBottom: 22 },
  gap: { height: 14 },
  h3: { fontSize: 15, marginTop: 22, marginBottom: 6 },
  p: { fontSize: 14, lineHeight: 27, marginBottom: 10 },
  link: { textDecorationLine: "underline" },
  pages: { flexDirection: "row", flexWrap: "wrap", columnGap: 22, rowGap: 12, marginTop: 28, paddingTop: 18, borderTopWidth: 1 },
  pageLink: { fontSize: 14 },
});
