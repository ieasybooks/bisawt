import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The release as Cloudflare serves it (tests/hosting.spec.ts): the export that
// `bun run web:build` finishes, through the bisawt-web Worker in wrangler dev,
// or BASE_URL.
const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:8787";

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: "hosting.spec.ts",
  use: { ...base.use, baseURL },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "bun run web:preview",
        url: `${baseURL}/robots.txt`,
        reuseExistingServer: false,
        timeout: 120_000,
        env: { WRANGLER_SEND_METRICS: "false" },
      },
});
