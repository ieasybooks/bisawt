// Checks every reciter in catalog/reciters.json without downloading the audio,
// and writes the table the owner edits the list from to ~/.cache/bisawt/shortlist.md.
// For each of the 114 files it reads the size and the first 64 KB (bitrate,
// sample rate, and whether the bitrate varies there), and checks the shape of
// the timings and that they end within the file. The pause check needs the
// whole recording, so only build.ts runs it; the table shows its result for
// the reciters built so far.
//
//   bun run catalog:survey
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SURAHS } from "@bisawt/catalog";
import { inParallel } from "./download.ts";
import { constantKbps, fileProblems, id3Size, scanMp3, type Mp3Scan } from "./mp3.ts";
import { audioUrl, isHafs, moshafs, surahTimings, timedReads, type Moshaf, type TimedRead } from "./mp3quran.ts";
import { CACHE, pauseCheckFile } from "./paths.ts";
import { loadReciters, type ReciterSource } from "./reciters.ts";
import { normaliseTimings } from "./timings.ts";

const HEAD_BYTES = 65_536;

async function fileHead(url: string): Promise<{ bytes: number; scan: Mp3Scan }> {
  const get = async (from: number) => {
    const response = await fetch(url, {
      headers: { Range: `bytes=${from}-${from + HEAD_BYTES - 1}` },
      signal: AbortSignal.timeout(60_000),
    });
    if (response.status !== 206) throw new Error(`${url}: HTTP ${response.status}, not 206`);
    const bytes = Number(response.headers.get("content-range")?.split("/")[1]);
    return { bytes, data: new Uint8Array(await response.arrayBuffer()) };
  };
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
  read?: TimedRead;
  moshaf?: Moshaf;
  bytes: number;
  kbps: Set<number | "variable">;
  sampleRates: Set<number>;
  /** Each problem, with the surahs it was found in. */
  problems: Map<string, number[]>;
};

export async function survey(sources: ReciterSource[]): Promise<Survey[]> {
  const [reads, byFolder] = await Promise.all([timedReads(), moshafs()]);
  const results: Survey[] = sources.map((source) => {
    const read = reads.find((r) => r.id === source.read);
    return {
      source,
      read,
      moshaf: read && byFolder.get(read.folder_url),
      bytes: 0,
      kbps: new Set(),
      sampleRates: new Set(),
      problems: new Map(),
    };
  });
  const note = (s: Survey, problem: string, surah = 0) => s.problems.set(problem, [...(s.problems.get(problem) ?? []), surah]);
  const jobs: [Survey, number][] = [];
  for (const s of results) {
    if (!s.read) note(s, `mp3quran has no timings for read ${s.source.read}`);
    else if (!isHafs(s.read)) note(s, `not Hafs: ${s.read.rewaya}`);
    else for (let surah = 1; surah <= SURAHS.length; surah++) jobs.push([s, surah]);
  }
  let done = 0;
  await inParallel(jobs, 4, async ([s, surah]) => {
    const [head, entries] = await Promise.all([fileHead(audioUrl(s.read!, surah)), surahTimings(s.read!.id, surah)]);
    s.bytes += head.bytes;
    const kbps = constantKbps(head.scan);
    s.kbps.add(kbps ?? "variable");
    s.sampleRates.add(head.scan.sampleRate);
    for (const problem of fileProblems(head.scan)) note(s, problem, surah);
    const timings = normaliseTimings(entries, surah);
    if ("problems" in timings) for (const problem of timings.problems) note(s, problem, surah);
    else if (kbps) {
      const ms = ((head.bytes - head.scan.audioStart) * 8) / kbps;
      if (timings.end > ms + 1000) note(s, "timings run past the end of the file, as its size and bitrate put it", surah);
    }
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

export function shortlistMarkdown(results: Survey[], reads: TimedRead[], byFolder: Map<string, Moshaf>): string {
  const rows = results.map((s, i) => {
    const kbps = [...s.kbps].sort().join(", ");
    const khz = [...s.sampleRates].map((r) => `${r / 1000} kHz`).join(", ");
    const problems = [...s.problems].map(([p, surahs]) => (surahs[0] ? `${p} (${surahList(surahs)})` : p)).join("; ") || "pass";
    const built = pauseCheckFile(s.source.id);
    const checks = existsSync(built) ? `${problems}; pause check: ${readFileSync(built, "utf8")}` : problems;
    return `| ${i + 1} | ${s.source.name.en} · ${s.source.name.ar} | \`${s.source.id}\` | ${s.source.style} | ${s.moshaf?.label.ar ?? "?"} | ${s.source.read} | ${kbps} kbps, ${khz} | ${gb(s.bytes)} | ${checks} |`;
  });
  const listed = new Set(results.map((s) => s.source.read));
  const others = reads
    .filter((r) => isHafs(r) && !listed.has(r.id))
    .map((r) => {
      const m = byFolder.get(r.folder_url);
      return `| ${r.id} | ${m?.reciter.en ?? ""} · ${r.name} | ${m?.label.ar ?? "?"} | ${r.soar_count} |`;
    });
  return [
    "# Bisawt reciter shortlist (draft)",
    "",
    "Every recording mp3quran.net has ayah timings for, Hafs only. Edit `catalog/reciters.json` to change the list: its order is the app's order, `style` is the label under the reciter's name, and `read` is the mp3quran recording.",
    "",
    "Checks read each file's size and first 64 KB, and the timings: constant bitrate, at least 64 kbps and 22.05 kHz, timings for every ayah in order, ending within the file. The pause check needs the whole recording: it runs in `bun run catalog:build`, and shows here for the reciters built so far, with their reports in `~/.cache/bisawt/reports`.",
    "",
    "| # | Reciter | id | Style | mp3quran's label | Read | Audio | Size | Checks |",
    "|---|---|---|---|---|---|---|---|---|",
    ...rows,
    "",
    `Total: ${gb(results.reduce((sum, s) => sum + s.bytes, 0))}.`,
    "",
    "## Other timed Hafs recordings",
    "",
    "| Read | Reciter | mp3quran's label | Surahs |",
    "|---|---|---|---|",
    ...others,
    "",
  ].join("\n");
}

if (import.meta.main) {
  const results = await survey(loadReciters());
  const [reads, byFolder] = await Promise.all([timedReads(), moshafs()]);
  const file = join(CACHE, "shortlist.md");
  writeFileSync(file, shortlistMarkdown(results, reads, byFolder));
  for (const s of results)
    console.log(
      `${s.source.id.padEnd(20)} ${gb(s.bytes).padStart(8)}  ${[...s.kbps].join(",")} kbps  ${s.problems.size ? [...s.problems.keys()].join("; ") : "pass"}`,
    );
  console.log(`Wrote ${file}`);
}
