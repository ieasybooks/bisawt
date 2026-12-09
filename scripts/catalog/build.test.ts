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

it("turns away timings it can't check, timings off a pause, and a surah shifted throughout", () => {
  expect(pauseCheckProblems({ total: 1000, inPause: 42, off: 26 }, [])).toEqual(["pause check: 4.2% of starts in a pause, under 90.0%"]);
  expect(pauseCheckProblems({ total: 1000, inPause: 920, off: 37 }, [])).toEqual(["pause check: 3.7% of starts off a pause, over 3.0%"]);
  expect(pauseCheckProblems({ total: 1000, inPause: 966, off: 22 }, [{ surah: 94, shift: 2600 }])).toEqual([
    "pause check: 94 Ash-Sharh fits better with every start 2.6 s later",
  ]);
});
