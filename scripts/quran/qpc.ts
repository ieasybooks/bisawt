// The check of DigitalKhatt's text against the King Fahd Complex's Uthmani
// Hafs text (QPC Hafs, version 18 of their data files): every ayah must have
// the same letters. See docs/quran.md.
import { z } from "zod";
import { pinnedText, type Pinned } from "./pinned.ts";

export const QPC: Pinned = {
  url: "https://raw.githubusercontent.com/thetruetruth/quran-data-kfgqpc/e35e7b590ba68ff451f32aba92a8f078fd11966f/hafs/data/hafsData_v18.json",
  sha256: "5d8bb91726e482839d0057633cb1973031e4d706fa9604eea5e08892f20ba140",
};

const QpcAyah = z.object({ sora: z.number().int(), aya_no: z.number().int(), aya_text: z.string() });
export type QpcAyah = z.infer<typeof QpcAyah>;

export const qpcHafs = async (): Promise<QpcAyah[]> => z.array(QpcAyah).parse(JSON.parse(await pinnedText(QPC)));

/** An ayah's letters as both texts agree on them: without marks, spaces, the
 *  ayah number and other signs, tatweel, or hamza. The texts write a hamza
 *  differently: into its seat (أ) or as a mark after it (ا with ٔ), and in
 *  2:72 as a mark (فَٱدَّٰرَٰٔتُمْ) or a letter (فَٱدَّٰرَٰءۡتُمۡ). Decomposing
 *  leaves each seat as its bare letter. */
export function letters(text: string): string {
  return text.normalize("NFD").replace(/[^\p{L}]|[\u{621}\u{640}]/gu, "");
}

/** The ayat, as "surah:ayah", whose letters differ from QPC's or that only one text has. */
export function mismatches(surahs: readonly { ayat: readonly string[] }[], qpc: readonly QpcAyah[]): string[] {
  const ours = new Map(surahs.flatMap((s, i) => s.ayat.map((ayah, j): [string, string] => [`${i + 1}:${j + 1}`, letters(ayah)])));
  const theirs = new Map(qpc.map((a) => [`${a.sora}:${a.aya_no}`, letters(a.aya_text)]));
  return [...new Set([...ours.keys(), ...theirs.keys()])].filter((key) => ours.get(key) !== theirs.get(key));
}
