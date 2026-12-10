import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it, vi } from "vitest";
import { fileProblems, scanMp3 } from "./mp3.ts";
import { reencoded, reencoding } from "./reencode.ts";
import { compare } from "./sameRecording.ts";
import { served } from "./serve.ts";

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

  const first = await reencoded(source, "a".repeat(64), reencoding(scan), join(dir, "one"));
  const again = await reencoded(source, "a".repeat(64), reencoding(scan), join(dir, "two"));
  const bytes = readFileSync(first);
  expect(bytes.equals(readFileSync(again))).toBe(true);
  // No ID3 tag and no LAME header, so no player skips the encoder's delay and none differs from another.
  expect(bytes.subarray(0, 3).toString()).not.toBe("ID3");
  const copy = scanMp3(bytes);
  expect(copy).toMatchObject({ tag: null, sampleRate: 48000 });
  expect(fileProblems(copy)).toEqual([]);
  expect([...copy.bitrates.keys()]).toEqual([reencoding(scan).kbps]);

  const match = await compare(source, first);
  expect(match.problems).toEqual([]);
  expect(Math.abs(match.offset)).toBeLessThan(40);
});

it("refuses a source below the floor rather than re-encode it up past it, as the treble it lacks stays lost", async () => {
  const source = join(dir, "low.mp3");
  const filter = "anoisesrc=d=20:c=pink:r=44100:a=0.5,volume='if(lt(mod(t,2.1),1.4),1,0.02)':eval=frame";
  spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", filter, "-c:a", "libmp3lame", "-b:a", "48k", "-ar", "44100", source]);
  const data = readFileSync(source);
  const sha256 = createHash("sha256").update(data).digest("hex");
  const timed = { file: source, data, sha256, entries: [], words: [] };
  const reciter = {
    id: "low",
    name: { ar: "منخفض", en: "Low" },
    style: "murattal" as const,
    recitation: "low/r1",
    reencode: true as const,
  };
  // Listed to re-encode, as an mp3quran file, or given an encoding, as a QUA source with a file problem is.
  for (const encodeAs of [undefined, reencoding(scanMp3(data))]) {
    const got = await served(reciter, 1, timed, encodeAs);
    expect(got).toMatchObject({ path: source, sha256, copy: null });
    expect(fileProblems(scanMp3(got.data))).toEqual(["48 kbps, under 64"]);
  }
});
