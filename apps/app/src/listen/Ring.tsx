import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg from "react-native-svg";
import { t, type Lang } from "../i18n";
import { lineOf, MUTED, SECONDARY, useTheme } from "../theme";
import { colourAt, inkOn } from "../theme/sky";
import { Arc } from "../ui/Arc";
import { captionSize, uiFont } from "../ui/fonts";
import { PauseIcon, PlayIcon } from "../ui/icons";
import { useWindowPlace } from "../ui/viewport";

/** The ring's button, the gap under it, and the line's box, top to bottom. */
const BUTTON = 66;
const GAP = 8;
const LINE = 24;
/** The circle round the button's middle, and the square it is drawn in. */
const RADIUS = 34;
const STROKE = 2.2;
const BOX = 90;

/**
 * The ring: it only plays and pauses, and fills as the surah goes, the way the
 * page reads (right to left from the top in Arabic). Under it, where the
 * recitation is, or a note in its place.
 */
export function Ring({
  playing,
  progress,
  onToggle,
  line,
  note,
  lang,
}: {
  playing: boolean;
  progress: number;
  onToggle(): void;
  line: [string, string];
  note: string | null;
  lang: Lang;
}) {
  const { palette } = useTheme();
  // The theme's ink is chosen for the top of the page; at dawn and sunset the horizon behind the ring
  // glows too bright for it. The ring and its line take an ink that reads on the sky behind them: the
  // line's text at 4.5:1 in its middle, the ring's stroke at 3:1 from its top to its bottom. When no one
  // ink reads on both, each takes its own.
  const { ref, onLayout, place } = useWindowPlace();
  let ink = palette.ink;
  let ringInk = palette.ink;
  if (place) {
    const at = (offset: number) => colourAt(palette, (place.top + offset) / place.page);
    const text = [[at(BUTTON + GAP + LINE / 2), 4.5]] as const;
    const reach = RADIUS + STROKE / 2;
    const stroke = Array.from({ length: 8 }, (_, i) => [at(BUTTON / 2 - reach + (i * 2 * reach) / 7), 3] as const);
    const both = inkOn(palette.ink, [...text, ...stroke]);
    ink = both ?? inkOn(palette.ink, text) ?? ink;
    ringInk = both ?? inkOn(palette.ink, stroke) ?? ringInk;
  }
  const font = { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: ink };
  return (
    <View ref={ref} style={styles.foot} onLayout={onLayout}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={t(lang, playing ? "pause" : "play")}
        style={styles.ring}
        hitSlop={12}
      >
        <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`} style={styles.track}>
          <Arc
            cx={BOX / 2}
            cy={BOX / 2}
            r={RADIUS}
            p={progress}
            rtl={lang === "ar"}
            ink={ringInk}
            track={lineOf(ringInk)}
            width={STROKE}
            trackWidth={1.5}
          />
        </Svg>
        {playing ? <PauseIcon color={ringInk} /> : <PlayIcon color={ringInk} />}
      </Pressable>
      <View style={styles.under}>
        {note ? (
          <View style={[styles.note, { backgroundColor: lineOf(ink) }]}>
            <Text style={[font, styles.noteText]} numberOfLines={1}>
              {note}
            </Text>
          </View>
        ) : (
          <Text style={[styles.line, font]} numberOfLines={1}>
            <Text style={{ opacity: SECONDARY }}>{line[0]}</Text>
            <Text style={{ opacity: MUTED }}>{`  ·  ${line[1]}`}</Text>
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { alignItems: "center" },
  ring: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: "center", justifyContent: "center" },
  track: { position: "absolute", left: (BUTTON - BOX) / 2, top: (BUTTON - BOX) / 2 },
  // Tall enough for a line of Noto Kufi at 13: in a shorter box Android scattered the dots of its letters.
  under: { marginTop: GAP, height: LINE, justifyContent: "center", alignItems: "center" },
  // The time counts every second: tabular figures keep the centred line from shifting as it does.
  line: { fontVariant: ["tabular-nums"] },
  // The pill is a box of its own with the text set in it: as the text's own background, clipped to its
  // corners, Android cut off the bottom of Noto Kufi's letters, which reach below the line it measures.
  note: { height: LINE, borderRadius: LINE / 2, paddingHorizontal: 12, justifyContent: "center" },
  noteText: { lineHeight: LINE, includeFontPadding: false },
});
