import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { compare, mapTime } from "./sameRecording.ts";

const dir = mkdtempSync(join(tmpdir(), "same-recording-"));
afterAll(() => rmSync(dir, { recursive: true }));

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
