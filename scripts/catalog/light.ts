// The light against a second opinion that times every pass: where the ayah
// the catalog lights and the one the opinion's passes light differ. QUA lists
// every recited span of a recording as a row, repeats too, so where it times
// our very bytes, it says what should be lit all through a surah. A long
// stretch lit differently is one aligner lost, which no check of the starts
// can see where the starts it lacks simply aren't there. See docs/catalog.md.
import { passes } from "@bisawt/catalog";
import { surahTimings, type AyahTiming, type Timeline } from "./timings.ts";

/** From `start`, the ayah lit (0 for the basmala) until the next one, or nothing (null). */
export type Lit = { ayah: number | null; start: number };

/** A stretch where the two light different ayat: from `start`, `ms` long, and the ayah each lights as it begins. */
export type Difference = { start: number; ms: number; ours: number; theirs: number };

/** How long after an entry ends its ayah stays lit when nothing follows: an aligner that times nothing there says
 *  nothing about it. QUA leaves an ayah out now and then (Husary's 11:7, Thubaiti's 16:114 to 116), and its row
 *  before ends where that ayah's voice begins. Longer than most pauses between ayat. */
export const HEARD_MS = 2500;

/** What an aligner's entries light: each its ayah from its start until the next starts, or HEARD_MS after it ends. */
export function entriesLight(entries: AyahTiming[]): Lit[] {
  return entries.flatMap(([ayah, start, end], i): Lit[] => {
    const next = entries[i + 1]?.[1] ?? Infinity;
    return next > end + HEARD_MS
      ? [
          { ayah, start },
          { ayah: null, start: end + HEARD_MS },
        ]
      : [{ ayah, start }];
  });
}

/** Where two timelines, each its lit stretches in time order, light different
 *  ayat before `end`. Where either lights nothing, nothing is compared. */
export function lightDifferences(ours: Lit[], theirs: Lit[], end: number): Difference[] {
  const changes = [...new Set([...ours, ...theirs].map((p) => p.start))].filter((at) => at < end).sort((a, b) => a - b);
  const differences: Difference[] = [];
  let a = -1;
  let b = -1;
  let open: Difference | null = null;
  changes.forEach((at, i) => {
    while (a + 1 < ours.length && ours[a + 1]!.start <= at) a++;
    while (b + 1 < theirs.length && theirs[b + 1]!.start <= at) b++;
    const until = changes[i + 1] ?? end;
    const [mine, its] = [ours[a]?.ayah ?? null, theirs[b]?.ayah ?? null];
    const differ = mine !== null && its !== null && mine !== its;
    if (differ && open) open.ms = until - open.start;
    else if (differ) open = { start: at, ms: until - at, ours: mine, theirs: its };
    else if (open) {
      differences.push(open);
      open = null;
    }
  });
  if (open) differences.push(open);
  return differences;
}

/** Where the light the catalog gives a surah's entries differs from an opinion's timeline of the same file; nothing
 *  where the entries can't be put in the catalog's shape. */
export function lightAgainst(entries: AyahTiming[], timeline: Timeline, surah: number, duration: number): Difference[] {
  const ours = surahTimings(entries, surah, duration);
  if (!("ayat" in ours)) return [];
  return lightDifferences(passes(ours), entriesLight(timeline.entries), duration);
}

/**
 * How long the light may differ from the opinion's at a stretch. Set on 9
 * December 2026 on the 49 reciters then listed, against QUA where it times
 * their very bytes: where v4 is right, or no one can tell, the light differs
 * for 7.8 s at most (Al-Jalil's 82:17 and 82:18, the same words but for «ثُمَّ»;
 * Abkar's 55:69 and 55:71, the same refrain), and where v4 lost its place, for
 * 19.4 s (Al-Khalaf's 55:26-28), 29.2 s (Al-Saltani's 5:118-120), 346 s
 * (Al-Jalil's An-Naml 64-93) and 421 s (Ibrahim Al-Dosari's Ibrahim).
 */
export const LIGHT_MS = 10_000;
