import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { t, type Lang } from "../i18n";
import { MUTED, SECONDARY, useTheme } from "../theme";
import { captionSize, uiFont } from "../ui/fonts";
import { PauseIcon, PlayIcon } from "../ui/icons";

const R = 34;
const C = 2 * Math.PI * R;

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
  const font = { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: palette.ink };
  return (
    <View style={styles.foot}>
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
          <Circle cx={45} cy={45} r={R} fill="none" stroke={palette.line} strokeWidth={1.5} />
          {progress > 0.002 && (
            <Circle
              cx={45}
              cy={45}
              r={R}
              fill="none"
              stroke={palette.ink}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeDasharray={`${C} ${C}`}
              strokeDashoffset={C * (1 - Math.min(1, progress))}
            />
          )}
        </Svg>
        {playing ? <PauseIcon color={palette.ink} /> : <PlayIcon color={palette.ink} />}
      </Pressable>
      <View style={styles.under}>
        {note ? (
          <View style={[styles.note, { backgroundColor: palette.line }]}>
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
  ring: { width: 66, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center" },
  track: { position: "absolute", left: -12, top: -12 },
  // Tall enough for a line of Noto Kufi at 13: in a shorter box Android scattered the dots of its letters.
  under: { marginTop: 8, height: 24, justifyContent: "center", alignItems: "center" },
  // The time counts every second: tabular figures keep the centred line from shifting as it does.
  line: { fontVariant: ["tabular-nums"] },
  // The pill is a box of its own with the text set in it: as the text's own background, clipped to its
  // corners, Android cut off the bottom of Noto Kufi's letters, which reach below the line it measures.
  note: { height: 24, borderRadius: 12, paddingHorizontal: 12, justifyContent: "center" },
  noteText: { lineHeight: 24, includeFontPadding: false },
});
