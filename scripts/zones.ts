// Writes apps/app/src/theme/zones.json: where each time zone is, to a tenth of
// a degree, from the tz database's zone.tab, with its old names (tzdata.zi's
// links). The Sky theme places the sun by the phone's time zone with it.
//   bun scripts/zones.ts [/usr/share/zoneinfo]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "/usr/share/zoneinfo";

/** ±DDMM[SS] or ±DDDMM[SS] in degrees. */
function degrees(text: string, width: number): number {
  const sign = text[0] === "-" ? -1 : 1;
  const d = Number(text.slice(1, 1 + width));
  const m = Number(text.slice(1 + width, 3 + width));
  const s = Number(text.slice(3 + width) || 0);
  return Math.round(sign * (d + m / 60 + s / 3600) * 10) / 10;
}

const places: Record<string, [number, number]> = {};
for (const line of readFileSync(join(dir, "zone.tab"), "utf8").split("\n")) {
  if (!line || line.startsWith("#")) continue;
  const [, coordinates, zone] = line.split("\t");
  const split = coordinates!.slice(1).search(/[+-]/) + 1;
  places[zone!] = [degrees(coordinates!.slice(0, split), 2), degrees(coordinates!.slice(split), 3)];
}
for (const line of readFileSync(join(dir, "tzdata.zi"), "utf8").split("\n")) {
  const [kind, target, name] = line.split(" ");
  const place = kind === "L" ? places[target!] : undefined;
  if (place && !places[name!]) places[name!] = place;
}

const sorted = Object.fromEntries(Object.entries(places).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(new URL("../apps/app/src/theme/zones.json", import.meta.url), JSON.stringify(sorted) + "\n");
console.log(`${Object.keys(sorted).length} zones`);
