import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 90_000,
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ["--use-angle=default", "--enable-unsafe-swiftshader"] },
  },
  webServer: {
    command: "bun run preview",
    url: "http://localhost:4173",
    reuseExistingServer: !process.env.CI,
  },
});
