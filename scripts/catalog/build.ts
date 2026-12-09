// Builds the catalog for the reciters in catalog/reciters.json, or for the ones
// named. For each surah it downloads the exact file mp3quran's timings were
// measured on into ~/.cache/bisawt/audio/<recitation>/, stops unless it is the
// file mp3quran timed, checks the file, puts the timings in the catalog's
// shape, and checks every ayah start against the recording's pauses. Writes
// packages/catalog/catalog.json and a report per reciter,
// ~/.cache/bisawt/reports/<id>.md; see docs/catalog.md.
//
//   bun run catalog:build [id ...]
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { hasBasmala, Reciter, SURAHS, type SurahAudio } from "@bisawt/catalog";
import { download, inParallel } from "./download.ts";
import { FILES, keep, keepChecked } from "./files.ts";
import { levels } from "./envelope.ts";
import { constantKbps, fileProblems, scanMp3 } from "./mp3.ts";
import {
  audioUrl,
  isHafs,
  RELEASE,
  recitations,
  releaseTimings,
  requireAccepted,
  timingsOn,
  verdicts,
  type TimedSurah,
} from "./mp3quran.ts";
import { audioFile, pauseCheckFile, REPO, REPORTS, surahNumber } from "./paths.ts";
import { betterShift, findPauses, JOINED_MS, NEAR_MS, offsetToPause, pauseDepth, verdict, type Verdict } from "./pauses.ts";
import { loadReciters, originOf, type ReciterSource } from "./reciters.ts";
import { agreement, confirmedProblems, secondOpinions, voiceStarts, type FileId } from "./secondOpinion.ts";
import { QUA_RELEASE } from "./qua.ts";
import { QUA_ENCODING, quaRecording } from "./quaSource.ts";
import { reencoding, type Encoding } from "./reencode.ts";
import { movedTimings, served, type Served, type Timed } from "./serve.ts";
import { returns, surahTimings } from "./timings.ts";

export const CATALOG_FILE = join(REPO, "packages", "catalog", "catalog.json");
/** Moving every start this far should leave few in a pause: how much the check proves for a recording. */
const CONTROL_SHIFT_MS = 3700;

/**
 * The pause check a reciter with no second opinion must pass (secondOpinion.ts
 * has the one with). A start "off" a pause (one is near, but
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
type Measured = {
  surah: number;
  /** The file the catalog names: mp3quran's, or one serve.ts put in its place. */
  path: string;
  bytes: number;
  sha256: string;
  duration: number;
  kbps: number | null;
  sampleRate: number;
  /** The file mp3quran timed, and how its times map onto the one served, if that is another. */
  timed: FileId;
  copy: Served["copy"];
  problems: string[];
  starts: number[] | null;
  basmala: number | null;
  /** The later passes, [ayah, start] (timings.ts). */
  again: [number, number][] | undefined;
  /** The ayat the reciter went back to (timings.ts). */
  returns: number[];
  /** Where mp3quran hears each ayah begin in the file it timed, for the second opinion. */
  voices: Map<number, number>;
  levels: Float32Array;
};

/** A surah's file as mp3quran timed it, checked to be that file, with its timings. */
function timedByMp3quran(code: string, surah: number, timed: TimedSurah | undefined): Timed {
  const file = audioFile(code, surah);
  const data = readFileSync(file);
  const sha256 = createHash("sha256").update(data).digest("hex");
  return { file, data, sha256, entries: timingsOn(code, surah, sha256, timed) };
}

async function measure(source: ReciterSource, surah: number, timed: Timed, encodeAs?: Partial<Encoding>): Promise<Measured> {
  const { entries } = timed;
  const { path, data, sha256, copy, problems: copying } = await served(source, surah, timed, encodeAs);
  const scan = scanMp3(data);
  const problems = [...copying, ...fileProblems(scan)];
  const heard = await levels(path, sha256);
  if (heard.errors) problems.push(`ffmpeg: ${heard.errors.split("\n")[0]}`);
  const timings = surahTimings(copy ? movedTimings(entries, copy) : entries, surah, scan.ms);
  if ("problems" in timings) problems.push(...timings.problems);
  return {
    surah,
    path,
    bytes: data.length,
    sha256,
    duration: scan.ms,
    kbps: constantKbps(scan),
    sampleRate: scan.sampleRate,
    timed: { surah, bytes: timed.data.length, sha256: timed.sha256, path: timed.file },
    copy,
    problems,
    starts: "ayat" in timings ? timings.ayat : null,
    basmala: "ayat" in timings ? timings.basmala : null,
    again: "ayat" in timings ? timings.again : undefined,
    returns: returns(entries),
    voices: voiceStarts(entries),
    levels: heard.levels,
  };
}

type Start = { surah: number; ayah: number; again: boolean; at: number; offset: number; verdict: Verdict; agreed?: boolean | null };

/** A reciter's catalog entry: who he is from the list, with his surahs, checked as the app checks them. */
function catalogEntry(source: ReciterSource, surahs: unknown) {
  const { recitation: _, ...reciter } = source;
  return Reciter.safeParse({ ...reciter, surahs });
}

/** `files`: where each of a passing reciter's files is, by its key (files.ts). */
export type Built = {
  reciter: Reciter | null;
  files?: [key: string, path: string][];
  report: string;
  summary: string;
  pauseCheck?: string;
};

export async function buildReciter(source: ReciterSource): Promise<Built> {
  const surahs = SURAHS.map((_, i) => i + 1);
  const measured: Measured[] = [];
  const inTurn = (work: (surah: number) => Promise<Measured>) =>
    inParallel(surahs, Math.max(1, cpus().length - 2), async (surah) => {
      measured[surah - 1] = await work(surah);
    });
  let about: string;
  let code: string | null = null;
  if (source.qua) {
    const { recording, timed, unfollowed } = await quaRecording(source.qua);
    about = `QUA ${QUA_RELEASE}'s ${recording.slug} (${recording.quality === "verified" ? "verified" : "with known issues"}), from ${new URL(Object.values(recording.audio.chapter_urls)[0]!).host}, its canonical take of each ayah; ${unfollowed.rows} other passes not followed, ${unfollowed.whole} of them a whole ayah`;
    // An MP3 that passes is served as it is, one that doesn't is re-encoded at its own rate, and other audio, such as a YouTube video's, as QUA aligned it.
    const encoding = (t: Timed) => {
      if (!t.file.endsWith(".mp3")) return QUA_ENCODING;
      const scan = scanMp3(t.data);
      return fileProblems(scan).length ? reencoding(scan) : undefined;
    };
    await inTurn(async (surah) => {
      const t = await timed(surah);
      return measure(source, surah, t, encoding(t));
    });
  } else {
    const recitation = (await recitations("ar")).find((r) => r.code === source.recitation);
    if (!recitation || !isHafs(recitation)) {
      const why = recitation
        ? `${recitation.code} is ${recitation.riwayahs.map((r) => r.code).join(", ") || "of no stated riwayah"}, not Hafs`
        : `mp3quran has no timings for ${source.recitation}`;
      return { reciter: null, report: `# ${source.name.en}\n\n${why}\n`, summary: `${source.id}: ${why}` };
    }
    code = recitation.code;
    requireAccepted(code, await verdicts(recitation.id), surahs);
    const timed = await releaseTimings(recitation.id);
    await inParallel(surahs, 3, (surah) => download(audioUrl(recitation, surah), audioFile(recitation.code, surah)));
    about = `mp3quran's ${code} (${recitation.reciter.name}, ${recitation.style}), ${recitation.audio.base}, timed in release ${RELEASE}`;
    await inTurn((surah) => measure(source, surah, timedByMp3quran(recitation.code, surah, timed[surah])));
  }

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
    // Every pass's start: each ayah's first, and each later one.
    const passes = [
      ...m.starts.map((at, i) => ({ ayah: i + 1, again: false, at })),
      ...(m.again ?? []).map(([ayah, at]) => ({ ayah, again: true, at })),
    ];
    let inPause = 0;
    for (const { ayah, again, at } of passes) {
      const offset = offsetToPause(at, p);
      const v = verdict(offset);
      starts.push({ surah: m.surah, ayah, again, at, offset, verdict: v });
      if (v === "pause") inPause++;
      if (verdict(offsetToPause(at + CONTROL_SHIFT_MS, p)) === "pause") control++;
    }
    perSurah.push({ surah: m.surah, inPause, of: passes.length });
    const ats = passes.map(({ at }) => at);
    const shift = betterShift(ats, p);
    if (shift) shifts.push({ surah: m.surah, shift: shift.shift });
    if (shift)
      shifted.push(
        `${surahName(m.surah)}: ${percent(shift.before)} in a pause as given, ${percent(shift.after)} with every start ${Math.abs(shift.shift)} ms ${shift.shift > 0 ? "later" : "earlier"}`,
      );
  }

  const opinions = code
    ? await secondOpinions(
        code,
        measured.map((m) => m.timed),
      )
    : [];
  const agrees = agreement(opinions, new Map(measured.map((m) => [m.surah, m.voices])));
  // The opinions time each ayah once, so a later pass is left to the pause check.
  for (const s of starts) s.agreed = s.again ? null : agrees(s.surah, s.ayah);
  const confirmed = (s: Start) => s.verdict === "pause" || s.agreed === true;
  const errors = starts.filter((s) => s.verdict === "off" && !confirmed(s));

  const withBasmala = measured.filter((m) => hasBasmala(m.surah) && m.starts);
  const noBasmala = withBasmala.filter((m) => m.basmala === null).map((m) => surahName(m.surah));
  const returned = measured.flatMap((m) => m.returns.map((ayah) => `${m.surah}:${ayah}`));

  const count = (v: Verdict) => starts.filter((s) => s.verdict === v).length;
  const total = starts.length;
  const surahAgreed = (surah: number) => starts.filter((s) => s.surah === surah && s.agreed === true).length;
  const surahStarts = (surah: number) => starts.filter((s) => s.surah === surah).length;
  const pauseProblems = !total
    ? []
    : opinions.length
      ? confirmedProblems(
          { total, confirmed: starts.filter(confirmed).length, errors: errors.length },
          shifts.map(({ surah, shift }) => ({ surah, shift, agreed: surahAgreed(surah), of: surahStarts(surah) })),
        )
      : pauseCheckProblems({ total, inPause: count("pause"), off: count("off") }, shifts);
  const problems = [...measured.flatMap((m) => m.problems.map((p) => `${surahName(m.surah)}: ${p}`)), ...pauseProblems];
  const entries: SurahAudio[] = measured.map((m) => ({
    file: `${source.id}/${surahNumber(m.surah)}.${m.sha256.slice(0, 12)}.mp3`,
    bytes: m.bytes,
    sha256: m.sha256,
    duration: m.duration,
    basmala: m.basmala,
    ayat: m.starts ?? [],
    again: m.again,
  }));
  const parsed = problems.length ? null : catalogEntry(source, entries);
  if (parsed && !parsed.success) problems.push(...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));

  const bytes = measured.reduce((sum, m) => sum + m.bytes, 0);
  const hours = measured.reduce((sum, m) => sum + m.duration, 0) / 3_600_000;
  const rates = [...new Set(measured.map((m) => `${m.kbps ?? "variable"} kbps, ${m.sampleRate / 1000} kHz`))];
  const worst = starts.filter((s) => s.verdict === "off").sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
  const joined = starts.filter((s) => s.verdict === "joined");
  const lowest = perSurah.filter((s) => s.inPause < s.of).sort((a, b) => a.inPause / a.of - b.inPause / b.of);

  const copies = measured.flatMap((m) =>
    m.copy
      ? [
          `${surahName(m.surah)}: ${m.copy.how} (${m.kbps ?? "variable"} kbps, ${m.sampleRate / 1000} kHz); mp3quran's times move ${Math.round(m.copy.offset)} ms${Math.abs(m.copy.drift) >= 1 ? `, and ${Math.round(m.copy.drift * 3.6)} ms more each hour into the file` : ""}`,
        ]
      : [],
  );
  const report = [
    `# ${source.name.en} · ${source.name.ar}`,
    "",
    `${about}. Listed here as ${source.style}.`,
    "",
    `- Files: ${measured.length}, ${(bytes / 1e9).toFixed(2)} GB, ${hours.toFixed(1)} hours; ${rates.join("; ")}`,
    `- Problems: ${problems.length ? "" : "none"}`,
    ...problems.map((p) => `  - ${p}`),
    `- Ayah starts in a pause (or within ${NEAR_MS} ms of one): ${count("pause")} of ${total} (${percent(count("pause") / total)})`,
    `- Joined, with no pause within ${seconds(JOINED_MS)}: ${count("joined")} (${percent(count("joined") / total)})`,
    `- Off, a pause ${NEAR_MS} ms to ${seconds(JOINED_MS)} away: ${count("off")} (${percent(count("off") / total)})`,
    `- Every start moved ${CONTROL_SHIFT_MS / 1000} s, as a control: ${percent(control / total)} in a pause`,
    `- Pauses are ${depth.toFixed(1)} dB below the voice around them in this recording`,
    `- Second opinion: ${opinions.length ? `${opinions.map((o) => o.source).join("; ")}; it agrees on ${starts.filter((s) => s.agreed).length} of the ${starts.filter((s) => s.agreed !== null).length} starts it times, which confirms ${starts.filter(confirmed).length} of ${total} (${percent(starts.filter(confirmed).length / total)}), and leaves ${errors.length} off a pause unconfirmed` : "none"}`,
    `- Basmala: said in ${withBasmala.length - noBasmala.length} of ${withBasmala.length} surahs${noBasmala.length ? `; not in ${noBasmala.join(", ")}` : ""}`,
    `- Goes back to an ayah already recited, as in prayer: ${returned.length ? `${returned.length} time${returned.length === 1 ? "" : "s"}, at ${returned.slice(0, 20).join(", ")}${returned.length > 20 ? " …" : ""}` : "never"}`,
    `- Files in place of mp3quran's: ${copies.length ? `${copies.length}, below` : "none"}`,
    "",
    ...(copies.length ? ["## Files in place of mp3quran's", "", ...copies.map((c) => `- ${c}`), ""] : []),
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
  ].join("\n");
  const pauseCheck = `${percent(count("pause") / total)} of ${total} starts in a pause, ${count("joined")} joined, ${count("off")} off (control ${percent(control / total)})${opinions.length ? `; ${percent(starts.filter(confirmed).length / total)} confirmed with the second opinion, ${errors.length} unconfirmed off` : ""}`;
  const summary = `${source.id}: ${measured.length} files, ${(bytes / 1e9).toFixed(2)} GB, ${rates.join("; ")}; ${pauseCheck}; ${problems.length} problems`;
  const files = entries.map((e, i): [string, string] => [e.file, measured[i]!.path]);
  return parsed?.success ? { reciter: parsed.data, files, report, summary, pauseCheck } : { reciter: null, report, summary, pauseCheck };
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
  const opinion = s.agreed === true ? "; the second opinion agrees" : s.agreed === false ? "; the second opinion doesn't agree" : "";
  return `${s.surah}:${s.ayah} ${SURAHS[s.surah - 1]!.en}${s.again ? " recited again" : ""}, at ${clock(s.at)}: ${s.verdict === "joined" && !Number.isFinite(s.offset) ? "no pause in the recording" : where}${opinion}`;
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
    if (result.pauseCheck) writeFileSync(pauseCheckFile(source.id, originOf(source)), result.pauseCheck);
    console.log(result.summary);
    built.set(source.id, result.reciter);
    for (const [key, path] of result.files ?? []) keep(key, path);
  }
  const reciters = all.flatMap((source) => {
    if (built.has(source.id)) return built.get(source.id) ?? [];
    const surahs = kept.find((k) => k.id === source.id)?.surahs;
    if (surahs === undefined) return [];
    const entry = catalogEntry(source, surahs);
    if (!entry.success) console.log(`${source.id}: left out, as its kept entry no longer passes the catalog's checks`);
    const missing = (entry.data?.surahs ?? []).filter(
      (f, i) => !keepChecked(f.file, source.recitation ? audioFile(source.recitation, i + 1) : "", f),
    );
    if (missing.length) console.log(`${source.id}: ${missing.length} files aren't in ${FILES}; build ${source.id} to put them there`);
    return entry.data ?? [];
  });
  writeFileSync(CATALOG_FILE, catalogJson(reciters));
  console.log(`Wrote ${CATALOG_FILE} with ${reciters.length} reciters; reports in ${REPORTS}`);
}
