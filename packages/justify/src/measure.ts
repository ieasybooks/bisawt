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
