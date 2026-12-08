import { startOf, step, type Command, type State, type Timings } from "./index.ts";

// The web player: the rules in index.ts driving an <audio> element, with the
// browser's media keys and lock-screen controls through the Media Session API.

export type Track = { url: string; title: string; artist: string; artwork?: string };
export type Source = { timings: Timings; track: (state: State) => Track };

export type WebPlayer = {
  readonly state: State;
  send: (event: Parameters<typeof step>[1]) => void;
};

export function createWebPlayer(source: Source, initial: State, audio: HTMLAudioElement, onChange: (state: State) => void): WebPlayer {
  let state = initial;
  let ownPause = false;
  let title = "";

  const run = (command: Command) => {
    switch (command.type) {
      case "load": {
        const { url } = source.track({ ...state, reciter: command.reciter, surah: command.surah });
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
  // Browsers refuse to play before the page is used; that reads as a pause.
  const play = () => void audio.play()?.catch(() => send({ type: "interrupted" }));

  const send: WebPlayer["send"] = (event) => {
    const next = step(state, event, source.timings);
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
    if (track.title === title) return;
    title = track.title;
    session.metadata = new MediaMetadata({ title: track.title, artist: track.artist, artwork: track.artwork ? [{ src: track.artwork }] : [] });
  };

  audio.addEventListener("ended", () => send({ type: "ended" }));
  audio.addEventListener("pause", () => {
    // The element also pauses itself at the end of a file, before "ended", and
    // while a new file loads, which play() has already resumed.
    if (ownPause || audio.ended || !audio.paused) ownPause = false;
    else send({ type: "interrupted" });
  });
  audio.addEventListener("timeupdate", () => send({ type: "position", ms: audio.currentTime * 1000, now: Date.now() }));

  const session = globalThis.navigator?.mediaSession;
  if (session) {
    const toggleTo = (playing: boolean) => () => state.playing !== playing && send({ type: "toggle" });
    session.setActionHandler("play", toggleTo(true));
    session.setActionHandler("pause", toggleTo(false));
    session.setActionHandler("nexttrack", () => send({ type: "next" }));
    session.setActionHandler("previoustrack", () => send({ type: "previous" }));
  }

  // The first surah is loaded paused, at its place, ready for the ring.
  run({ type: "load", reciter: state.reciter, surah: state.surah, ms: startOf(source.timings(state.reciter, state.surah), state.ayah), play: false });
  describe();

  return {
    get state() {
      return state;
    },
    send,
  };
}
