import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { outlines, type Outline } from "./icons";

const IOS = join(import.meta.dirname, "../apps/app/assets/icon/ios");

const box = (outline: Outline) => {
  const values = outline.flatMap((c) => c.values);
  const xs = values.filter((_, i) => i % 2 === 0);
  const ys = values.filter((_, i) => i % 2 === 1);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
};

test("the lit dot is the one under the ب, at the word's right end and below its middle", () => {
  const { body, dot } = outlines("بصوت");
  const [b, d] = [box(body), box(dot)];
  // The word's ink is 1 wide about its middle.
  expect(Math.min(b.left, d.left)).toBeCloseTo(-0.5);
  expect(Math.max(b.right, d.right)).toBeCloseTo(0.5);
  expect(d.right - d.left).toBeLessThan(0.1);
  expect(d.left).toBeGreaterThan(0.3);
  expect(d.top).toBeGreaterThan(0);
});

/** Every object in `node`, however deep. */
function* objects(node: unknown): Generator<Record<string, unknown>> {
  if (Array.isArray(node)) for (const item of node) yield* objects(item);
  else if (node && typeof node === "object") {
    yield node as Record<string, unknown>;
    for (const value of Object.values(node)) yield* objects(value);
  }
}

test("iOS's icons are Icon Composer documents in the form it reads, naming only pictures they carry", () => {
  const documents = readdirSync(IOS).sort();
  expect(documents).toEqual(["AppIcon.icon", "AppIconDark.icon", "AppIconLight.icon"]);
  for (const name of documents) {
    const assets = readdirSync(join(IOS, name, "Assets"));
    for (const object of objects(JSON.parse(readFileSync(join(IOS, name, "icon.json"), "utf8")))) {
      if (typeof object["image-name"] === "string") expect(assets, name).toContain(object["image-name"]);
      for (const [key, list] of Object.entries(object)) {
        if (!key.endsWith("-specializations")) continue;
        const [every, ...some] = list as { appearance?: string; value: unknown }[];
        // The value for every appearance leads the list: one beside it, as "fill", has the list ignored.
        expect(every!.appearance, `${name} ${key}`).toBeUndefined();
        expect(object, `${name} ${key}`).not.toHaveProperty(key.replace("-specializations", ""));
        // Icon Composer refuses any other appearance, such as a clear look's, which takes the tinted values.
        for (const { appearance } of some) expect(["dark", "tinted"], `${name} ${key}`).toContain(appearance);
        if (key === "image-name-specializations")
          for (const { value } of list as { value: unknown }[]) expect(assets, name).toContain(value);
      }
    }
  }
});
