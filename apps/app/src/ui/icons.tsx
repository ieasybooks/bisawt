// The mocks' icons, drawn the same on every platform.
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { MUTED } from "../theme";

type Props = { color: string };

export function SearchIcon({ color, size = 22 }: Props & { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round">
      <Circle cx={11} cy={11} r={6.5} />
      <Path d="m16 16 4 4" />
    </Svg>
  );
}

/** The small chevron after the reciter's name. */
export function ChevronIcon({ color }: Props) {
  const size = 16;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeOpacity={MUTED}
      strokeWidth={2}
      strokeLinecap="round"
    >
      <Path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

/** Closes the ayat page: the page goes back down. */
export function DownIcon({ color }: Props) {
  const size = 22;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

/** Back, pointing the way the reading direction came from. */
export function BackIcon({ color, rtl }: Props & { rtl: boolean }) {
  const size = 22;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Path d={rtl ? "M9 5l7 7-7 7" : "M15 5l-7 7 7 7"} />
    </Svg>
  );
}

export function DotsIcon({ color }: Props) {
  return (
    <View style={styles.dots}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.dot, { backgroundColor: color }]} />
      ))}
    </View>
  );
}

/** Play points right in both languages: media controls aren't mirrored for right-to-left. */
export function PlayIcon({ color }: Props) {
  const size = 24;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" transform="translate(-1 0)" />
    </Svg>
  );
}

export function PauseIcon({ color }: Props) {
  const size = 24;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Rect x={7} y={5} width={3.6} height={14} rx={1} />
      <Rect x={13.4} y={5} width={3.6} height={14} rx={1} />
    </Svg>
  );
}

export function StarIcon({ color, on }: Props & { on: boolean }) {
  const size = 20;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={on ? color : "none"} stroke={color} strokeWidth={1.5} strokeLinejoin="round">
      <Path d="M12 3.8l2.5 5.1 5.6.8-4.05 3.95.96 5.6L12 16.6l-5.01 2.65.96-5.6L3.9 9.7l5.6-.8z" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  dots: { width: 22, flexDirection: "row", justifyContent: "center", gap: 4 },
  dot: { width: 4.5, height: 4.5, borderRadius: 2.25 },
});
