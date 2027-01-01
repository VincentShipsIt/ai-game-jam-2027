import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 150_000,
  fullyParallel: true,
  // Two games drawn in software on one small check machine starve each other.
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 720 },
    launchOptions: {
      // The check machines have no graphics card, so they draw in software.
      args: process.env.CI
        ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        : ["--use-angle=default"],
    },
  },
  webServer: {
    command: "bun run preview",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
