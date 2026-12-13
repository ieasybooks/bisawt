// What the listen page and its sheets say about the recitation beyond what
// the player gives them: the ayah the listener has reached, and what can play
// with no connection.
import type { State } from "@bisawt/player";
import type { Match } from "@bisawt/quran";
import { useCallback, useEffect, useState } from "react";
import { useConnection, useOnPhone } from "../player";

/** The ayah the listener has reached, once past the basmala: what Share, the reciter picker and search name. */
export const ayahReached = (state: State): number | undefined => (state.ayah !== null && state.ayah >= 1 ? state.ayah : undefined);

/**
 * Whether a tap can play `reciter`'s surah now. With no connection only the
 * surahs on the phone can, which dim everywhere else: the one the player holds
 * is among them while it can play on from what it has.
 */
export function usePlayable(reciter: string): (surah: number) => boolean {
  const offline = useConnection() === "offline";
  const here = useOnPhone(reciter);
  return useCallback((surah: number) => !offline || here.has(surah), [offline, here]);
}

/**
 * Whether the surah search's `match` names can play now, in the pair's voice or the one in hand (`reciter`). A reciter
 * alone names none.
 */
export function useMatchPlayable(match: Match | undefined, reciter: string): boolean {
  const playable = usePlayable(match?.kind === "pair" ? match.reciter : reciter);
  if (!match) return false;
  return match.kind === "reciter" || playable(match.surah);
}

/** How long a note on why something can't play stays. */
const NOTE_MS = 3000;

/** A note that stays a few seconds after it is set: on the dial, why a dimmed surah won't play; in the picker, a reciter. */
export function useNote<T>(): [T | null, (note: T) => void] {
  const [note, setNote] = useState<{ note: T } | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), NOTE_MS);
    return () => clearTimeout(timer);
  }, [note]);
  // Each note is a new object, so the same one set again stays its full time once more.
  return [note?.note ?? null, useCallback((next: T) => setNote({ note: next }), [])];
}
