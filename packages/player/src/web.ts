import type { Timing } from "@bisawt/catalog";
import { step, type Command, type Event, type State } from "./index.ts";

// The web player: the rules in index.ts driving an <audio> element, with the
// browser's media keys and lock-screen controls through the Media Session API.

/** A surah's file in a reciter's recording, with its timing, which fits only that file. */
export type Recording = Timing & { url: string };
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

export function createWebPlayer(source: Source, initial: State, audio: HTMLAudioElement, onChange: (state: State) => void): WebPlayer {
  let state = initial;
  let ownPause = false;
  let shown = "";

  const run = (command: Command) => {
    switch (command.type) {
      case "load": {
        const { url } = source.recording(command.reciter, command.surah);
        // A media fragment starts the file at the ayah, with no seek after loading.
        audio.src = command.ms > 0 ? `${url}#t=${command.ms / 1000}` : url;
        if (command.play) play();
        break;
      }
      case "seek":
        audio.currentTime = command.ms / 1000;
        break;
      case "play":
        play();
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
    const next = step(state, event, { reciters: source.reciters, timing: source.recording });
    const changed = next.state !== state;
    state = next.state;
    next.commands.forEach(run);
    if (changed) {
      describe();
      onChange(state);
    }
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
    send({ type: "position", ms: Math.round(audio.currentTime * 1000), now: Date.now() });
  });

  const session = globalThis.navigator?.mediaSession;
  if (session) {
    const toggleTo = (playing: boolean) => () => state.playing !== playing && send({ type: "toggle", now: Date.now() });
    session.setActionHandler("play", toggleTo(true));
    session.setActionHandler("pause", toggleTo(false));
    session.setActionHandler("nexttrack", () => send({ type: "next" }));
    session.setActionHandler("previoustrack", () => send({ type: "previous" }));
  }

  send({ type: "launch" });

  return {
    get state() {
      return state;
    },
    send,
  };
}
