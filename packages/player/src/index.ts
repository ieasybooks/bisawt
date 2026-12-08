// Bisawt's playback rules as one pure step function. The native players
// (Swift, Kotlin) and the web player each implement the same rules, and all
// three run src/cases.json, so the rules can't drift apart.

export const SURAHS = 114;

/** When each ayah starts in a recording, in ms. Index 0 is what comes before ayah 1 (basmala, isti'adha). */
export type Starts = readonly number[];
export type Timings = (reciter: string, surah: number) => Starts;

export type Sleep = { kind: "off" } | { kind: "surahEnd" } | { kind: "timer"; endsAt: number };

export type State = {
  reciter: string;
  surah: number;
  /** The ayah being recited; 0 before ayah 1. */
  ayah: number;
  playing: boolean;
  /** The ayah to resume each surah at, kept for any reciter. A finished surah has none. */
  places: Readonly<Record<number, number>>;
  sleep: Sleep;
};

export type Event =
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

/** Where an ayah's recitation starts. Ayah 1 starts with the file, so its basmala plays too. */
export function startOf(starts: Starts, ayah: number): number {
  return ayah <= 1 ? 0 : (starts[ayah] ?? 0);
}

/** The ayah being recited at ms: the last one that has started. */
export function ayahAt(starts: Starts, ms: number): number {
  let ayah = 0;
  for (let i = 1; i < starts.length && starts[i]! <= ms; i++) ayah = i;
  return ayah;
}

export function step(state: State, event: Event, timings: Timings): Step {
  const lastAyah = (surah: number) => timings(state.reciter, surah).length - 1;

  // Moves to a surah at its kept place (or its start) and loads it.
  const open = (surah: number, play: boolean, ayah = state.places[surah] ?? 0): Step => {
    const starts = timings(state.reciter, surah);
    return {
      state: { ...state, surah, ayah, playing: play },
      commands: [{ type: "load", reciter: state.reciter, surah, ms: startOf(starts, ayah), play }],
    };
  };
  const finish = (places: Record<number, number>) => {
    const { [state.surah]: _, ...rest } = places;
    return rest;
  };

  switch (event.type) {
    case "playSurah":
      if (event.surah === state.surah) return state.playing ? { state, commands: [] } : { state: { ...state, playing: true }, commands: [{ type: "play" }] };
      return open(event.surah, true);
    case "toggle":
      return state.playing
        ? { state: { ...state, playing: false }, commands: [{ type: "pause" }] }
        : { state: { ...state, playing: true }, commands: [{ type: "play" }] };
    case "next":
      return state.surah < SURAHS ? open(state.surah + 1, state.playing) : { state, commands: [] };
    case "previous":
      return state.surah > 1 ? open(state.surah - 1, state.playing) : { state, commands: [] };
    case "stepAyah": {
      const ayah = state.ayah + event.by;
      if (ayah <= lastAyah(state.surah)) return playAt(Math.max(ayah, 0), state.playing);
      if (state.surah === SURAHS) return { state, commands: [] };
      const next = open(state.surah + 1, state.playing, 0);
      return { state: { ...next.state, places: finish(state.places) }, commands: next.commands };
    }
    case "playAyah":
      return playAt(event.ayah, true);
    case "switchReciter": {
      const reciter = event.reciter;
      const starts = timings(reciter, state.surah);
      return {
        state: { ...state, reciter },
        commands: [{ type: "load", reciter, surah: state.surah, ms: startOf(starts, state.ayah), play: state.playing }],
      };
    }
    case "interrupted":
      return { state: { ...state, playing: false }, commands: [] };
    case "setSleep":
      return { state: { ...state, sleep: event.sleep }, commands: [] };
    case "position": {
      const ayah = ayahAt(timings(state.reciter, state.surah), event.ms);
      if (ayah === state.ayah) return { state, commands: [] };
      const moved = { ...state, ayah, places: { ...state.places, [state.surah]: ayah } };
      // A sleep timer ends at the end of an ayah: the first ayah to start after it runs out isn't recited.
      if (state.sleep.kind === "timer" && event.now >= state.sleep.endsAt && state.playing) {
        const starts = timings(state.reciter, state.surah);
        return { state: { ...moved, playing: false, sleep: { kind: "off" } }, commands: [{ type: "pause" }, { type: "seek", ms: startOf(starts, ayah) }] };
      }
      return { state: moved, commands: [] };
    }
    case "ended": {
      const places = finish(state.places);
      if (state.surah === SURAHS) return { state: { ...state, ayah: 0, playing: false, places }, commands: [{ type: "pause" }, { type: "seek", ms: 0 }] };
      // The next surah starts from its beginning, whatever place it had.
      const play = state.playing && state.sleep.kind !== "surahEnd";
      const next = open(state.surah + 1, play, 0);
      const sleep: Sleep = state.sleep.kind === "surahEnd" ? { kind: "off" } : state.sleep;
      return { state: { ...next.state, places, sleep }, commands: next.commands };
    }
  }

  function playAt(ayah: number, play: boolean): Step {
    const starts = timings(state.reciter, state.surah);
    return {
      state: { ...state, ayah, playing: play, places: { ...state.places, [state.surah]: ayah } },
      commands: [{ type: "seek", ms: startOf(starts, ayah) }, ...(play && !state.playing ? [{ type: "play" } as const] : [])],
    };
  }
}
