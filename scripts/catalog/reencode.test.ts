import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { fileProblems, scanMp3 } from "./mp3.ts";
import { reencoded, reencoding } from "./reencode.ts";
import { compare } from "./sameRecording.ts";

const dir = mkdtempSync(join(tmpdir(), "reencode-"));
afterAll(() => rmSync(dir, { recursive: true }));
// ffmpeg encodes and decodes every file here, which takes seconds on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

it("re-encodes a variable bitrate to a constant one players all decode alike, the same bytes each time", async () => {
  const source = join(dir, "source.mp3");
  const filter = "anoisesrc=d=30:c=pink:r=48000:a=0.5,volume='if(lt(mod(t,2.1),1.4),1,0.02)':eval=frame";
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", filter, "-c:a", "libmp3lame", "-q:a", "4", source]);
  const scan = scanMp3(readFileSync(source));
  expect(fileProblems(scan)[0]).toMatch(/^variable bitrate/);

  const first = await reencoded(source, "a".repeat(64), reencoding(scan)!, join(dir, "one"));
  const again = await reencoded(source, "a".repeat(64), reencoding(scan)!, join(dir, "two"));
  const bytes = readFileSync(first);
  expect(bytes.equals(readFileSync(again))).toBe(true);
  // No ID3 tag and no LAME header, so no player skips the encoder's delay and none differs from another.
  expect(bytes.subarray(0, 3).toString()).not.toBe("ID3");
  const copy = scanMp3(bytes);
  expect(copy).toMatchObject({ tag: null, sampleRate: 48000 });
  expect(fileProblems(copy)).toEqual([]);
  expect(copy.bitrates.size).toBe(1);

  const match = await compare(source, first);
  expect(match.problems).toEqual([]);
  expect(Math.abs(match.offset)).toBeLessThan(40);
});

describe("reencoding", () => {
  /** A scan of `kbps` frames that average `average` kbps over a second. */
  const scan = (kbps: number[], average: number) => ({
    frames: kbps.length,
    bitrates: new Map(kbps.map((k) => [k, 1])),
    sampleRate: 44_100,
    channels: 2 as const,
    tag: null,
    audioStart: 0,
    audioBytes: average * 125,
    junk: 0,
    ms: 1000,
    drift: { most: 0, least: 0 },
  });

  it("keeps a constant bitrate, and takes the next standard one up from a variable one's average", () => {
    expect(reencoding(scan([112], 112))).toEqual({ kbps: 112, sampleRate: 44_100, channels: 2 });
    expect(reencoding(scan([96, 160], 128))?.kbps).toBe(128);
    expect(reencoding(scan([96, 160], 128.008))?.kbps).toBe(160);
    expect(reencoding(scan([256, 320], 330))?.kbps).toBe(320);
  });

  it("re-encodes nothing below 64 kbps on average", () => {
    expect(reencoding(scan([48, 80], 64))?.kbps).toBe(64);
    expect(reencoding(scan([48, 80], 63.992))).toBeNull();
  });
});

it("never re-encodes a source below the floor up past it, as the treble it lacks stays lost", () => {
  const source = join(dir, "low.mp3");
  const filter = "anoisesrc=d=20:c=pink:r=44100:a=0.5,volume='if(lt(mod(t,2.1),1.4),1,0.02)':eval=frame";
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", filter, "-c:a", "libmp3lame", "-b:a", "48k", "-ar", "44100", source]);
  const scan = scanMp3(readFileSync(source));
  expect(fileProblems(scan)).toEqual(["48 kbps, under 64"]);
  expect(reencoding(scan)).toBeNull();
});
