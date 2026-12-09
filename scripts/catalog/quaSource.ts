// A reciter whose timings come from QUA (qua.ts) rather than mp3quran: a
// recording QUA timed that mp3quran lacks, such as Raad Al-Kurdi's 2026
// studio set, one YouTube video per surah. Each surah's audio is fetched from
// the address in QUA's catalog as QUA's download_audio.py does: a direct file
// as it is, a YouTube video's best audio by yt-dlp. QUA's times are from where
// the surah starts in that audio, `chapter_offsets_ms` into it. The audio is
// kept under ~/.cache/bisawt/audio/qua/<slug>/; the catalog's file is our
// constant-bitrate MP3 of it, at the rate QUA aligned (192 kbps, 44.1 kHz),
// with its sha256 pinned in catalog/reciters.json.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hasBasmala } from "@bisawt/catalog";
import { download, retry } from "./download.ts";
import type { AyahTiming } from "./mp3quran.ts";
import { CACHE, surahNumber } from "./paths.ts";
import { QUA_RELEASE, quaCatalog, quaTimings, type QuaRecording, type QuaRow, type QuaSpecials, type QuaWord } from "./qua.ts";
import type { Timeline } from "./secondOpinion.ts";
import type { Encoding } from "./reencode.ts";
import type { Timed } from "./serve.ts";

/** What QUA aligned: its sources re-encoded to 192 kbps CBR at 44.1 kHz, keeping their channels. */
export const QUA_ENCODING: Omit<Encoding, "channels"> = { kbps: 192, sampleRate: 44_100 };

/** A QUA recording, each surah's audio and timings, and how many passes it lists beyond each ayah's canonical one:
 *  every other row, and those as long as the ayah, a whole repeat. */
export async function quaRecording(
  slug: string,
): Promise<{ recording: QuaRecording; timed: (surah: number) => Promise<Timed>; extra: { rows: number; whole: number } }> {
  const recording = (await quaCatalog()).find((r) => r.slug === slug);
  if (!recording) throw new Error(`QUA ${QUA_RELEASE} has no recording ${slug}`);
  const { rows, specials } = await quaTimings(slug);
  const length = new Map(rows.filter((r) => r[3]).map(([ref, start, end]) => [ref, end - start]));
  const extra = rows.filter((r) => !r[3]);
  return {
    recording,
    extra: {
      rows: extra.length,
      whole: extra.filter(([ref, start, end]) => end - start >= 0.8 * (length.get(ref) ?? Infinity)).length,
    },
    timed: async (surah) => {
      const url = recording.audio.chapter_urls[String(surah)];
      if (!url) throw new Error(`QUA ${QUA_RELEASE} ${slug} has no audio for surah ${surah}`);
      const offset = recording.audio.chapter_offsets_ms?.[String(surah)] ?? 0;
      const file = await fetchAudio(url, join(CACHE, "audio", "qua", slug), surahNumber(surah));
      const data = readFileSync(file);
      const { entries, words } = quaEntries(rows, specials, surah, offset);
      return { file, data, sha256: createHash("sha256").update(data).digest("hex"), entries, words };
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
