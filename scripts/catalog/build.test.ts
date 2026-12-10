import { readFileSync } from "node:fs";
import { parseCatalog } from "@bisawt/catalog";
import { expect, it } from "vitest";
import { CATALOG_FILE, catalogJson, pauseCheckProblems, repeatNotes } from "./build.ts";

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

it("notes a file that repeats itself as the stretches a listener hears again, one line each", () => {
  // One ayah, as Abdulwadood Haneef's 3:131; ayat 1 to 3 heard again, then 1 and 2, and ayah 5 on its own.
  const pass = (ayah: number, at: number, end: number, of: number, ncc = 0.99) => ({ ayah, at, end, of, ncc });
  expect(repeatNotes(3, [pass(131, 3_600_000, 3_605_000, 3_590_000)])).toEqual([
    "3 Ali 'Imran: ayah 131, 5.0 s from 1:00:00.0, is the very audio of the pass from 59:50.0 (correlation 0.99)",
  ]);
  expect(
    repeatNotes(14, [
      pass(2, 70_000, 80_000, 10_000, 1),
      pass(1, 60_000, 70_000, 0, 0.95),
      pass(3, 80_000, 90_000, 20_000),
      pass(1, 120_000, 130_000, 0),
      pass(2, 130_000, 140_000, 10_000),
      pass(5, 150_000, 155_000, 40_000),
    ]),
  ).toEqual([
    "14 Ibrahim: ayat 1 to 3, 30.0 s from 1:00.0, are the very audio of the passes from 0:00.0 (correlation 0.95 to 1.00)",
    "14 Ibrahim: ayat 1 and 2, 20.0 s from 2:00.0, are the very audio of the passes from 0:00.0 (correlation 0.99)",
    "14 Ibrahim: ayah 5, 5.0 s from 2:30.0, is the very audio of the pass from 0:40.0 (correlation 0.99)",
  ]);
});
