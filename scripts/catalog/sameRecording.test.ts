import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { compare, mapping, mapTime, repeatedPasses, unshared, voiced } from "./sameRecording.ts";

const dir = mkdtempSync(join(tmpdir(), "same-recording-"));
afterAll(() => rmSync(dir, { recursive: true }));
// ffmpeg encodes and decodes every file here, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

/** 40 s of noise in bursts, as speech comes in phrases, the same for the same seed; `delay` seconds of silence before it,
 *  and silent from `muted[0]` to `muted[1]` seconds in, before the delay. An MP3, or uncompressed (`kbps` 0), whose
 *  silence starts and ends to the sample. */
function recording(name: string, { seed = 1, delay = 0, kbps = 128, muted = [0, 0] } = {}): string {
  const file = join(dir, name);
  // Sample by sample: a filter's enable option works a frame (1,024 samples) at a time, which would move the edges.
  const mute = muted[1] ? `,aeval='val(0)*not(between(t,${muted[0]},${muted[1]}))':c=same` : "";
  const filter = `anoisesrc=d=40:c=pink:r=44100:a=0.5:s=${seed},volume='if(lt(mod(t*${seed + 1.3},2.1),1.4),1,0.02)':eval=frame${mute},adelay=${delay * 1000}:all=1`;
  const codec = kbps ? ["-c:a", "libmp3lame", "-b:a", `${kbps}k`] : ["-c:a", "pcm_s16le", "-f", "wav"];
  const out = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", filter, ...codec, file]);
  if (out.status) throw new Error(out.stderr.toString());
  return file;
}

describe("compare", () => {
  it("finds a copy of the same recording, and how far its timeline is moved", async () => {
    const original = recording("original.mp3");
    const copy = recording("copy.mp3", { delay: 0.3, kbps: 64 });
    const match = await compare(original, copy);
    expect(match.problems).toEqual([]);
    expect(Math.abs(match.offset - 300)).toBeLessThan(5);
  });

  it("turns away another recording", async () => {
    const match = await compare(recording("one.mp3"), recording("other.mp3", { seed: 7 }));
    expect(match.problems[0]).toMatch(/^not the same recording/);
  });
});

describe("mapping", () => {
  /** Where a copy was found at three places, 1,000 s apart, and how well it matched at each. */
  const at = (offsets: number[], ncc = [0.9, 0.9, 0.9]) => offsets.map((offset, i) => ({ at: i * 1_000_000, offset, ncc: ncc[i]! }));

  it("takes a copy that matches at 0.5 everywhere, and no less", () => {
    expect(mapping(at([0, 0, 0], [0.9, 0.5, 0.9]), 2000).problems).toEqual([]);
    expect(mapping(at([0, 0, 0], [0.9, 0.499, 0.9]), 2000).problems).toEqual([
      "not the same recording: at 1000 s the copy matches only 0.50, under 0.5",
    ]);
  });

  it("takes places 15 ms off their line, and no further", () => {
    // The line through 0, r and 0 ms sits r/3 up: the middle place is 2r/3 off it.
    expect(mapping(at([0, 22.5, 0]), 2000).problems).toEqual([]);
    expect(mapping(at([0, 22.53, 0]), 2000).problems).toEqual([
      "not one timeline: the copy sits 0 ms at 0 s, 23 ms at 1000 s, 0 ms at 2000 s from the original",
    ]);
  });

  it("takes a line leaning 20 ppm, and more only where that moves no time by over 15 ms", () => {
    const leaning = (ppm: number, seconds: number) =>
      mapping(
        [0, 0.5, 1].map((share) => ({ at: share * seconds * 1000, offset: (ppm * share * seconds) / 1000, ncc: 0.9 })),
        seconds,
      );
    expect(leaning(20, 3600)).toEqual({ offset: 0, drift: 20, problems: [] });
    expect(leaning(20.1, 3600).problems).toEqual([
      "not one timeline: the copy sits 0 ms at 0 s, 36 ms at 1800 s, 72 ms at 3600 s from the original",
    ]);
    // 100 ppm over 100 s moves the timings 10 ms.
    expect(leaning(100, 100).problems).toEqual([]);
  });
});

describe("voiced", () => {
  /** 10 s of speech at -10 dB, then `ms` of `db`; each level 10 ms. */
  const file = (db: number, ms: number) => Float32Array.from([...Array<number>(1000).fill(-10), ...Array<number>(ms / 10).fill(db)]);

  it("hears voice beyond a file's end where it is less than 20 dB below its speech", () => {
    expect(voiced(file(-30, 1000), 10_000, 11_000)).toBe(false);
    expect(voiced(file(-29.9, 1000), 10_000, 11_000)).toBe(true);
  });

  it("hears nothing in 50 ms, the encoder's delay and padding, and voice in 60", () => {
    expect(voiced(file(-10, 50), 10_000, 10_050)).toBe(false);
    expect(voiced(file(-10, 60), 10_000, 10_060)).toBe(true);
  });
});

describe("mapTime", () => {
  it("moves a time by the offset, and by the drift the further in it is", () => {
    expect(mapTime(1000, { offset: -100, drift: 0 })).toBe(900);
    // 9 parts per million: 87 ms more 2 h 41 min in.
    expect(mapTime(9_690_000, { offset: -100, drift: -9 })).toBe(9_689_813);
  });
});

describe("compare, at the ends", () => {
  /** The same 30 s of noise in bursts, cut or lengthened at its end: `outro` more seconds of bursts, `silence` seconds of silence, or `cut` seconds off. */
  function edit(name: string, { outro = 0, silence = 0, cut = 0 } = {}): string {
    const file = join(dir, name);
    const voice = (seed: number, d: number) =>
      `anoisesrc=d=${d}:c=pink:r=44100:a=0.5:s=${seed},volume='if(lt(mod(t*2.3,2.1),1.4),1,0.02)':eval=frame`;
    const parts = [
      `${voice(1, 30 - cut)}[a]`,
      ...(outro ? [`${voice(9, outro)}[b]`] : []),
      ...(silence ? [`anullsrc=r=44100:d=${silence}[c]`] : []),
    ];
    const labels = ["[a]", ...(outro ? ["[b]"] : []), ...(silence ? ["[c]"] : [])];
    const graph = `${parts.join(";")};${labels.join("")}concat=n=${labels.length}:v=0:a=1,aformat=channel_layouts=mono`;
    const out = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-c:a", "libmp3lame", "-b:a", "128k", file]);
    if (out.status) throw new Error(out.stderr.toString());
    return file;
  }

  /** What compare finds, and what the ends add. */
  const problems = async (original: string, copy: string) => {
    const match = await compare(original, copy);
    return [...match.problems, ...(await unshared(original, copy, match))];
  };

  it("passes a copy that lacks only silence, or adds only silence", async () => {
    expect(await problems(edit("whole-silent.mp3", { silence: 1 }), edit("whole.mp3"))).toEqual([]);
    expect(await problems(edit("whole-2.mp3"), edit("whole-longer.mp3", { silence: 2 }))).toEqual([]);
  });

  it("turns away a copy that holds voice the original lacks, as an outro the last ayah would stay lit through", async () => {
    expect(await problems(edit("plain.mp3"), edit("outro.mp3", { outro: 4 }))).toEqual([
      expect.stringMatching(/^the copy adds voice the original lacks: 4\.\d s after it ends/),
    ]);
  });

  it("turns away a copy that lacks some of the original's voice at its end", async () => {
    expect(await problems(edit("full.mp3"), edit("short.mp3", { cut: 0.8 }))).toEqual([
      expect.stringMatching(/^the copy lacks the original's voice: its last 0\.\d s/),
    ]);
  });
});

describe("compare, within the stretch the two share", () => {
  // The places compare matches at begin 10 s into a 40 s file, a minute into a longer one, and are ten minutes apart.
  it("turns away a copy muted for seconds, though it matches at every place, from its first second on", async () => {
    const [original, copy] = [recording("unmuted.mp3"), recording("muted.mp3", { muted: [1, 8] })];
    const match = await compare(original, copy);
    expect(match.problems).toEqual([]);
    // Muted from 1 to 8 s, and a pause in the bursts at 8 s.
    expect(await unshared(original, copy, match)).toEqual(["the copy lacks the original's voice from 0:01.1 to 0:08.2"]);
  });

  it("turns away a copy muted across a second's edge, wherever the mute falls", async () => {
    // Muted from 1.1 to 2.9 s: each whole second from the file's start holds some of the voice, but a second from 1.2 s,
    // and each up to one from 1.85 s, is silent with 50 ms either side.
    const [original, copy] = [recording("unmuted-3.mp3"), recording("muted-across.mp3", { muted: [1.1, 2.9] })];
    expect(await unshared(original, copy, await compare(original, copy))).toEqual([
      "the copy lacks the original's voice from 0:01.2 to 0:02.9",
    ]);
  });

  it("turns away a copy silent for 1.2 s, the shortest it promises to find, wherever the silence falls", async () => {
    // Silent from 1.055 to 2.255 s, between two bursts, on a timeline 5 ms off the original's, whose windows start on
    // whole tenths of a second.
    const [original, copy] = [
      recording("whole.wav", { kbps: 0 }),
      recording("silent-1.2.wav", { kbps: 0, delay: 0.005, muted: [1.05, 2.25] }),
    ];
    expect(await unshared(original, copy, await compare(original, copy))).toEqual([
      "the copy lacks the original's voice from 0:01.1 to 0:02.1",
    ]);
  });

  it("turns away a copy with voice where the original is silent, past the last place", async () => {
    // Muted from 32 to 36 s: the seconds from 32.05 to 34.95 s are silent with 50 ms either side.
    const [original, copy] = [recording("muted-late.mp3", { muted: [32, 36] }), recording("unmuted-2.mp3", { kbps: 64 })];
    const match = await compare(original, copy);
    expect(match.problems).toEqual([]);
    expect(await unshared(original, copy, match)).toEqual(["the copy adds voice the original lacks from 0:32.0 to 0:36.0"]);
  });

  it("passes the same recording in another encoding, on its line", async () => {
    const [original, copy] = [recording("same.mp3"), recording("same-later.mp3", { delay: 0.3, kbps: 64 })];
    expect(await unshared(original, copy, await compare(original, copy))).toEqual([]);
  });
});

describe("repeatedPasses", () => {
  /** Stretches of noise in bursts, one per seed, 6 s each, one after another: the same seed twice is the same performance. */
  function recited(name: string, seeds: number[]): string {
    const file = join(dir, name);
    const parts = seeds.map(
      (seed, i) => `anoisesrc=d=6:c=pink:r=44100:a=0.5:s=${seed},volume='if(lt(mod(t*${seed + 1.3},2.1),1.4),1,0.02)':eval=frame[s${i}]`,
    );
    const graph = `${parts.join(";")};${seeds.map((_, i) => `[s${i}]`).join("")}concat=n=${seeds.length}:v=0:a=1`;
    const out = spawnSync("ffmpeg", ["-v", "error", "-y", "-filter_complex", graph, "-c:a", "libmp3lame", "-b:a", "128k", file]);
    if (out.status) throw new Error(out.stderr.toString());
    return file;
  }
  // Ayat 1 and 2, then ayah 1 again.
  const passes = [
    { ayah: 1, start: 0 },
    { ayah: 2, start: 6000 },
    { ayah: 1, start: 12_000 },
  ];

  it("finds a later pass that is the same performance as the earlier one, a file repeating itself", async () => {
    // Ibrahim Al-Dosari's Ibrahim holds ayat 1 to 27 four times over, each pass the same to the sample.
    const found = await repeatedPasses(recited("repeated.mp3", [1, 2, 1]), passes, 18_000);
    expect(found).toMatchObject([{ ayah: 1, at: 12_000, of: 0 }]);
    expect(found[0]!.ncc).toBeGreaterThan(0.9);
  });

  it("leaves a reciter going back, whose second recitation is a new performance", async () => {
    expect(await repeatedPasses(recited("returned.mp3", [1, 2, 3]), passes, 18_000)).toEqual([]);
  });
});
