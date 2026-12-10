// Mending what an aligner got wrong, from what other aligners agree on: a start
// off a pause, or a surah where it lost its place. See docs/catalog.md
// ("Repairs").
import { ayahName, clock, percent, seconds, surahName } from "./format.ts";
import { LIGHT_MS, lightAgainst } from "./light.ts";
import { lostPlaces } from "./lostPlace.ts";
import { CONFIRMED, isConfirmed } from "./pauseCheck.ts";
import { NEAR_MS, type Verdict } from "./pauses.ts";
import { agreement, voiceStarts, type Opinion } from "./secondOpinion.ts";
import { passesOf, surahTimings, type AyahTiming, type Timeline, type TimedPass, type Words } from "./timings.ts";

/** A surah as the recording's aligner timed it: its entries on the file it timed (`raw`) with the words it heard in
 *  each, and the same entries on the file served. */
export type AlignedSurah = { surah: number; raw: AyahTiming[]; words: (Words | null)[]; entries: AyahTiming[]; duration: number };

/**
 * A recording's surahs after the repairs: each one's entries, a surah taken
 * whole from the follower (the opinion that times every pass, QUA) where the
 * aligner lost its place in it (lostSurah), and elsewhere a start off a pause
 * taken from the opinions where they all hear it elsewhere, in a pause
 * (opinionStarts); the report's lines for each; and the opinions' word on a
 * start as the pause check takes it (`agrees`). A surah taken from the
 * follower is judged by the others: the other opinions, and the aligner's own
 * timings, which lose their place in a stretch, not all through (Al-Jalil's
 * An-Naml: v4 times the second pass of 65 to 93 as QUA does).
 */
export function repaired(
  aligner: string,
  surahs: AlignedSurah[],
  opinions: Opinion[],
  follower: Opinion | undefined,
  verdictIn: (surah: number) => (at: number) => Verdict,
): {
  entries: Map<number, AyahTiming[]>;
  fromFollower: Set<number>;
  lost: string[];
  takenSurahs: string[];
  takenStarts: string[];
  agrees: (surah: number, ayah: number, voice: number) => boolean | null;
} {
  const voices = new Map(surahs.map((s) => [s.surah, voiceStarts(s.entries)]));
  const all = agreement(opinions, voices);
  const thirdOpinions = opinions.filter((o) => o !== follower);
  const thirds = agreement(thirdOpinions, voices);
  const own: Opinion = {
    name: aligner,
    source: aligner,
    starts: voices,
    timelines: new Map(surahs.map((s) => [s.surah, { entries: s.entries, words: [] }])),
  };
  const others = agreement([...thirdOpinions, own], voices);

  const entries = new Map(surahs.map((s) => [s.surah, s.entries]));
  const fromFollower = new Set<number>();
  const lost: string[] = [];
  const takenSurahs: string[] = [];
  for (const s of surahs) {
    const found = lostSurah(
      s.surah,
      { name: aligner, ...s },
      {
        name: follower?.name ?? "an opinion that times every pass",
        source: follower?.source ?? "",
        timeline: follower?.timelines?.get(s.surah),
        offset: follower ? all.offset(follower, s.surah) : null,
      },
      { names: thirdOpinions.map((o) => o.name), heard: (ayah) => thirds.heard(s.surah, ayah) },
      (p) => isConfirmed({ verdict: verdictIn(s.surah)(p.at), agreed: others.agrees(s.surah, p.ayah, p.voice) }),
    );
    if (!found) continue;
    if ("lost" in found) lost.push(...found.lost);
    else {
      entries.set(s.surah, found.taken);
      fromFollower.add(s.surah);
      takenSurahs.push(found.note);
    }
  }

  const takenStarts: string[] = [];
  for (const { surah } of surahs) {
    if (fromFollower.has(surah)) continue;
    const mended = opinionStarts(entries.get(surah)!, {
      verdict: verdictIn(surah),
      agrees: (ayah, voice) => all.agrees(surah, ayah, voice),
      heard: (ayah) => all.heard(surah, ayah),
    });
    entries.set(surah, mended.entries);
    for (const { ayah, from, to } of mended.taken)
      takenStarts.push(
        `${ayahName(surah, ayah)}: ${aligner}'s voice at ${clock(from)} is off a pause; the opinions hear it begin ${seconds(Math.abs(to - from))} ${to > from ? "later" : "earlier"}, in a pause`,
      );
  }
  const agrees = (surah: number, ayah: number, voice: number) => (fromFollower.has(surah) ? others : all).agrees(surah, ayah, voice);
  return { entries, fromFollower, lost, takenSurahs, takenStarts, agrees };
}

/** Where the opinions hear an ayah first begin, when there are at least two and they agree with each other: within
 *  NEAR_MS, each less its own way of placing a start. Their mean, or null. */
export function agreedStart(heard: number[][]): number | null {
  const firsts = heard.map((ats) => ats[0]);
  if (firsts.length < 2 || firsts.some((at) => at === undefined)) return null;
  const ats = firsts as number[];
  if (Math.max(...ats) - Math.min(...ats) > NEAR_MS) return null;
  return Math.round(ats.reduce((sum, at) => sum + at, 0) / ats.length);
}

/**
 * Takes the opinions' start for an ayah where the aligner's is off a pause, no
 * opinion agrees with it, and every opinion agrees with each other on another
 * start, which is in a pause. Alafasy's 8:64: v4's start is off a pause, and
 * QUA and voltarostudio both hear the ayah begin 1.2 s earlier, in one. Only
 * each ayah's first recitation is mended: one opinion (QUA) times later
 * passes, and one can't outvote the aligner.
 */
export function opinionStarts(
  entries: AyahTiming[],
  check: {
    verdict: (at: number) => Verdict;
    agrees: (ayah: number, voice: number) => boolean | null;
    heard: (ayah: number) => number[][];
  },
): { entries: AyahTiming[]; taken: { ayah: number; from: number; to: number }[] } {
  let mended = entries;
  const taken: { ayah: number; from: number; to: number }[] = [];
  const seen = new Set<number>();
  for (const pass of passesOf(entries)) {
    if (seen.has(pass.ayah)) continue;
    seen.add(pass.ayah);
    if (pass.ayah === 0 || check.verdict(pass.at) !== "off" || check.agrees(pass.ayah, pass.voice)) continue;
    const voice = agreedStart(check.heard(pass.ayah));
    const i = mended.findIndex(([ayah]) => ayah === pass.ayah);
    if (voice === null || i < 0) continue;
    if (voice <= (mended[i - 1]?.[1] ?? -Infinity) || voice >= (mended[i + 1]?.[1] ?? Infinity)) continue;
    const tried = mended.with(i, [pass.ayah, voice, Math.max(voice, mended[i]![2])]);
    const start = passesOf(tried).find((p) => p.ayah === pass.ayah)!.at;
    if (check.verdict(start) !== "pause") continue;
    mended = tried;
    taken.push({ ayah: pass.ayah, from: pass.voice, to: voice });
  }
  return { entries: mended, taken };
}

/** A surah's timeline taken whole from another aligner (QUA), on the recording's aligner's reference: less that
 *  aligner's own difference from it, measured on the other surahs (secondOpinion.ts's `offset`). QUA hears an ayah
 *  begin 40 to 290 ms before v4 does, so its starts, put 200 ms ahead of its voice, would sit that much earlier than
 *  the reciter's others. */
export const onAlignersReference = (entries: AyahTiming[], offset: number): AyahTiming[] =>
  entries.map(([ayah, start, end]) => [ayah, start - offset, end - offset]);

/**
 * Who the other opinions side with where the recording's aligner (v4) and the
 * one that times every pass (QUA, on v4's reference) part, in the stretches
 * where their lights differ or v4's words say it lost its place: an opinion
 * that hears an ayah begin at one of QUA's passes of it and none of v4's sides
 * with QUA on that ayah, and the other way round. voltarostudio and our own
 * alignment time each ayah once, so they can't follow a return: where both
 * aligners have a pass of the ayah at the moment they hear, they say nothing.
 * `heard` gives each other opinion's starts of an ayah, less its own difference
 * from v4.
 */
export function sides(
  aligner: AyahTiming[],
  follower: AyahTiming[],
  heard: (ayah: number) => number[][],
  within: [from: number, to: number][],
): { follower: number[]; aligner: number[] } {
  const near = (entries: AyahTiming[], ayah: number, at: number) =>
    entries.some(([n, start]) => n === ayah && Math.abs(start - at) <= NEAR_MS);
  const inside = (at: number) => within.some(([from, to]) => at >= from && at <= to);
  const ayat = new Set([...aligner, ...follower].filter(([ayah, start]) => ayah > 0 && inside(start)).map(([ayah]) => ayah));
  const sided = { follower: new Set<number>(), aligner: new Set<number>() };
  for (const ayah of ayat)
    for (const at of heard(ayah).flat()) {
      const [withFollower, withAligner] = [near(follower, ayah, at), near(aligner, ayah, at)];
      if (withFollower && !withAligner) sided.follower.add(ayah);
      if (withAligner && !withFollower) sided.aligner.add(ayah);
    }
  const sorted = (ayat: Set<number>) => [...ayat].sort((a, b) => a - b);
  return { follower: sorted(sided.follower), aligner: sorted(sided.aligner) };
}

/**
 * Which aligner lost its place in a surah where the two part. Two aligners
 * that light different ayat for long don't say which is wrong, and QUA can be
 * (the same words come round again in Ar-Rahman's refrain). It is v4 where
 * its own words say so (`ownSigns`: an entry with none of its ayah's words) or
 * another opinion sides with QUA, and nothing sides with v4; QUA where an
 * opinion sides with v4 and nothing says v4 lost; and no one can tell where the
 * evidence is split, or there is none. Only the first takes a surah from QUA:
 * an opinion that times each ayah once puts the ayah after a return where the
 * return begins, as an aligner that missed it does (Al-Ajmi's 69:25, where he
 * goes back from 24 to 19), so siding with v4 doesn't show v4 right.
 */
export function whoLost(ownSigns: boolean, sided: { follower: number[]; aligner: number[] }): "aligner" | "follower" | "split" | "unknown" {
  const againstAligner = ownSigns || sided.follower.length > 0;
  const againstFollower = sided.aligner.length > 0;
  if (againstAligner && againstFollower) return "split";
  return againstAligner ? "aligner" : againstFollower ? "follower" : "unknown";
}

/**
 * A surah where the recording's aligner (v4) may have lost its place: an
 * entry with none of its words (lostPlace.ts), a long stretch lit unlike the
 * follower's timeline (the opinion that times every pass, QUA; light.ts), or
 * timings it can't give at all (timings.ts), which leave nothing of its own
 * to keep. The follower's timeline is taken in its place, on the aligner's
 * reference, only where the evidence says the aligner is the one that lost
 * it (whoLost) and that timeline holds its shape, doesn't lose its own place,
 * and is confirmed on CONFIRMED.share of its starts: in a pause, or agreed
 * on by an opinion other than the follower (the aligner's own timings among
 * them, as they lose their place in a stretch, not all through). Otherwise
 * what the report lists as lost. Null where nothing says the aligner lost it.
 */
export function lostSurah(
  surah: number,
  aligner: { name: string; raw: AyahTiming[]; words: (Words | null)[]; entries: AyahTiming[]; duration: number },
  follower: { name: string; source: string; timeline?: Timeline; offset: number | null },
  thirds: { names: string[]; heard: (ayah: number) => number[][] },
  confirms: (pass: TimedPass) => boolean,
): { taken: AyahTiming[]; note: string } | { lost: string[] } | null {
  const { timeline } = follower;
  const lostEntries = lostPlaces(aligner.raw, aligner.words);
  const wordless = lostEntries.map(
    ({ entry: [ayah, start, end], wordless }) =>
      `${aligner.name} lost its place: ayah ${ayah}'s entry runs ${seconds(end - start)} from ${clock(start)}, with none of its words for ${seconds(wordless)}`,
  );
  const own = surahTimings(aligner.entries, surah, aligner.duration);
  const stretches = timeline && "ayat" in own ? lightAgainst(own, timeline, aligner.duration).filter((d) => d.ms > LIGHT_MS) : [];
  const astray = stretches.map(
    (d) => `the light differs from ${follower.name}'s for ${seconds(d.ms)} from ${clock(d.start)}, ayah ${d.ours} against ${d.theirs}`,
  );
  const shapeless = "problems" in own ? own.problems.map((p) => `${aligner.name}'s timings: ${p}`) : [];
  if (!wordless.length && !astray.length && !shapeless.length) return null;
  // Where no opinion times every pass (Muhammad Al-Muhaisni), there is no timeline to take, nor a difference to measure.
  const by = timeline ? follower.offset : null;
  const taken = timeline && by !== null ? onAlignersReference(timeline.entries, by) : null;
  const within = [
    ...lostEntries.map(({ index }): [number, number] => {
      const [, start, end] = aligner.entries[index]!;
      return [start, end];
    }),
    ...stretches.map((d): [number, number] => [d.start, d.start + d.ms]),
  ];
  const sided = taken ? sides(aligner.entries, taken, thirds.heard, within) : { follower: [], aligner: [] };
  const lostIt = shapeless.length ? "aligner" : whoLost(wordless.length > 0, sided);
  const others = `${thirds.names.join(" or ")} side${thirds.names.length === 1 ? "s" : ""}`;
  const said = [
    ...(sided.follower.length ? [`${others} with ${follower.name} at ayat ${sided.follower.join(", ")}`] : []),
    ...(sided.aligner.length ? [`${others} with ${aligner.name} at ayat ${sided.aligner.join(", ")}`] : []),
  ];
  const recited = taken ? passesOf(taken).filter((p) => p.ayah > 0) : [];
  const confirmed = recited.filter(confirms);
  const against =
    lostIt === "split"
      ? [`the evidence is split, so no one can tell which aligner lost its place`]
      : lostIt === "follower"
        ? [`nothing else says ${aligner.name} lost its place, so ${follower.name}'s timeline isn't taken`]
        : lostIt === "unknown"
          ? [
              `nothing tells which aligner lost its place: ${aligner.name}'s words don't, and ${thirds.names.length ? `${thirds.names.join(" and ")} hear${thirds.names.length === 1 ? "s" : ""} no ayah there begin where one has it and the other doesn't` : "no other opinion times it"}`,
            ]
          : !timeline
            ? [`no other opinion times every pass of it`]
            : by === null
              ? [`${follower.name}'s way of placing a start can't be measured without it`]
              : [
                  ...timelineProblems(timeline, surah, aligner.duration),
                  ...(recited.length && confirmed.length >= CONFIRMED.share * recited.length
                    ? []
                    : [
                        `its timeline is confirmed on only ${confirmed.length} of its ${recited.length} starts (${percent(confirmed.length / recited.length)}), under ${percent(CONFIRMED.share)}: not ${recited
                          .filter((p) => !confirms(p))
                          .map((p) => `${p.ayah} at ${clock(p.at)}`)
                          .join(", ")}`,
                      ]),
                ];
  // Timings the aligner can't give are among the problems already, as they stay.
  if (against.length)
    return { lost: [...wordless, ...astray].map((w) => `${surahName(surah)}: ${w}; ${[...said, ...against].join("; ")}`) };
  return {
    taken: taken!,
    note: `${surahName(surah)}: ${[...wordless, ...astray, ...shapeless, ...said].join("; ")}; taken from ${follower.source}, ${timeline!.entries.length} entries, each ${Math.abs(by!)} ms ${by! < 0 ? "later" : "earlier"} on ${aligner.name}'s reference, ${confirmed.length} of its ${recited.length} starts confirmed`,
  };
}

/** Why the follower's timeline of a surah won't do: its shape, or its own lost place. */
function timelineProblems(timeline: Timeline, surah: number, duration: number): string[] {
  const timings = surahTimings(timeline.entries, surah, duration);
  if ("problems" in timings) return timings.problems.map((p) => `its timeline: ${p}`);
  const itsLost = lostPlaces(timeline.entries, timeline.words);
  return itsLost.length ? [`its timeline loses its place too, at ayah ${itsLost[0]!.entry[0]}`] : [];
}
