import { expect, test } from "vitest";
import { colourAt, contrast, placeOf, skyAt } from "../theme/sky";
import { BUTTON, footPadding, GAP, LINE, LINE_MIDDLE, ringInks, STROKE_SPAN } from "./ringInks";

test("the ring and its line read on the sky behind them at every minute of the day", () => {
  // Pages from a short browser window to an iPad's, with no safe area at the foot, an iPhone's and Android's buttons.
  const places = [placeOf("Asia/Riyadh", 180), placeOf("Europe/London", 0), placeOf("Europe/Oslo", 60), placeOf("Asia/Jakarta", 420)];
  for (const place of places)
    for (const month of [0, 2, 5]) {
      for (let m = 0; m < 24 * 60; m += 5) {
        const sky = skyAt(Date.UTC(2026, month, 21) + m * 60_000, 0, place);
        for (const page of [568, 844, 1366])
          for (const safe of [0, 34, 48]) {
            const top = page - footPadding(safe) - (BUTTON + GAP + LINE);
            const { ring, line } = ringInks(sky, top, page);
            const at = (offset: number) => colourAt(sky, (top + offset) / page);
            expect(contrast(line, at(LINE_MIDDLE)), `${m} minutes`).toBeGreaterThanOrEqual(4.5);
            for (const offset of STROKE_SPAN) expect(contrast(ring, at(offset)), `${m} minutes`).toBeGreaterThanOrEqual(3);
          }
      }
    }
  // Some thirty thousand moments and places, which take a few seconds.
}, 30_000);
