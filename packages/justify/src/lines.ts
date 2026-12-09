import { justifyLine, naturalLine, type Line } from "./justify.ts";
import type { Shaper, Words } from "./measure.ts";

/** DigitalKhatt writes an ayah's end as U+06DD followed by its number in Arabic-Indic digits. */
const AYAH_END = "\u06DD";

/** An ayah's text and the mark that ends it, after a space, so breakLines keeps the mark with the last word. */
export function withAyahEnd(text: string, number: number): string {
  return `${text} ${AYAH_END}${String(number).replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit)))}`;
}

/** Text `withAyahEnd` wrote, for a browser's own line breaking: the mark held to the last word, as breakLines holds it. */
export const keepAyahEnd = (text: string) => text.replace(` ${AYAH_END}`, `\u00A0${AYAH_END}`);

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

/** The lines `breakLines` gave, set in `width`: every line justified but an ayah's last, which keeps its natural width. */
export function setLines(words: Words, lines: [number, number][], width: number, shaper: Shaper): Line[] {
  return lines.map(([start, end], i) =>
    i < lines.length - 1 ? justifyLine(words, start, end, width, shaper) : naturalLine(words, start, end),
  );
}
