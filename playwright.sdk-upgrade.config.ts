import { defineConfig } from "@playwright/test";

// REC18: the normal build and the build with the earlier daily list (EXPO_PUBLIC_HOME_RECOMMENDATIONS=legacy) are tested
// separately. `node scripts/test-presentation.cjs` exports both, serves them and runs this suite.
const LEGACY_LIST = /@legacy-list/;

export default defineConfig({
  testDir: "./tests/sdk-upgrade",
  workers: Number(process.env.VELORA_PRESENTATION_WORKERS ?? 1),
  fullyParallel: true,
  retries: 0,
  timeout: 60000,
  use: {
    channel: "msedge",
    headless: true,
    viewport: { width: 430, height: 932 },
    timezoneId: "UTC",
    trace: "off",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "app", grepInvert: LEGACY_LIST, use: { baseURL: process.env.VELORA_PRESENTATION_URL ?? "http://127.0.0.1:18083" } },
    { name: "legacy-list", grep: LEGACY_LIST, use: { baseURL: process.env.VELORA_PRESENTATION_LEGACY_URL ?? "http://127.0.0.1:18082" } },
  ],
  outputDir: "test-results/sdk-upgrade",
  reporter: [["list"], ["json", { outputFile: "test-results/sdk-upgrade-results.json" }]],
});
