import { readFileSync } from "node:fs";
import { parseCatalog } from "@bisawt/catalog";
import { expect, it } from "vitest";
import { CATALOG_FILE, catalogJson, pauseCheckProblems } from "./build.ts";

it("the bundled catalog passes the app's checks and is written back byte for byte", () => {
  const text = readFileSync(CATALOG_FILE, "utf8");
  const { reciters } = parseCatalog(JSON.parse(text));
  expect(reciters.map((r) => r.id)).toEqual((JSON.parse(text) as { reciters: { id: string }[] }).reciters.map((r) => r.id));
  expect(catalogJson(reciters)).toBe(text);
});

it("passes timings mostly in a pause, with few off one and no surah shifted throughout", () => {
  expect(pauseCheckProblems({ total: 1000, inPause: 930, off: 25 }, [{ surah: 112, shift: -700 }])).toEqual([]);
});

it("passes a shifted surah where an opinion that times it agrees with nearly all its starts as they are", () => {
  // Raad Al-Kurdi's Az-Zalzalah fits 3 s later, but our own alignment agrees with all nine of its starts.
  expect(pauseCheckProblems({ total: 6236, inPause: 5936, off: 177 }, [{ surah: 99, shift: 3000, agreed: 8, of: 8 }])).toEqual([]);
  expect(pauseCheckProblems({ total: 6236, inPause: 5936, off: 177 }, [{ surah: 99, shift: 3000, agreed: 7, of: 8 }])).toEqual([
    "pause check: 99 Az-Zalzalah fits better with every start 3.0 s later",
  ]);
});

it("turns away timings it can't check, timings off a pause, and a surah shifted throughout", () => {
  expect(pauseCheckProblems({ total: 1000, inPause: 42, off: 26 }, [])).toEqual(["pause check: 4.2% of starts in a pause, under 90.0%"]);
  expect(pauseCheckProblems({ total: 1000, inPause: 920, off: 37 }, [])).toEqual(["pause check: 3.7% of starts off a pause, over 3.0%"]);
  expect(pauseCheckProblems({ total: 1000, inPause: 966, off: 22 }, [{ surah: 94, shift: 2600 }])).toEqual([
    "pause check: 94 Ash-Sharh fits better with every start 2.6 s later",
  ]);
});
