// A surah's ayat set for one column width and text size: each block (the
// basmala, then every ayah with its end mark) broken into lines. Measuring the
// words is the slow part, so it runs in slices that leave the screen free, and
// each surah is kept for its width and size. A line is justified only when it
// is first drawn. The web loads a surah's text only when it is shown.
import { hasBasmala, type Timing } from "@bisawt/catalog";
import { breakLines, measureWords, setLines, withAyahEnd, type Line, type Shaper, type Words } from "@bisawt/justify";
import { ayat, BASMALA, loadAyat } from "@bisawt/quran";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * What the page shows of a surah: the basmala (ayah 0) above all but
 * Al-Fatihah and At-Tawbah, then the ayat. `text` is set as drawn, an ayah's
 * with its end mark; `spoken` is what a screen reader reads, without it.
 */
export type Block = { ayah: number; text: string; spoken: string };

/**
 * The text as a screen reader gets it. DigitalKhatt writes a hamza or a mark
 * apart from its letter, behind a grapheme joiner («ا͏ٔ͏َ»), which keeps a
 * voice from reading the letter it makes (أ): without the joiners the two
 * join again. The madd sign keeps its joiner: on its alef it would join into
 * «آ», a hamza that isn't there («ٱلضَّا͏ٓلِّينَ» read as «ٱلضَّآلِّينَ»).
 */
const speech = (text: string) => text.replace(/\u034F(?!\u0653)/g, "").normalize("NFC");

export function blocksOf(surah: number, text: readonly string[]): Block[] {
  const blocks = text.map((ayah, i) => ({ ayah: i + 1, text: withAyahEnd(ayah, i + 1), spoken: speech(ayah) }));
  return hasBasmala(surah) ? [{ ayah: 0, text: BASMALA, spoken: speech(BASMALA) }, ...blocks] : blocks;
}

/** How long the web waits to ask again for a surah's text that didn't load, as with a connection that dropped. */
const RETRY_MS = 5000;

/** A surah's blocks, at once where its text is at hand (always on the phones); on the web null until it loads. */
export function useBlocks(surah: number): Block[] | null {
  const [tries, setTries] = useState(0);
  /** The surah last said not to load: said once, not at each try while the connection is down. */
  const said = useRef(0);
  const text = ayat(surah);
  useEffect(() => {
    if (text) return;
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    loadAyat(surah).then(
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

/** A block broken into lines: its words, and where each line starts and ends. */
type SetBlock = Block & { words: Words; breaks: [number, number][] };

type Setting = {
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
 * `surah`, its `blocks`, set in `width` with `shaper`. Settings are kept for
 * the last few surahs and sizes, so the ayat page opens at once on a surah the
 * listen page has already set.
 */
export function setSurah(surah: number, blocks: Block[], width: number, shaper: Shaper): Promise<Setting> {
  if (!shapers.has(shaper)) shapers.set(shaper, nextShaper++);
  const id = `${surah}|${Math.round(width)}|${shapers.get(shaper)}`;
  const known = kept.get(id);
  if (known) {
    kept.delete(id);
    kept.set(id, known);
    return known;
  }
  const setting = measure(blocks, width, shaper);
  kept.set(id, setting);
  // A setting that failed is made again next time.
  setting.catch(() => kept.get(id) === setting && kept.delete(id));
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
