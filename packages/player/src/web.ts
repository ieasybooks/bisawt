import type { Timing } from "@bisawt/catalog";
import { launch, step, type Command, type Event, type Kept, type Recordings, type State } from "./index.ts";

// The web player: the rules in index.ts driving an <audio> element, with the
// browser's media keys and lock-screen controls through the Media Session API.

/** A surah's file in a reciter's recording, with its length and its timing, which fits only that file. */
export type Recording = Timing & { url: string; duration: number };
/** What the lock screen shows. */
export type Track = { title: string; artist: string; artwork?: string };
export type Source = {
  /** The catalog's reciters, in its order. */
  readonly reciters: readonly string[];
  recording: (reciter: string, surah: number) => Recording;
  track: (state: State) => Track;
};

export type WebPlayer = {
  readonly state: State;
  send: (event: Event) => void;
};

/**
 * The catalog as the rules read it on the web, which streams only: a surah can always try to play, and one that can't
 * be fetched fails as it loads, and play loads it again.
 */
export function recordingsOf(source: Source): Recordings {
  return {
    get reciters() {
      return source.reciters;
    },
    timing: source.recording,
    playable: () => true,
  };
}

/**
 * Starts the player from what it kept, or from nothing the first time. onChange hears of each new state, and
 * onPosition of where the player is in the surah's file, and its length: where it loads or seeks to, then the
 * playhead as it plays.
 */
export function createWebPlayer(
  source: Source,
  kept: Kept | null,
  audio: HTMLAudioElement,
  onChange: (state: State) => void,
  onPosition: (position: { ms: number; duration: number }) => void,
): WebPlayer {
  const recordings = recordingsOf(source);
  const launched = launch(kept, recordings);
  let state = launched.state;
  let ownPause = false;
  let shown = "";
  let at = 0;
  const moved = (ms: number) => {
    at = ms;
    onPosition({ ms, duration: source.recording(state.reciter, state.surah).duration });
  };

  const run = (command: Command) => {
    switch (command.type) {
      case "load": {
        const { url } = source.recording(command.reciter, command.surah);
        // A media fragment starts the file at the ayah, with no seek after loading.
        audio.src = command.ms > 0 ? `${url}#t=${command.ms / 1000}` : url;
        moved(command.ms);
        if (command.play) play();
        break;
      }
      case "seek":
        audio.currentTime = command.ms / 1000;
        moved(command.ms);
        break;
      case "play":
        // A file that failed to load, as with no connection, loads again where the player is, as on the phones.
        if (audio.error) run({ type: "load", reciter: state.reciter, surah: state.surah, ms: at, play: true });
        else play();
        break;
      case "pause":
        ownPause = !audio.paused;
        audio.pause();
        break;
    }
  };
  // Browsers refuse to play before the page is used; that reads as a pause. A play() still
  // loading when the next file loads fails too, though the next one plays.
  const play = () => void audio.play()?.catch(() => audio.paused && send({ type: "interrupted" }));

  const send: WebPlayer["send"] = (event) => {
    const next = step(state, event, recordings);
    // As on the phones, by value: the rules may give a new state that is the same, as an interruption while paused.
    const changed = next.state !== state && JSON.stringify(next.state) !== JSON.stringify(state);
    if (changed) state = next.state;
    next.commands.forEach(run);
    // The lock screen follows the catalog too, as when a refreshed one renames the reciter.
    describe();
    if (changed) onChange(state);
  };

  const describe = () => {
    const session = globalThis.navigator?.mediaSession;
    if (!session) return;
    session.playbackState = state.playing ? "playing" : "paused";
    const track = source.track(state);
    if (JSON.stringify(track) === shown) return;
    shown = JSON.stringify(track);
    session.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      artwork: track.artwork ? [{ src: track.artwork }] : [],
    });
  };

  audio.addEventListener("ended", () => send({ type: "ended", now: Date.now() }));
  audio.addEventListener("pause", () => {
    // The element also pauses itself at the end of a file, before "ended", and
    // while a new file loads, which play() has already resumed.
    if (ownPause || audio.ended || !audio.paused) ownPause = false;
    else send({ type: "interrupted" });
  });
  audio.addEventListener("timeupdate", () => {
    // Loading a file puts the playhead at 0, and says so, before the file's #t= start applies.
    if (audio.readyState < audio.HAVE_METADATA) return;
    const ms = Math.round(audio.currentTime * 1000);
    moved(ms);
    send({ type: "position", ms, now: Date.now() });
  });
  // A file that can't be loaded leaves the element unpaused, though nothing plays.
  audio.addEventListener("error", () => state.playing && send({ type: "interrupted" }));

  const session = globalThis.navigator?.mediaSession;
  if (session) {
    const toggleTo = (playing: boolean) => () => state.playing !== playing && send({ type: "toggle", now: Date.now() });
    session.setActionHandler("play", toggleTo(true));
    session.setActionHandler("pause", toggleTo(false));
    session.setActionHandler("nexttrack", () => send({ type: "next" }));
    session.setActionHandler("previoustrack", () => send({ type: "previous" }));
  }

  launched.commands.forEach(run);
  describe();

  return {
    get state() {
      return state;
    },
    send,
  };
}
