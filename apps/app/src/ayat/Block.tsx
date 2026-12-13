// One block of the ayat page, the basmala or an ayah: a button that plays it,
// lit while it is recited, dim otherwise and less so while the page is browsed,
// holding its drawing or, on the web until Skia draws, its plain text in the
// same lines.
import { memo, useEffect, useRef, type ReactNode, type Ref } from "react";
import { Animated, Platform, Pressable, StyleSheet, Text, View, type ViewInstance } from "react-native";
import { chosen } from "../ui/a11y";
import { MADINA } from "../ui/fonts";
import { ease, useReduceMotion } from "../ui/motion";
import type { Drawing } from "./draw";
import type { PlainLine } from "./layout";
import { blockHeight, PITCH } from "./pitch";

const web = Platform.OS === "web";

const DIM = 0.3;
const BROWSING = 0.55;

export const Block = memo(function Block({
  i,
  plain,
  label,
  state,
  width,
  gap,
  fontSize,
  ink,
  drawing,
  visible,
  pressRef,
  onPress,
  onFocus,
}: {
  i: number;
  /** Its lines, while the web's plain text stands in for the drawing. */
  plain: readonly PlainLine[] | undefined;
  label: string;
  state: "lit" | "dim" | "browsing";
  width: number;
  gap: number;
  fontSize: number;
  ink: string;
  drawing: Drawing | null;
  visible: boolean;
  pressRef?: Ref<ViewInstance>;
  onPress(i: number): void;
  /** A keyboard reaching the ayah, which scrolls the page to it. */
  onFocus(): void;
}) {
  const opacity = useRef(new Animated.Value(state === "lit" ? 1 : DIM)).current;
  const reduce = useReduceMotion();
  const target = state === "lit" ? 1 : state === "browsing" ? BROWSING : DIM;
  // Only blocks near the screen fade; the rest change at once, unseen.
  const near = useRef(visible);
  near.current = visible;
  useEffect(() => {
    if (reduce || !near.current) return opacity.setValue(target);
    const animation = Animated.timing(opacity, {
      toValue: target,
      duration: state === "browsing" ? 300 : 900,
      easing: ease,
      useNativeDriver: !web,
    });
    animation.start();
    return () => animation.stop();
  }, [target, state, reduce, opacity]);

  const press = () => {
    // Tapping the lit ayah plays it again: it dips and comes back, so the tap shows.
    if (state === "lit" && !reduce)
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 210, useNativeDriver: !web }),
        Animated.timing(opacity, { toValue: 1, duration: 390, useNativeDriver: !web }),
      ]).start();
    onPress(i);
  };

  let content: ReactNode;
  if (drawing) content = visible ? drawing.draw(i) : <View style={{ height: drawing.height(i) }} />;
  else content = <Plain lines={plain!} width={width} fontSize={fontSize} ink={ink} />;
  return (
    <Animated.View style={{ opacity, marginBottom: gap, width }}>
      <Pressable
        ref={pressRef}
        onPress={press}
        onFocus={onFocus}
        accessibilityRole="button"
        accessibilityLabel={label}
        // Not on Android, which says "unselected" over the recitation as the lit ayah moves on from the one in focus.
        {...(Platform.OS === "android" ? {} : chosen(state === "lit"))}
      >
        {/* A touch is the button's, not its text's: a browser sends a touch's end to the element it began on, and the
            drawing replacing the plain text, or a block coming near the screen, would take that away mid-tap. */}
        <View pointerEvents="none">{content}</View>
      </Pressable>
    </Animated.View>
  );
});

/**
 * The web's plain text while Skia loads, set as the drawing will be: its lines,
 * PITCH apart in a block as tall, each justified across the column or centred
 * as drawn. When the drawing takes its place, only the spacing within its
 * lines changes, from wider spaces to the drawing's stretched letters.
 */
function Plain({ lines, width, fontSize, ink }: { lines: readonly PlainLine[]; width: number; fontSize: number; ink: string }) {
  // Centred, the lines sit as the drawing's do: each PITCH tall, in the middle of New Madina's own line.
  return (
    <View style={{ height: blockHeight(lines.length, fontSize), justifyContent: "center" }}>
      {lines.map((line, n) => (
        <Text
          key={n}
          style={[styles.plain, { width, fontSize, lineHeight: PITCH * fontSize, color: ink }, line.justified && styles.across]}
        >
          {line.text}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Each letter at its own width, as Skia sets it: a browser that hints the font (Chrome on Linux) rounds each to whole
  // pixels, which widens a line past the column. A line that still comes out wider runs past rather than breaking again.
  plain: {
    fontFamily: MADINA,
    textAlign: "center",
    writingDirection: "rtl",
    ...({ textRendering: "geometricPrecision", whiteSpace: "nowrap" } as object),
  },
  across: { textAlign: "justify", ...({ textAlignLast: "justify" } as object) },
});
