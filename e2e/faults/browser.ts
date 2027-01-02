import { resolve } from "node:path";
import { type Browser, chromium } from "@playwright/test";
import { createServer } from "vite";
import type { Setup } from "./detect";
import type { Replay } from "./replay";
import type { again } from "./run";

/** Serves the game and opens Chromium for as long as `use` runs. */
export async function withBrowser<V>(use: (browser: Browser, url: string) => Promise<V>) {
  const server = await createServer({
    root: resolve(import.meta.dir, "../.."),
    logLevel: "error",
    server: { port: Number(process.env.GAME_PORT ?? 5391), strictPort: false, hmr: false },
  });
  await server.listen();
  const browser = await chromium.launch({
    args: [
      process.platform === "darwin" ? "--use-angle=metal" : "--use-angle=default",
      "--ignore-gpu-blocklist",
    ],
  });
  try {
    return await use(browser, server.resolvedUrls!.local[0]);
  } finally {
    await browser.close();
    await server.close();
  }
}

/**
 * Sine and its kin differ in the last digit between Chromium and Bun, and a hunt drifts apart
 * over minutes. Hunts saved in the browser are therefore checked in the browser.
 */
export function againInBrowser(replay: Replay, more: Pick<Setup, "fps" | "player">) {
  return withBrowser(async (browser, url) => {
    const page = await browser.newPage();
    await page.route(`${url}blank`, (r) =>
      r.fulfill({ contentType: "text/html", body: "<!doctype html><title>faults</title>" }),
    );
    await page.goto(`${url}blank`);
    return page.evaluate(
      async ([r, m]) => {
        const path = "/e2e/faults/run.ts";
        const mod: { again: typeof again } = await import(/* @vite-ignore */ path);
        return mod.again(r, m);
      },
      [replay, more] as [Replay, Pick<Setup, "fps" | "player">],
    );
  });
}
