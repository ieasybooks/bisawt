import { justifyLine, naturalLine, type Line } from "./justify.ts";
import type { Shaper, Words } from "./measure.ts";

/** DigitalKhatt writes an ayah's end as U+06DD followed by its number in Arabic-Indic digits. */
const AYAH_END = "\u06DD";

/** An ayah's text and the mark that ends it, after a space, so breakLines keeps the mark with the last word. */
export function withAyahEnd(text: string, number: number): string {
  return `${text} ${AYAH_END}${String(number).replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit)))}`;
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

/**
 * Whether line `i` of the lines `breakLines` gave is justified to `width`: all
 * but an ayah's last, which keeps its natural width, as does a line of one word
 * or one already as wide.
 */
export function justifies(words: Words, lines: readonly [number, number][], i: number, width: number): boolean {
  const [start, end] = lines[i]!;
  return i < lines.length - 1 && end - start > 1 && naturalLine(words, start, end).width < width;
}

/** The lines `breakLines` gave, set in `width`, justified where `justifies` says. */
export function setLines(words: Words, lines: [number, number][], width: number, shaper: Shaper): Line[] {
  return lines.map(([start, end], i) =>
    justifies(words, lines, i, width) ? justifyLine(words, start, end, width, shaper) : naturalLine(words, start, end),
  );
}
