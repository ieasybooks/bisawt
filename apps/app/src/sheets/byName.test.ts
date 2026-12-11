import { expect, test } from "vitest";
import car from "../../modules/bisawt-player/car.json" with { type: "json" };
import { LANGS } from "../i18n";
import { byName } from "./byName";

// The car lists the reciters as the picker does, by the platform's collation, which Swift and Kotlin run car.json's
// cases with: the picker's own order has to be the one the cases expect.
test("the car's cases order the reciters as the phone's picker does", () => {
  for (const lang of LANGS) {
    const listed = car.cases.find((c) => c.list === "reciters" && (c.given?.lang ?? car.start.lang) === lang && !c.given?.favourites);
    const ids = listed!.expect![0]!.rows.map((row) => row.id.split("/")[0]);
    expect(byName(car.reciters, lang).map((r) => r.id)).toEqual(ids);
  }
});
