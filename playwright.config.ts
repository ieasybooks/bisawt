import { defineConfig } from "@playwright/test";

// The web app's checks, against `bun run dev` or BASE_URL, as in Shawared. A
// server at BASE_URL is started with EXPO_PUBLIC_BISAWT_STAND_IN_STORES=1, for
// the checks of how the site offers the apps (tests/app-banner.spec.ts).
const baseURL = process.env.BASE_URL ?? "http://localhost:8091";

export default defineConfig({
  testDir: "./tests",
  // The release as Cloudflare serves it: playwright.hosting.config.ts runs it.
  testIgnore: "hosting.spec.ts",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? undefined : "chrome",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {},
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "phone", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
  ],
  // The stores' stand-in IDs, for the checks of how the site offers the apps (tests/app-banner.spec.ts).
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: "bun run dev",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
        env: { EXPO_PUBLIC_BISAWT_STAND_IN_STORES: "1" },
      },
});
