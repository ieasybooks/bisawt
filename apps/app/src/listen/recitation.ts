// What the listen page and its sheets say about the recitation beyond what
// the player gives them: the ayah the listener has reached, and what can play
// with no connection.
import type { State } from "@bisawt/player";
import { useCallback } from "react";
import { useConnection, useOnPhone, usePlayer } from "../player";

/** The ayah the listener has reached, once past the basmala: what Share, the reciter picker and search name. */
export const ayahReached = (state: State): number | undefined => (state.ayah !== null && state.ayah >= 1 ? state.ayah : undefined);

/**
 * Whether a tap can play `reciter`'s surah now. With no connection only the
 * surahs on the phone can, which dim everywhere else; the surah in hand is the
 * player's already, so it always can.
 */
export function usePlayable(reciter: string): (surah: number) => boolean {
  const offline = useConnection() === "offline";
  const here = useOnPhone(reciter);
  const { state } = usePlayer();
  return useCallback(
    (surah: number) => !offline || here.has(surah) || (reciter === state.reciter && surah === state.surah),
    [offline, here, reciter, state.reciter, state.surah],
  );
}
