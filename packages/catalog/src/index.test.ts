import { describe, expect, it } from "vitest";
import bundled from "../catalog.json" with { type: "json" };
import cases from "./cases.json" with { type: "json" };
import { ayahAt, parseCatalog, type Timing } from "./index.ts";

// How the cases run is in cases.json's "about".
type Patch = { op: string; path: string; value?: unknown };

function patched(json: unknown, patch: Patch[]): unknown {
  const copy = structuredClone(json);
  for (const { op, path, value } of patch) {
    const keys = path.split("/").slice(1);
    const last = keys.pop()!;
    const parent = keys.reduce((node, key) => (node as Record<string, unknown>)[key], copy) as Record<string, unknown>;
    if (op === "replace") parent[last] = value;
    else if (Array.isArray(parent)) parent.splice(Number(last), 1);
    else delete parent[last];
  }
  return copy;
}

describe("ayahAt", () => {
  for (const c of cases.ayahAt) {
    it(c.name, () => {
      for (const [ms, ayah] of c.at) expect(ayahAt(c.timing as Timing, ms!), `${ms}`).toBe(ayah);
    });
  }
});

describe("parseCatalog", () => {
  const ids = bundled.reciters.map((r) => r.id);

  it("keeps every reciter of the catalog the app ships", () => {
    expect(parseCatalog(bundled).reciters.map((r) => r.id)).toEqual(ids);
  });

  for (const c of cases.broken) {
    it(`leaves out a reciter with ${c.name}`, () => {
      const [first, ...rest] = bundled.reciters;
      const reciters = [patched(first, c.patch), ...rest];
      expect(parseCatalog({ reciters }).reciters.map((r) => r.id)).toEqual(ids.slice(1));
    });
  }

  it("refuses what isn't a catalog", () => {
    expect(() => parseCatalog({ reciter: [] })).toThrow();
    expect(() => parseCatalog("<html>")).toThrow();
  });
});
