// Quranic Universal Audio (QUA, github.com/QUD-Technologies/quranic-universal-audio):
// another project's forced alignment of many recordings, published as one
// release of zips, one per recording, with the ayat timed on the exact
// upstream files its catalog names. Every download is checked against the
// release's own sha256 and kept under ~/.cache/bisawt/qua/<release>/.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { hasBasmala } from "@bisawt/catalog";
import { download } from "./download.ts";
import { CACHE } from "./paths.ts";
import type { AyahTiming, Timeline } from "./timings.ts";

/** The release the catalog's QUA timings come from. Like mp3quran's, a QUA
 *  release never changes; moving to a newer one is a reviewed rebuild. */
export const QUA_RELEASE = "v5.1.0";
const BASE = `https://github.com/QUD-Technologies/quranic-universal-audio/releases/download/${QUA_RELEASE}`;
/** The release's index of zips (with each zip's sha256) and its catalog of
 *  recordings, pinned by their own sha256 as GitHub lists them for v5.1.0. */
const MANIFEST_SHA256 = "cc4ada9f9ab2c871773bca7125ec1bc1b8637d5c31fbe2e3dd824afa3e4ffdb0";
const CATALOG_SHA256 = "ad5e8a345d4f0a81cfd9c6714be43562794d0934878e42ad0c2db090bf16a0fd";
/** When the release was cut: QUA checked then that each upstream file was still the one it aligned. */
export const QUA_CUT = new Date("2026-11-29T08:06:03Z");

/** A recording in QUA's catalog, by its slug (`fares_abbad_mp3quran`). */
type QuaRecording = {
  slug: string;
  quality: "verified" | "known_issues";
  riwayah: string;
  audio: { chapter_urls: Record<string, string>; chapter_offsets_ms?: Record<string, number> };
};

/** A recited span: `[surah:ayah, start, end, canonical, silence after, words]`,
 *  in milliseconds from where the chapter starts in its file (its offset).
 *  Every pass is a row, repeats, false starts and partial takes too; the
 *  canonical one is the first complete take. Its words are `[word, start, end]`. */
export type QuaRow = [ref: string, start: number, end: number, canonical: boolean, silenceAfter: number, words?: QuaWord[]];
export type QuaWord = [word: number, start: number, end: number];

/** The basmala and isti'adha QUA found before each chapter's ayah 1, by chapter. */
export type QuaSpecials = Record<string, { basmala?: { start_ms: number; end_ms: number; words?: QuaWord[] } }>;

async function pinned(name: string, sha256: string): Promise<Buffer> {
  const file = join(CACHE, "qua", QUA_RELEASE, name);
  await download(`${BASE}/${name}`, file);
  const data = readFileSync(file);
  const got = createHash("sha256").update(data).digest("hex");
  if (got !== sha256) {
    rmSync(file);
    throw new Error(`QUA ${QUA_RELEASE} ${name}: sha256 ${got}, but the release lists ${sha256}; deleted it, run again`);
  }
  return data;
}

let catalog: Promise<QuaRecording[]> | undefined;
export const quaCatalog = () =>
  (catalog ??= pinned("catalog.json", CATALOG_SHA256).then(
    (b) => (JSON.parse(b.toString()) as { recitations: QuaRecording[] }).recitations,
  ));

let manifest: Promise<Record<string, { sha256: string }>> | undefined;
const quaManifest = () =>
  (manifest ??= pinned("manifest.json", MANIFEST_SHA256).then(
    (b) => (JSON.parse(b.toString()) as { recitations: Record<string, { sha256: string }> }).recitations,
  ));

/** A recording's timings: every row, with its words, and the basmala of each chapter. The word
 *  tier's rows are the verse tier's, each with its words. */
export async function quaTimings(slug: string): Promise<{ rows: QuaRow[]; specials: QuaSpecials }> {
  const listed = (await quaManifest())[slug];
  if (!listed) throw new Error(`QUA ${QUA_RELEASE} has no recording ${slug}`);
  await pinned(`${slug}.zip`, listed.sha256);
  const zip = join(CACHE, "qua", QUA_RELEASE, `${slug}.zip`);
  const member = (name: string) => {
    const out = spawnSync("unzip", ["-p", zip, name], { maxBuffer: 64 << 20 });
    if (out.status !== 0) throw new Error(`QUA ${slug}: can't read ${name} from its zip: ${out.stderr.toString().trim()}`);
    return out.stdout;
  };
  const verses = JSON.parse(gunzipSync(member("word_timestamps.json.gz")).toString()) as { rows: QuaRow[] };
  const specials = JSON.parse(member("specials.json").toString()) as { chapters: QuaSpecials };
  return { rows: verses.rows, specials: specials.chapters };
}

/** Where the canonical take of each ayah starts, at its voice, by surah: milliseconds from the start of the
 *  chapter's file, for a recording whose chapters each have their own (no `chapter_offsets_ms`). */
export function quaStarts(rows: QuaRow[]): Map<number, Map<number, number>> {
  const surahs = new Map<number, Map<number, number>>();
  for (const [ref, start, , canonical] of rows) {
    if (!canonical) continue;
    const [surah, ayah] = ref.split(":").map(Number) as [number, number];
    if (!surahs.has(surah)) surahs.set(surah, new Map());
    surahs.get(surah)!.set(ayah, start);
  }
  return surahs;
}

/** A surah's timings from QUA's rows: every pass it lists, repeats, false
 *  starts and partial takes too, as mp3quran lists an ayah recited again, and
 *  the basmala where the surah has one of its own, moved by where the surah
 *  starts in its audio; with the words heard in each. */
export function quaEntries(rows: QuaRow[], specials: QuaSpecials, surah: number, offset: number): Timeline {
  const basmala = hasBasmala(surah) ? specials[String(surah)]?.basmala : undefined;
  const spans: { entry: AyahTiming; words: QuaWord[] }[] = [
    ...(basmala ? [{ entry: [0, basmala.start_ms, basmala.end_ms] as AyahTiming, words: basmala.words ?? [] }] : []),
    ...rows
      .filter(([ref]) => ref.startsWith(`${surah}:`))
      .map(([ref, start, end, , , words]) => ({ entry: [Number(ref.split(":")[1]), start, end] as AyahTiming, words: words ?? [] })),
  ].sort((a, b) => a.entry[1] - b.entry[1]);
  return {
    entries: spans.map(({ entry: [ayah, start, end] }): AyahTiming => [ayah, start + offset, end + offset]),
    words: spans.map(({ words }) => words.map(([, start, end]): [number, number] => [start + offset, end + offset])),
  };
}
