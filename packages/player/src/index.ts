// Bisawt's playback rules as one pure step function. The native players
// (Swift, Kotlin) and the web player each implement the same rules, and all
// three run src/cases.json, so the rules can't drift apart.
import { ayahAt, SURAHS, type Timing } from "@bisawt/catalog";

/** A surah's timing in a reciter's recording, as the catalog gives it. */
export type Timings = (reciter: string, surah: number) => Timing;

export type Sleep = { kind: "off" } | { kind: "surahEnd" } | { kind: "timer"; endsAt: number };

export type State = {
  reciter: string;
  surah: number;
  /** What is being recited, as the catalog's ayahAt says: an ayah, 0 for the basmala, or null before it. */
  ayah: number | null;
  playing: boolean;
  /** The ayah to resume each surah at, kept for any reciter. A surah not yet at ayah 1, or finished, has none. */
  places: Readonly<Record<number, number>>;
  sleep: Sleep;
};

export type Event =
  /** The app, the car or the media service starts the player: on the last surah, paused. */
  | { type: "launch" }
  | { type: "playSurah"; surah: number }
  | { type: "toggle" }
  | { type: "next" }
  | { type: "previous" }
  | { type: "stepAyah"; by: 1 | -1 }
  | { type: "playAyah"; ayah: number }
  | { type: "switchReciter"; reciter: string }
  | { type: "setSleep"; sleep: Sleep }
  | { type: "position"; ms: number; now: number }
  /** Playback stopped from outside: a call, another app, unplugged headphones. */
  | { type: "interrupted" }
  | { type: "ended" };

export type Command =
  | { type: "load"; reciter: string; surah: number; ms: number; play: boolean }
  | { type: "seek"; ms: number }
  | { type: "play" }
  | { type: "pause" };

export type Step = { state: State; commands: Command[] };

/** Where playing from an ayah starts. Ayah 1 starts with the file, so its basmala plays too. */
export function startOf(timing: Timing, ayah: number | null): number {
  return ayah !== null && ayah > 1 ? (timing.ayat[ayah - 1] ?? 0) : 0;
}

export function step(state: State, event: Event, timings: Timings): Step {
  const timing = (surah = state.surah) => timings(state.reciter, surah);

  // The current surah's place at `ayah`, or none before ayah 1.
  const placed = (ayah: number | null) => {
    const { [state.surah]: _, ...places } = state.places;
    return ayah !== null && ayah >= 1 ? { ...places, [state.surah]: ayah } : places;
  };
  const open = (surah: number, play: boolean, ayah: number | null): Step => ({
    state: { ...state, surah, ayah, playing: play },
    commands: [{ type: "load", reciter: state.reciter, surah, ms: startOf(timing(surah), ayah), play }],
  });
  const resume = (surah: number, play: boolean) => open(surah, play, state.places[surah] ?? null);
  const seek = (ayah: number | null, play: boolean): Step => ({
    state: { ...state, ayah, playing: play, places: placed(ayah) },
    commands: [{ type: "seek", ms: startOf(timing(), ayah) }, ...(play && !state.playing ? [{ type: "play" } as const] : [])],
  });

  switch (event.type) {
    case "launch":
      return open(state.surah, false, state.ayah);
    case "playSurah":
      if (event.surah === state.surah) return state.playing ? { state, commands: [] } : { state: { ...state, playing: true }, commands: [{ type: "play" }] };
      return resume(event.surah, true);
    case "toggle":
      return state.playing
        ? { state: { ...state, playing: false }, commands: [{ type: "pause" }] }
        : { state: { ...state, playing: true }, commands: [{ type: "play" }] };
    case "next":
      return state.surah < SURAHS.length ? resume(state.surah + 1, state.playing) : { state, commands: [] };
    case "previous":
      return state.surah > 1 ? resume(state.surah - 1, state.playing) : { state, commands: [] };
    case "stepAyah": {
      const ayah = (state.ayah ?? 0) + event.by;
      if (ayah <= timing().ayat.length) return seek(ayah >= 1 ? ayah : null, state.playing);
      if (state.surah === SURAHS.length) return { state, commands: [] };
      const next = open(state.surah + 1, state.playing, null);
      return { state: { ...next.state, places: placed(null) }, commands: next.commands };
    }
    case "playAyah":
      return seek(event.ayah, true);
    case "switchReciter": {
      const reciter = event.reciter;
      return {
        state: { ...state, reciter },
        commands: [{ type: "load", reciter, surah: state.surah, ms: startOf(timings(reciter, state.surah), state.ayah), play: state.playing }],
      };
    }
    case "interrupted":
      return { state: { ...state, playing: false }, commands: [] };
    case "setSleep":
      return { state: { ...state, sleep: event.sleep }, commands: [] };
    case "position": {
      const ayah = ayahAt(timing(), event.ms);
      if (ayah === state.ayah) return { state, commands: [] };
      const moved = { ...state, ayah, places: placed(ayah) };
      // A sleep timer ends at the end of an ayah: the first ayah to start after it runs out isn't recited.
      if (state.sleep.kind === "timer" && event.now >= state.sleep.endsAt && state.playing) {
        return { state: { ...moved, playing: false, sleep: { kind: "off" } }, commands: [{ type: "pause" }, { type: "seek", ms: startOf(timing(), ayah) }] };
      }
      return { state: moved, commands: [] };
    }
    case "ended": {
      const places = placed(null);
      if (state.surah === SURAHS.length) return { state: { ...state, ayah: null, playing: false, places }, commands: [{ type: "pause" }, { type: "seek", ms: 0 }] };
      // The next surah starts from its beginning, whatever place it had.
      const play = state.playing && state.sleep.kind !== "surahEnd";
      const next = open(state.surah + 1, play, null);
      const sleep: Sleep = state.sleep.kind === "surahEnd" ? { kind: "off" } : state.sleep;
      return { state: { ...next.state, places, sleep }, commands: next.commands };
    }
  }
}
