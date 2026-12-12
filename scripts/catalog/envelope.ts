import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CACHE } from "./paths.ts";

/** Each level covers this many milliseconds of the recording. */
export const FRAME_MS = 10;
const RATE = 8000;
const HIGHPASS_HZ = 100;
const PER_FRAME = (RATE * FRAME_MS) / 1000;
/** Digital silence is counted as this, not as minus infinity. */
const FLOOR_DB = -100;
/** Each level is averaged with its neighbours over this long, so a single quiet frame inside a word doesn't count. */
const SMOOTH_MS = 50;

/** A recording's loudness every 10 ms, averaged over 50 ms, in dB below full
 *  scale, and what ffmpeg said was wrong while decoding it (a damaged frame,
 *  say). ffmpeg decodes it to one 8 kHz channel, enough for speech, above a
 *  100 Hz cut that keeps hum and rumble out of the pauses. What it decodes is
 *  kept by the file's checksum and those settings, so a rebuild decodes only
 *  new files, and a change to the settings decodes them all again. */
export async function levels(file: string, sha256: string): Promise<{ levels: Float32Array; errors: string }> {
  const folder = join(CACHE, "levels", `${RATE}hz-${HIGHPASS_HZ}hz-${FRAME_MS}ms-${-FLOOR_DB}db`);
  const kept = join(folder, `${sha256}.f32`);
  if (existsSync(kept)) {
    const b = readFileSync(kept);
    return { levels: smooth(new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4)), errors: "" };
  }
  const decoded = await decode(file);
  if (!decoded.errors) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(kept, decoded.levels);
  }
  return { levels: smooth(decoded.levels), errors: decoded.errors };
}

function smooth(levels: Float32Array): Float32Array {
  const power = levels.map((db) => 10 ** (db / 10));
  const out = new Float32Array(levels.length);
  const half = Math.round(SMOOTH_MS / FRAME_MS) >> 1;
  for (let i = 0; i < levels.length; i++) {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(levels.length - 1, i + half); j++, n++) sum += power[j]!;
    out[i] = 10 * Math.log10(sum / n);
  }
  return out;
}

function decode(file: string): Promise<{ levels: Float32Array; errors: string }> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(
      "ffmpeg",
      ["-v", "error", "-i", file, "-map", "0:a:0", "-af", `highpass=f=${HIGHPASS_HZ}`, "-ac", "1", "-ar", String(RATE), "-f", "s16le", "-"],
      {
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const levels: number[] = [];
    let sum = 0;
    let count = 0;
    let carry: number | null = null;
    let errors = "";
    const take = (sample: number) => {
      const x = sample / 32768;
      sum += x * x;
      if (++count === PER_FRAME) {
        levels.push(Math.max(FLOOR_DB, 10 * Math.log10(sum / PER_FRAME + 1e-12)));
        sum = 0;
        count = 0;
      }
    };
    ffmpeg.stdout.on("data", (chunk: Buffer) => {
      let i = 0;
      if (carry !== null) {
        take((((chunk[0]! << 8) | carry) << 16) >> 16);
        carry = null;
        i = 1;
      }
      for (; i + 1 < chunk.length; i += 2) take(chunk.readInt16LE(i));
      if (i < chunk.length) carry = chunk[i]!;
    });
    ffmpeg.stderr.on("data", (chunk: Buffer) => (errors += chunk));
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) =>
      resolve({ levels: Float32Array.from(levels), errors: audioErrors(errors) || (code ? `exited with code ${code}` : "") }),
    );
  });
}

/** ffmpeg's complaints about the audio. A file's cover picture is decoded while
 *  ffmpeg looks the file over, whatever is mapped, so a broken picture (a GIF
 *  labelled PNG, in Al-Tablawi's files) is reported though the audio is whole. */
export function audioErrors(stderr: string): string {
  return stderr
    .split("\n")
    .filter((line) => line.trim() && !/^\[(png|mjpeg|gif|bmp|webp|tiff) @ /.test(line))
    .join("\n")
    .trim();
}
