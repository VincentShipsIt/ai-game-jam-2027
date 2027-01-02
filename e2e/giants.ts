// Takes pictures of the three giants: bun e2e/giants.ts <folder>, while `bun run dev` runs.
import { chromium } from "@playwright/test";

interface Viewer {
  place(degrees: number, far: number, high: number): void;
  skip(seconds: number): void;
  pause(): void;
}
type Page = typeof globalThis & { giants: Viewer };

const out = process.argv[2] ?? "test-results";
const site = process.env.GIANTS_URL ?? "http://localhost:5173";
const sides = [
  ["front", 14, 175, 10],
  ["angle", 48, 200, 14],
  ["side", 90, 215, 30],
] as const;
const browser = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
await Promise.all(
  ["breakpalm", "keelpicker", "hushbill"].map(async (name, map) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.on("pageerror", (e) => console.log(name, e.message));
    await page.goto(`${site}/giants.html?map=${map}`);
    await page.waitForFunction(() => "giants" in window);
    await page.evaluate(() => {
      const { giants } = globalThis as Page;
      giants.skip(3);
      giants.pause();
      document.getElementById("nav")?.remove();
    });
    for (const [side, degrees, far, high] of sides) {
      await page.evaluate(([d, f, h]) => (globalThis as Page).giants.place(d, f, h), [
        degrees,
        far,
        high,
      ] as const);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${out}/${name}-${side}.png` });
    }
  }),
);
await browser.close();
