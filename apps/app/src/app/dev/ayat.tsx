// Draws Al-Fatiha and Al-Baqarah 1–30 justified at reading size and times the
// layout, to try DigitalKhatt's justification on phones before the ayat page.
import { ayahEnd, breakLines, justifyLine, measureWords, naturalLine, type Line, type Shaper } from "@bisawt/justify";
import { Canvas, Paragraph, Skia, useFonts, type SkParagraph, type SkTypefaceFontProvider } from "@shopify/react-native-skia";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FAMILY, LAYOUT_WIDTH, skiaText } from "../../ayat/skia";
import sample from "../../dev/sample-ayat.json";

const FONT_SIZE = 26;
const PADDING = 24;
const LIT = "1:7";
const INK = "#1d2733";
const DIM = "rgba(29, 39, 51, 0.38)";

type Block = { key: string; portion: string; text: string };

const BLOCKS: Block[] = [
  ...sample.fatiha.map((text, i) => ({ key: `1:${i + 1}`, portion: "Al-Fatiha", text: `${text} ${ayahEnd(i + 1)}` })),
  { key: "basmala", portion: "Al-Baqarah 1–30", text: sample.basmala },
  ...sample.baqarah.map((text, i) => ({ key: `2:${i + 1}`, portion: "Al-Baqarah 1–30", text: `${text} ${ayahEnd(i + 1)}` })),
];

type Run = { ms: number; measureMs: number; portions: Map<string, number>; justified: number[]; lines: Line[][] };

function layOut(shaper: Shaper, width: number): Run {
  const run: Run = { ms: 0, measureMs: 0, portions: new Map(), justified: [], lines: [] };
  for (const block of BLOCKS) {
    const start = performance.now();
    const words = measureWords(block.text, shaper);
    const ranges = breakLines(words, width);
    run.measureMs += performance.now() - start;
    run.lines.push(
      ranges.map(([first, end], i) => {
        if (i === ranges.length - 1) return naturalLine(words, first, end);
        const t = performance.now();
        const line = justifyLine(words, first, end, width, shaper);
        run.justified.push(performance.now() - t);
        return line;
      }),
    );
    const ms = performance.now() - start;
    run.portions.set(block.portion, (run.portions.get(block.portion) ?? 0) + ms);
    run.ms += ms;
  }
  return run;
}

type Drawn = { paragraph: SkParagraph; x: number };
type Result = { summary: string[]; ayat: Drawn[][]; pitch: number };

function measure(fonts: SkTypefaceFontProvider, columnWidth: number, fontMs: number): Result {
  const cold = layOut(skiaText(fonts, FONT_SIZE).shaper, columnWidth);
  const text = skiaText(fonts, FONT_SIZE);
  const again = layOut(text.shaper, columnWidth);

  const start = performance.now();
  let edge = 0;
  let tallest = 0;
  const ayat = again.lines.map((lines, a) =>
    lines.map((line) => {
      const paragraph = text.paragraph(line, Skia.Color(BLOCKS[a]!.key === LIT ? INK : DIM));
      const drawn = paragraph.getLongestLine();
      if (line.justified) edge = Math.max(edge, Math.abs(drawn - columnWidth));
      tallest = Math.max(tallest, paragraph.getHeight());
      return { paragraph, x: line.justified ? PADDING + columnWidth - drawn : PADDING + (columnWidth - drawn) / 2 };
    }),
  );
  const drawMs = performance.now() - start;
  const pitch = text.lineHeight;

  const lines = again.lines.flat();
  const stretched = lines.filter((line) => line.features.size > 0).length;
  const summary = [
    `${Platform.OS} ${__DEV__ ? "debug" : "release"} · ${FONT_SIZE} px · ${columnWidth.toFixed(0)} pt wide`,
    `${BLOCKS.length} blocks, ${lines.length} lines: ${again.justified.length} justified (${stretched} with stretched letters)`,
    `font load ${fontMs.toFixed(0)} ms`,
    `layout cold ${cold.ms.toFixed(0)} ms (measuring ${cold.measureMs.toFixed(0)}) · again ${again.ms.toFixed(0)} ms (measuring ${again.measureMs.toFixed(0)})`,
    `justified line, cold: ${stats(cold.justified)}`,
    `justified line, again: ${stats(again.justified)}`,
    ...[...again.portions].map(
      ([portion, ms]) => `${portion}: cold ${cold.portions.get(portion)!.toFixed(0)} ms · again ${ms.toFixed(0)} ms`,
    ),
    `paragraphs to draw ${drawMs.toFixed(0)} ms · widest edge miss ${edge.toFixed(2)} px · tallest line ${tallest.toFixed(1)} of ${pitch.toFixed(1)} px`,
  ];
  console.log(`[ayat-timing] ${JSON.stringify({ summary, cold: cold.justified, again: again.justified })}`);
  return { summary, ayat, pitch };
}

function stats(ms: number[]): string {
  const sorted = [...ms].sort((a, b) => a - b);
  const mean = ms.reduce((sum, t) => sum + t, 0) / ms.length;
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))]!;
  return `mean ${mean.toFixed(1)} · p95 ${p95.toFixed(1)} · max ${sorted[sorted.length - 1]!.toFixed(1)} ms`;
}

export default function AyatDev() {
  const mounted = useRef(performance.now());
  const fonts = useFonts({ [FAMILY]: [require("@bisawt/justify/madina.otf")] });
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { page } = useLocalSearchParams<{ page?: string }>();
  const scroll = useRef<ScrollViewInstance>(null);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (fonts) setResult(measure(fonts, width - 2 * PADDING, performance.now() - mounted.current));
  }, [fonts, width]);

  useEffect(() => {
    if (result) scroll.current?.scrollTo({ y: Number(page ?? 0) * (height - insets.top - insets.bottom - 40), animated: false });
  }, [result, page, height, insets]);

  return (
    <ScrollView ref={scroll} style={styles.page} contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 24 }}>
      {result ? (
        <>
          <View style={styles.summary}>
            {result.summary.map((line) => (
              <Text key={line} style={styles.summaryLine}>
                {line}
              </Text>
            ))}
          </View>
          {result.ayat.map((lines, a) => (
            <Canvas key={BLOCKS[a]!.key} style={{ width, height: lines.length * result.pitch, marginBottom: FONT_SIZE * 0.5 }}>
              {lines.map(({ paragraph, x }, i) => (
                <Paragraph key={i} paragraph={paragraph} x={x} y={i * result.pitch} width={LAYOUT_WIDTH} />
              ))}
            </Canvas>
          ))}
        </>
      ) : (
        <Text style={styles.summaryLine}>Loading…</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f7f3ea" },
  summary: { paddingHorizontal: 16, paddingBottom: 16 },
  summaryLine: { fontSize: 11, lineHeight: 15, color: "#3b4450", fontVariant: ["tabular-nums"] },
});
