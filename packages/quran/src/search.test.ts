import { ReciterInfo, SURAHS } from "@bisawt/catalog";
import { describe, expect, test } from "vitest";
import list from "../../../catalog/reciters.json";
import reciterSpellings from "./reciter-spellings.json";
import { search, type Match } from "./search.ts";
import surahSpellings from "./surah-spellings.json";

const RECITERS = ReciterInfo.array().parse(list);
const top = (query: string) => search(query, RECITERS)[0];
const surah = (n: number): Match => ({ kind: "surah", surah: n });
const reciter = (id: string): Match => ({ kind: "reciter", reciter: id });
const pair = (n: number, id: string): Match => ({ kind: "pair", surah: n, reciter: id });

/** Each query, and the match it should put first. */
const finds = (cases: [string, Match][]) => expect(cases.map(([query]) => [query, top(query)])).toEqual(cases);

test("Yaseen, Ya-Sin, ياسين and يس all find surah 36", () => {
  finds(["Yaseen", "Ya-Sin", "ياسين", "يس", "Yasin", "ya seen", "سورة يس", "Surah Yaseen"].map((q) => [q, surah(36)]));
});

test("a surah's number finds it, in Latin or Arabic-Indic digits", () => {
  finds([
    ["36", surah(36)],
    ["٣٦", surah(36)],
    ["۳۶", surah(36)],
    ["114", surah(114)],
    ["١", surah(1)],
  ]);
  expect([search("0", RECITERS), search("115", RECITERS)]).toEqual([[], []]);
});

test("an empty query, or one that names nothing, finds nothing", () => {
  expect(["", "  ", "سورة", "Surah", "xq"].map((q) => search(q, RECITERS))).toEqual([[], [], [], [], []]);
});

test("Arabic matches without its marks, and whatever its hamza, alef, ta marbuta and alef maqsura", () => {
  finds([
    ["الفاتحه", surah(1)],
    ["فاتحة", surah(1)],
    ["الفَاتِحَةِ", surah(1)],
    ["سبأ", surah(34)],
    ["سبا", surah(34)],
    ["المومنون", surah(23)],
    ["الضحي", surah(93)],
    ["الاسراء", surah(17)],
    ["إبراهيم", surah(14)],
    ["الإنشقاق", surah(84)],
    ["الانشقاق", surah(84)],
    ["آل عمران", surah(3)],
    ["ال عمران", surah(3)],
  ]);
});

test("Latin matches whatever its case, hyphens, apostrophes, article, doubled letters and vowels", () => {
  finds([
    ["Kahf", surah(18)],
    ["Al Kahf", surah(18)],
    ["al-kahf", surah(18)],
    ["Alkahf", surah(18)],
    ["El Kahf", surah(18)],
    ["Baqara", surah(2)],
    ["Baqarah", surah(2)],
    ["Fatiha", surah(1)],
    ["Fatihah", surah(1)],
    ["Al-Faatiha", surah(1)],
    ["Hood", surah(11)],
    ["Nooh", surah(71)],
    ["Younus", surah(10)],
    ["Quraish", surah(106)],
    ["Kauthar", surah(108)],
    ["An Nas", surah(114)],
    ["Annas", surah(114)],
    ["Ash-Shams", surah(91)],
    ["Al Shams", surah(91)],
    ["Al-Muminoon", surah(23)],
    ["al-ma'idah", surah(5)],
    ["AL MAIDA", surah(5)],
    ["Ali Imran", surah(3)],
    ["Aal-e-Imran", surah(3)],
    ["Muddathir", surah(74)],
  ]);
});

test("a surah's other names find it", () => {
  finds([
    ["براءة", surah(9)],
    ["Bara'ah", surah(9)],
    ["بني إسرائيل", surah(17)],
    ["غافر", surah(40)],
    ["المؤمن", surah(40)],
    ["فصلت", surah(41)],
    ["حم السجدة", surah(41)],
    ["الإنسان", surah(76)],
    ["الدهر", surah(76)],
    ["المسد", surah(111)],
    ["تبت", surah(111)],
    ["اللهب", surah(111)],
    ["Lahab", surah(111)],
    ["تبارك", surah(67)],
    ["عم", surah(78)],
  ]);
});

test("the start of a name finds it while it is typed", () => {
  finds([
    ["kah", surah(18)],
    ["Baqa", surah(2)],
    ["fatih", surah(1)],
    ["الكه", surah(18)],
    ["البقر", surah(2)],
    ["ياس", surah(36)],
    ["mish", reciter("alafasy")],
    ["sudai", reciter("sudais")],
    ["العفا", reciter("alafasy")],
  ]);
});

test("a reciter is found by either name and common spellings", () => {
  finds(
    [
      ...["Mishary", "Mishari", "Meshari", "Alafasy", "Al-Afasy", "Afasi", "العفاسي", "مشاري", "مشاري بن راشد العفاسي"].map(
        (q) => [q, "alafasy"] as const,
      ),
      ...["Sudais", "Sudaes", "Al-Sudais", "السديس", "Abdurrahman As-Sudais"].map((q) => [q, "sudais"] as const),
      ...["Maher", "Muaiqly", "Mu'aiqly", "Maaiqly", "Al-Muaiqli", "المعيقلي", "ماهر"].map((q) => [q, "muaiqly"] as const),
      ...["Minshawi", "Menshawy", "El-Minshawy", "المنشاوي"].map((q) => [q, "minshawi"] as const),
      ...["Shuraim", "Shuraym", "Shureim", "الشريم"].map((q) => [q, "shuraim"] as const),
      ...["Hudhaifi", "Huthaify", "Huzaifi", "الحذيفي"].map((q) => [q, "hudhaifi"] as const),
      ...["Basfar", "Basfer", "بصفر"].map((q) => [q, "basfar"] as const),
      ...["Luhaidan", "Lohaidan", "Al-Luhaydan", "Mohammed Al-Lohaidan", "اللحيدان"].map((q) => [q, "luhaidan"] as const),
      ...["Salimi", "Mansour Al-Salemi", "Mansoor Al-Salimi", "السالمي"].map((q) => [q, "salimi"] as const),
      ...["Nuaina", "Nauina", "Naina", "Ahmed Naina", "نعينع"].map((q) => [q, "naina"] as const),
      ...["Mustafa Ismail", "Mostafa Ismail", "Moustafa Esmail", "مصطفى اسماعيل"].map((q) => [q, "mustafa-ismail"] as const),
      ...["Banna", "Al-Bana", "Mahmoud Al-Banna", "محمود البنا"].map((q) => [q, "banna"] as const),
      ...["Thubaiti", "Al-Thubaity", "Abdelbari Al-Toubayti", "عبد الباري الثبيتي"].map((q) => [q, "thubaiti"] as const),
      ...["Tunaiji", "Khalifa Altunaiji", "Tonaiji", "الطنيجي"].map((q) => [q, "tunaiji"] as const),
      ...["Hashim", "Salah Al-Hashem", "الهاشم"].map((q) => [q, "hashim"] as const),
      ...["Sufi", "Soufi", "Abdul Rashid Ali Sufi", "عبد الرشيد علي صوفي"].map((q) => [q, "sufi"] as const),
      ...["Dukhain", "Haytham Al-Dukhain", "Dokhain", "الدخين"].map((q) => [q, "dukhain"] as const),
      ...["Abkar", "Abkr", "Idris Abkar", "Edrees Abkar", "Idrees Abker", "أبكر", "ادريس ابكر"].map((q) => [q, "abkar"] as const),
      ...["Bukhatir", "Bu Khatir", "Salah Bu Khater", "Boukhatir", "بوخاطر", "صلاح بوخاطر"].map((q) => [q, "bukhatir"] as const),
      ...["Jalil", "Jaleel", "Khaled Al-Jalil", "Khalid Al-Jileel", "الجليل", "خالد جليل"].map((q) => [q, "jalil"] as const),
      ...["Qatami", "Katami", "Nasser Al-Qatamy", "Naser Al Qatami", "القطامي"].map((q) => [q, "qatami"] as const),
      ...["Yasser Al-Dosari", "Yasser Al-Dossary", "Yasser Al-Dawsari", "Dossari", "الدوسري", "ياسر الدوسري"].map(
        (q) => [q, "yasser-dosari"] as const,
      ),
      ...["Raad Al-Kurdi", "Raad Alkurdi", "Ra'ad Al-Kurdi", "Kurdi", "الكردي", "رعد محمد الكردي"].map((q) => [q, "raad-kurdi"] as const),
      ...["Khayyat", "Abdullah Khayat", "خياط", "عبد الله خياط"].map((q) => [q, "khayyat"] as const),
      ...["Islam Sobhi", "Islam Sobhy", "Eslam Sobhi", "إسلام صبحي", "اسلام صبحي"].map((q) => [q, "islam-sobhi"] as const),
      ...["Baleela", "Bandar Balilah", "Bander Baleelah", "بليلة", "بندر بليله"].map((q) => [q, "baleela"] as const),
      ...["Nabil Al-Rifai", "Nabil Al Rifay", "Nabil Refai", "نبيل الرفاعي"].map((q) => [q, "nabil-rifai"] as const),
      ...["Haneef", "Hanif", "Abdul Wadood Haneef", "Abdul Wadud Hanif", "حنيف", "عبدالودود حنيف"].map((q) => [q, "haneef"] as const),
      ...["Ibrahim Al-Dosari", "Ibraheem Al-Dossary", "Ibrahim Aldosari", "Ibrahim Al-Dawsari", "إبراهيم الدوسري", "ابراهيم الدوسري"].map(
        (q) => [q, "ibrahim-dosari"] as const,
      ),
      ...["Hassan Saleh", "Hasan Saleh", "Hassan Salih", "Hassan Mohammed Saleh", "حسن صالح", "حسن محمد صالح"].map(
        (q) => [q, "hassan-saleh"] as const,
      ),
      ...["Daghistani", "Daghestani", "Dagestani", "Zaki Dagistani", "داغستاني", "زكي داغستاني"].map((q) => [q, "daghistani"] as const),
    ].map(([q, id]) => [q, reciter(id)]),
  );
});

describe("a surah and a reciter together", () => {
  test("put the pair first, in either order and either language, then each on its own", () => {
    for (const query of [
      "kahf alafasy",
      "alafasy kahf",
      "Al-Kahf Mishary Alafasy",
      "Kahf by Alafasy",
      "العفاسي الكهف",
      "سورة الكهف بصوت العفاسي",
    ])
      expect(search(query, RECITERS).slice(0, 3)).toEqual([pair(18, "alafasy"), surah(18), reciter("alafasy")]);
    expect(search("الكهف السديس", RECITERS).slice(0, 3)).toEqual([pair(18, "sudais"), surah(18), reciter("sudais")]);
    finds([
      ["36 alafasy", pair(36, "alafasy")],
      ["يس السديس", pair(36, "sudais")],
      ["maher ٢", pair(2, "muaiqly")],
    ]);
  });

  test("the pair is first while the second name is still being typed", () => {
    finds([
      ["kahf alaf", pair(18, "alafasy")],
      ["alafasy kah", pair(18, "alafasy")],
      ["الكهف العف", pair(18, "alafasy")],
    ]);
  });

  test("a query that is one name isn't taken for a pair", () => {
    finds([
      ["Ali Imran", surah(3)],
      ["Ya Sin", surah(36)],
      ["Abdul Basit", reciter("abdulbasit")],
      ["Ali Jaber", reciter("ali-jaber")],
    ]);
  });
});

test("a style keeps only that style's reciters", () => {
  expect(search("Husary", RECITERS)).toEqual([reciter("husary"), reciter("husary-mujawwad")]);
  expect(search("Husri", RECITERS)).toEqual([reciter("husary"), reciter("husary-mujawwad")]);
  expect(search("الحصري مجود", RECITERS)).toEqual([reciter("husary-mujawwad")]);
  finds([
    ["Abdul Basit murattal", reciter("abdulbasit")],
    ["Abdul Basit mujawwad", reciter("abdulbasit-mujawwad")],
    ["kahf husary mujawwad", pair(18, "husary-mujawwad")],
  ]);
  expect(search("mujawwad", RECITERS)).toEqual(RECITERS.filter((r) => r.style === "mujawwad").map((r) => reciter(r.id)));
});

test("every surah is found first by its own Arabic and English names", () => {
  const names = SURAHS.flatMap((s, i) => [s.ar, s.en].map((name) => [name, surah(i + 1)] as [string, Match]));
  finds(names);
});

test("every spelling in the data finds its surah, or a reciter of that name, first", () => {
  finds(Object.entries(surahSpellings).flatMap(([n, names]) => names.map((name) => [name, surah(Number(n))] as [string, Match])));
  const spellings = Object.entries(reciterSpellings.reciters).flatMap(([id, names]) => names.map((name) => [name, id] as const));
  const nameOf = (id: string) => RECITERS.find((r) => r.id === id)?.name.en;
  const found = spellings.map(([name]) => {
    const match = top(name);
    return match?.kind === "reciter" ? nameOf(match.reciter) : match;
  });
  expect(found).toEqual(spellings.map(([, id]) => nameOf(id)));
});

test("the spellings are for surahs and reciters that exist", () => {
  expect(Object.keys(surahSpellings).filter((n) => !(Number(n) >= 1 && Number(n) <= SURAHS.length))).toEqual([]);
  expect(Object.keys(reciterSpellings.reciters).filter((id) => !RECITERS.some((r) => r.id === id))).toEqual([]);
});
