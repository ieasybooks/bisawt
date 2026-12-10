// A reciter whose timings come from QUA (qua.ts) rather than mp3quran: a
// recording QUA timed that mp3quran lacks, such as Raad Al-Kurdi's 2026
// studio set, one YouTube video per surah. Each surah's audio is fetched from
// the address in QUA's catalog as QUA's download_audio.py does: a direct file
// as it is, a YouTube video's best audio by yt-dlp. QUA's times are from where
// the surah starts in that audio, `chapter_offsets_ms` into it. The audio is
// kept under ~/.cache/bisawt/audio/qua/<slug>/; the catalog's file is our
// constant-bitrate MP3 of it, at the rate QUA aligned (192 kbps, 44.1 kHz),
// with its sha256 pinned in catalog.json.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hasBasmala } from "@bisawt/catalog";
import { download, retry } from "./download.ts";
import { fileProblems, scanMp3 } from "./mp3.ts";
import { CACHE, surahNumber } from "./paths.ts";
import { QUA_RELEASE, quaCatalog, quaTimings, type QuaRow, type QuaSpecials, type QuaWord } from "./qua.ts";
import type { Recording } from "./recording.ts";
import { channelsOf, reencoding, type Encoding } from "./reencode.ts";
import type { AyahTiming, Timeline } from "./timings.ts";

/** What QUA aligned: its sources re-encoded to 192 kbps CBR at 44.1 kHz, keeping their channels. */
const QUA_ENCODING: Omit<Encoding, "channels"> = { kbps: 192, sampleRate: 44_100 };

/** A QUA recording, each surah's audio and timings. Its report says how many passes QUA lists beyond each ayah's
 *  canonical one: every other row, and those as long as the ayah, a whole repeat. */
export async function quaRecording(slug: string): Promise<Recording> {
  const recording = (await quaCatalog()).find((r) => r.slug === slug);
  if (!recording) throw new Error(`QUA ${QUA_RELEASE} has no recording ${slug}`);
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
      return fileProblems(scan).length ? { reencode: reencoding(scan) } : null;
    },
  };
}

/** A surah's timings from QUA's rows: every pass it lists, repeats, false
 *  starts and partial takes too, as mp3quran lists an ayah recited again, and
 *  the basmala where the surah has one of its own, moved by where the surah
 *  starts in its audio; with the words heard in each. */
export function quaEntries(rows: QuaRow[], specials: QuaSpecials, surah: number, offset: number): Timeline {
  const basmala = hasBasmala(surah) ? specials[String(surah)]?.basmala : undefined;
  const spans: { entry: AyahTiming; words: QuaWord[] }[] = [
    ...(basmala ? [{ entry: [0, basmala.start_ms, basmala.end_ms] as AyahTiming, words: basmala.words ?? [] }] : []),
    ...rows
      .filter(([ref]) => ref.startsWith(`${surah}:`))
      .map(([ref, start, end, , , words]) => ({ entry: [Number(ref.split(":")[1]), start, end] as AyahTiming, words: words ?? [] })),
  ].sort((a, b) => a.entry[1] - b.entry[1]);
  return {
    entries: spans.map(({ entry: [ayah, start, end] }): AyahTiming => [ayah, start + offset, end + offset]),
    words: spans.map(({ words }) => words.map(([, start, end]): [number, number] => [start + offset, end + offset])),
  };
}

/** Downloads a surah's audio once: a direct file as it is, anything else by yt-dlp. */
async function fetchAudio(url: string, folder: string, name: string): Promise<string> {
  mkdirSync(folder, { recursive: true });
  const have = () => readdirSync(folder).find((f) => f.startsWith(`${name}.`) && !f.endsWith(".part"));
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
