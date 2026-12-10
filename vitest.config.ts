import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: [
      "packages/**/*.test.ts",
      "apps/*/src/**/*.test.ts",
      "apps/*/worker/**/*.test.ts",
      "apps/*/modules/*/plugin/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
    environment: "node",
  },
});
