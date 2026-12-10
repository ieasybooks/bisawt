import { describe, expect, test } from "vitest";
import { harfbuzzShaper, widthsInUnits } from "./harfbuzz.ts";
import { naturalLine, type Line } from "./justify.ts";
import { breakLines, setLines, withAyahEnd } from "./lines.ts";
import { measureWords, wordsAt, type Shaper, type Words } from "./measure.ts";

// DigitalKhatt's text of 1:7, 2:6 and 2:255.
const AYAT = [
  withAyahEnd(`صِرَٰطَ ٱلَّذِينَ ا͏ٔ͏َنْعَمْتَ عَلَيْهِمْ غَيْرِ ٱلْمَغْضُوبِ عَلَيْهِمْ وَلَا ٱلضَّا͏ٓلِّينَ`, 7),
  withAyahEnd(`إ͏ِنَّ ٱلَّذِينَ كَفَرُوا۟ سَوَا͏ٓءٌ عَلَيْهِمْ ءَا͏ٔ͏َنذَرْتَهُمْ ا͏ٔ͏َمْ لَمْ تُنذِرْهُمْ لَا يُو͏ٔ͏ْمِنُونَ`, 6),
  withAyahEnd(
    `ٱللَّهُ لَا͏ٓ إ͏ِلَٰهَ إ͏ِلَّا هُوَ ٱلْحَيُّ ٱلْقَيُّومُۚ لَا تَا͏ٔ͏ْخُذُهُۥ سِنَةࣱ وَلَا نَوْمࣱۚ لَّهُۥ مَا فِي ٱلسَّمَٰوَٰتِ وَمَا فِي ٱلْا͏ٔ͏َرْضِۗ مَن ذَا ٱلَّذِي يَشْفَعُ عِندَهُۥٓ إ͏ِلَّا بِإ͏ِذْنِهِۦۚ يَعْلَمُ مَا بَيْنَ ا͏ٔ͏َيْدِيهِمْ وَمَا خَلْفَهُمْۖ وَلَا يُحِيطُونَ بِشَيْءࣲ مِّنْ عِلْمِهِۦٓ إ͏ِلَّا بِمَا شَا͏ٓءَۚ وَسِعَ كُرْسِيُّهُ ٱلسَّمَٰوَٰتِ وَٱلْا͏ٔ͏َرْضَۖ وَلَا يَـٔ͏ُودُهُۥ حِفْظُهُمَاۚ وَهُوَ ٱلْعَلِيُّ ٱلْعَظِيمُ`,
    255,
  ),
];
const BASMALA = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
/** DigitalKhatt's end-of-ayah mark, U+06DD, which comes before the ayah's number. */
const AYAH_END = "\u06DD";

const SIZES = [22, 26, 30];
const WIDTHS = [280, 345, 400];
const shapers = new Map(SIZES.map((size) => [size, harfbuzzShaper(size)]));
const layouts = SIZES.flatMap((size) =>
  WIDTHS.flatMap((width) =>
    AYAT.map((text) => {
      const shaper = shapers.get(size)!;
      const words = measureWords(text, shaper);
      return { size, width, text, words, lines: setLines(words, breakLines(words, width), width, shaper) };
    }),
  ),
);

/** The width Skia draws: each word shaped with its own features, then the spaces. */
function drawnWidth(line: Line, size: number): number {
  const shaper = shapers.get(size)!;
  let start = 0;
  let width = line.spaces.reduce((sum, space) => sum + space, 0);
  for (const word of line.text.split(" ")) {
    const own = new Map([...line.features].filter(([i]) => i >= start && i < start + word.length).map(([i, set]) => [i - start, set]));
    width += shaper.width(word, own);
    start += word.length + 1;
  }
  return width;
}

describe("setLines", () => {
  test("keeps the ayah's text, word for word", () => {
    for (const { text, lines } of layouts) expect(lines.map((line) => line.text).join(" ")).toBe(text);
  });

  test("justified lines fill the width", () => {
    for (const { size, width, lines } of layouts) {
      for (const line of lines.slice(0, -1)) {
        expect(line.justified).toBe(true);
        expect(drawnWidth(line, size)).toBeCloseTo(width, 2);
      }
    }
  });

  test("letters stretch, and gaps never narrow", () => {
    let stretched = 0;
    for (const { words, lines } of layouts) {
      let word = 0;
      for (const line of lines) {
        line.spaces.forEach((space, i) => expect(space).toBeGreaterThanOrEqual(words.gaps[word + i]! - 1e-9));
        word += line.spaces.length + 1;
        if (line.features.size) stretched++;
      }
    }
    expect(stretched).toBeGreaterThan(layouts.length);
  });

  test("an ayah's last line keeps its natural width and spacing", () => {
    for (const { size, width, words, lines } of layouts) {
      const last = lines[lines.length - 1]!;
      expect(last.justified).toBe(false);
      expect(last.features.size).toBe(0);
      expect(last.spaces).toEqual(words.gaps.slice(words.gaps.length - last.spaces.length));
      expect(last.width).toBeLessThanOrEqual(width);
      expect(drawnWidth(last, size)).toBeCloseTo(last.width, 2);
    }
  });
});

test("a stretch is told from the shaper's own measure, whatever measured the words", () => {
  // Skia measures in 32-bit floats; the words come with HarfBuzz's widths, scaled in doubles.
  for (const { size, width, text, lines } of layouts) {
    const skia: Shaper = { width: (part, features) => Math.fround(shapers.get(size)!.width(part, features)) };
    const kept = wordsAt(text, widthsInUnits(text), size);
    const own = measureWords(text, skia);
    const breaks = breakLines(kept, width);
    expect(breaks).toHaveLength(lines.length);
    const features = (words: Words) => setLines(words, breaks, width, skia).map((line) => [...line.features]);
    expect(features(kept)).toEqual(features(own));
  }
});

test("natural gaps keep the font's kerning between words", () => {
  // The basmala's meem tucks its tail toward ٱللَّهِ: that gap is narrower than a space.
  const shaper = shapers.get(26)!;
  const words = measureWords(BASMALA, shaper);
  expect(words.gaps[0]).toBeLessThan(words.space);
  expect(naturalLine(words, 0, words.text.length).width).toBeCloseTo(shaper.width(BASMALA), 2);
});

describe("breakLines", () => {
  test("fills each line as far as it goes, keeping the ayah's end with its last word", () => {
    for (const { width, words } of layouts) {
      const lines = breakLines(words, width);
      expect(lines[0]![0]).toBe(0);
      expect(lines[lines.length - 1]![1]).toBe(words.text.length);
      lines.forEach(([start, end], i) => {
        expect(naturalLine(words, start, end).width).toBeLessThanOrEqual(width);
        expect(words.text[start]!.startsWith(AYAH_END)).toBe(false);
        const next = lines[i + 1];
        if (next) {
          expect(next[0]).toBe(end);
          const unitEnd = words.text[end + 1]?.startsWith(AYAH_END) ? end + 2 : end + 1;
          expect(naturalLine(words, start, unitEnd).width).toBeGreaterThan(width);
        }
      });
    }
  });
});

test("withAyahEnd puts the mark after a space, with the number in Arabic-Indic digits", () => {
  expect(withAyahEnd("ٱلْعَظِيمُ", 255)).toBe("ٱلْعَظِيمُ \u06DD\u0662\u0665\u0665");
});

test("words measured once in the font's units, whole, are those measured at each size", () => {
  for (const text of [...AYAT, BASMALA]) {
    const units = widthsInUnits(text);
    expect(units.flat().every(Number.isInteger)).toBe(true);
    for (const [size, shaper] of shapers) {
      const kept = wordsAt(text, units, size);
      const measured = measureWords(text, shaper);
      expect(kept.text).toEqual(measured.text);
      kept.widths.forEach((w, i) => expect(w).toBeCloseTo(measured.widths[i]!, 6));
      kept.gaps.forEach((gap, i) => expect(gap).toBeCloseTo(measured.gaps[i]!, 6));
      expect(kept.space).toBeCloseTo(measured.space, 6);
    }
  }
});
