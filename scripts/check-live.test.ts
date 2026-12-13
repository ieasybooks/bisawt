import { expect, test } from "vitest";
import { LiveError, scriptsOf, waitForBuild } from "./check-live.ts";

const page = (...scripts: string[]) => scripts.map((src) => `<script defer="" src="${src}"></script>`).join("");
const BUILD = ["/_expo/static/js/web/__common-a.js", "/_expo/static/js/web/entry-b.js"];

test("a page's scripts are the build's it loads, once each", () => {
  expect(scriptsOf(page(BUILD[1]!, BUILD[0]!, BUILD[1]!, "/other.js"))).toEqual(BUILD);
});

test("waits while locations still serve the last build, then goes on", async () => {
  const served = [page("/_expo/static/js/web/entry-old.js"), page(...BUILD)];
  const slept: number[] = [];
  await waitForBuild(
    "https://site",
    BUILD,
    async () => new Response(served.shift()),
    async (ms) => void slept.push(ms),
  );
  expect(slept).toEqual([10_000]);
});

test("gives up on a site that never serves the build, saying what it serves", async () => {
  const never = waitForBuild(
    "https://site",
    BUILD,
    async () => new Response("", { status: 503 }),
    async () => {},
    3,
  );
  await expect(never).rejects.toThrow(LiveError);
  await expect(never).rejects.toThrow("HTTP 503");
});
