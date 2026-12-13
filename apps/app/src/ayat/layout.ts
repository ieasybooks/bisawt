// A surah's ayat set for one column width and text size: each block (the
// basmala, then every ayah with its end mark) broken into lines. Its words come
// measured with the text, so the lines break at once, the same for the drawing
// as for the web's plain text before it. A line is justified only when it is
// first drawn. The web loads a surah's text only when it is shown.
import { hasBasmala, type Timing } from "@bisawt/catalog";
import { breakLines, justifies, setLines, withAyahEnd, wordsAt, type Line, type Shaper, type Widths, type Words } from "@bisawt/justify";
import { BASMALA, BASMALA_WIDTHS, loadSurahText, surahText, type SurahText } from "@bisawt/quran";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * What the page shows of a surah: the basmala (ayah 0) above all but
 * Al-Fatihah and At-Tawbah, then the ayat. `text` is set as drawn, an ayah's
 * with its end mark, and `widths` are its words'; `spoken` is what a screen
 * reader reads, without the mark.
 */
export type Block = { ayah: number; text: string; widths: Widths; spoken: string };

/**
 * The text as a screen reader gets it. DigitalKhatt writes a hamza or a mark
 * apart from its letter, behind a grapheme joiner («ا͏ٔ͏َ»), which keeps a
 * voice from reading the letter it makes (أ): without the joiners the two
 * join again. The madd sign keeps its joiner: on its alef it would join into
 * «آ», a hamza that isn't there («ٱلضَّا͏ٓلِّينَ» read as «ٱلضَّآلِّينَ»).
 */
const speech = (text: string) => text.replace(/\u034F(?!\u0653)/g, "").normalize("NFC");

export function blocksOf(surah: number, { ayat, widths }: SurahText): Block[] {
  const blocks = ayat.map((ayah, i) => ({ ayah: i + 1, text: withAyahEnd(ayah, i + 1), widths: widths[i]!, spoken: speech(ayah) }));
  const basmala = { ayah: 0, text: BASMALA, widths: BASMALA_WIDTHS, spoken: speech(BASMALA) };
  return hasBasmala(surah) ? [basmala, ...blocks] : blocks;
}

/** How long the web waits to ask again for a surah's text that didn't load, as with a connection that dropped. */
const RETRY_MS = 5000;

/** A surah's blocks, at once where its text is at hand (always on the phones); on the web null until it loads. */
export function useBlocks(surah: number): Block[] | null {
  const [tries, setTries] = useState(0);
  /** The surah last said not to load: said once, not at each try while the connection is down. */
  const said = useRef(0);
  const text = surahText(surah);
  useEffect(() => {
    if (text) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    loadSurahText(surah).then(
      () => live && setTries((n) => n + 1),
      (error: unknown) => {
        if (said.current !== surah) console.warn(`Surah ${surah}'s text didn't load`, error);
        said.current = surah;
        if (live) retry = setTimeout(() => setTries((n) => n + 1), RETRY_MS);
      },
    );
    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [surah, text, tries]);
  return useMemo(() => (text ? blocksOf(surah, text) : null), [surah, text]);
}

/**
 * The block lit for the player's ayah. Before the recitation reaches one, it is
 * what the recording says first: the basmala, or ayah 1 where the reciter
 * doesn't say it (Mahmoud Ali Al-Banna), so a basmala that won't be heard isn't lit.
 */
export function litBlock(surah: number, ayah: number | null, timing: Timing | undefined): number {
  if (ayah !== null) return ayah;
  return hasBasmala(surah) && timing?.basmala !== null ? 0 : 1;
}

/**
 * The Quran's widest word in ems, with the ayah's end mark that a line keeps with it: «ٱلْمُسْتَكْبِرِينَ ۝٢٣»
 * (An-Nahl 23). layout.test.ts finds it in the widths kept with the text.
 */
export const WIDEST = 5.102;

/** The largest text size for a column `width` wide: the widest word fits it whole, so every line does. */
export const largestSize = (width: number) => Math.floor(width / WIDEST);

/** A block's words at `fontSize`, and where its lines start and end in a column `width` wide. */
function lineBreaks(block: Pick<Block, "text" | "widths">, width: number, fontSize: number): { words: Words; breaks: [number, number][] } {
  const words = wordsAt(block.text, block.widths, fontSize);
  return { words, breaks: breakLines(words, width) };
}

/** A line of the web's plain text: a line of the drawing, and whether it is justified across the column. */
export type PlainLine = { text: string; justified: boolean };

/** A block's lines as the web's plain text sets them before the drawing: as the drawing does. */
export function plainLines(block: Pick<Block, "text" | "widths">, width: number, fontSize: number): PlainLine[] {
  const { words, breaks } = lineBreaks(block, width, fontSize);
  return breaks.map(([start, end], i) => ({ text: words.text.slice(start, end).join(" "), justified: justifies(words, breaks, i, width) }));
}

type Setting = {
  /** How many lines block `i` takes. */
  lineCount(i: number): number;
  /** Block `i`'s lines, justified to the column where `justifies` says. */
  lines(i: number): Line[];
};

const KEEP = 6;
const kept = new Map<string, Setting>();

/**
 * `surah`, its `blocks`, set in `width` at `fontSize` and justified with
 * `shaper`, which measures at that size. Settings are kept for the last few
 * surahs and sizes with the lines justified so far, so the ayat page opened
 * again, or drawn in another ink, doesn't justify them again.
 */
export function setSurah(surah: number, blocks: Block[], width: number, fontSize: number, shaper: Shaper): Setting {
  const id = `${surah}|${width}|${fontSize}`;
  const known = kept.get(id);
  if (known) {
    kept.delete(id);
    kept.set(id, known);
    return known;
  }
  const set = blocks.map((block) => lineBreaks(block, width, fontSize));
  const justified = new Map<number, Line[]>();
  const setting: Setting = {
    lineCount: (i) => set[i]!.breaks.length,
    lines(i) {
      let lines = justified.get(i);
      if (!lines) {
        lines = setLines(set[i]!.words, set[i]!.breaks, width, shaper);
        justified.set(i, lines);
      }
      return lines;
    },
  };
  kept.set(id, setting);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return setting;
}
