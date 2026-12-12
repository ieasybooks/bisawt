// The search: surahs and reciters, found by number or by name in any common
// spelling, Arabic or English, while the name is still being typed. A query
// naming a surah and a reciter, in either order, puts that pair first.
//
// Names are folded so that their spellings meet (fold, latin, words), and the
// spellings no folding reaches are data: surah-spellings.json, by surah, and
// reciter-spellings.json, by reciter id. See docs/quran.md.
import { SURAHS, type ReciterInfo } from "@bisawt/catalog";
import reciterSpellings from "./reciter-spellings.json";
import surahSpellings from "./surah-spellings.json";

export type Match =
  { kind: "pair"; surah: number; reciter: string } | { kind: "surah"; surah: number } | { kind: "reciter"; reciter: string };

/** How well a query fits a name, best first: all of it, some of its words, the
 *  start of it, or the start of a later word in it. */
const ALL = 4;
const WORDS = 3;
const START = 2;
const LATER = 1;

/** Words a query may carry around a name: «سورة الكهف», "Kahf by Alafasy", «بصوت العفاسي». */
const NOISE = new Set([
  "surah",
  "sura",
  "surat",
  "soorah",
  "soora",
  "by",
  "sheikh",
  "shaikh",
  "shaykh",
  "qari",
  "سوره",
  "بصوت",
  "الشيخ",
  "شيخ",
  "القاري",
  "قاري",
]);
const ARTICLES = new Set(["al", "el", "an", "ar", "as", "ash", "at", "ath", "ad", "adh", "az", "ال"]);
/** An article written onto its word: Alafasy, Elkahf, الكهف. */
const GLUED = /^(?:(al|el)([a-z]{3,})|(ال)(\p{L}{2,}))$/u;

/** A folded word. `typed` is the same but for the query's last word, which may
 *  be half typed: it keeps a final h that `text` drops (Kah, on the way to Kahf). */
type Word = { text: string; typed: string; article: boolean };
/** The keys a name is found by, each with how well an exact and a prefix match count. */
type Keys = Map<string, { exact: number; prefix: number }>;
type Scored<T> = T & { quality: number };
/** `words`: how many of the query's words the match was found by, where it was found by a part of the query. */
type Ranked = Scored<{ match: Match; words?: number }>;

/** Lower case, without marks, apostrophes, tatweel or hamza, with each letter's
 *  other forms as one (ا for أ إ آ ٱ, ي for ى, ه for ة) and Latin digits. */
function fold(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}|[\u{640}\u{6E5}\u{6E6}\u{621}'`\u{2019}\u{2018}\u{B4}\u{2BF}\u{2BE}\u{2BC}\u{2BB}]/gu, "")
    .replace(/\u{671}/gu, "ا")
    .replace(/[\u{649}\u{6CC}]/gu, "ي")
    .replace(/\u{6A9}/gu, "ك")
    .replace(/[\u{629}\u{6D5}]/gu, "ه")
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0));
}

/** Latin vowels as people swap them in Arabic names (Yaseen, Yasin; Hood, Hud;
 *  Quraysh, Quraish; Kawthar, Kauthar), q as k, and a final h after a vowel
 *  dropped (Baqarah, Baqara). Doubled letters are squeezed after joining. */
const vowels = (word: string) => word.replace(/q/g, "k").replace(/e/g, "i").replace(/o/g, "u").replace(/y/g, "i").replace(/w/g, "u");
const latin = (word: string) => vowels(word).replace(/([aiu])h$/, "$1");

/** A text's words, folded, without the noise, each article a word of its own.
 *  `typing`: the text is a query, whose last word may be half typed. */
function words(text: string, typing = false): Word[] {
  const found = fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !NOISE.has(word));
  return found.flatMap((word, i) => {
    if (ARTICLES.has(word)) return [{ text: word, typed: word, article: true }];
    const glued = GLUED.exec(word);
    const rest = glued ? (glued[2] ?? glued[4]!) : word;
    const isLatin = /[a-z]/.test(rest);
    const text = isLatin ? latin(rest) : rest;
    const plain = { text, typed: isLatin && typing && i === found.length - 1 ? vowels(rest) : text, article: false };
    if (!glued) return [plain];
    const article = glued[1] ?? glued[3]!;
    return [{ text: article, typed: article, article: true }, plain];
  });
}

/** Words three ways: their articles as written, each Latin one as "al", and none. */
const forms = (name: Word[]): Word[][] => [
  name,
  name.map((w) => (w.article && /[a-z]/.test(w.text) ? { ...w, text: "al", typed: "al" } : w)),
  name.filter((w) => !w.article),
];

const squeeze = (key: string) => key.replace(/(sh|th|dh|kh|gh)\1/g, "$1").replace(/(.)\1+/gu, "$1");
const join = (name: readonly Word[], as: "text" | "typed" = "text") => squeeze(name.map((w) => w[as]).join(""));

/** Every run of a name's words that doesn't end on an article, in each form. */
function keysOf(names: readonly string[]): Keys {
  const keys: Keys = new Map();
  for (const name of names)
    for (const form of forms(words(name)))
      for (let i = 0; i < form.length; i++)
        for (let j = i; j < form.length; j++) {
          if (form[j]!.article) continue;
          const key = join(form.slice(i, j + 1));
          const old = keys.get(key);
          const exact = i === 0 && j === form.length - 1 ? ALL : WORDS;
          const prefix = i === 0 ? START : LATER;
          keys.set(key, { exact: Math.max(old?.exact ?? 0, exact), prefix: Math.max(old?.prefix ?? 0, prefix) });
        }
  return keys;
}

/** How well the query's keys, whole or as typed so far, fit a name's. */
function quality(whole: readonly string[], typed: readonly string[], keys: Keys): number {
  let best = 0;
  for (const [key, { exact, prefix }] of keys) {
    if (whole.includes(key)) best = Math.max(best, exact);
    else if (typed.some((q) => key.startsWith(q))) best = Math.max(best, prefix);
  }
  return best;
}

const SURAH_SPELLINGS = surahSpellings as Record<string, string[]>;
let surahKeys: Keys[] | undefined;

const RECITER_SPELLINGS = reciterSpellings.reciters as Record<string, string[]>;
const reciterKeys = new WeakMap<readonly ReciterInfo[], Keys[]>();
const reciterNames = (r: ReciterInfo) => [r.name.ar, r.name.en, ...(RECITER_SPELLINGS[r.id] ?? [])];

type Style = ReciterInfo["style"];
const STYLE_WORDS = new Map(
  Object.entries(reciterSpellings.styles).flatMap(([style, spellings]) =>
    spellings.flatMap((s) => words(s)).flatMap((w) => (w.article ? [] : [[squeeze(w.text), style as Style] as const])),
  ),
);

/** The surahs and reciters some of the query's words name. */
function find(query: Word[], reciters: readonly ReciterInfo[]) {
  const surahs: Scored<{ surah: number }>[] = [];
  const named: Scored<{ reciter: string }>[] = [];
  const text = query.length === 1 ? query[0]!.text : "";
  if (/^\d+$/.test(text)) {
    const surah = Number(text);
    if (surah >= 1 && surah <= SURAHS.length) surahs.push({ surah, quality: ALL });
    return { surahs, reciters: named };
  }
  const queryKeys = (as: "text" | "typed") => [...new Set(forms(query).map((form) => join(form, as)))].filter(Boolean);
  const [whole, typed] = [queryKeys("text"), queryKeys("typed")];
  if (!whole.length) return { surahs, reciters: named };
  surahKeys ??= SURAHS.map((s, i) => keysOf([s.ar, s.en, ...(SURAH_SPELLINGS[i + 1] ?? [])]));
  let byReciter = reciterKeys.get(reciters);
  if (!byReciter) reciterKeys.set(reciters, (byReciter = reciters.map((r) => keysOf(reciterNames(r)))));
  surahKeys.forEach((k, i) => {
    const q = quality(whole, typed, k);
    if (q) surahs.push({ surah: i + 1, quality: q });
  });
  byReciter.forEach((k, i) => {
    const q = quality(whole, typed, k);
    if (q) named.push({ reciter: reciters[i]!.id, quality: q });
  });
  return { surahs, reciters: named };
}

/** Best match first. An empty query gives no matches. */
export function search(query: string, reciters: readonly ReciterInfo[]): Match[] {
  // A style («مجود», murattal) keeps that style's reciters, so «الحصري مجود» is the mujawwad recording.
  const given = words(query, true);
  const styleAt = (i: number) => STYLE_WORDS.get(squeeze(given[i]?.text ?? ""));
  const styles = new Set(given.flatMap((_, i) => styleAt(i) ?? []));
  const all = given.filter((w, i) => !styleAt(i) && !(w.article && styleAt(i + 1)));
  if (!all.length) return reciters.filter((r) => styles.has(r.style)).map((r) => ({ kind: "reciter", reciter: r.id }));
  const listed = new Map(reciters.map((r, i) => [r.id, i]));
  const styled = (match: Match) => match.kind === "surah" || !styles.size || styles.has(reciters[listed.get(match.reciter)!]!.style);
  // Equally good matches: surahs in order, each with its reciters in the list's order, then the reciters.
  const place = (m: Match): [number, number] =>
    m.kind === "reciter" ? [SURAHS.length + 1, listed.get(m.reciter)!] : [m.surah, m.kind === "pair" ? listed.get(m.reciter)! : -1];
  // Of two names that parts of a query fit as well, the one the longer part fits comes first: "Abdul Rashid" of "Abdul
  // Rashid Ali Sufi" names Sufi, where "Abdul" alone is a word of Abdul Basit's name too.
  const longer = (a: Ranked, b: Ranked) => (a.match.kind === b.match.kind ? (b.words ?? 0) - (a.words ?? 0) : 0);
  const best = (a: Ranked, b: Ranked) => {
    const [pa, pb] = [place(a.match), place(b.match)];
    return b.quality - a.quality || longer(a, b) || pa[0] - pb[0] || pa[1] - pb[1];
  };
  const singles = ({ surahs, reciters }: ReturnType<typeof find>, words?: number): Ranked[] => [
    ...surahs.map(({ surah, quality }) => ({ match: { kind: "surah", surah } as const, quality, words })),
    ...reciters.map(({ reciter, quality }) => ({ match: { kind: "reciter", reciter } as const, quality, words })),
  ];

  const pair = (s: Scored<{ surah: number }>, r: Scored<{ reciter: string }>): Ranked => ({
    match: { kind: "pair", surah: s.surah, reciter: r.reciter },
    quality: s.quality + r.quality,
  });

  const whole = singles(find(all, reciters)).sort(best);
  // The query split in two, either way round, keeping each article with its
  // word. One side must name its surah or reciter in whole words; the other may
  // still be being typed.
  const pairs: Ranked[] = [];
  const parts: Ranked[] = [];
  for (let k = 1; k < all.length; k++) {
    if (all[k - 1]!.article || all.slice(k).every((w) => w.article)) continue;
    const first = find(all.slice(0, k), reciters);
    const last = find(all.slice(k), reciters);
    parts.push(...singles(first, k), ...singles(last, all.length - k));
    for (const s of first.surahs) if (s.quality >= WORDS) pairs.push(...last.reciters.map((r) => pair(s, r)));
    for (const r of first.reciters) if (r.quality >= WORDS) pairs.push(...last.surahs.map((s) => pair(s, r)));
  }
  // A query that is a whole name stays first; then the pairs, the rest of what
  // the whole query matches, and what each side matches on its own.
  const ranked = [
    ...whole.filter((m) => m.quality === ALL),
    ...pairs.sort(best),
    ...whole.filter((m) => m.quality < ALL),
    ...parts.sort(best),
  ];
  const seen = new Set<string>();
  return ranked.flatMap(({ match }) => {
    const id = JSON.stringify(match);
    if (seen.has(id) || !styled(match)) return [];
    seen.add(id);
    return [match];
  });
}
