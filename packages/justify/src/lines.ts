import { justifyLine, naturalLine, type Line } from "./justify.ts";
import { measureWords, type Shaper, type Words } from "./measure.ts";

/** DigitalKhatt writes an ayah's end as U+06DD followed by its number in Arabic-Indic digits. */
const AYAH_END = "\u06DD";

/** The mark that ends ayah `number`, to put after its last word and a space. */
export function ayahEnd(number: number): string {
  return AYAH_END + String(number).replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit)));
}

/** Fills lines with as many words as fit in `width` at natural spacing; the ayah's end stays with its last word. Gives each line's [start, end). */
export function breakLines(words: Words, width: number): [number, number][] {
  const lines: [number, number][] = [];
  let start = 0;
  let lineWidth = 0;
  for (let i = 0; i < words.text.length; i++) {
    const glued = words.text[i + 1]?.startsWith(AYAH_END) ?? false;
    const unit = glued ? words.widths[i]! + words.gaps[i]! + words.widths[i + 1]! : words.widths[i]!;
    if (i > start && lineWidth + words.gaps[i - 1]! + unit > width) {
      lines.push([start, i]);
      start = i;
    }
    lineWidth = i > start ? lineWidth + words.gaps[i - 1]! + unit : unit;
    if (glued) i++;
  }
  lines.push([start, words.text.length]);
  return lines;
}

/** An ayah set in `width`: every line justified but the last, which keeps its natural width. */
export function layoutAyah(text: string, width: number, shaper: Shaper): Line[] {
  const words = measureWords(text, shaper);
  const lines = breakLines(words, width);
  return lines.map(([start, end], i) =>
    i < lines.length - 1 ? justifyLine(words, start, end, width, shaper) : naturalLine(words, start, end),
  );
}
