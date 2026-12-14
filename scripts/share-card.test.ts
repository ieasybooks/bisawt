import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { LANGS } from "../apps/app/src/i18n";
import { CARD, shareCard } from "../apps/app/src/pages";

// share-card.ts draws them into apps/app/public, which the web export copies, and the pages name them.
test("the site's card is there in each language, at the size the pages name", () => {
  for (const lang of LANGS) {
    const png = readFileSync(join(import.meta.dirname, "../apps/app/public", shareCard(lang)));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], lang).toEqual([CARD.width, CARD.height]);
  }
});
