// A page of prose, from About in the ⋯ sheet: its title beside a back arrow,
// a lead and the line under it, its sections, then the other three pages.
import Constants from "expo-constants";
import { Link, useRouter } from "expo-router";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { digits, t, type Lang } from "../i18n";
import { useLang } from "../lang";
import { titleOf } from "../pages";
import { goBack, paths } from "../paths";
import { MUTED, useTheme } from "../theme";
import { captionSize, uiFont } from "../ui/fonts";
import { Faded } from "../ui/Faded";
import { BackIcon } from "../ui/icons";
import { BAR_BUTTON, BAR_TOP, GUTTER, Page } from "../ui/Page";
import { useTitle } from "../ui/title";
import { PAGES, TEXTS, UPDATED, runs, type PageName } from "./texts";

/** The web's heading levels: the page's title over its sections. The phones have one kind of heading. */
const level = (n: number) => (Platform.OS === "web" ? { "aria-level": n } : {});

/** How far the prose fades in under the top bar, and out at the bottom of the screen, as in the mocks. */
const FADE_TOP = 24;
const FADE_BOTTOM = 48;

export function TextPage({ page }: { page: PageName }) {
  const lang = useLang();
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
  useTitle(titleOf({ kind: "text", lang, name: page }));
  const font = (weight: "regular" | "medium" = "regular") => ({ fontFamily: uiFont(lang, weight), color: ink });

  return (
    <Page>
      <TitleBar title={text.title} />
      <Faded fade={[FADE_TOP, FADE_BOTTOM]} style={styles.area}>
        <ScrollView contentContainerStyle={[styles.prose, { paddingBottom: insets.bottom + 60 }]}>
          <View style={styles.column}>
            <Paragraph text={text.lead} lang={lang} style={[styles.lead, font()]} />
            {note ? <Text style={[styles.meta, font(), { fontSize: captionSize(lang) }]}>{note}</Text> : <View style={styles.gap} />}
            {text.sections.map((section) => (
              <View key={section.title}>
                <Text style={[styles.h3, font("medium")]} accessibilityRole="header" {...level(2)}>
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
                  {TEXTS[other][lang].title}
                </Link>
              ))}
            </View>
          </View>
        </ScrollView>
      </Faded>
    </Page>
  );
}

/** A page's title, the page's one heading on the web, beside the back arrow: back where the listener came from, or to the listen page. */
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
      <Text style={[styles.title, { fontFamily: uiFont(lang, "medium"), color: palette.ink }]} accessibilityRole="header" {...level(1)}>
        {title}
      </Text>
      <View style={BAR_BUTTON} />
    </View>
  );
}

/** A paragraph whose links sit in its text: a page of Bisawt's opens in the reader's language, an address in the browser or the mail app. */
function Paragraph({ text, lang, style }: { text: string; lang: Lang; style: StyleProp<TextStyle> }) {
  const { palette } = useTheme();
  return (
    <Text style={style}>
      {runs(text).map((run, i) =>
        run.page === undefined && run.href === undefined ? (
          run.text
        ) : (
          <Link
            key={i}
            href={run.page ? paths[run.page](lang) : run.href!}
            {...(run.href?.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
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
