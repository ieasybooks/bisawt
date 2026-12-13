// Why the player stopped on a surah it moved to, for the note under the ring.
import type { State } from "@bisawt/player";
import { playedAt } from "../paths";

/**
 * Whether the player stopped on a surah it moved to (`was` to `state`) for want of a connection: it was playing on
 * into a surah that can't play now, as at a surah's end with no connection when the next isn't on the phone. Not
 * when something else stopped it there: a sleep that ran out at the surah's end, or a link, which opens its surah
 * paused anyway. A link sends the player where its address (`path`) says, with the catalog's `reciters`, before the
 * player gets there, while the address follows the player's own moves.
 */
export function stoppedOffline(
  was: State,
  state: State,
  path: string,
  reciters: readonly { id: string }[],
  playable: (surah: number) => boolean,
): boolean {
  const moved = was.surah !== state.surah || was.reciter !== state.reciter;
  if (!was.playing || state.playing || !moved || playable(state.surah)) return false;
  const slept = was.sleep.kind !== "off" && state.sleep.kind === "off";
  // A link to a reciter the catalog doesn't list plays in the voice that was playing.
  const linked = playedAt(path, reciters, was.reciter);
  return !slept && !(linked?.reciter === state.reciter && linked.surah === state.surah);
}
