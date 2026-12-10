// Builds the catalog for the reciters in catalog/reciters.json, or for the ones
// named. For each surah it downloads the exact file mp3quran's timings were
// measured on into ~/.cache/bisawt/audio/<recitation>/, stops unless it is the
// file mp3quran timed, checks the file, puts the timings in the catalog's
// shape, and checks every ayah start against the recording's pauses. Writes
// packages/catalog/catalog.json and a report per reciter,
// ~/.cache/bisawt/reports/<id>.md; see docs/catalog.md.
//
//   bun run catalog:build [id ...]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { hasBasmala, passes, Reciter, SURAHS, type SurahAudio, type Timing } from "@bisawt/catalog";
import { inParallel } from "./download.ts";
import { FILES, keep, keepChecked } from "./files.ts";
import { levels } from "./envelope.ts";
import { ayahName, clock, percent, seconds, surahName } from "./format.ts";
import { lightAgainst, type Difference } from "./light.ts";
import { LOST_MS } from "./lostPlace.ts";
import { constantKbps, fileProblems, scanMp3 } from "./mp3.ts";
import { mp3quranRecording } from "./mp3quranSource.ts";
import { audioFile, pauseCheckFile, REPO, REPORTS, surahNumber } from "./paths.ts";
import { CONTROL_SHIFT_MS, isConfirmed, isError, pauseCheckProblems, startsIn, type Shift, type Start } from "./pauseCheck.ts";
import { betterShift, findPauses, JOINED_MS, NEAR_MS, offsetToPause, pauseDepth, verdict, type Verdict } from "./pauses.ts";
import { quaRecording } from "./quaSource.ts";
import { loadReciters, originOf, type ReciterSource } from "./reciters.ts";
import type { Recording } from "./recording.ts";
import { lostSurah, opinionStarts } from "./repairs.ts";
import { mapTime, repeatedPasses, type Repeat } from "./sameRecording.ts";
import { agreement, movedOpinion, opinionsOn, voiceStarts, type FileId, type Opinion } from "./secondOpinion.ts";
import { movedTimings, served, type Served } from "./serve.ts";
import { returns, surahTimings, type AyahTiming, type Words } from "./timings.ts";

export const CATALOG_FILE = join(REPO, "packages", "catalog", "catalog.json");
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
  /** What is wrong with the file. */
  problems: string[];
  /** The aligner's entries on the file it timed, and the words it heard in each (lostPlace.ts). */
  raw: AyahTiming[];
  words: (Words | null)[];
  /** The same entries on the file served. */
  entries: AyahTiming[];
  levels: Float32Array;
};

async function measure(recording: Recording, surah: number): Promise<Measured> {
  const timed = await recording.timed(surah);
  const { path, data, sha256, copy, problems: copying } = await served(timed, await recording.inPlace(surah, timed));
  const scan = scanMp3(data);
  const problems = [...copying, ...fileProblems(scan)];
  const heard = await levels(path, sha256);
  if (heard.errors) problems.push(`ffmpeg: ${heard.errors.split("\n")[0]}`);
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
    raw: timed.entries,
    words: timed.words,
    entries: copy ? movedTimings(timed.entries, copy) : timed.entries,
    levels: heard.levels,
  };
}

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
  const recording = source.qua ? await quaRecording(source.qua) : await mp3quranRecording(source);
  if ("refused" in recording)
    return { reciter: null, report: `# ${source.name.en}\n\n${recording.refused}\n`, summary: `${source.id}: ${recording.refused}` };
  const { about, aligner } = recording;
  const measured: Measured[] = [];
  await inParallel(
    SURAHS.map((_, i) => i + 1),
    Math.max(1, cpus().length - 2),
    async (surah) => {
      measured[surah - 1] = await measure(recording, surah);
    },
  );

  const depth = pauseDepth(measured.map((m) => m.levels));
  const pauses = measured.map((m) => findPauses(m.levels, depth));
  const verdictIn = (surah: number) => (at: number) => verdict(offsetToPause(at, pauses[surah - 1]!));
  // The opinions are on the files the aligner timed; moved onto the files served, as the timings are.
  const timedFiles = measured.map((m) => m.timed);
  const opinions = (await opinionsOn(source, timedFiles)).map((o) =>
    movedOpinion(o, (surah, ms) => (measured[surah - 1]!.copy ? mapTime(ms, measured[surah - 1]!.copy!) : ms)),
  );
  /** The opinion that times every pass (QUA), which the light is held to. */
  const follower = opinions.find((o) => o.timelines);
  const followerName = follower?.name ?? "an opinion that times every pass";
  const firstVoices = new Map(measured.map((m) => [m.surah, voiceStarts(m.entries)]));
  const opinion = agreement(opinions, firstVoices);
  const thirdOpinions = opinions.filter((o) => o !== follower);
  const thirds = agreement(thirdOpinions, firstVoices);
  // A surah taken from the follower is checked by the others: the rest, and the aligner's own timings, which lost
  // their place in a stretch, not all through (Al-Jalil's An-Naml: v4 times the second pass of 65 to 93 as QUA does).
  const own: Opinion = {
    name: aligner,
    source: aligner,
    starts: firstVoices,
    timelines: new Map(measured.map((m) => [m.surah, { entries: m.entries, words: [] }])),
  };
  const others = agreement([...thirdOpinions, own], firstVoices);

  const final = new Map(measured.map((m) => [m.surah, m.entries]));
  const fromFollower = new Set<number>();
  const lost: string[] = [];
  const takenSurahs: string[] = [];
  for (const m of measured) {
    const found = lostSurah(
      m.surah,
      { name: aligner, ...m },
      {
        name: followerName,
        source: follower?.source ?? "",
        timeline: follower?.timelines?.get(m.surah),
        offset: follower ? opinion.offset(opinions.indexOf(follower), m.surah) : null,
      },
      { names: thirdOpinions.map((o) => o.name), heard: (ayah) => thirds.heard(m.surah, ayah) },
      (p) => verdictIn(m.surah)(p.at) === "pause" || others.agrees(m.surah, p.ayah, p.voice) === true,
    );
    if (!found) continue;
    if ("lost" in found) lost.push(...found.lost);
    else {
      final.set(m.surah, found.taken);
      fromFollower.add(m.surah);
      takenSurahs.push(found.note);
    }
  }

  // A start off a pause, which every opinion hears elsewhere, in a pause.
  const takenStarts: string[] = [];
  for (const m of measured) {
    if (fromFollower.has(m.surah)) continue;
    const { entries, taken } = opinionStarts(final.get(m.surah)!, {
      verdict: verdictIn(m.surah),
      agrees: (ayah, voice) => opinion.agrees(m.surah, ayah, voice),
      heard: (ayah) => opinion.heard(m.surah, ayah),
    });
    final.set(m.surah, entries);
    for (const { ayah, from, to } of taken)
      takenStarts.push(
        `${ayahName(m.surah, ayah)}: ${aligner}'s voice at ${clock(from)} is off a pause; the opinions hear it begin ${seconds(Math.abs(to - from))} ${to > from ? "later" : "earlier"}, in a pause`,
      );
  }

  const timingProblems: string[] = [];
  const timings = new Map<number, ReturnType<typeof surahTimings>>();
  for (const m of measured) {
    const t = surahTimings(final.get(m.surah)!, m.surah, m.duration);
    timings.set(m.surah, t);
    if ("problems" in t) timingProblems.push(...t.problems.map((p) => `${surahName(m.surah)}: ${p}`));
  }
  // A later pass that is the very audio of an earlier one is the file repeating a stretch of itself, not the reciter
  // going back. The owner doesn't mind an ayah heard again, and the light follows the audio, so it is a note.
  const withReturns = measured.filter((m) => (timings.get(m.surah) as { again?: unknown }).again);
  const repeated = new Map<number, Repeat[]>();
  await inParallel(withReturns, Math.max(1, cpus().length - 2), async (m) => {
    const found = await repeatedPasses(m.path, passes(timings.get(m.surah) as Timing), m.duration);
    if (found.length) repeated.set(m.surah, found);
  });
  const repeats = [...repeated].sort(([a], [b]) => a - b).flatMap(([surah, found]) => repeatNotes(surah, found));
  const repeatedCount = [...repeated.values()].reduce((sum, found) => sum + found.length, 0);

  const starts: Start[] = [];
  const shifted: string[] = [];
  const shifts: Shift[] = [];
  const perSurah: { surah: number; inPause: number; of: number }[] = [];
  let lightMs = 0;
  const lightStretches: (Difference & { surah: number })[] = [];
  for (const m of measured) {
    const t = timings.get(m.surah)!;
    if (!("ayat" in t)) continue;
    const p = pauses[m.surah - 1]!;
    const judges = fromFollower.has(m.surah) ? others : opinion;
    const inSurah = startsIn(m.surah, final.get(m.surah)!, p, (ayah, voice) => judges.agrees(m.surah, ayah, voice));
    starts.push(...inSurah);
    perSurah.push({ surah: m.surah, inPause: inSurah.filter((s) => s.verdict === "pause").length, of: inSurah.length });
    const shift = betterShift(
      inSurah.map(({ at }) => at),
      p,
      [t.basmala ?? Infinity, m.duration],
    );
    if (shift) {
      shifts.push({ surah: m.surah, shift: shift.shift, agreed: inSurah.filter((s) => s.agreed === true).length, of: inSurah.length });
      shifted.push(
        `${surahName(m.surah)}: ${percent(shift.before)} in a pause as given, ${percent(shift.after)} with every start ${Math.abs(shift.shift)} ms ${shift.shift > 0 ? "later" : "earlier"}`,
      );
    }
    const timeline = follower?.timelines?.get(m.surah);
    if (timeline && !fromFollower.has(m.surah))
      for (const d of lightAgainst(final.get(m.surah)!, timeline, m.surah, m.duration))
        if (d.ms > 1000) {
          lightMs += d.ms;
          lightStretches.push({ ...d, surah: m.surah });
        }
  }
  const control = starts.filter((s) => s.control).length;
  const errors = starts.filter(isError);
  const later = starts.filter((s) => s.again);
  const timedByOpinion = starts.filter((s) => s.agreed !== null).length;

  const withBasmala = measured.filter((m) => hasBasmala(m.surah) && "ayat" in timings.get(m.surah)!);
  const noBasmala = withBasmala
    .filter((m) => (timings.get(m.surah) as { basmala: number | null }).basmala === null)
    .map((m) => surahName(m.surah));
  const returned = measured.flatMap((m) => returns(final.get(m.surah)!).map((ayah) => `${m.surah}:${ayah}`));

  const count = (v: Verdict) => starts.filter((s) => s.verdict === v).length;
  const total = starts.length;
  const pauseProblems = pauseCheckProblems(starts, shifts);
  const problems = [
    ...measured.flatMap((m) => m.problems.map((p) => `${surahName(m.surah)}: ${p}`)),
    ...timingProblems,
    ...lost,
    ...pauseProblems,
  ];
  const entries: SurahAudio[] = measured.map((m) => {
    const t = timings.get(m.surah)!;
    return {
      file: `${source.id}/${surahNumber(m.surah)}.${m.sha256.slice(0, 12)}.mp3`,
      bytes: m.bytes,
      sha256: m.sha256,
      duration: m.duration,
      basmala: "ayat" in t ? t.basmala : null,
      ayat: "ayat" in t ? t.ayat : [],
      again: "ayat" in t ? t.again : undefined,
    };
  });
  const parsed = problems.length ? null : catalogEntry(source, entries);
  if (parsed && !parsed.success) problems.push(...parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`));

  const bytes = measured.reduce((sum, m) => sum + m.bytes, 0);
  const hours = measured.reduce((sum, m) => sum + m.duration, 0) / 3_600_000;
  const rates = [...new Set(measured.map((m) => `${m.kbps ?? "variable"} kbps, ${m.sampleRate / 1000} kHz`))];
  const worst = starts.filter((s) => s.verdict === "off").sort((a, b) => Math.abs(b.offset) - Math.abs(a.offset));
  const joined = starts.filter((s) => s.verdict === "joined");
  const lowest = perSurah.filter((s) => s.inPause < s.of).sort((a, b) => a.inPause / a.of - b.inPause / b.of);
  const longest = [...lightStretches].sort((a, b) => b.ms - a.ms);

  const copies = measured.flatMap((m) =>
    m.copy
      ? [
          `${surahName(m.surah)}: ${m.copy.how} (${m.kbps ?? "variable"} kbps, ${m.sampleRate / 1000} kHz); mp3quran's times move ${Math.round(m.copy.offset)} ms${Math.abs(m.copy.drift) >= 1 ? `, and ${Math.round(m.copy.drift * 3.6)} ms more each hour into the file` : ""}`,
        ]
      : [],
  );
  const agreedOn = starts.filter((s) => s.agreed).length;
  const report = [
    `# ${source.name.en} · ${source.name.ar}`,
    "",
    `${about}. Listed here as ${source.style}.`,
    "",
    `- Files: ${measured.length}, ${(bytes / 1e9).toFixed(2)} GB, ${hours.toFixed(1)} hours; ${rates.join("; ")}`,
    `- Problems: ${problems.length ? "" : "none"}`,
    ...problems.map((p) => `  - ${p}`),
    `- Passes (each ayah's first recitation and each later one): ${total}, ${later.length} of them later passes`,
    `- Starts in a pause (or within ${NEAR_MS} ms of one): ${count("pause")} of ${total} (${percent(count("pause") / total)})`,
    `- Joined, with no pause within ${seconds(JOINED_MS)}: ${count("joined")} (${percent(count("joined") / total)})`,
    `- Off, a pause ${NEAR_MS} ms to ${seconds(JOINED_MS)} away: ${count("off")} (${percent(count("off") / total)})`,
    `- Every start moved ${CONTROL_SHIFT_MS / 1000} s, as a control: ${percent(control / total)} in a pause`,
    `- Pauses are ${depth.toFixed(1)} dB below the voice around them in this recording`,
    `- Second opinion: ${opinions.length ? `${opinions.map((o) => o.source).join("; ")}; it agrees on ${agreedOn} of the ${timedByOpinion} passes it times, which confirms ${starts.filter(isConfirmed).length} of ${total} (${percent(starts.filter(isConfirmed).length / total)}), and leaves ${errors.length} off a pause unconfirmed; of the ${later.length} later passes, ${later.filter(isConfirmed).length} confirmed (${later.filter((s) => s.agreed).length} by an opinion), ${later.filter(isError).length} errors` : "none"}`,
    `- Light against ${followerName}: ${follower ? `differs for ${seconds(lightMs)} in all, in stretches over a second, the longest ${seconds(longest[0]?.ms ?? 0)}${fromFollower.size ? `, besides the surahs taken from it` : ""}` : "none times these files"}`,
    `- Lost place (an entry holding none of its ayah's words for over ${seconds(LOST_MS)}): ${lost.length + takenSurahs.length ? `${lost.length + takenSurahs.length}, below` : "none"}`,
    `- Repairs: ${takenStarts.length} starts taken from the opinions, ${takenSurahs.length} surahs from ${follower?.name ?? "an opinion"}`,
    `- Basmala: said in ${withBasmala.length - noBasmala.length} of ${withBasmala.length} surahs${noBasmala.length ? `; not in ${noBasmala.join(", ")}` : ""}`,
    `- Goes back to an ayah already recited, as in prayer: ${returned.length ? `${returned.length} time${returned.length === 1 ? "" : "s"}, at ${returned.slice(0, 20).join(", ")}${returned.length > 20 ? " …" : ""}` : "never"}`,
    `- Files in place of mp3quran's: ${copies.length ? `${copies.length}, below` : "none"}`,
    `- Repeats a stretch of itself (a later pass the very audio of an earlier one, heard again and lit as heard): ${repeats.length ? `${repeatedCount} later pass${repeatedCount === 1 ? "" : "es"} in ${repeated.size} surah${repeated.size === 1 ? "" : "s"}, below` : "never"}`,
    "",
    ...(copies.length ? ["## Files in place of mp3quran's", "", ...copies.map((c) => `- ${c}`), ""] : []),
    ...(repeats.length ? ["## Where the file repeats itself", "", ...repeats.map((r) => `- ${r}`), ""] : []),
    ...(takenSurahs.length || lost.length
      ? [
          "## Where the aligner lost its place",
          "",
          ...takenSurahs.map((t) => `- ${t}`),
          ...lost.map((l) => `- ${l} (left as it is: a problem)`),
          "",
        ]
      : []),
    ...(takenStarts.length ? ["## Starts taken from the opinions", "", ...takenStarts.map((t) => `- ${t}`), ""] : []),
    ...(longest.length
      ? [
          `## Where the light differs from ${follower!.name}'s, the longest first`,
          "",
          ...longest
            .slice(0, 20)
            .map((d) => `- ${surahName(d.surah)}, at ${clock(d.start)}: ${seconds(d.ms)}, ayah ${d.ours} against ${d.theirs}`),
          "",
        ]
      : []),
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
  const pauseCheck = `${percent(count("pause") / total)} of ${total} starts in a pause, ${count("joined")} joined, ${count("off")} off (control ${percent(control / total)})${opinions.length ? `; ${percent(starts.filter(isConfirmed).length / total)} confirmed with the second opinion, ${errors.length} unconfirmed off` : ""}${follower ? `; light differs from QUA's for ${seconds(lightMs)}` : ""}${takenStarts.length + takenSurahs.length ? `; repaired ${takenStarts.length} starts, ${takenSurahs.length} surahs` : ""}${repeatedCount ? `; repeats itself in ${repeatedCount} later pass${repeatedCount === 1 ? "" : "es"}` : ""}`;
  const summary = `${source.id}: ${measured.length} files, ${(bytes / 1e9).toFixed(2)} GB, ${rates.join("; ")}; ${pauseCheck}; ${problems.length} problems`;
  const files = entries.map((e, i): [string, string] => [e.file, measured[i]!.path]);
  return parsed?.success ? { reciter: parsed.data, files, report, summary, pauseCheck } : { reciter: null, report, summary, pauseCheck };
}

/**
 * A surah's repeated passes (repeatedPasses) as a listener hears them: each run of later passes of ayat in turn, one
 * after another, is one stretch of the file heard again (Ibrahim Al-Dosari's Ibrahim: ayat 1 to 27, three times).
 */
export function repeatNotes(surah: number, found: Repeat[]): string[] {
  const runs: Repeat[][] = [];
  for (const r of [...found].sort((a, b) => a.at - b.at)) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && r.ayah === last.ayah + 1 && r.at === last.end) run.push(r);
    else runs.push([r]);
  }
  return runs.map((run) => {
    const [first, last] = [run[0]!, run.at(-1)!];
    const ayat = run.length === 1 ? `ayah ${first.ayah}` : `ayat ${first.ayah} ${run.length === 2 ? "and" : "to"} ${last.ayah}`;
    const nccs = run.map((r) => r.ncc.toFixed(2)).sort();
    const ncc = nccs[0] === nccs.at(-1) ? nccs[0] : `${nccs[0]} to ${nccs.at(-1)}`;
    return `${surahName(surah)}: ${ayat}, ${seconds(last.end - first.at)} from ${clock(first.at)}, ${run.length === 1 ? "is" : "are"} the very audio of the pass${run.length === 1 ? "" : "es"} from ${clock(first.of)} (correlation ${ncc})`;
  });
}

function describe(s: Start): string {
  const where = s.offset > 0 ? `the next pause starts ${seconds(s.offset)} later` : `the last pause ended ${seconds(-s.offset)} earlier`;
  const opinion = s.agreed === true ? "; the second opinion agrees" : s.agreed === false ? "; the second opinion doesn't agree" : "";
  return `${ayahName(s.surah, s.ayah)}${s.again ? " recited again" : ""}, at ${clock(s.at)}: ${s.verdict === "joined" && !Number.isFinite(s.offset) ? "no pause in the recording" : where}${opinion}`;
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
