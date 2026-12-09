import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View, type ViewInstance } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { t, type Lang } from "../i18n";
import { lineOf, MUTED, SECONDARY, useTheme } from "../theme";
import { colourAt, inkOn } from "../theme/sky";
import { captionSize, uiFont } from "../ui/fonts";
import { PauseIcon, PlayIcon } from "../ui/icons";

const R = 34;
const C = 2 * Math.PI * R;
/** The ring's button, the gap under it, and the line's box, top to bottom. */
const BUTTON = 66;
const GAP = 8;
const LINE = 24;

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
  line: [string, string] | null;
  note: string | null;
  lang: Lang;
}) {
  const { palette } = useTheme();
  const rtl = lang === "ar";
  // The theme's ink is chosen for the top of the page; at dawn and sunset the horizon behind the ring
  // glows too bright for it. The ring and its line take an ink that reads on the sky behind them: the
  // line's text at 4.5:1 in its middle, the ring's stroke at 3:1 from its top to its bottom. When no one
  // ink reads on both, each takes its own.
  const page = useWindowDimensions().height;
  const foot = useRef<ViewInstance>(null);
  const [top, setTop] = useState<number | null>(null);
  const measure = () => foot.current?.measureInWindow((_, y) => setTop(y));
  // A taller or shorter window moves the ring without changing its own layout.
  useEffect(() => void measure(), [page]);
  let ink = palette.ink;
  let ringInk = palette.ink;
  if (top !== null && page > 0) {
    const at = (offset: number) => colourAt(palette, (top + offset) / page);
    const text = [[at(BUTTON + GAP + LINE / 2), 4.5]] as const;
    // The stroke runs from 2 px above the button to 2 px below it.
    const stroke = Array.from({ length: 8 }, (_, i) => [at(-2 + (i * (BUTTON + 4)) / 7), 3] as const);
    const both = inkOn(palette.ink, [...text, ...stroke]);
    ink = both ?? inkOn(palette.ink, text) ?? ink;
    ringInk = both ?? inkOn(palette.ink, stroke) ?? ringInk;
  }
  const font = { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: ink };
  return (
    <View ref={foot} style={styles.foot} onLayout={measure}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={t(lang, playing ? "pause" : "play")}
        style={styles.ring}
        hitSlop={12}
      >
        <Svg
          width={90}
          height={90}
          viewBox="0 0 90 90"
          style={[styles.track, { transform: rtl ? [{ scaleX: -1 }, { rotate: "-90deg" }] : [{ rotate: "-90deg" }] }]}
        >
          <Circle cx={45} cy={45} r={R} fill="none" stroke={lineOf(ringInk)} strokeWidth={1.5} />
          {progress > 0.002 && (
            <Circle
              cx={45}
              cy={45}
              r={R}
              fill="none"
              stroke={ringInk}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeDasharray={`${C} ${C}`}
              strokeDashoffset={C * (1 - Math.min(1, progress))}
            />
          )}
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
          line && (
            <Text style={[styles.line, font]} numberOfLines={1}>
              <Text style={{ opacity: SECONDARY }}>{line[0]}</Text>
              <Text style={{ opacity: MUTED }}>{`  ·  ${line[1]}`}</Text>
            </Text>
          )
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  foot: { alignItems: "center" },
  ring: { width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: "center", justifyContent: "center" },
  track: { position: "absolute", left: -12, top: -12 },
  // Tall enough for a line of Noto Kufi at 13: in a shorter box Android scattered the dots of its letters.
  under: { marginTop: GAP, height: LINE, justifyContent: "center", alignItems: "center" },
  // The time counts every second: tabular figures keep the centred line from shifting as it does.
  line: { fontVariant: ["tabular-nums"] },
  // The pill is a box of its own with the text set in it: as the text's own background, clipped to its
  // corners, Android cut off the bottom of Noto Kufi's letters, which reach below the line it measures.
  note: { height: LINE, borderRadius: LINE / 2, paddingHorizontal: 12, justifyContent: "center" },
  noteText: { lineHeight: LINE, includeFontPadding: false },
});
