import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Svg from "react-native-svg";
import { t, type Lang } from "../i18n";
import { lineOf, MUTED, SECONDARY, useTheme } from "../theme";
import { spoken } from "../ui/a11y";
import { Arc } from "../ui/Arc";
import { captionSize, FIXED_SCALE, uiFont } from "../ui/fonts";
import { PauseIcon, PlayIcon } from "../ui/icons";
import { useWindowPlace } from "../ui/viewport";
import { BOX, BUTTON, GAP, LINE, RADIUS, ringInks, STROKE } from "./ringInks";

const LINE_ID = "ring-line";

/**
 * The ring: it only plays and pauses, and fills clockwise as the surah goes.
 * Under it, where the recitation is, or a note in its place. Screen readers
 * hear the line with the ring, as how far it has filled.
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
  // The ring and its line take an ink that reads on the sky behind them, once they know where they sit.
  const { ref, onLayout, place } = useWindowPlace();
  const inks = place ? ringInks(palette, place.top, place.page) : { ring: palette.ink, line: palette.ink };
  const ink = inks.line;
  const ringInk = inks.ring;
  const font = { fontFamily: uiFont(lang), fontSize: captionSize(lang), color: ink };
  return (
    <View ref={ref} style={styles.foot} onLayout={onLayout}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={t(lang, playing ? "pause" : "play")}
        {...(Platform.OS === "web" ? { "aria-describedby": LINE_ID } : { accessibilityValue: { text: spoken(lang, ...line) } })}
        style={styles.ring}
        hitSlop={12}
      >
        <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`} style={styles.track}>
          <Arc cx={BOX / 2} cy={BOX / 2} r={RADIUS} p={progress} ink={ringInk} track={lineOf(ringInk)} width={STROKE} trackWidth={1.5} />
        </Svg>
        {playing ? <PauseIcon color={ringInk} /> : <PlayIcon color={ringInk} rtl={lang === "ar"} />}
      </Pressable>
      <View style={styles.under}>
        {note ? (
          <View style={[styles.note, { backgroundColor: lineOf(ink) }]}>
            <Text style={[font, styles.noteText]} numberOfLines={1} maxFontSizeMultiplier={FIXED_SCALE}>
              {note}
            </Text>
          </View>
        ) : (
          <Text style={[styles.line, font]} numberOfLines={1} nativeID={LINE_ID} aria-hidden maxFontSizeMultiplier={FIXED_SCALE}>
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
