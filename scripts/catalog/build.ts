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
import { hasBasmala, passes, Reciter, SURAHS, type SurahAudio, type Timing } from "@bisawt/catalog";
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
import { entriesLight, lightDifferences, LIGHT_MS, type Difference } from "./light.ts";
import { LOST_MS, lostPlaces, type Words } from "./lostPlace.ts";
import type { AyahTiming } from "./mp3quran.ts";
import { onAlignersReference, opinionStarts, sides, whoLost } from "./repairs.ts";
import { mapTime, repeatedPasses, type Repeat } from "./sameRecording.ts";
import {
  agreement,
  confirmedProblems,
  movedOpinion,
  ourAlignment,
  secondOpinions,
  voiceStarts,
  type FileId,
  type Opinion,
  type Timeline,
} from "./secondOpinion.ts";
import { QUA_RELEASE } from "./qua.ts";
import { QUA_ENCODING, quaRecording } from "./quaSource.ts";
import { reencoding, type Encoding } from "./reencode.ts";
import { movedTimings, served, type Served, type Timed } from "./serve.ts";
import { passesOf, returns, surahTimings, type TimedPass } from "./timings.ts";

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
 * second late is not, unless an opinion that times that surah agrees with
 * nearly all its starts as they are (our own alignment of a surah, where
 * nothing else times the recording). Set on 9 December 2026 from the first
 * 21 reciters, where the passing ones had 93% or more in a pause and 2.5% or
 * fewer off.
 */
const PASS = { inPause: 0.9, off: 0.03, shiftMs: 1500, shiftAgreed: 0.98 };

/** What keeps a recording's timings out of the catalog, by the pause check. */
export function pauseCheckProblems(
  tally: { total: number; inPause: number; off: number },
  shifts: { surah: number; shift: number; agreed?: number; of?: number }[],
): string[] {
  const problems: string[] = [];
  if (tally.inPause < PASS.inPause * tally.total)
    problems.push(`pause check: ${percent(tally.inPause / tally.total)} of starts in a pause, under ${percent(PASS.inPause)}`);
  if (tally.off > PASS.off * tally.total)
    problems.push(`pause check: ${percent(tally.off / tally.total)} of starts off a pause, over ${percent(PASS.off)}`);
  for (const { surah, shift, agreed = 0, of = Infinity } of shifts)
    if (Math.abs(shift) > PASS.shiftMs && agreed < PASS.shiftAgreed * of)
      problems.push(
        `pause check: ${surahName(surah)} fits better with every start ${seconds(Math.abs(shift))} ${shift > 0 ? "later" : "earlier"}`,
      );
  return problems;
}

/** The second opinions' check holds a recording they time most of; one they time in a few surahs is held to the pause check. */
const OPINIONS_TIME = 0.5;
/** A surah's timeline is taken whole from QUA only where it is itself confirmed on this share of its starts there:
 *  the share the second opinions' check holds a whole recording to. */
const TAKEN_CONFIRMED = 0.98;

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

/** A surah's file as mp3quran timed it, checked to be that file, with its timings. */
function timedByMp3quran(code: string, surah: number, timed: TimedSurah | undefined): Timed {
  const file = audioFile(code, surah);
  const data = readFileSync(file);
  const sha256 = createHash("sha256").update(data).digest("hex");
  return { file, data, sha256, ...timingsOn(code, surah, sha256, timed) };
}

async function measure(source: ReciterSource, surah: number, timed: Timed, encodeAs?: Partial<Encoding>): Promise<Measured> {
  const { path, data, sha256, copy, problems: copying } = await served(source, surah, timed, encodeAs);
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

type Start = {
  surah: number;
  ayah: number;
  again: boolean;
  at: number;
  offset: number;
  verdict: Verdict;
  agreed?: boolean | null;
};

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

/** The light against an opinion's timeline of the same file: our passes and its rows, each lighting its ayah. */
const differences = (entries: AyahTiming[], timeline: Timeline, surah: number, duration: number): Difference[] => {
  const ours = surahTimings(entries, surah, duration);
  if (!("ayat" in ours)) return [];
  return lightDifferences(passes(ours), entriesLight(timeline.entries), duration);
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
  /** Whose alignment the timings are: mp3quran's or QUA's. */
  let aligner: string;
  if (source.qua) {
    const { recording, timed, extra } = await quaRecording(source.qua);
    aligner = "QUA";
    about = `QUA ${QUA_RELEASE}'s ${recording.slug} (${recording.quality === "verified" ? "verified" : "with known issues"}), from ${new URL(Object.values(recording.audio.chapter_urls)[0]!).host}, every pass it lists: ${extra.rows} beyond each ayah's canonical take, ${extra.whole} of them a whole ayah`;
    // An MP3 that passes is served as it is, one that doesn't is re-encoded at its own rate (one below the floor is
    // refused, never re-encoded: serve.ts), and other audio, such as a YouTube video's, as QUA aligned it.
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
    aligner = "mp3quran";
    requireAccepted(code, await verdicts(recitation.id), surahs);
    const timed = await releaseTimings(recitation.id);
    await inParallel(surahs, 3, (surah) => download(audioUrl(recitation, surah), audioFile(recitation.code, surah)));
    about = `mp3quran's ${code} (${recitation.reciter.name}, ${recitation.style}), ${recitation.audio.base}, timed in release ${RELEASE}`;
    await inTurn((surah) => measure(source, surah, timedByMp3quran(recitation.code, surah, timed[surah])));
  }

  const depth = pauseDepth(measured.map((m) => m.levels));
  const pauses = measured.map((m) => findPauses(m.levels, depth));
  const verdictIn = (surah: number) => (at: number) => verdict(offsetToPause(at, pauses[surah - 1]!));
  // The opinions are on the files the aligner timed; moved onto the files served, as the timings are.
  const timedFiles = measured.map((m) => m.timed);
  const opinions = [...(code ? await secondOpinions(code, timedFiles) : []), ourAlignment(originOf(source), timedFiles)]
    .filter((o) => o !== null)
    .map((o) => movedOpinion(o, (surah, ms) => (measured[surah - 1]!.copy ? mapTime(ms, measured[surah - 1]!.copy!) : ms)));
  /** The opinion that times every pass (QUA), which the light is held to. */
  const follower = opinions.find((o) => o.timelines);
  const followerAt = follower ? opinions.indexOf(follower) : -1;
  const firstVoices = new Map(measured.map((m) => [m.surah, voiceStarts(m.entries)]));
  const opinion = agreement(opinions, firstVoices);
  // A surah taken from the follower is checked by the others: the rest, and the aligner's own timings, which lost
  // their place in a stretch, not all through (Al-Jalil's An-Naml: v4 times the second pass of 65 to 93 as QUA does).
  const own: Opinion = {
    source: aligner,
    starts: firstVoices,
    timelines: new Map(measured.map((m) => [m.surah, { entries: m.entries, words: [] }])),
  };
  const others = agreement([...opinions.filter((o) => o !== follower), own], firstVoices);

  // Where the aligner lost its place, the follower's timeline of the surah, if the evidence says the aligner is the one
  // that lost it, and that timeline passes every check on these bytes.
  const thirds = agreement(
    opinions.filter((o) => o !== follower),
    firstVoices,
  );
  const thirdNames = opinions.filter((o) => o !== follower).map((o) => o.source.split(" (")[0]);
  const followerName = follower?.source.split(" (")[0] ?? "an opinion that times every pass";
  const others3 = `${thirdNames.join(" or ")} side${thirdNames.length === 1 ? "s" : ""}`;
  const lost: string[] = [];
  const takenSurahs: string[] = [];
  const fromFollower = new Set<number>();
  const final = new Map<number, AyahTiming[]>();
  for (const m of measured) {
    const timeline = follower?.timelines?.get(m.surah);
    const lostEntries = lostPlaces(m.raw, m.words);
    const wordless = lostEntries.map(
      ({ entry: [ayah, start, end], wordless }) =>
        `${aligner} lost its place: ayah ${ayah}'s entry runs ${seconds(end - start)} from ${clock(start)}, with none of its words for ${seconds(wordless)}`,
    );
    const stretches = timeline ? differences(m.entries, timeline, m.surah, m.duration).filter((d) => d.ms > LIGHT_MS) : [];
    const astray = stretches.map(
      (d) => `the light differs from ${followerName}'s for ${seconds(d.ms)} from ${clock(d.start)}, ayah ${d.ours} against ${d.theirs}`,
    );
    // Timings the aligner can't give at all, such as going back twice in a row, are its place lost too, and leave
    // nothing of its own to keep.
    const own = surahTimings(m.entries, m.surah, m.duration);
    const shapeless = "problems" in own ? own.problems.map((p) => `${aligner}'s timings: ${p}`) : [];
    final.set(m.surah, m.entries);
    if (!wordless.length && !astray.length && !shapeless.length) continue;
    const why = [...wordless, ...astray, ...shapeless];
    // Its timeline goes on the aligner's reference, by its own difference from it in the other surahs. Where no
    // opinion times every pass (Muhammad Al-Muhaisni), there is none to take, nor a difference to measure.
    const by = timeline ? opinion.offset(followerAt, m.surah) : null;
    const taken = timeline && by !== null ? onAlignersReference(timeline.entries, by) : null;
    // Who lost its place: the other opinions' word, where the two part.
    const within = [
      ...lostEntries.map(({ entry }): [number, number] => {
        const [, start, end] = m.entries[m.raw.indexOf(entry)]!;
        return [start, end];
      }),
      ...stretches.map((d): [number, number] => [d.start, d.start + d.ms]),
    ];
    const sided = taken ? sides(m.entries, taken, (ayah) => thirds.heard(m.surah, ayah), within) : { follower: [], aligner: [] };
    const lostIt = shapeless.length ? "aligner" : whoLost(wordless.length > 0, sided);
    const said = [
      ...(sided.follower.length ? [`${others3} with ${followerName} at ayat ${sided.follower.join(", ")}`] : []),
      ...(sided.aligner.length ? [`${others3} with ${aligner} at ayat ${sided.aligner.join(", ")}`] : []),
    ];
    const confirmed = taken && confirmation(taken, m.surah);
    const against =
      lostIt === "split"
        ? [`the evidence is split, so no one can tell which aligner lost its place`]
        : lostIt === "follower"
          ? // An opinion that times each ayah once can't follow a return, and puts the ayah after it where the return
            // begins, as an aligner that missed it does (Al-Ajmi's 69:25), so its word alone keeps nothing.
            [`nothing else says ${aligner} lost its place, so ${followerName}'s timeline isn't taken`]
          : lostIt === "unknown"
            ? [
                `nothing tells which aligner lost its place: ${aligner}'s words don't, and ${thirdNames.length ? `${thirdNames.join(" and ")} hear${thirdNames.length === 1 ? "s" : ""} no ayah there begin where one has it and the other doesn't` : "no other opinion times it"}`,
              ]
            : !timeline
              ? [`no other opinion times every pass of it`]
              : by === null
                ? [`${followerName}'s way of placing a start can't be measured without it`]
                : [
                    ...timelineProblems(timeline, m),
                    ...(confirmed!.of && confirmed!.confirmed.length >= TAKEN_CONFIRMED * confirmed!.of
                      ? []
                      : [
                          `its timeline is confirmed on only ${confirmed!.confirmed.length} of its ${confirmed!.of} starts (${percent(confirmed!.confirmed.length / confirmed!.of)}), under ${percent(TAKEN_CONFIRMED)}: not ${confirmed!.not.map((p) => `${p.ayah} at ${clock(p.at)}`).join(", ")}`,
                        ]),
                  ];
    if (against.length) {
      // Timings the aligner can't give are among the problems already, as they stay.
      lost.push(...[...wordless, ...astray].map((w) => `${surahName(m.surah)}: ${w}; ${[...said, ...against].join("; ")}`));
      continue;
    }
    final.set(m.surah, taken!);
    fromFollower.add(m.surah);
    takenSurahs.push(
      `${surahName(m.surah)}: ${[...why, ...said].join("; ")}; taken from ${follower!.source}, ${timeline!.entries.length} entries, each ${Math.abs(by!)} ms ${by! < 0 ? "later" : "earlier"} on ${aligner}'s reference, ${confirmed!.confirmed.length} of its ${confirmed!.of} starts confirmed`,
    );
  }

  /** How many of a timeline's starts, on the aligner's reference, are confirmed: in a pause, or agreed by an opinion
   *  other than the one it came from (the aligner's own timings among them, as they lost their place in a stretch). */
  function confirmation(entries: AyahTiming[], surah: number): { confirmed: TimedPass[]; not: TimedPass[]; of: number } {
    const recited = passesOf(entries).filter((p) => p.ayah > 0);
    const isConfirmed = (p: TimedPass) => verdictIn(surah)(p.at) === "pause" || others.agrees(surah, p.ayah, p.voice) === true;
    return { confirmed: recited.filter(isConfirmed), not: recited.filter((p) => !isConfirmed(p)), of: recited.length };
  }

  /** Why an opinion's timeline of a surah won't do: its shape, or its own lost place. Its starts then face the pause
   *  check with the reciter's others, confirmed by the other opinions. */
  function timelineProblems(timeline: Timeline, m: Measured): string[] {
    const timings = surahTimings(timeline.entries, m.surah, m.duration);
    if ("problems" in timings) return timings.problems.map((p) => `its timeline: ${p}`);
    const itsLost = lostPlaces(timeline.entries, timeline.words);
    return itsLost.length ? [`its timeline loses its place too, at ayah ${itsLost[0]!.entry[0]}`] : [];
  }

  // A start off a pause, which every opinion hears elsewhere, in a pause.
  const takenStarts: string[] = [];
  if (opinions.length >= 2)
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
          `${m.surah}:${ayah} ${SURAHS[m.surah - 1]!.en}: ${aligner}'s voice at ${clock(from)} is off a pause; the opinions hear it begin ${seconds(Math.abs(to - from))} ${to > from ? "later" : "earlier"}, in a pause`,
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
  let control = 0;
  const shifted: string[] = [];
  const shifts: { surah: number; shift: number }[] = [];
  const perSurah: { surah: number; inPause: number; of: number }[] = [];
  let lightMs = 0;
  const lightStretches: (Difference & { surah: number })[] = [];
  for (const m of measured) {
    const t = timings.get(m.surah)!;
    if (!("ayat" in t)) continue;
    const p = pauses[m.surah - 1]!;
    const agrees = fromFollower.has(m.surah) ? others.agrees : opinion.agrees;
    // Every pass's start: each ayah's first, and each later one.
    const seen = new Set<number>();
    let inPause = 0;
    for (const { ayah, at, voice } of passesOf(final.get(m.surah)!)) {
      if (ayah === 0) continue;
      const again = seen.has(ayah);
      seen.add(ayah);
      const offset = offsetToPause(at, p);
      const v = verdict(offset);
      starts.push({ surah: m.surah, ayah, again, at, offset, verdict: v, agreed: agrees(m.surah, ayah, voice) });
      if (v === "pause") inPause++;
      if (verdict(offsetToPause(at + CONTROL_SHIFT_MS, p)) === "pause") control++;
    }
    perSurah.push({ surah: m.surah, inPause, of: starts.filter((s) => s.surah === m.surah).length });
    const ats = starts.filter((s) => s.surah === m.surah).map(({ at }) => at);
    const shift = betterShift(ats, p, [t.basmala ?? Infinity, m.duration]);
    if (shift) shifts.push({ surah: m.surah, shift: shift.shift });
    if (shift)
      shifted.push(
        `${surahName(m.surah)}: ${percent(shift.before)} in a pause as given, ${percent(shift.after)} with every start ${Math.abs(shift.shift)} ms ${shift.shift > 0 ? "later" : "earlier"}`,
      );
    const timeline = follower?.timelines?.get(m.surah);
    if (timeline && !fromFollower.has(m.surah))
      for (const d of differences(final.get(m.surah)!, timeline, m.surah, m.duration))
        if (d.ms > 1000) {
          lightMs += d.ms;
          lightStretches.push({ ...d, surah: m.surah });
        }
  }
  const confirmed = (s: Start) => s.verdict === "pause" || s.agreed === true;
  const errors = starts.filter((s) => s.verdict === "off" && !confirmed(s));
  const later = starts.filter((s) => s.again);
  const timedByOpinion = starts.filter((s) => s.agreed !== null && s.agreed !== undefined).length;

  const withBasmala = measured.filter((m) => hasBasmala(m.surah) && "ayat" in timings.get(m.surah)!);
  const noBasmala = withBasmala
    .filter((m) => (timings.get(m.surah) as { basmala: number | null }).basmala === null)
    .map((m) => surahName(m.surah));
  const returned = measured.flatMap((m) => returns(final.get(m.surah)!).map((ayah) => `${m.surah}:${ayah}`));

  const count = (v: Verdict) => starts.filter((s) => s.verdict === v).length;
  const total = starts.length;
  const surahAgreed = (surah: number) => starts.filter((s) => s.surah === surah && s.agreed === true).length;
  const surahStarts = (surah: number) => starts.filter((s) => s.surah === surah).length;
  const shiftsAgreed = shifts.map(({ surah, shift }) => ({ surah, shift, agreed: surahAgreed(surah), of: surahStarts(surah) }));
  const pauseProblems = !total
    ? []
    : timedByOpinion >= OPINIONS_TIME * total
      ? confirmedProblems({ total, confirmed: starts.filter(confirmed).length, errors: errors.length }, shiftsAgreed)
      : pauseCheckProblems({ total, inPause: count("pause"), off: count("off") }, shiftsAgreed);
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
    `- Second opinion: ${opinions.length ? `${opinions.map((o) => o.source).join("; ")}; it agrees on ${agreedOn} of the ${timedByOpinion} passes it times, which confirms ${starts.filter(confirmed).length} of ${total} (${percent(starts.filter(confirmed).length / total)}), and leaves ${errors.length} off a pause unconfirmed; of the ${later.length} later passes, ${later.filter(confirmed).length} confirmed (${later.filter((s) => s.agreed).length} by an opinion), ${later.filter((s) => s.verdict === "off" && !confirmed(s)).length} errors` : "none"}`,
    `- Light against ${follower ? follower.source.split(" (")[0] : "an opinion that times every pass"}: ${follower ? `differs for ${seconds(lightMs)} in all, in stretches over a second, the longest ${seconds(longest[0]?.ms ?? 0)}${fromFollower.size ? `, besides the surahs taken from it` : ""}` : "none times these files"}`,
    `- Lost place (an entry holding none of its ayah's words for over ${seconds(LOST_MS)}): ${lost.length + takenSurahs.length ? `${lost.length + takenSurahs.length}, below` : "none"}`,
    `- Repairs: ${takenStarts.length} starts taken from the opinions, ${takenSurahs.length} surahs from ${follower?.source.split(" (")[0] ?? "an opinion"}`,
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
          `## Where the light differs from ${follower!.source.split(" (")[0]}'s, the longest first`,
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
  const pauseCheck = `${percent(count("pause") / total)} of ${total} starts in a pause, ${count("joined")} joined, ${count("off")} off (control ${percent(control / total)})${opinions.length ? `; ${percent(starts.filter(confirmed).length / total)} confirmed with the second opinion, ${errors.length} unconfirmed off` : ""}${follower ? `; light differs from QUA's for ${seconds(lightMs)}` : ""}${takenStarts.length + takenSurahs.length ? `; repaired ${takenStarts.length} starts, ${takenSurahs.length} surahs` : ""}${repeatedCount ? `; repeats itself in ${repeatedCount} later pass${repeatedCount === 1 ? "" : "es"}` : ""}`;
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
