// A reciter whose timings come from QUA (qua.ts) rather than mp3quran: a
// recording QUA timed that mp3quran lacks, such as Raad Al-Kurdi's 2026
// studio set, one YouTube video per surah. Each surah's audio is fetched from
// the address in QUA's catalog as QUA's download_audio.py does: a direct file
// as it is, a YouTube video's best audio by yt-dlp. QUA's times are from where
// the surah starts in that audio, `chapter_offsets_ms` into it. The audio is
// kept under ~/.cache/bisawt/audio/qua/<slug>/. The catalog's file is that
// audio where it is an MP3 that passes the file checks, our re-encode of it at
// its own rate where it is one that doesn't, and our MP3 of it at the rate QUA
// aligned (192 kbps, 44.1 kHz) where it is other audio, such as a video's.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { download, retry } from "./download.ts";
import { fileProblems, scanMp3 } from "./mp3.ts";
import { CACHE, surahNumber } from "./paths.ts";
import { QUA_RELEASE, quaCatalog, quaEntries, quaTimings } from "./qua.ts";
import type { Recording } from "./recording.ts";
import { channelsOf, reencoding, type Encoding } from "./reencode.ts";

/** What QUA aligned: its sources re-encoded to 192 kbps CBR at 44.1 kHz, keeping their channels. */
const QUA_ENCODING: Omit<Encoding, "channels"> = { kbps: 192, sampleRate: 44_100 };

/** A QUA recording, each surah's audio and timings, or why it can't be in the catalog. Its report says how many passes
 *  QUA lists beyond each ayah's canonical one: every other row, and those at least 80% as long as the canonical one,
 *  a whole repeat. */
export async function quaRecording(slug: string): Promise<Recording | { refused: string }> {
  const recording = (await quaCatalog()).find((r) => r.slug === slug);
  if (!recording) throw new Error(`QUA ${QUA_RELEASE} has no recording ${slug}`);
  if (recording.riwayah !== "hafs_an_asim") return { refused: `${slug} is ${recording.riwayah}, not Hafs` };
  // The catalog serves a surah's file whole, so a file holding several surahs (one video of many) would play the ones
  // before it and keep its last ayah lit through the ones after.
  const urls = Object.values(recording.audio.chapter_urls);
  if (new Set(urls).size < urls.length) return { refused: `${slug} has several surahs in one file` };
  const { rows, specials } = await quaTimings(slug);
  const length = new Map(rows.filter((r) => r[3]).map(([ref, start, end]) => [ref, end - start]));
  const extra = rows.filter((r) => !r[3]);
  const whole = extra.filter(([ref, start, end]) => end - start >= 0.8 * (length.get(ref) ?? Infinity)).length;
  return {
    about: `QUA ${QUA_RELEASE}'s ${recording.slug} (${recording.quality === "verified" ? "verified" : "with known issues"}), from ${new URL(Object.values(recording.audio.chapter_urls)[0]!).host}, every pass it lists: ${extra.length} beyond each ayah's canonical take, ${whole} of them a whole ayah`,
    aligner: "QUA",
    async timed(surah) {
      const url = recording.audio.chapter_urls[String(surah)];
      if (!url) throw new Error(`QUA ${QUA_RELEASE} ${slug} has no audio for surah ${surah}`);
      const offset = recording.audio.chapter_offsets_ms?.[String(surah)] ?? 0;
      const file = await fetchAudio(url, join(CACHE, "audio", "qua", slug), surahNumber(surah));
      const data = readFileSync(file);
      const { entries, words } = quaEntries(rows, specials, surah, offset);
      return { file, data, sha256: createHash("sha256").update(data).digest("hex"), entries, words };
    },
    // An MP3 that passes is served as it is, one that doesn't is re-encoded at its own rate, and other audio, such as
    // a YouTube video's, as QUA aligned it.
    async inPlace(_, { file, data }) {
      if (!file.endsWith(".mp3")) return { reencode: { ...QUA_ENCODING, channels: channelsOf(file) } };
      const scan = scanMp3(data);
      const encoding = fileProblems(scan).length ? reencoding(scan) : null;
      return encoding && { reencode: encoding };
    },
  };
}

/** Downloads a surah's audio once: a direct file as it is, anything else by yt-dlp. */
async function fetchAudio(url: string, folder: string, name: string): Promise<string> {
  mkdirSync(folder, { recursive: true });
  // Only a finished file: an interrupted download leaves `.part` and yt-dlp's `.ytdl` beside it.
  const have = () => readdirSync(folder).find((f) => new RegExp(`^${name}\\.(mp3|m4a|ogg|opus|flac|wav|webm|mp4)$`).test(f));
  if (have()) return join(folder, have()!);
  if (/\.(mp3|m4a|ogg|opus|flac|wav)$/.test(new URL(url).pathname)) {
    const file = join(folder, `${name}${new URL(url).pathname.slice(new URL(url).pathname.lastIndexOf("."))}`);
    await download(url, file);
    return file;
  }
  // The best audio YouTube has, without its loudness-levelled ("drc") variants.
  // YouTube turns some requests away as a bot's; asked again a little later, it answers.
  const args = [
    "-f",
    "bestaudio[format_id!*=drc]/bestaudio",
    "--no-playlist",
    "--retries",
    "5",
    "-o",
    join(folder, `${name}.%(ext)s`),
    url,
  ];
  return retry(url, async () => {
    const stderr = await new Promise<string>((resolve, reject) => {
      const ytdlp = spawn(process.env.YT_DLP ?? "yt-dlp", args, { stdio: ["ignore", "ignore", "pipe"] });
      let errors = "";
      ytdlp.stderr.on("data", (chunk: Buffer) => (errors += chunk));
      ytdlp.on("error", reject);
      ytdlp.on("close", (code) => resolve(code ? errors || `yt-dlp exited with code ${code}` : ""));
    });
    const file = have();
    if (!file) throw new Error(`yt-dlp: ${stderr.trim().split("\n").pop() ?? "no audio"}`);
    return join(folder, file);
  });
}
