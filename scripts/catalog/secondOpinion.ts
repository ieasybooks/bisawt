// A second opinion on mp3quran's timings: another project's alignment of the
// very same files, made apart from mp3quran's. The pause check confirms a start
// by the pause before it, which a reciter who barely pauses (Sudais joins ayat
// in under 200 ms) or whose echo fills his pauses (Hani Al-Rifai) doesn't
// leave. Two aligners built apart that hear the same ayah begin at the same
// moment of the same bytes confirm it instead; see docs/catalog.md.
//
// - QUA (qua.ts), where its release times mp3quran's file at the same address:
//   the CDN has served our very bytes there since before QUA's release.
// - voltarostudio/quran-word-timings-mp3quran on Hugging Face: its own CTC
//   alignment of 139 mp3quran recordings, made without mp3quran's timings,
//   used only for the files whose sha256 it lists equals ours.
import { createHash } from "node:crypto";
import { SURAHS } from "@bisawt/catalog";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { download, inParallel, retry } from "./download.ts";
import { CACHE, REPO, surahNumber } from "./paths.ts";
import { NEAR_MS } from "./pauses.ts";
import { QUA_CUT, QUA_RELEASE, quaCatalog, quaStarts, quaTimings } from "./qua.ts";
import { quaEntries } from "./quaSource.ts";
import { originOf, type ReciterSource } from "./reciters.ts";
import type { AyahTiming, Timeline } from "./timings.ts";

/** By surah, where each ayah's voice begins, in milliseconds from the start of our file. */
export type Starts = Map<number, Map<number, number>>;
/** An opinion: where it hears each ayah first begin (its canonical take), and, where it times every pass, each surah's timeline. */
export type Opinion = { source: string; starts: Starts; timelines?: Map<number, Timeline> };
/** What the build knows of each file: its surah, size and checksum. */
export type FileId = { surah: number; bytes: number; sha256: string; path: string };

const VOLTARO = "voltarostudio/quran-word-timings-mp3quran";
/** The dataset's revision (v3.7, 30 November 2026), and the files read from it, by their sha256. */
const VOLTARO_REVISION = "0d8f5e7683fd01a5f9a676040c377ac9fddd954e";
const VOLTARO_FILES = {
  "ayah-timings.csv": "7391f9e3bb283f74f7f73c70805fec48f791dbdbfbd2f5bf9368dceee6984a63",
  "audio-sha256.csv": "c477f53d0dfa7010a0088a052e3fb16f1861b53245649216280c3a558c9bd035",
};

/** Where mp3quran serves a recording's files, which its v4 addresses redirect to. */
const cdnUrl = (code: string, surah: number) => `https://cdn.mp3quran.net/audio/${code}/${surahNumber(surah)}.mp3`;

async function voltaroFile(name: keyof typeof VOLTARO_FILES): Promise<string[]> {
  const file = join(CACHE, "voltaro", VOLTARO_REVISION, name);
  await download(`https://huggingface.co/datasets/${VOLTARO}/resolve/${VOLTARO_REVISION}/${name}`, file);
  const data = readFileSync(file);
  if (createHash("sha256").update(data).digest("hex") !== VOLTARO_FILES[name]) {
    rmSync(file);
    throw new Error(`${VOLTARO}@${VOLTARO_REVISION} ${name}: not the file pinned; deleted it, run again`);
  }
  return data.toString().trim().split(/\r?\n/).slice(1);
}

/** voltarostudio's ayah starts for the files it aligned that are byte for byte ours. */
export async function voltaroOpinion(code: string, files: FileId[]): Promise<Opinion | null> {
  const folder = `https://cdn.mp3quran.net/audio/${code}/`;
  let name: string | undefined;
  const same = new Set<number>();
  for (const line of await voltaroFile("audio-sha256.csv")) {
    const [reciter, , surah, url, , sha256] = line.split(",");
    if (!url?.startsWith(folder)) continue;
    name = reciter;
    if (files.find((f) => f.surah === Number(surah))?.sha256 === sha256) same.add(Number(surah));
  }
  if (!name || !same.size) return null;
  const starts: Starts = new Map();
  for (const line of await voltaroFile("ayah-timings.csv")) {
    const [reciter, surah, ayah, start] = line.split(",");
    if (reciter !== name || !same.has(Number(surah))) continue;
    if (!starts.has(Number(surah))) starts.set(Number(surah), new Map());
    starts.get(Number(surah))!.set(Number(ayah), Number(start));
  }
  return { source: `${VOLTARO}@${VOLTARO_REVISION.slice(0, 7)} (${name}, ${starts.size} surahs)`, starts };
}

/** QUA's canonical starts and every pass it times, where its release times
 *  mp3quran's files at the address ours come from, for the surahs whose file
 *  the CDN has served unchanged since before QUA's release cut: the same size
 *  and MD5 (the CDN's ETag) as ours, last modified before it. QUA publishes no
 *  checksum of the files it aligned, but its cut checked each one was still
 *  the file it had aligned. */
export async function quaOpinion(code: string, files: FileId[]): Promise<Opinion | null> {
  const recording = (await quaCatalog()).find((r) => {
    const urls = Object.entries(r.audio.chapter_urls);
    return urls.length && !r.audio.chapter_offsets_ms && urls.every(([surah, url]) => url === cdnUrl(code, Number(surah)));
  });
  if (!recording) return null;
  const { rows, specials } = await quaTimings(recording.slug);
  const all = quaStarts(rows);
  const starts: Starts = new Map();
  const timelines = new Map<number, Timeline>();
  await inParallel(files, 8, async (f) => {
    if (!all.has(f.surah) || !(await unchangedSinceCut(cdnUrl(code, f.surah), f))) return;
    starts.set(f.surah, all.get(f.surah)!);
    timelines.set(f.surah, quaEntries(rows, specials, f.surah, 0));
  });
  return starts.size ? { source: `QUA ${QUA_RELEASE} (${recording.slug}, ${starts.size} surahs)`, starts, timelines } : null;
}

async function unchangedSinceCut(url: string, file: FileId): Promise<boolean> {
  const head = await retry(url, async () => {
    const response = await fetch(url, { method: "HEAD", signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.headers;
  });
  const md5 = createHash("md5").update(readFileSync(file.path)).digest("hex");
  const modified = new Date(head.get("last-modified") ?? NaN);
  return (
    Number(head.get("content-length")) === file.bytes &&
    head.get("etag")?.replaceAll('"', "") === md5 &&
    modified.getTime() < QUA_CUT.getTime()
  );
}

/** Our own alignment of single surahs, kept in catalog/aligned.json by recording (`originOf`) and surah: where each
 *  ayah's voice begins in the file whose sha256 it names, which nothing else times. Made where the pause check can't
 *  settle a surah of a recording no other aligner times; see docs/catalog.md. */
export const ALIGNED_FILE = join(REPO, "catalog", "aligned.json");
type Aligned = Record<string, Record<string, { sha256: string; ayat: number[] }>>;

export function ourAlignment(origin: string, files: FileId[]): Opinion | null {
  const aligned = (JSON.parse(readFileSync(ALIGNED_FILE, "utf8")) as Aligned)[origin] ?? {};
  const starts: Starts = new Map();
  for (const file of files) {
    const surah = aligned[String(file.surah)];
    if (surah?.sha256 === file.sha256) starts.set(file.surah, new Map(surah.ayat.map((at, i) => [i + 1, at])));
  }
  return starts.size ? { source: `our alignment (${[...starts.keys()].join(", ")})`, starts } : null;
}

/** Every opinion on a recording's files besides its aligner's: QUA's and voltarostudio's where they time an mp3quran
 *  recording's very files, and our own alignment of single surahs of any recording. */
export async function opinionsOn(reciter: ReciterSource, files: FileId[]): Promise<Opinion[]> {
  const code = reciter.recitation;
  const theirs = code ? [await quaOpinion(code, files), await voltaroOpinion(code, files)] : [];
  return [...theirs, ourAlignment(originOf(reciter), files)].filter((o) => o !== null);
}

/** An opinion moved onto the files served, where one is a copy of the file it timed (serve.ts). */
export function movedOpinion(opinion: Opinion, move: (surah: number, ms: number) => number): Opinion {
  const starts: Starts = new Map(
    [...opinion.starts].map(([surah, ayat]) => [surah, new Map([...ayat].map(([ayah, at]) => [ayah, move(surah, at)]))]),
  );
  const timelines =
    opinion.timelines &&
    new Map(
      [...opinion.timelines].map(([surah, { entries, words }]): [number, Timeline] => [
        surah,
        {
          entries: entries.map(([ayah, start, end]): AyahTiming => [ayah, move(surah, start), move(surah, end)]),
          words: words.map((heard) => heard?.map(([start, end]): [number, number] => [move(surah, start), move(surah, end)]) ?? null),
        },
      ]),
    );
  return { ...opinion, starts, ...(timelines && { timelines }) };
}

/** Where mp3quran's v4 hears each ayah begin: its first pass, at the voice. */
export function voiceStarts(entries: AyahTiming[]): Map<number, number> {
  const voices = new Map<number, number>();
  for (const [ayah, start] of entries) if (ayah > 0 && !voices.has(ayah)) voices.set(ayah, start);
  return voices;
}

/** An opinion's way of placing a start is measured on at least this many surahs besides the one judged. */
export const OFFSET_SURAHS = 3;

/** Each aligner puts an ayah's start by its own convention, the same all
 *  through a recording: QUA 40 to 135 ms before v4's (290 ms in Husary's
 *  murattal), voltarostudio up to 70 ms after it. So an opinion agrees on a
 *  pass when, less its difference from v4's first passes, one of its starts of
 *  that ayah is within NEAR_MS of the pass's voice, the same margin that puts a
 *  start in a pause. That difference (`offset`) is the middle of its median
 *  differences in the other surahs it times, at least OFFSET_SURAHS of them, and
 *  the opinion has no say in a surah without them: measured with the surah
 *  judged, an opinion of that surah alone would take its error for the
 *  opinion's way, and agree with any shift; and no one other surah can set it.
 *  An opinion that times every pass (QUA) has a start for each; one that times
 *  an ayah once (voltarostudio) can confirm one of its passes. `heard` gives, by
 *  opinion, every start it has of an ayah, less that difference. */
export function agreement(
  opinions: Opinion[],
  voices: Starts,
): {
  agrees: (surah: number, ayah: number, voice: number) => boolean | null;
  heard: (surah: number, ayah: number) => number[][];
  offset: (opinion: number, surah: number) => number | null;
} {
  const bySurah = opinions.map(({ starts }) => {
    const medians = new Map<number, number>();
    for (const [surah, ayat] of starts) {
      const differences = [...ayat].flatMap(([ayah, at]) => {
        const voice = voices.get(surah)?.get(ayah);
        return voice === undefined ? [] : [at - voice];
      });
      if (differences.length) medians.set(surah, median(differences));
    }
    return medians;
  });
  const offset = (opinion: number, surah: number) => {
    const others = [...bySurah[opinion]!].filter(([s]) => s !== surah).map(([, difference]) => difference);
    return others.length >= OFFSET_SURAHS ? median(others) : null;
  };
  const heard = (surah: number, ayah: number) =>
    opinions.map(({ starts, timelines }, i) => {
      const by = offset(i, surah);
      if (by === null) return [];
      const passes = timelines?.get(surah)?.entries.filter(([n]) => n === ayah);
      const ats = passes?.length ? passes.map(([, at]) => at) : [starts.get(surah)?.get(ayah)].filter((at) => at !== undefined);
      return ats.map((at) => at - by);
    });
  return {
    offset,
    heard,
    agrees: (surah, ayah, voice) => {
      const all = heard(surah, ayah).filter((ats) => ats.length);
      return all.length ? all.some((ats) => ats.some((at) => Math.abs(at - voice) <= NEAR_MS)) : null;
    },
  };
}

/**
 * The pause check where there is a second opinion. A start is confirmed in a
 * pause, or where an opinion agrees on it; one off a pause that no opinion
 * agrees on is an error. A surah whose starts all fit the pauses better moved
 * by over 1.5 s passes only where the opinions agree with nearly all its
 * starts as they are. Set on 9 December 2026 from the 24 reciters then in the
 * catalog, where the least confirmed had 99.4% and the most errors were
 * Abdullah Basfar's 23 of 6,236 (0.37%).
 */
const CONFIRMED = { share: 0.98, errors: 0.0037, shiftMs: 1500, shiftAgreed: 0.98 };

export function confirmedProblems(
  tally: { total: number; confirmed: number; errors: number },
  shifts: { surah: number; shift: number; agreed: number; of: number }[],
): string[] {
  const problems: string[] = [];
  if (tally.confirmed < CONFIRMED.share * tally.total)
    problems.push(`pause check: ${percent(tally.confirmed / tally.total)} of starts confirmed, under ${percent(CONFIRMED.share)}`);
  if (tally.errors > CONFIRMED.errors * tally.total)
    problems.push(
      `pause check: ${tally.errors} starts (${percent(tally.errors / tally.total)}) off a pause with no opinion agreeing, over ${percent(CONFIRMED.errors)}`,
    );
  for (const { surah, shift, agreed, of } of shifts)
    if (Math.abs(shift) > CONFIRMED.shiftMs && agreed < CONFIRMED.shiftAgreed * of)
      problems.push(
        `pause check: ${surah} ${SURAHS[surah - 1]!.en} fits better with every start ${(Math.abs(shift) / 1000).toFixed(1)} s ${shift > 0 ? "later" : "earlier"}, and the second opinion agrees on only ${agreed} of its ${of} starts`,
      );
  return problems;
}

const percent = (x: number) => `${(x * 100).toFixed(x < 0.01 ? 2 : 1)}%`;

/** The middle value, the upper of the two middle ones where there are as many below as above. */
const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1]!;
