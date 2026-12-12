// The release runs ieasybooks/release from three places (docs/releasing.md#the-shared-release-tooling): its
// command (package.json), the build numbers app.config.ts takes (apps/app/package.json), and the App Store review
// helper the Fastfile loads (Gemfile). They take a newer version together.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const read = (path: string) => readFileSync(join(import.meta.dirname, "..", path), "utf8");
const commitOf = (spec: string | undefined) => /^github:ieasybooks\/release#([0-9a-f]{40})$/.exec(spec ?? "")?.[1];

test("the release takes one commit of the shared release tool everywhere", () => {
  const command = commitOf(JSON.parse(read("package.json")).devDependencies["@ieasybooks/release"]);
  const buildNumbers = commitOf(JSON.parse(read("apps/app/package.json")).devDependencies["@ieasybooks/release"]);
  const reviewHelper = /^gem "ieasybooks-release", .*\bref: "([0-9a-f]{40})"/m.exec(read("Gemfile"))?.[1];
  expect(command).toMatch(/^[0-9a-f]{40}$/);
  expect({ buildNumbers, reviewHelper }).toEqual({ buildNumbers: command, reviewHelper: command });
});
