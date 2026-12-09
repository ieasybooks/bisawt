import { describe, expect, test } from "vitest";
import { SKIES, colourAt, contrast, dayAt, inkOn, mix, placeOf, sheetOf, skyAt } from "./sky";

const RIYADH = placeOf("Asia/Riyadh", 180);
const LONDON = placeOf("Europe/London", 0);

/** Riyadh's clock time of an epoch ms, as "HH:MM". */
const riyadh = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(11, 16);
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

describe("dayAt", () => {
  test("puts Riyadh's prayers of 9 December 2026 within two minutes of the Muslim World League's", () => {
    const day = dayAt(Date.UTC(2026, 11, 9), RIYADH);
    // aladhan.com, method 3, at zones.json's 24.6° N 46.7° E.
    const published = { fajr: "05:05", sunrise: "06:26", dhuhr: "11:45", asr: "14:45", maghrib: "17:05", isha: "18:21" };
    for (const [prayer, time] of Object.entries(published)) {
      expect(Math.abs(minutes(riyadh(day[prayer as keyof typeof day])) - minutes(time)), prayer).toBeLessThanOrEqual(2);
    }
  });

  test("gives Fajr and Isha where the sun never sinks to 18° in summer", () => {
    const day = dayAt(Date.UTC(2026, 5, 21), { lat: 60, lon: 10 });
    expect(day.fajr).toBeLessThan(day.sunrise);
    expect(day.isha).toBeGreaterThan(day.maghrib);
  });
});

describe("skyAt", () => {
  const at = (hhmm: string) => Date.UTC(2026, 11, 9) + (minutes(hhmm) - 180) * 60_000;

  test("is night before Fajr and after Isha, the morning sky before noon and the afternoon's after Asr", () => {
    expect(skyAt(at("02:00"), 180, RIYADH)).toEqual(SKIES.isha);
    expect(skyAt(at("23:30"), 180, RIYADH)).toEqual(SKIES.isha);
    expect(skyAt(at("10:00"), 180, RIYADH)).toEqual(SKIES.duha);
    expect(skyAt(at("15:30"), 180, RIYADH)).toEqual(SKIES.asr);
  });

  test("blends between them, with ink that reads on the blend", () => {
    for (let m = 0; m < 24 * 60; m += 5) {
      const sky = skyAt(Date.UTC(2026, 2, 20) + m * 60_000, 0, LONDON);
      expect(Math.min(contrast(sky.ink, sky.t), contrast(sky.ink, sky.m)), `${m} minutes`).toBeGreaterThan(3);
    }
  });

  test("places a zone it doesn't know on its meridian", () => {
    expect(placeOf("Nowhere/Else", -300).lon).toBe(-75);
  });
});

test("every sky has a sheet its ink reads on, in the horizon's colour where it can", () => {
  for (const sky of Object.values(SKIES)) expect(contrast(sky.ink, sheetOf(sky)), sky.h).toBeGreaterThanOrEqual(4.5);
  expect(sheetOf(SKIES.duha)).toBe(SKIES.duha.h);
});

test("a page's colour runs through its sky from the top to the horizon", () => {
  const sky = SKIES.fajr;
  expect([0, 0.5, 0.93, 1].map((y) => colourAt(sky, y))).toEqual([sky.t, sky.m, sky.l, sky.h]);
  expect(colourAt(sky, 0.25)).toBe(mix(sky.t, sky.m, 0.5));
});

test("the ring and its line find an ink that reads on the sky behind them at every minute of the day", () => {
  // Where they sit on real screens: the line's middle 46 to 70 px above the page's foot, on pages 568 to
  // 1366 px tall; the ring's stroke from 88 to 18 px above the line's middle.
  const places = [placeOf("Asia/Riyadh", 180), LONDON, placeOf("Europe/Oslo", 60), placeOf("Asia/Jakarta", 420)];
  for (const place of places)
    for (const month of [0, 2, 5]) {
      for (let m = 0; m < 24 * 60; m += 3) {
        const sky = skyAt(Date.UTC(2026, month, 21) + m * 60_000, 0, place);
        for (const page of [568, 844, 1366])
          for (const lift of [46, 70]) {
            const line = colourAt(sky, 1 - lift / page);
            const text = inkOn(sky.ink, [[line, 4.5]]);
            expect(text && contrast(text, line), `${m} minutes`).toBeGreaterThanOrEqual(4.5);
            const stroke = [-88, -70, -53, -35, -18].map((px) => colourAt(sky, 1 - (lift - px) / page));
            const ring = inkOn(
              sky.ink,
              stroke.map((ground) => [ground, 3] as const),
            );
            for (const ground of stroke) expect(ring && contrast(ring, ground), `${m} minutes`).toBeGreaterThanOrEqual(3);
          }
      }
    }
});

test("the ink stays the theme's wherever it already reads", () => {
  for (const sky of [SKIES.duha, SKIES.isha]) expect(inkOn(sky.ink, [[colourAt(sky, 0.94), 4.5]])).toBe(sky.ink);
});
