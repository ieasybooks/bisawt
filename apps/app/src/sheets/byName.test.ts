import { expect, test } from "vitest";
import car from "../../modules/bisawt-player/car.json" with { type: "json" };
import { LANGS } from "../i18n";
import { byName } from "./byName";

// The car lists the reciters as the picker does, by the platform's collation, which Swift and Kotlin run car.json's
// cases with: the picker's own order has to be the one the cases expect, group after group.
test("the car's cases order the reciters as the phone's picker does", () => {
  for (const lang of LANGS) {
    const groups = new Map<number, string[]>();
    for (const c of car.cases) {
      if (!c.list.startsWith("reciters:") || !c.expect || (c.given?.lang ?? car.start.lang) !== lang) continue;
      groups.set(
        Number(c.list.slice("reciters:".length)),
        c.expect[0]!.rows.map((row) => row.id.split("/")[0]!),
      );
    }
    const ids = [...groups.keys()].sort((a, b) => a - b).flatMap((n) => groups.get(n)!);
    expect(byName(car.reciters, lang).map((r) => r.id)).toEqual(ids);
  }
});
