// A surah's ayat set for one column width and text size: each block (the
// basmala, then every ayah with its end mark) broken into lines. Measuring the
// words is the slow part, so it runs in slices that leave the screen free, and
// each surah is kept for its width and size. A line is justified only when it
// is first drawn.
import { hasBasmala, type Timing } from "@bisawt/catalog";
import { breakLines, measureWords, setLines, withAyahEnd, type Line, type Shaper, type Words } from "@bisawt/justify";
import { BASMALA, ayat } from "@bisawt/quran";

/**
 * What the page shows of a surah: the basmala (ayah 0) above all but
 * Al-Fatihah and At-Tawbah, then the ayat. `text` is set as drawn, an ayah's
 * with its end mark; `spoken` is what a screen reader reads, without it.
 */
export type Block = { ayah: number; text: string; spoken: string };

export function blocksOf(surah: number): Block[] {
  const blocks = ayat(surah).map((text, i) => ({ ayah: i + 1, text: withAyahEnd(text, i + 1), spoken: text }));
  return hasBasmala(surah) ? [{ ayah: 0, text: BASMALA, spoken: BASMALA }, ...blocks] : blocks;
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

/** A block broken into lines: its words, and where each line starts and ends. */
type SetBlock = Block & { words: Words; breaks: [number, number][] };

export type Setting = {
  /** How many lines block `i` takes. */
  lineCount(i: number): number;
  /** Block `i`'s lines, justified to the column (all but its last line). */
  lines(i: number): Line[];
};

/** Slices of measuring last about this long before the screen gets a turn. */
const SLICE_MS = 8;
const KEEP = 6;

const kept = new Map<string, Promise<Setting>>();
/** Each shaper measures at one text size, so settings are kept by it. */
const shapers = new WeakMap<Shaper, number>();
let nextShaper = 0;

/**
 * `surah` set in `width` with `shaper`. Settings are kept for the last few
 * surahs and sizes, so the ayat page opens at once on a surah the listen page
 * has already set.
 */
export function setSurah(surah: number, width: number, shaper: Shaper): Promise<Setting> {
  if (!shapers.has(shaper)) shapers.set(shaper, nextShaper++);
  const id = `${surah}|${Math.round(width)}|${shapers.get(shaper)}`;
  const known = kept.get(id);
  if (known) {
    kept.delete(id);
    kept.set(id, known);
    return known;
  }
  const setting = measure(blocksOf(surah), width, shaper);
  kept.set(id, setting);
  if (kept.size > KEEP) kept.delete(kept.keys().next().value!);
  return setting;
}

async function measure(blocks: Block[], width: number, shaper: Shaper): Promise<Setting> {
  const set: SetBlock[] = [];
  let slice = performance.now();
  for (const block of blocks) {
    const words = measureWords(block.text, shaper);
    set.push({ ...block, words, breaks: breakLines(words, width) });
    if (performance.now() - slice > SLICE_MS) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      slice = performance.now();
    }
  }
  const justified = new Map<number, Line[]>();
  return {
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
}
