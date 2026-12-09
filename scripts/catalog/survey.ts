// Checks every reciter in catalog/reciters.json without downloading the audio,
// and writes the table the owner edits the list from to ~/.cache/bisawt/shortlist.md.
// For each of the 114 files it reads the size and the first 64 KB (bitrate,
// sample rate, and whether the bitrate varies there), and checks that
// mp3quran's release accepted its timings, their shape, and that they end
// within the file. What lies past the first 64 KB, a bitrate change or frames
// without padding, shows only as a playing time other than the size says,
// which the survey reports as a file it can't tell about. The pause check and
// the full file checks need the whole recording, so only build.ts runs them;
// the table shows the pause check for the reciters built so far.
//
//   bun run catalog:survey
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SURAHS } from "@bisawt/catalog";
import { inParallel, retry } from "./download.ts";
import { constantKbps, fileProblems, id3Size, scanMp3, type Mp3Scan } from "./mp3.ts";
import { audioUrl, isHafs, recitations, releaseTimings, verdicts, type Recitation } from "./mp3quran.ts";
import { CACHE, pauseCheckFile } from "./paths.ts";
import { loadReciters, originOf, type ReciterSource } from "./reciters.ts";
import { surahTimings } from "./timings.ts";

const HEAD_BYTES = 65_536;
/** How far mp3quran's playing time for a file may differ from its size at
 *  the first frames' bitrate before the first 64 KB can't vouch for the rest:
 *  on the 2,736 files of the first 24 reciters it was at most 263 ms, in a
 *  two-hour Al-Baqarah, and never more than 100 ms and 0.01%. A file without
 *  frame padding is off by 0.1 to 0.5%. */
const sizeMatchesMs = (sizeMs: number, ms: number) => Math.abs(sizeMs - ms) <= 100 + ms / 10_000;

async function fileHead(url: string): Promise<{ bytes: number; scan: Mp3Scan }> {
  const get = (from: number) =>
    retry(url, async () => {
      const response = await fetch(url, {
        headers: { Range: `bytes=${from}-${from + HEAD_BYTES - 1}` },
        signal: AbortSignal.timeout(60_000),
      });
      if (response.status !== 206) throw new Error(`HTTP ${response.status}, not 206`);
      const bytes = Number(response.headers.get("content-range")?.split("/")[1]);
      return { bytes, data: new Uint8Array(await response.arrayBuffer()) };
    });
  const first = await get(0);
  const tag = id3Size(first.data);
  if (tag + 4 <= first.data.length) return { bytes: first.bytes, scan: scanMp3(first.data) };
  // A tag with a picture in it can be longer than what was asked for.
  const after = await get(tag);
  const scan = scanMp3(after.data);
  return { bytes: first.bytes, scan: { ...scan, audioStart: tag + scan.audioStart } };
}

type Survey = {
  source: ReciterSource;
  recitation?: Recitation;
  bytes: number;
  kbps: Set<number | "variable">;
  sampleRates: Set<number>;
  /** Each problem, with the surahs it was found in. */
  problems: Map<string, number[]>;
};

export async function survey(sources: ReciterSource[]): Promise<Survey[]> {
  const timed = await recitations("ar");
  const results: Survey[] = sources.map((source) => ({
    source,
    recitation: timed.find((r) => r.code === source.recitation),
    bytes: 0,
    kbps: new Set(),
    sampleRates: new Set(),
    problems: new Map(),
  }));
  const note = (s: Survey, problem: string, surah = 0) => s.problems.set(problem, [...(s.problems.get(problem) ?? []), surah]);
  const jobs: [Survey, number][] = [];
  for (const s of results) {
    if (s.source.qua) note(s, `timed by QUA (${s.source.qua}), which only the build checks`);
    else if (!s.recitation) note(s, `mp3quran has no timings for ${s.source.recitation}`);
    else if (!isHafs(s.recitation)) note(s, `not Hafs: ${s.recitation.riwayahs.map((r) => r.code).join(", ")}`);
    else for (let surah = 1; surah <= SURAHS.length; surah++) jobs.push([s, surah]);
  }
  let done = 0;
  await inParallel(jobs, 4, async ([s, surah]) => {
    const { id } = s.recitation!;
    const [head, verdict, timed] = await Promise.all([
      fileHead(audioUrl(s.recitation!, surah)),
      verdicts(id).then((v) => v.get(surah) ?? "not timed"),
      releaseTimings(id).then((t) => t[surah]),
    ]);
    s.bytes += head.bytes;
    const kbps = constantKbps(head.scan);
    s.kbps.add(kbps ?? "variable");
    s.sampleRates.add(head.scan.sampleRate);
    for (const problem of fileProblems(head.scan)) note(s, problem, surah);
    if (verdict !== "accepted") note(s, `timings not accepted: ${verdict}`, surah);
    const sizeMs = kbps ? ((head.bytes - head.scan.audioStart) * 8) / kbps : Infinity;
    const playingMs = Number(timed?.word_timings.duration_ms) || sizeMs;
    if (kbps && !sizeMatchesMs(sizeMs, playingMs))
      note(s, "can't tell past the first 64 KB: plays other than its size says (a bitrate change, junk, or frames without padding)", surah);
    const timings = timed ? surahTimings(timed.ayah_timings.ayahs, surah, playingMs) : { problems: [] };
    if ("problems" in timings) for (const problem of timings.problems) note(s, problem, surah);
    if (++done % 500 === 0) console.log(`${done} of ${jobs.length} files`);
  });
  return results;
}

const gb = (bytes: number) => `${(bytes / 1e9).toFixed(2)} GB`;

function surahList(surahs: number[]): string {
  if (surahs.length === SURAHS.length) return "all surahs";
  const names = surahs.sort((a, b) => a - b).map((n) => `${n} ${SURAHS[n - 1]!.en}`);
  return names.length > 6 ? `${names.slice(0, 6).join(", ")} and ${names.length - 6} more` : names.join(", ");
}

export function shortlistMarkdown(results: Survey[], others: { ar: Recitation[]; en: Recitation[] }): string {
  const rows = results.map((s, i) => {
    const kbps = [...s.kbps].sort().join(", ");
    const khz = [...s.sampleRates].map((r) => `${r / 1000} kHz`).join(", ");
    const problems = [...s.problems].map(([p, surahs]) => (surahs[0] ? `${p} (${surahList(surahs)})` : p)).join("; ") || "pass";
    const built = pauseCheckFile(s.source.id, originOf(s.source));
    const checks = existsSync(built) ? `${problems}; pause check: ${readFileSync(built, "utf8")}` : problems;
    return `| ${i + 1} | ${s.source.name.en} · ${s.source.name.ar} | \`${s.source.id}\` | ${s.source.style} | ${s.recitation?.style ?? "?"} | \`${originOf(s.source)}\` | ${kbps} kbps, ${khz} | ${gb(s.bytes)} | ${checks} |`;
  });
  const listed = new Set(results.map((s) => s.source.recitation));
  const rest = others.ar
    .filter((r) => isHafs(r) && !listed.has(r.code))
    .map((r) => {
      const en = others.en.find((e) => e.code === r.code)?.reciter.name ?? "";
      return `| \`${r.code}\` | ${en} · ${r.reciter.name} | ${r.style} | ${r.coverage.surahs.length} |`;
    });
  return [
    "# Bisawt reciter shortlist (draft)",
    "",
    "Every recording mp3quran.net has ayah timings for, Hafs only. Edit `catalog/reciters.json` to change the list: its order is the app's order, `style` is the label under the reciter's name, and `recitation` is the mp3quran recording.",
    "",
    "Checks read each file's size and first 64 KB, and the timings: constant bitrate, at least 64 kbps and 22.05 kHz, timings accepted by mp3quran's release, for every ayah in order, ending within the file. A file whose playing time (from mp3quran's release) isn't what its size says at that bitrate is one the first 64 KB can't vouch for: a bitrate change further in, junk, or frames without padding, which `bun run catalog:build` reads the whole file for. The pause check needs the whole recording too: it shows here for the reciters built so far, with their reports in `~/.cache/bisawt/reports`.",
    "",
    "| # | Reciter | id | Style | mp3quran's style | Recitation | Audio | Size | Checks |",
    "|---|---|---|---|---|---|---|---|---|",
    ...rows,
    "",
    `Total: ${gb(results.reduce((sum, s) => sum + s.bytes, 0))}.`,
    "",
    "## Other timed Hafs recordings",
    "",
    "| Recitation | Reciter | mp3quran's style | Surahs |",
    "|---|---|---|---|",
    ...rest,
    "",
  ].join("\n");
}

if (import.meta.main) {
  const results = await survey(loadReciters());
  const [ar, en] = await Promise.all([recitations("ar"), recitations("en")]);
  const file = join(CACHE, "shortlist.md");
  writeFileSync(file, shortlistMarkdown(results, { ar, en }));
  for (const s of results)
    console.log(
      `${s.source.id.padEnd(20)} ${gb(s.bytes).padStart(8)}  ${[...s.kbps].join(",")} kbps  ${s.problems.size ? [...s.problems.keys()].join("; ") : "pass"}`,
    );
  console.log(`Wrote ${file}`);
}
