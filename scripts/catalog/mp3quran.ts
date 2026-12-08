// mp3quran.net's public API: the recordings it has ayah timings for, their
// moshaf names, and each surah's timings. Every answer is kept under
// ~/.cache/bisawt/mp3quran, so a rerun asks again only for what it lacks;
// delete that folder to fetch everything afresh.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { CACHE } from "./paths.ts";

const API = "https://www.mp3quran.net/api/v3";
const HAFS = "حفص عن عاصم";

/** A recording with timings (`/ayat_timing/reads`). */
export type TimedRead = { id: number; name: string; rewaya: string; folder_url: string; soar_count: number };

/** One entry of a surah's timings. Ayah 0, when present, covers what comes before ayah 1. */
export type TimingEntry = { ayah: number; start_time: number; end_time: number };

export type Style = "murattal" | "mujawwad" | "teaching" | "other";

/** What the reciters listing says about the moshaf a recording belongs to. */
export type Moshaf = { reciter: { ar: string; en: string }; label: { ar: string; en: string }; style: Style };

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

async function cached<T>(name: string, url: string): Promise<T> {
  const file = join(CACHE, "mp3quran", name);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8")) as T;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      // Some answers carry PHP warnings, as HTML, ahead of their JSON.
      const body = await response.text();
      const text = body.slice(body.search(/[[{]/));
      const value = JSON.parse(text) as T;
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
      return value;
    } catch (error) {
      if (attempt === 3) throw new Error(`${url}: ${(error as Error).message}`);
      await wait(2000 * attempt);
    }
  }
}

export const timedReads = () => cached<TimedRead[]>("reads.json", `${API}/ayat_timing/reads`);

export const isHafs = (read: TimedRead) => read.rewaya.trim() === HAFS;

export function styleOf(label: string): Style {
  if (label.includes("مرتل")) return "murattal";
  if (label.includes("المجود")) return "mujawwad";
  if (label.includes("المعلم")) return "teaching";
  return "other";
}

type Listing = { reciters: { name: string; moshaf: { name: string; server: string }[] }[] };

/** The moshaf behind each recording, keyed by its folder URL. */
export async function moshafs(): Promise<Map<string, Moshaf>> {
  const [ar, en] = await Promise.all([
    cached<Listing>("reciters-ar.json", `${API}/reciters?language=ar`),
    cached<Listing>("reciters-en.json", `${API}/reciters?language=en`),
  ]);
  const english = new Map<string, { reciter: string; label: string }>();
  for (const r of en.reciters) for (const m of r.moshaf) english.set(m.server, { reciter: r.name.trim(), label: m.name.trim() });
  const byFolder = new Map<string, Moshaf>();
  for (const r of ar.reciters)
    for (const m of r.moshaf) {
      const e = english.get(m.server);
      byFolder.set(m.server, {
        reciter: { ar: r.name.trim(), en: e?.reciter ?? "" },
        label: { ar: m.name.trim(), en: e?.label ?? "" },
        style: styleOf(m.name),
      });
    }
  return byFolder;
}

export async function surahTimings(read: number, surah: number): Promise<TimingEntry[]> {
  const raw = await cached<TimingEntry[]>(`timing/${read}/${surah}.json`, `${API}/ayat_timing?surah=${surah}&read=${read}`);
  return raw.map(({ ayah, start_time, end_time }) => ({ ayah, start_time, end_time }));
}

export const audioUrl = (read: TimedRead, surah: number) => `${read.folder_url}${String(surah).padStart(3, "0")}.mp3`;
