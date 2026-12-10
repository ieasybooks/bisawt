import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { compare, mapTime, repeatedPasses, unshared } from "./sameRecording.ts";

const dir = mkdtempSync(join(tmpdir(), "same-recording-"));
afterAll(() => rmSync(dir, { recursive: true }));
// ffmpeg encodes and decodes every file here, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

/** 40 s of noise in bursts, as speech comes in phrases, the same for the same seed; `delay` seconds of silence before it. */
function recording(name: string, { seed = 1, delay = 0, kbps = 128 } = {}): string {
  const file = join(dir, name);
  const filter = `anoisesrc=d=40:c=pink:r=44100:a=0.5:s=${seed},volume='if(lt(mod(t*${seed + 1.3},2.1),1.4),1,0.02)':eval=frame,adelay=${delay * 1000}:all=1`;
  const out = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", filter, "-c:a", "libmp3lame", "-b:a", `${kbps}k`, file]);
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

describe("mapTime", () => {
  it("moves a time by the offset, and by the drift the further in it is", () => {
    expect(mapTime(1000, { offset: -100, drift: 0 })).toBe(900);
    // 9 parts per million: 87 ms more by the end of a 2 h 41 min Al-Baqarah.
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
