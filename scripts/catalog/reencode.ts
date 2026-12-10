// Our re-encode of a timed file whose only fault is its encoding: a variable
// bitrate, frames without padding, junk between frames. LAME makes a
// constant-bitrate MP3 that players seek in by arithmetic, at the source's
// sample rate and channels, and at its bitrate (the next standard one up from
// a variable bitrate's average). A source below the floor of 64 kbps or
// 22.05 kHz is never re-encoded: the treble it lacks stays lost.
//
// It is written without a LAME header. With one, players that read it (ffmpeg,
// browsers, ExoPlayer) skip the encoder's 1,105 samples of delay and others may
// not, 25 ms apart; without it every player decodes the same samples, and
// sameRecording.ts measures the delay as part of the offset the timings move
// by. Without ID3 tags or encoder names, so the same source, settings and
// encoder give the same bytes; each re-encode is kept under
// ~/.cache/bisawt/reencoded/ by the source's sha256, the settings and the
// ffmpeg build. The muxer's flags (no header, no tags) aren't in the key: a
// change to them needs one.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { averageKbps, constantKbps, floorProblems, type Mp3Scan } from "./mp3.ts";
import { CACHE } from "./paths.ts";

const KBPS = [64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

export type Encoding = { kbps: number; sampleRate: number; channels: 1 | 2 };

/** How to re-encode an MP3: at its own bitrate, or the next standard one up from its average, sample rate and channels;
 *  null below the floor, where a re-encode would only hide what the file lacks (its own checks turn it away). */
export function reencoding(scan: Mp3Scan): Encoding | null {
  if (floorProblems(scan).length) return null;
  const kbps = constantKbps(scan) ?? averageKbps(scan);
  return { kbps: KBPS.find((k) => k >= kbps) ?? 320, sampleRate: scan.sampleRate, channels: scan.channels };
}

/** How many channels a file's audio has, by ffprobe, at most two: for audio other than an MP3, whose own frames say. */
export function channelsOf(file: string): 1 | 2 {
  const out = spawnSync("ffprobe", ["-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels", "-of", "csv=p=0", file]);
  return Number(out.stdout.toString().trim()) === 1 ? 1 : 2;
}

let encoder: string | undefined;
/** The ffmpeg build that made a re-encode, part of what it is kept by. */
const encoderVersion = () => (encoder ??= spawnSync("ffmpeg", ["-version"]).stdout.toString().split("\n")[0]!.trim());

/** The re-encode of `file` (whose sha256 is given), made once and kept in `folder`. */
export async function reencoded(file: string, sha256: string, to: Encoding, folder = join(CACHE, "reencoded")): Promise<string> {
  const settings = ["-c:a", "libmp3lame", "-b:a", `${to.kbps}k`, "-ar", String(to.sampleRate), "-ac", String(to.channels)];
  const key = createHash("sha256")
    .update(JSON.stringify([settings, encoderVersion()]))
    .digest("hex")
    .slice(0, 12);
  const out = join(folder, `${sha256}.${key}.mp3`);
  if (existsSync(out)) return out;
  mkdirSync(folder, { recursive: true });
  const part = `${out}.part`;
  const args = ["-v", "error", "-y", "-i", file, "-map", "0:a:0", "-map_metadata", "-1", ...settings];
  const muxer = ["-fflags", "+bitexact", "-flags:a", "+bitexact", "-id3v2_version", "0", "-write_xing", "0", "-f", "mp3", part];
  const errors = await new Promise<string>((resolve, reject) => {
    const ffmpeg = spawn("ffmpeg", [...args, ...muxer], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    ffmpeg.stderr.on("data", (chunk: Buffer) => (stderr += chunk));
    ffmpeg.on("error", reject);
    ffmpeg.on("close", (code) => resolve(code ? stderr || `ffmpeg exited with code ${code}` : ""));
  });
  if (errors) {
    rmSync(part, { force: true });
    throw new Error(`re-encoding ${file}: ${errors}`);
  }
  renameSync(part, out);
  return out;
}
