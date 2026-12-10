/** An OpenType feature setting, the shape Skia's text styles take. */
export type Feature = { name: string; value: number };

/** Feature settings by character index. */
export type CharFeatures = ReadonlyMap<number, readonly Feature[]>;

/** Measures text in the New Madina font at one font size. */
export interface Shaper {
  /** Advance width of `text` with `features.get(i)` set on its character at index i. */
  width(text: string, features?: CharFeatures): number;
}

/** An ayah's words, measured. */
export type Words = {
  text: string[];
  widths: number[];
  /**
   * The natural gap after each word but the last: a space plus the font's
   * kerning between the two words (it tucks a final meem's tail toward the next
   * word, or makes room before a kaf), never below zero.
   */
  gaps: number[];
  /** A space's own width. */
  space: number;
};

export function measureWords(text: string, shaper: Shaper): Words {
  const words = text.split(" ");
  const widths = words.map((word) => shaper.width(word));
  const gaps = words.slice(1).map((next, i) => Math.max(0, shaper.width(`${words[i]} ${next}`) - widths[i]! - widths[i + 1]!));
  return { text: words, widths, gaps, space: shaper.width(" ") };
}

/** New Madina's em in its own units. */
export const UNITS_PER_EM = 1000;
/** A space in New Madina, in its units. */
const SPACE = 100;

/**
 * An ayah's words measured once in New Madina's units (widthsInUnits), as
 * packages/quran keeps them with the text: each word's width, and the gap after
 * each but the last.
 */
export type Widths = readonly [words: readonly number[], gaps: readonly number[]];

/**
 * `text`'s words at `fontSize`, from their Widths: the font scales with its
 * size, so they are measureWords' at every size, without shaping a word.
 */
export function wordsAt(text: string, [widths, gaps]: Widths, fontSize: number): Words {
  const scale = fontSize / UNITS_PER_EM;
  return { text: text.split(" "), widths: widths.map((w) => w * scale), gaps: gaps.map((gap) => gap * scale), space: SPACE * scale };
}
