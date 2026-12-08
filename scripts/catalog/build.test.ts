import { readFileSync } from "node:fs";
import { parseCatalog } from "@bisawt/catalog";
import { expect, it } from "vitest";
import { CATALOG_FILE, catalogJson } from "./build.ts";

it("the bundled catalog passes the app's checks and is written back byte for byte", () => {
  const text = readFileSync(CATALOG_FILE, "utf8");
  const { reciters } = parseCatalog(JSON.parse(text));
  expect(reciters.map((r) => r.id)).toEqual((JSON.parse(text) as { reciters: { id: string }[] }).reciters.map((r) => r.id));
  expect(catalogJson(reciters)).toBe(text);
});
