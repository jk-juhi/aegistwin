import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// The e2e suite runs against an already-running stack (backend + Next.js). It does not start servers itself,
// so it can target a dev stack, the compose stack or a deployed URL:
//   E2E_BASE_URL=http://localhost:3000 npx playwright test
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

// On the development machine (WSL, no sudo) Chromium's shared libraries live in a user directory. Harmless elsewhere.
const extraLibs = path.join(os.homedir(), ".local/opt/chromelibs/root/usr/lib/x86_64-linux-gnu");
const ld = [process.env.LD_LIBRARY_PATH, extraLibs].filter(Boolean).join(":");

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // a locator that does not match fails in 15 s, not after the whole test timeout
  // (set via `use.actionTimeout` below)
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    actionTimeout: 15_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // software WebGL so the 3D pages render in headless/CI browsers without a GPU
    launchOptions: { env: { ...process.env, LD_LIBRARY_PATH: ld } as Record<string, string>, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/, use: { ...devices["Desktop Chrome"] } },
    { name: "desktop", testIgnore: /auth\.setup\.ts/, dependencies: ["setup"], use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
    { name: "mobile", testMatch: /public\.spec\.ts/, use: { ...devices["Pixel 7"] } },
  ],
});
