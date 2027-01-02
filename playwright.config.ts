import { defineConfig } from "@playwright/test";

/** Another port lets two copies of the project be checked at once on one computer. */
const PORT = process.env.GAME_PORT ?? "4173";
export const TOWNS = process.env.TOWN_PORT ?? "4180";

export default defineConfig({
  testDir: "e2e",
  timeout: 150_000,
  fullyParallel: true,
  // Two games drawn in software on one small check machine starve each other.
  workers: process.env.CI ? 1 : undefined,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    // The steps of a failed test with their times. Pictures would slow a check machine down.
    trace: { mode: "retain-on-failure", screenshots: false, snapshots: false },
    launchOptions: {
      // The check machines have no graphics card, so they draw in software.
      args: process.env.CI
        ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        : ["--use-angle=default"],
    },
  },
  // The unpacked ZIP is opened from its folder and needs no server.
  webServer: process.env.GAME_ZIP
    ? []
    : [
        {
          command: `bunx vite preview --port ${PORT} --strictPort`,
          url: `http://localhost:${PORT}`,
          reuseExistingServer: !process.env.CI,
        },
        {
          command: "bun --preload ./e2e/first.ts server/town.ts",
          env: { PORT: TOWNS, TOWN_DATA: ":memory:" },
          url: `http://localhost:${TOWNS}/api/health`,
          reuseExistingServer: false,
        },
      ],
});
