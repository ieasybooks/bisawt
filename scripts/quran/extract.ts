// Writes packages/quran/text/ from DigitalKhatt's text for the New Madina
// font, at the commit the font is pinned to: the mushaf's 604 pages of lines,
// split into ayat at the ayah marks, with each surah's heading kept as its
// title and the basmala lines above 112 surahs taken out. A file per surah, so
// the web loads only the surah it shows, with each ayah's words measured in the
// font, so the ayat page breaks its lines without measuring them. DigitalKhatt's
// file is TypeScript; it is read as data, never run. Nothing is written unless
// every ayah's letters match the QPC Hafs text (qpc.ts). See docs/quran.md.
//
//   bun run quran:extract
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hasBasmala, SURAHS } from "@bisawt/catalog";
import { measureWords, UNITS_PER_EM, withAyahEnd } from "@bisawt/justify";
import { harfbuzzShaper } from "@bisawt/justify/harfbuzz";
import { REPO } from "../catalog/paths.ts";
import { pinnedText, type Pinned } from "./pinned.ts";
import { mismatches, qpcHafs } from "./qpc.ts";

const DIGITALKHATT: Pinned = {
  url: "https://raw.githubusercontent.com/DigitalKhatt/digitalkhatt-js/be4e771fe0fd664042c11cc48c0b846e0e548a9b/apps/site-angular/src/app/services/quran_text_madina.ts",
  sha256: "555b4bbb9052e60165988a8c39784871c2235adbe0c83c69f450c85ad1633997",
};

const TEXT_DIR = join(REPO, "packages", "quran", "text");

export type QuranText = { basmala: string; surahs: { title: string; ayat: string[] }[] };

const HEADING = "سُورَةُ ";
/** The end of an ayah: the mark and the ayah's number in Arabic-Indic digits. */
const AYAH_END = /(۝[٠-٩]+)/;

/** Reads `let quranText = [[ '…', … ], …]` as data: pages, each a list of
 *  single-quoted lines. Anything else in the array, an escape included, is an error. */
export function readPages(source: string): string[][] {
  const token = /\s*(?:(\[)|(\])|'([^'\\\n]*)'|,)/y;
  token.lastIndex = source.indexOf("[");
  const pages: string[][] = [];
  let depth = 0;
  do {
    const at = token.lastIndex;
    const unexpected = () => new Error(`unexpected text at ${at}: ${source.slice(at, at + 40)}`);
    const match = at < 0 ? null : token.exec(source);
    if (!match) throw unexpected();
    const [, open, close, line] = match;
    if (open) {
      if (depth === 2) throw unexpected();
      if (++depth === 2) pages.push([]);
    } else if (close) depth--;
    else if (line !== undefined) {
      if (depth !== 2) throw unexpected();
      pages.at(-1)!.push(line);
    }
  } while (depth > 0);
  return pages;
}

/** Splits the mushaf's lines into each surah's title and ayat. */
export function quranText(pages: readonly string[][]): QuranText {
  const surahs: QuranText["surahs"] = [];
  let pending = "";
  let afterHeading = false;
  for (const line of pages.flat()) {
    if (line.startsWith(HEADING)) {
      if (pending) throw new Error(`${surahs.length}: ends inside an ayah`);
      surahs.push({ title: line, ayat: [] });
      afterHeading = true;
      continue;
    }
    const surah = surahs.at(-1);
    if (!surah) throw new Error("a line before the first heading");
    const underHeading = afterHeading;
    afterHeading = false;
    if (underHeading && hasBasmala(surahs.length)) {
      if (line !== surahs[0]!.ayat[0]) throw new Error(`${surahs.length}: no basmala under the heading`);
      continue;
    }
    // An ayah runs on from line to line, and a line holds the ends of several.
    const parts = (pending ? `${pending} ${line}` : line).split(AYAH_END);
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const ayah = Number([...parts[i + 1]!.slice(1)].map((digit) => digit.charCodeAt(0) - 0x660).join(""));
      if (ayah !== surah.ayat.length + 1) throw new Error(`${surahs.length}:${ayah} follows ayah ${surah.ayat.length}`);
      surah.ayat.push(parts[i]!.trim());
    }
    pending = parts.at(-1)!.trim();
  }
  if (pending) throw new Error("the text ends inside an ayah");
  const basmala = surahs[0]?.ayat[0];
  if (surahs.length !== SURAHS.length || !basmala) throw new Error(`${surahs.length} surahs`);
  return { basmala, surahs };
}

/** A surah's file in packages/quran/text: 001.json to 114.json. */
const surahFile = (surah: number) => `${String(surah).padStart(3, "0")}.json`;

/** New Madina at UNITS_PER_EM px, which measures in the font's own units. */
const inUnits = harfbuzzShaper(UNITS_PER_EM);

/** `text`'s words as measureWords gives them in the font's units: each word's width, and the gap after each but the last. */
export function widthsOf(text: string): [number[], number[]] {
  const { widths, gaps } = measureWords(text, inUnits);
  return [widths, gaps];
}

/**
 * The files the text is kept in: basmala.json, then each surah's title and
 * ayat. Each is kept with its words' widths as the ayat page sets it, an
 * ayah's end mark and number as its last word.
 */
export function textFiles(text: QuranText): Map<string, string> {
  return new Map([
    ["basmala.json", JSON.stringify({ text: text.basmala, widths: widthsOf(text.basmala) })],
    ...text.surahs.map((surah, i) => {
      const widths = surah.ayat.map((ayah, n) => widthsOf(withAyahEnd(ayah, n + 1)));
      return [surahFile(i + 1), JSON.stringify({ ...surah, widths })] as const;
    }),
  ]);
}

if (import.meta.main) {
  const text = quranText(readPages(await pinnedText(DIGITALKHATT)));
  const differ = mismatches(text.surahs, await qpcHafs());
  if (differ.length) throw new Error(`the letters differ from QPC Hafs in ${differ.length} ayat: ${differ.slice(0, 20).join(", ")}`);
  mkdirSync(TEXT_DIR, { recursive: true });
  for (const name of readdirSync(TEXT_DIR)) rmSync(join(TEXT_DIR, name));
  for (const [name, json] of textFiles(text)) writeFileSync(join(TEXT_DIR, name), json);
  const ayat = text.surahs.reduce((sum, s) => sum + s.ayat.length, 0);
  console.log(`Wrote ${TEXT_DIR}: ${text.surahs.length} surahs, ${ayat} ayat, every one's letters as in QPC Hafs`);
}
