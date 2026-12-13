// Bisawt's playback rules as pure functions, launch and step, which the web player
// runs. The native players (Swift, Kotlin) implement the same rules, and they all
// run src/cases.json, which holds them to the same answers.
import { ayahAt, passes, SURAHS, type Timing } from "@bisawt/catalog";

/** The catalog as the rules read it. */
export type Recordings = {
  /** Its reciters, in the app's order. */
  readonly reciters: readonly string[];
  /** A surah's timing in a reciter's recording. */
  timing(reciter: string, surah: number): Timing;
  /** Whether a reciter's surah can play now: with a connection, from its file on the phone, or from what the player
   *  holds of it. */
  playable(reciter: string, surah: number): boolean;
};

export type Sleep = { kind: "off" } | { kind: "surahEnd" } | { kind: "timer"; endsAt: number };

/** A surah in a reciter's voice. */
export type Recitation = { surah: number; reciter: string };

/** How many surahs Recent keeps. */
const RECENT = 12;

export type State = {
  reciter: string;
  surah: number;
  /** What is being recited where the player is, as the catalog's ayahAt says: an ayah, 0 for the basmala, or null before it. */
  ayah: number | null;
  playing: boolean;
  /** The ayah to resume each surah at, kept for any reciter. A surah not yet at ayah 1, or finished, has none. */
  places: Readonly<Record<number, number>>;
  sleep: Sleep;
  /** The surahs last played, newest first, each once, in the voice it last played in: the car's Recent. */
  recent: readonly Recitation[];
};

/** What a player keeps between launches: where it was, each surah's place, and Recent, which the web, with no car,
 *  doesn't keep. */
export type Kept = Pick<State, "reciter" | "surah" | "places"> & Partial<Pick<State, "recent">>;

export type Event =
  /** The player took a catalog refreshed from our storage, which may give the surah another file. */
  | { type: "refreshed" }
  /** A link opens its surah, paused, at its ayah, or at the surah's place without one, in `reciter`'s voice where one
   *  is given. A reciter given as null is none, as the native players read their JSON. */
  | { type: "open"; surah: number; ayah: number | null; reciter?: string | null }
  /** Events that can start playback carry the time, as a sleep timer that ran out while paused is turned off then.
   *  A surah plays from its place, in `reciter`'s voice where one is given, as the car, a spoken request and a pair
   *  picked in search ask; null is none, as for open. */
  | { type: "playSurah"; surah: number; reciter?: string | null; now: number }
  | { type: "toggle"; now: number }
  | { type: "next" }
  | { type: "previous" }
  /** Steps carry where the player is, `ms` in the surah's file, as a reciter may recite an ayah more than once. */
  | { type: "stepAyah"; by: 1 | -1; ms: number }
  | { type: "playAyah"; ayah: number; now: number }
  | { type: "switchReciter"; reciter: string }
  | { type: "setSleep"; sleep: Sleep }
  | { type: "position"; ms: number; now: number }
  /** Playback stopped from outside: a call, another app, unplugged headphones. */
  | { type: "interrupted" }
  | { type: "ended"; now: number };

export type Command =
  | { type: "load"; reciter: string; surah: number; ms: number; play: boolean }
  | { type: "seek"; ms: number }
  | { type: "play" }
  | { type: "pause" };

export type Step = { state: State; commands: Command[] };

/** Where playing from an ayah, or resuming at it, starts: its first recitation. Ayah 1 starts with the file, so its
 *  basmala plays too. */
function startOf(timing: Timing, ayah: number | null): number {
  return ayah !== null && ayah > 1 ? (timing.ayat[ayah - 1] ?? 0) : 0;
}

/** Where playing the pass recited at `ms` starts: as startOf for an ayah's first recitation, and at its own start for
 *  a later one. */
function passStartAt(timing: Timing, ms: number): number {
  const pass = passes(timing).findLast((p) => p.start <= ms);
  return pass && pass.start > timing.ayat[0]! ? pass.start : 0;
}

/** `state` with the player at `ms` in `surah`: the ayah there, and the surah's place with it. */
function at(state: State, surah: number, ms: number, recordings: Recordings): State {
  const ayah = ayahAt(recordings.timing(state.reciter, surah), ms);
  const { [surah]: _, ...places } = state.places;
  return { ...state, surah, ayah, places: ayah !== null && ayah >= 1 ? { ...places, [surah]: ayah } : places };
}

/**
 * The app, the car or the media service starts the player from what it kept, or from nothing the first time: on
 * that surah, paused, at its place, with no sleep set. With nothing kept, or a surah the Quran doesn't have, it opens
 * Al-Fatihah; a reciter the catalog no longer has hands the surah to its first.
 */
export function launch(kept: Kept | null, recordings: Recordings): Step {
  const reciter = kept && recordings.reciters.includes(kept.reciter) ? kept.reciter : recordings.reciters[0]!;
  const surah = kept && kept.surah >= 1 && kept.surah <= SURAHS.length ? kept.surah : 1;
  const places = kept?.places ?? {};
  const recent = inCatalog(kept?.recent ?? [], recordings);
  const ms = startOf(recordings.timing(reciter, surah), places[surah] ?? null);
  return {
    state: at({ reciter, surah, ayah: null, playing: false, places, sleep: { kind: "off" }, recent }, surah, ms, recordings),
    commands: [{ type: "load", reciter, surah, ms, play: false }],
  };
}

/** Recent without the reciters the catalog no longer has. */
const inCatalog = (recent: readonly Recitation[], recordings: Recordings) => recent.filter((r) => recordings.reciters.includes(r.reciter));

/** Whether a sleep timer has run out: the first ayah to start after it isn't recited. */
export const timerDone = (sleep: Sleep, now: number) => sleep.kind === "timer" && now >= sleep.endsAt;

export function step(state: State, event: Event, recordings: Recordings): Step {
  const next = move(state, event, recordings);
  // A surah joins Recent, or moves to its front, as it starts to play, in another voice too, or plays on into it.
  const { surah, reciter, playing } = next.state;
  if (!playing || (state.playing && state.surah === surah && state.reciter === reciter)) return next;
  const recent = [{ surah, reciter }, ...next.state.recent.filter((r) => r.surah !== surah)].slice(0, RECENT);
  return { state: { ...next.state, recent }, commands: next.commands };
}

function move(state: State, event: Event, recordings: Recordings): Step {
  const timing = (surah = state.surah) => recordings.timing(state.reciter, surah);
  const known = (reciter: string) => recordings.reciters.includes(reciter);
  // Starting to play after the timer ran out turns it off, so it never stops playback later.
  const awake = (now: number): Sleep => (timerDone(state.sleep, now) ? { kind: "off" } : state.sleep);

  // A surah that can't play now, as with no connection, opens paused where it would have played, so play picks up
  // there once it can.
  const open = (surah: number, play: boolean, ms: number, reciter = state.reciter): Step => {
    const playing = play && recordings.playable(reciter, surah);
    return {
      state: { ...at({ ...state, reciter }, surah, ms, recordings), playing },
      commands: [{ type: "load", reciter, surah, ms, play: playing }],
    };
  };
  const resume = (surah: number, play: boolean, reciter = state.reciter) =>
    open(surah, play, startOf(recordings.timing(reciter, surah), state.places[surah] ?? null), reciter);
  const seek = (ms: number, play: boolean): Step => ({
    state: { ...at(state, state.surah, ms, recordings), playing: play },
    commands: [{ type: "seek", ms }, ...(play && !state.playing ? [{ type: "play" } as const] : [])],
  });
  // The next surah from its beginning, whatever place it had, and the finished one without a place.
  const finish = (play: boolean): Step => {
    const next = open(state.surah + 1, play, 0);
    const { [state.surah]: _, ...places } = next.state.places;
    return { state: { ...next.state, places }, commands: next.commands };
  };

  switch (event.type) {
    case "refreshed": {
      // The surah loads again at the same ayah; a reciter the catalog no longer has hands it to its first, and leaves
      // Recent.
      const reciter = known(state.reciter) ? state.reciter : recordings.reciters[0]!;
      return move({ ...state, recent: inCatalog(state.recent, recordings) }, { type: "switchReciter", reciter }, recordings);
    }
    case "open": {
      // A link opens paused on the phones as in a browser, which won't play a page nobody has touched yet: its surah
      // in its voice, where it names one, with one load, so no other recording plays on the way or joins Recent. One
      // to the open surah in the voice in hand without an ayah, as opening its ayat writes, leaves the player as it is.
      const { surah } = event;
      const reciter = event.reciter ?? state.reciter;
      if (!(surah >= 1 && surah <= SURAHS.length) || !known(reciter)) return { state, commands: [] };
      // An ayah the surah doesn't have counts as none.
      const linked = recordings.timing(reciter, surah);
      const ayah = event.ayah !== null && event.ayah >= 1 && event.ayah <= linked.ayat.length ? event.ayah : null;
      if (surah !== state.surah || reciter !== state.reciter)
        return open(surah, false, startOf(linked, ayah ?? state.places[surah] ?? null), reciter);
      if (ayah === null) return { state, commands: [] };
      const sought = seek(startOf(timing(), ayah), false);
      return { state: sought.state, commands: state.playing ? [{ type: "pause" }, ...sought.commands] : sought.commands };
    }
    case "playSurah": {
      // A surah that can't play now is left alone, as the dial does: playing it would only open it paused.
      const { surah } = event;
      const reciter = event.reciter ?? state.reciter;
      if (!(surah >= 1 && surah <= SURAHS.length) || !known(reciter) || !recordings.playable(reciter, surah))
        return { state, commands: [] };
      const sleep = awake(event.now);
      if (surah === state.surah && reciter === state.reciter)
        return state.playing ? { state, commands: [] } : { state: { ...state, playing: true, sleep }, commands: [{ type: "play" }] };
      // Another surah, or the same in another voice, which carries on at the same ayah, its place.
      const opened = resume(surah, true, reciter);
      return { state: { ...opened.state, sleep }, commands: opened.commands };
    }
    case "toggle":
      if (state.playing) return { state: { ...state, playing: false }, commands: [{ type: "pause" }] };
      if (!recordings.playable(state.reciter, state.surah)) return { state, commands: [] };
      return { state: { ...state, playing: true, sleep: awake(event.now) }, commands: [{ type: "play" }] };
    case "next":
      return state.surah < SURAHS.length ? resume(state.surah + 1, state.playing) : { state, commands: [] };
    case "previous":
      return state.surah > 1 ? resume(state.surah - 1, state.playing) : { state, commands: [] };
    case "stepAyah": {
      // A step moves by ayah, to the ayah's own first word, so stepping on from the basmala goes forward. Of an ayah
      // recited more than once it takes the pass nearest in the step's direction: on, the first to start after the
      // player; back, the last to start before it. A step on never goes back in time: past an ayah the reciter
      // doesn't say again, it goes to the next he does say, or to the next surah.
      const t = timing();
      const ayah = (ayahAt(t, event.ms) ?? 0) + event.by;
      if (ayah < 1) return seek(0, state.playing);
      const recited = passes(t);
      if (event.by < 0) {
        const back = recited.findLast((p) => p.ayah === ayah && p.start < event.ms) ?? recited.find((p) => p.ayah === ayah)!;
        return seek(back.start, state.playing);
      }
      const ahead = recited.filter((p) => p.start > event.ms);
      const on = ahead.find((p) => p.ayah === ayah) ?? ahead.find((p) => p.ayah > ayah);
      if (on) return seek(on.start, state.playing);
      return state.surah < SURAHS.length ? finish(state.playing) : { state, commands: [] };
    }
    case "playAyah": {
      if (!recordings.playable(state.reciter, state.surah)) return { state, commands: [] };
      const played = seek(startOf(timing(), event.ayah), true);
      return { state: { ...played.state, sleep: awake(event.now) }, commands: played.commands };
    }
    case "switchReciter": {
      const reciter = event.reciter;
      if (!known(reciter)) return { state, commands: [] };
      const ms = startOf(recordings.timing(reciter, state.surah), state.ayah);
      const playing = state.playing && recordings.playable(reciter, state.surah);
      return {
        state: { ...at({ ...state, reciter }, state.surah, ms, recordings), playing },
        commands: [{ type: "load", reciter, surah: state.surah, ms, play: playing }],
      };
    }
    case "interrupted":
      return { state: { ...state, playing: false }, commands: [] };
    case "setSleep":
      return { state: { ...state, sleep: event.sleep }, commands: [] };
    case "position": {
      const moved = at(state, state.surah, event.ms, recordings);
      if (moved.ayah === state.ayah) return { state, commands: [] };
      if (timerDone(state.sleep, event.now) && state.playing) {
        const back = seek(passStartAt(timing(), event.ms), false);
        return { state: { ...back.state, sleep: { kind: "off" } }, commands: [{ type: "pause" }, ...back.commands] };
      }
      return { state: moved, commands: [] };
    }
    case "ended": {
      // A surah's end is its last ayah's end too.
      const asleep = state.sleep.kind === "surahEnd" || timerDone(state.sleep, event.now);
      const sleep: Sleep = asleep ? { kind: "off" } : state.sleep;
      if (state.surah === SURAHS.length) {
        const start = seek(0, false);
        const { [state.surah]: _, ...places } = start.state.places;
        return { state: { ...start.state, places, sleep }, commands: [{ type: "pause" }, ...start.commands] };
      }
      const next = finish(state.playing && !asleep);
      return { state: { ...next.state, sleep }, commands: next.commands };
    }
  }
}
