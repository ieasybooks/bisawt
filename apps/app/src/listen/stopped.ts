// Why the player stopped on a surah it moved to, for the note under the ring.
import type { State } from "@bisawt/player";
import { surahOfSlug, surahPathOf } from "../paths";

/**
 * Whether the player stopped on a surah it moved to (`was` to `state`) for want of a connection: it was playing on
 * into a surah that can't play now, as at a surah's end with no connection when the next isn't on the phone. Not
 * when something else stopped it there: a sleep that ran out at the surah's end, or a link, which opens its surah
 * paused anyway. A link's surah is in the address (`path`) before the player gets there, while the address follows
 * the player's own moves.
 */
export function stoppedOffline(was: State, state: State, path: string, playable: (surah: number) => boolean): boolean {
  const moved = was.surah !== state.surah || was.reciter !== state.reciter;
  if (!was.playing || state.playing || !moved || playable(state.surah)) return false;
  const slept = was.sleep.kind !== "off" && state.sleep.kind === "off";
  const shown = surahPathOf(path);
  const linked = shown?.reciter === state.reciter && surahOfSlug(shown.slug) === state.surah;
  return !slept && !linked;
}
