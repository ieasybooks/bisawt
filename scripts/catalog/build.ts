// Builds the catalog for the reciters in catalog/reciters.json, or for the ones
// named. For each surah it downloads the exact file mp3quran's timings were
// measured on into ~/.cache/bisawt/audio/<read>/, checks the file, puts the
// timings in the catalog's shape, finds the basmala, and checks every ayah
// start against the recording's pauses. Writes packages/catalog/catalog.json
// and a report per reciter, ~/.cache/bisawt/reports/<id>.md; see docs/catalog.md.
//
//   bun run catalog:build [id ...]
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { hasBasmala, Reciter, SURAHS, type SurahAudio } from "@bisawt/catalog";
import { download, inParallel } from "./download.ts";
import { levels } from "./envelope.ts";
import { constantKbps, fileProblems, scanMp3 } from "./mp3.ts";
import { audioUrl, isHafs, moshafs, surahTimings, timedReads } from "./mp3quran.ts";
import { audioFile, pauseCheckFile, REPO, REPORTS, surahNumber } from "./paths.ts";
import {
  betterShift,
  findBasmala,
  findPauses,
  JOINED_MS,
  NEAR_MS,
  offsetToPause,
  pauseDepth,
  usualBasmala,
  verdict,
  type Verdict,
} from "./pauses.ts";
import { loadReciters, type ReciterSource } from "./reciters.ts";
import { normaliseTimings } from "./timings.ts";

export const CATALOG_FILE = join(REPO, "packages", "catalog", "catalog.json");
/** Moving every start this far should leave few in a pause: how much the check proves for a recording. */
const CONTROL_SHIFT_MS = 3700;

/**
 * The pause check a reciter must pass. A start "off" a pause (one is near, but
 * the start isn't in it) is a timing error a listener sees as the light
 * moving early or late; joined ayat are allowed, but too few starts in a
 * pause leave the timings unchecked; and a surah whose starts all fit
 * better moved by over 1.5 s is wrong throughout, as Al-Ikhlas half a
 * second late is not. Set on 9 December 2026 from the first 21 reciters,
 * where the passing ones had 93% or more in a pause and 2.5% or fewer off.
 */
const PASS = { inPause: 0.9, off: 0.03, shiftMs: 1500 };

/** What keeps a recording's timings out of the catalog, by the pause check. */
export function pauseCheckProblems(
  tally: { total: number; inPause: number; off: number },
  shifts: { surah: number; shift: number }[],
): string[] {
  const problems: string[] = [];
  if (tally.inPause < PASS.inPause * tally.total)
    problems.push(`pause check: ${percent(tally.inPause / tally.total)} of starts in a pause, under ${percent(PASS.inPause)}`);
  if (tally.off > PASS.off * tally.total)
    problems.push(`pause check: ${percent(tally.off / tally.total)} of starts off a pause, over ${percent(PASS.off)}`);
  for (const { surah, shift } of shifts)
    if (Math.abs(shift) > PASS.shiftMs)
      problems.push(
        `pause check: ${surahName(surah)} fits better with every start ${seconds(Math.abs(shift))} ${shift > 0 ? "later" : "earlier"}`,
      );
  return problems;
}
/** A basmala this many times longer or shorter than the reciter's usual one is reported. */
const BASMALA_MISFIT = 1.4;

type Measured = {
  surah: number;
  bytes: number;
  sha256: string;
  duration: number;
  kbps: number | null;
  sampleRate: number;
  problems: string[];
  starts: number[] | null;
  /** Its timings were numbered from 0 (timings.ts). */
  renumbered: boolean;
  levels: Float32Array;
};

async function measure(readId: number, surah: number): Promise<Measured> {
  const file = audioFile(readId, surah);
  const data = readFileSync(file);
  const sha256 = createHash("sha256").update(data).digest("hex");
  const scan = scanMp3(data);
  const problems = fileProblems(scan);
  const heard = await levels(file, sha256);
  if (heard.errors) problems.push(`ffmpeg: ${heard.errors.split("\n")[0]}`);
  const timings = normaliseTimings(await surahTimings(readId, surah), surah, scan.ms);
  if ("problems" in timings) problems.push(...timings.problems);
  return {
    surah,
    bytes: data.length,
    sha256,
    duration: scan.ms,
    kbps: constantKbps(scan),
    sampleRate: scan.sampleRate,
    problems,
    starts: "starts" in timings ? timings.starts : null,
    renumbered: "renumbered" in timings && timings.renumbered,
    levels: heard.levels,
  };
}

type Start = { surah: number; ayah: number; at: number; offset: number; verdict: Verdict };

/** A reciter's catalog entry: who he is from the list, with his surahs, checked as the app checks them. */
function catalogEntry(source: ReciterSource, surahs: unknown) {
  const { read: _, ...reciter } = source;
  return Reciter.safeParse({ ...reciter, surahs });
}

export type Built = { reciter: Reciter | null; report: string; summary: string; pauseCheck?: string };

export async function buildReciter(source: ReciterSource): Promise<Built> {
  const [reads, byFolder] = await Promise.all([timedReads(), moshafs()]);
  const read = reads.find((r) => r.id === source.read);
  if (!read || !isHafs(read)) {
    const why = read ? `read ${read.id} is ${read.rewaya}, not Hafs` : `mp3quran has no timings for read ${source.read}`;
    return { reciter: null, report: `# ${source.name.en}\n\n${why}\n`, summary: `${source.id}: ${why}` };
  }
  const surahs = SURAHS.map((_, i) => i + 1);
  await inParallel(surahs, 3, (surah) => download(audioUrl(read, surah), audioFile(read.id, surah)));
  const measured: Measured[] = [];
  await inParallel(surahs, Math.max(1, cpus().length - 2), async (surah) => {
    measured[surah - 1] = await measure(read.id, surah);
  });

  const depth = pauseDepth(measured.map((m) => m.levels));
  const pauses = measured.map((m) => findPauses(m.levels, depth));
  const starts: Start[] = [];
  let control = 0;
  const shifted: string[] = [];
  const shifts: { surah: number; shift: number }[] = [];
  const perSurah: { surah: number; inPause: number; of: number }[] = [];
  for (const m of measured) {
    if (!m.starts) continue;
    const p = pauses[m.surah - 1]!;
    let inPause = 0;
    m.starts.forEach((at, i) => {
      const offset = offsetToPause(at, p);
      const v = verdict(offset);
      starts.push({ surah: m.surah, ayah: i + 1, at, offset, verdict: v });
      if (v === "pause") inPause++;
      if (verdict(offsetToPause(at + CONTROL_SHIFT_MS, p)) === "pause") control++;
    });
    perSurah.push({ surah: m.surah, inPause, of: m.starts.length });
    const shift = betterShift(m.starts, p);
    if (shift) shifts.push({ surah: m.surah, shift: shift.shift });
    if (shift)
      shifted.push(
        `${surahName(m.surah)}: ${percent(shift.before)} in a pause as given, ${percent(shift.after)} with every start ${Math.abs(shift.shift)} ms ${shift.shift > 0 ? "later" : "earlier"}`,
      );
  }

  const withBasmala = measured.filter((m) => hasBasmala(m.surah) && m.starts);
  const usual = usualBasmala(withBasmala.map((m) => ({ firstAyah: m.starts![0]!, pauses: pauses[m.surah - 1]! }))) ?? 0;
  const basmala = new Map<number, number>();
  const basmalaNotes: string[] = [];
  for (const m of withBasmala) {
    const found = usual ? findBasmala(m.starts![0]!, pauses[m.surah - 1]!, usual) : null;
    if (!found) {
      basmalaNotes.push(`${surahName(m.surah)}: no voice before ayah 1`);
      continue;
    }
    basmala.set(m.surah, found.at);
    const misfit = found.lasts / usual;
    if (misfit > BASMALA_MISFIT || misfit < 1 / BASMALA_MISFIT)
      basmalaNotes.push(`${surahName(m.surah)}: from ${clock(found.at)}, ${seconds(found.lasts)} of voice before ayah 1`);
  }
  // In Al-Fatihah the basmala is ayah 1, timed by mp3quran: a check on the length found.
  const fatiha = measured[0]!.starts;

  const count = (v: Verdict) => starts.filter((s) => s.verdict === v).length;
  const total = starts.length;
  const problems = [
    ...measured.flatMap((m) => m.problems.map((p) => `${surahName(m.surah)}: ${p}`)),
    ...(total ? pauseCheckProblems({ total, inPause: count("pause"), off: count("off") }, shifts) : []),
  ];
  const entries: SurahAudio[] = measured.map((m) => ({
    file: `${source.id}/${surahNumber(m.surah)}.${m.sha256.slice(0, 12)}.mp3`,
    bytes: m.bytes,
    sha256: m.sha256,
    duration: m.duration,
    basmala: basmala.get(m.surah) ?? null,
    ayat: m.starts ?? [],
  }));
  const parsed = problems.length ? null : catalogEntry(source, entries);
  if (parsed && !parsed.success) problems.push(...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));

  const bytes = measured.reduce((sum, m) => sum + m.bytes, 0);
  const hours = measured.reduce((sum, m) => sum + m.duration, 0) / 3_600_000;
  const rates = [...new Set(measured.map((m) => `${m.kbps ?? "variable"} kbps, ${m.sampleRate / 1000} kHz`))];
  const worst = starts.filter((s) => s.verdict === "off").sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
  const joined = starts.filter((s) => s.verdict === "joined");
  const lowest = perSurah.filter((s) => s.inPause < s.of).sort((a, b) => a.inPause / a.of - b.inPause / b.of);
  const moshaf = byFolder.get(read.folder_url);

  const report = [
    `# ${source.name.en} · ${source.name.ar}`,
    "",
    `mp3quran read ${read.id}, ${read.folder_url}, labelled «${moshaf?.label.ar ?? "?"}». Listed here as ${source.style}.`,
    "",
    `- Files: ${measured.length}, ${(bytes / 1e9).toFixed(2)} GB, ${hours.toFixed(1)} hours; ${rates.join("; ")}`,
    `- Problems: ${problems.length ? "" : "none"}`,
    ...problems.map((p) => `  - ${p}`),
    `- Ayah starts in a pause (or within ${NEAR_MS} ms of one): ${count("pause")} of ${total} (${percent(count("pause") / total)})`,
    `- Joined, with no pause within ${seconds(JOINED_MS)}: ${count("joined")} (${percent(count("joined") / total)})`,
    `- Off, a pause ${NEAR_MS} ms to ${seconds(JOINED_MS)} away: ${count("off")} (${percent(count("off") / total)})`,
    `- Every start moved ${CONTROL_SHIFT_MS / 1000} s, as a control: ${percent(control / total)} in a pause`,
    `- Pauses are ${depth.toFixed(1)} dB below the voice around them in this recording`,
    `- Basmala: found in ${basmala.size} of ${withBasmala.length} surahs; usually ${seconds(usual)} of voice up to ayah 1${fatiha ? ` (Al-Fatihah's ayah 1, the basmala there, lasts ${seconds(fatiha[1]! - fatiha[0]!)} with the pause after it)` : ""}`,
    `- Timings numbered from 0 and renumbered: ${
      measured
        .filter((m) => m.renumbered)
        .map((m) => surahName(m.surah))
        .join(", ") || "none"
    }`,
    "",
    "## Starts off a pause, the furthest first",
    "",
    ...(worst.length ? worst.map((s) => `- ${describe(s)}`) : ["None."]),
    "",
    "## Joined",
    "",
    ...(joined.length ? joined.map((s) => `- ${describe(s)}`) : ["None."]),
    "",
    "## Surahs with starts outside a pause",
    "",
    ...(lowest.length ? lowest.slice(0, 15).map((s) => `- ${surahName(s.surah)}: ${s.inPause} of ${s.of} in a pause`) : ["None."]),
    "",
    "## Timings that fit better shifted",
    "",
    ...(shifted.length ? shifted.map((s) => `- ${s}`) : ["None."]),
    "",
    "## Basmala notes",
    "",
    ...(basmalaNotes.length ? basmalaNotes.map((s) => `- ${s}`) : ["None."]),
    "",
  ].join("\n");
  const pauseCheck = `${percent(count("pause") / total)} of ${total} starts in a pause, ${count("joined")} joined, ${count("off")} off (control ${percent(control / total)})`;
  const summary = `${source.id}: ${measured.length} files, ${(bytes / 1e9).toFixed(2)} GB, ${rates.join("; ")}; ${pauseCheck}; ${problems.length} problems`;
  return { reciter: parsed?.success ? parsed.data : null, report, summary, pauseCheck };
}

const percent = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : "n/a");
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
const surahName = (surah: number) => `${surah} ${SURAHS[surah - 1]!.en}`;

function clock(ms: number): string {
  const s = ms / 1000;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = (s % 60).toFixed(1).padStart(4, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

function describe(s: Start): string {
  const where = s.offset > 0 ? `the next pause starts ${seconds(s.offset)} later` : `the last pause ended ${seconds(-s.offset)} earlier`;
  return `${s.surah}:${s.ayah} ${SURAHS[s.surah - 1]!.en}, at ${clock(s.at)}: ${s.verdict === "joined" && !Number.isFinite(s.offset) ? "no pause in the recording" : where}`;
}

/** One line per surah, so a rebuild's changes read well in a diff. */
export function catalogJson(reciters: Reciter[]): string {
  const lines = reciters.map(({ surahs: audio, ...reciter }) => {
    const head = JSON.stringify(reciter);
    const surahs = audio.map((s) => `        ${JSON.stringify(s)}`).join(",\n");
    return `    ${head.slice(0, -1)},\n      "surahs": [\n${surahs}\n      ]\n    }`;
  });
  return `{\n  "reciters": [\n${lines.join(",\n")}\n  ]\n}\n`;
}

if (import.meta.main) {
  const all = loadReciters();
  const named = process.argv.slice(2);
  const unknown = named.filter((id) => !all.some((r) => r.id === id));
  if (unknown.length) throw new Error(`not in catalog/reciters.json: ${unknown.join(", ")}`);
  const kept = (JSON.parse(readFileSync(CATALOG_FILE, "utf8")) as { reciters: { id: string; surahs: unknown }[] }).reciters;
  const built = new Map<string, Reciter | null>();
  mkdirSync(REPORTS, { recursive: true });
  for (const source of all.filter((r) => !named.length || named.includes(r.id))) {
    const result = await buildReciter(source);
    writeFileSync(join(REPORTS, `${source.id}.md`), result.report);
    if (result.pauseCheck) writeFileSync(pauseCheckFile(source.id, source.read), result.pauseCheck);
    console.log(result.summary);
    built.set(source.id, result.reciter);
  }
  const reciters = all.flatMap((source) => {
    if (built.has(source.id)) return built.get(source.id) ?? [];
    const surahs = kept.find((k) => k.id === source.id)?.surahs;
    if (surahs === undefined) return [];
    const entry = catalogEntry(source, surahs);
    if (!entry.success) console.log(`${source.id}: left out, as its kept entry no longer passes the catalog's checks`);
    return entry.data ?? [];
  });
  writeFileSync(CATALOG_FILE, catalogJson(reciters));
  console.log(`Wrote ${CATALOG_FILE} with ${reciters.length} reciters; reports in ${REPORTS}`);
}
