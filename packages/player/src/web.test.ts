import { afterEach, describe, expect, it, vi } from "vitest";
import type { Timing } from "@bisawt/catalog";
import type { Kept, State } from "./index.ts";
import { createWebPlayer } from "./web.ts";

// A stand-in for <audio>: it records what the player asks of it and fires the
// events a browser would.
class FakeAudio extends EventTarget {
  readonly HAVE_METADATA = 1;
  readyState = 0;
  currentTime = 0;
  paused = true;
  ended = false;
  refuse = false;
  error: { code: number } | null = null;
  /** While set, play() waits for the file, and the next load makes it fail. */
  loading = false;
  #url = "";
  #abort: (() => void) | null = null;
  get src() {
    return this.#url;
  }
  set src(url: string) {
    this.#url = url;
    this.error = null;
    this.paused = true;
    this.#abort?.();
    this.#abort = null;
    this.readyState = 0;
    this.currentTime = 0;
    this.dispatchEvent(new Event("timeupdate"));
  }
  play() {
    if (this.refuse) return Promise.reject(new Error("NotAllowedError"));
    this.paused = false;
    if (!this.loading) return Promise.resolve();
    return new Promise<void>((_, reject) => (this.#abort = () => reject(new Error("AbortError"))));
  }
  pause() {
    if (this.paused) return;
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  }
  /** The file has loaded, and plays at `seconds`. */
  at(seconds: number) {
    this.readyState = this.HAVE_METADATA;
    this.currentTime = seconds;
    this.dispatchEvent(new Event("timeupdate"));
  }
  /** The file can't be loaded, as with no connection: the element stays unpaused. */
  fail() {
    this.error = { code: 2 };
    this.dispatchEvent(new Event("error"));
  }
  finish() {
    this.paused = true;
    this.ended = true;
    this.dispatchEvent(new Event("pause"));
    this.dispatchEvent(new Event("ended"));
    this.ended = false;
  }
}

const timings: Record<number, Timing> = {
  1: { basmala: null, ayat: [400, 1000] },
  2: { basmala: null, ayat: [6000, 9000, 12000] },
  // An ayah start from the catalog that seconds can't hold exactly: 518.059 × 1000 is 518058.99999999994.
  3: { basmala: null, ayat: [1000, 518059] },
};
const source = {
  reciters: ["a", "b"],
  recording: (reciter: string, surah: number) => ({
    url: `https://audio.test/${reciter}/${surah}.mp3`,
    duration: 600_000,
    ...(timings[surah] ?? { basmala: null, ayat: [1000] }),
  }),
  track: (s: State) => ({ title: `${s.surah}`, artist: s.reciter }),
};
const kept: Kept = { reciter: "a", surah: 2, places: { 2: 2 } };

function setup() {
  const audio = new FakeAudio();
  const saved: State[] = [];
  const positions: number[] = [];
  const player = createWebPlayer(
    source,
    kept,
    audio as unknown as HTMLAudioElement,
    (s) => saved.push(s),
    ({ ms }) => positions.push(ms),
  );
  return { audio, player, saved, positions };
}

/** The browser's Media Session, as the lock screen shows it. */
function mediaSession() {
  const session = { playbackState: "none", metadata: null as { artist: string } | null, setActionHandler: () => {} };
  vi.stubGlobal("navigator", { mediaSession: session });
  vi.stubGlobal(
    "MediaMetadata",
    class {
      constructor(init: { artist: string }) {
        Object.assign(this, init);
      }
    },
  );
  return session;
}

describe("web player", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("opens on the kept surah, paused at its place", () => {
    const { audio, player } = setup();
    expect(audio.src).toBe("https://audio.test/a/2.mp3#t=9");
    expect(audio.paused).toBe(true);
    expect(player.state.playing).toBe(false);
  });

  it("follows the recording's ayat and keeps the place", () => {
    const { audio, player, saved } = setup();
    player.send({ type: "toggle", now: 0 });
    audio.at(12.5);
    expect(player.state.ayah).toBe(3);
    expect(saved.at(-1)?.places).toEqual({ 2: 3 });
  });

  it("a reciter switch keeps the ayah and its place while the new file loads", () => {
    const { audio, player, saved } = setup();
    player.send({ type: "toggle", now: 0 });
    audio.at(9.5);
    player.send({ type: "switchReciter", reciter: "b" });
    expect(player.state).toMatchObject({ reciter: "b", ayah: 2, places: { 2: 2 } });
    expect(saved.at(-1)?.places).toEqual({ 2: 2 });
  });

  it("puts the ring where a file loads, not at the 0 the element reads before its start applies", () => {
    const { audio, player, positions } = setup();
    expect(positions).toEqual([9000]);
    player.send({ type: "switchReciter", reciter: "b" });
    expect(positions.at(-1)).toBe(9000);
    audio.at(9.25);
    expect(positions.at(-1)).toBe(9250);
  });

  it("reads the playhead in whole milliseconds, as the catalog's times are", () => {
    const { audio, player } = setup();
    player.send({ type: "next" });
    audio.at(518.059);
    expect(player.state).toMatchObject({ surah: 3, ayah: 2 });
  });

  it("plays on into the next surah; the pause before a file ends isn't an interruption", () => {
    const { audio, player } = setup();
    player.send({ type: "toggle", now: 0 });
    audio.finish();
    expect(player.state).toMatchObject({ surah: 3, ayah: null, playing: true });
    expect(audio.src).toBe("https://audio.test/a/3.mp3");
    expect(audio.paused).toBe(false);
  });

  it("tells of a state only when it changed", () => {
    const { player, saved } = setup();
    const state = player.state;
    player.send({ type: "interrupted" });
    player.send({ type: "setSleep", sleep: { kind: "off" } });
    expect(saved).toEqual([]);
    // React reads the state by identity, and would draw again for one that is the same.
    expect(player.state).toBe(state);
  });

  it("a pause from outside, such as a call, shows as paused", () => {
    const { audio, player } = setup();
    player.send({ type: "toggle", now: 0 });
    audio.pause();
    expect(player.state.playing).toBe(false);
  });

  it("the lock screen shows the new reciter after a switch", () => {
    const session = mediaSession();
    const { player } = setup();
    expect(session.metadata?.artist).toBe("a");
    player.send({ type: "switchReciter", reciter: "b" });
    expect(session.metadata?.artist).toBe("b");
  });

  it("the lock screen shows a reciter's new name from a refreshed catalog", () => {
    const session = mediaSession();
    let artist = "a";
    const audio = new FakeAudio();
    const player = createWebPlayer(
      { ...source, track: (s) => ({ title: `${s.surah}`, artist }) },
      kept,
      audio as unknown as HTMLAudioElement,
      () => {},
      () => {},
    );
    artist = "A";
    player.send({ type: "refreshed" });
    expect(session.metadata?.artist).toBe("A");
  });

  it("a surah that can't load shows as paused, and playing again loads it again where it was", () => {
    const { audio, player } = setup();
    player.send({ type: "toggle", now: 0 });
    audio.fail();
    expect(player.state.playing).toBe(false);
    player.send({ type: "toggle", now: 0 });
    expect(audio.error).toBeNull();
    expect(audio.src).toBe("https://audio.test/a/2.mp3#t=9");
    expect(audio.paused).toBe(false);
    expect(player.state.playing).toBe(true);
  });

  it("two quick surah changes keep it playing", async () => {
    const { audio, player } = setup();
    player.send({ type: "toggle", now: 0 });
    audio.loading = true;
    player.send({ type: "next" });
    player.send({ type: "next" });
    await new Promise((done) => setTimeout(done));
    expect(audio.paused).toBe(false);
    expect(player.state).toMatchObject({ surah: 4, playing: true });
  });

  it("a browser that refuses to play leaves the player paused", async () => {
    const { audio, player } = setup();
    audio.refuse = true;
    player.send({ type: "toggle", now: 0 });
    await new Promise((done) => setTimeout(done));
    expect(player.state.playing).toBe(false);
  });
});
