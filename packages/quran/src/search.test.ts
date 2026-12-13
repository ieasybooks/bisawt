import { ReciterInfo, SURAHS } from "@bisawt/catalog";
import catalog from "@bisawt/catalog/catalog.json";
import { expect, test } from "vitest";
import reciterSpellings from "./reciter-spellings.json";
import { search, type Match } from "./search.ts";
import cases from "./search.json";
import surahSpellings from "./surah-spellings.json";

// How a case runs, and the checks every runner makes from the data besides, are in search.json's "about".
const RECITERS = ReciterInfo.array().parse(catalog.reciters);
const top = (query: string) => search(query, RECITERS)[0];
const surah = (n: number): Match => ({ kind: "surah", surah: n });

type Check = { queries: string[] } & ({ first: Match } | { starts: Match[] } | { all: Match[] });

/** What a check expects for each of its queries, and what the search gives, each beside its query. */
function run(check: Check) {
  const [expected, found] =
    "first" in check
      ? [check.first, top]
      : "starts" in check
        ? [check.starts, (q: string) => search(q, RECITERS).slice(0, check.starts.length)]
        : [check.all, (q: string) => search(q, RECITERS)];
  expect(check.queries.map((q) => [q, found(q)])).toEqual(check.queries.map((q) => [q, expected]));
}

for (const c of cases.cases) test(c.name, () => (c.checks as Check[]).forEach(run));

/** Each query, and the match it should put first. */
const finds = (cases: [string, Match][]) => expect(cases.map(([query]) => [query, top(query)])).toEqual(cases);

test("every surah is found first by its own Arabic and English names", () => {
  finds(SURAHS.flatMap((s, i) => [s.ar, s.en].map((name) => [name, surah(i + 1)] as [string, Match])));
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
