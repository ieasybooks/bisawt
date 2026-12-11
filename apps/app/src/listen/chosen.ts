// What picking one of search's results does on the listen page.
import type { Event, State } from "@bisawt/player";
import type { Match } from "@bisawt/quran";

/**
 * The event picking `match` sends: a surah plays, in the pair's voice or the one in hand, and a reciter alone carries
 * the surah in hand on in his voice. A surah that can't play now (`playable`, in the voice it would play in) sends
 * nothing and is named instead, for the note that says why, as a tap on the dial's dimmed surah does: the rules would
 * leave it alone. The reciter in hand alone sends nothing.
 */
export function chosen(match: Match, state: State, playable: boolean, now: number): Event | { cantPlay: number } | null {
  if (match.kind === "reciter") return match.reciter === state.reciter ? null : { type: "switchReciter", reciter: match.reciter };
  if (!playable) return { cantPlay: match.surah };
  const voice = match.kind === "pair" && match.reciter !== state.reciter ? { reciter: match.reciter } : {};
  return { type: "playSurah", surah: match.surah, ...voice, now };
}
