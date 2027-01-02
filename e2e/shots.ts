// Takes pictures of a computer-played hunt: bun e2e/shots.ts <folder>
import { chromium } from "@playwright/test";
import { openHunt } from "./hunt";

const out = process.argv[2] ?? "test-results";
const browser = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.on("pageerror", (e) => console.log("error", e.message));
page.on("console", (m) => m.type() === "error" && console.log("error", m.text()));
await openHunt(page, "http://localhost:4173/?bot&seed=1");
await page.waitForTimeout(800);
const at = [1, 14, 22, 30, 45, 62, 78, 92, 104];
let now = 0.8;
for (const t of at) {
  await page.evaluate(
    (s) => (window as unknown as { hunt: { skip(s: number): void } }).hunt.skip(s),
    Math.max(0, t - now),
  );
  await page.waitForTimeout(700);
  now = t + 0.7;
  await page.screenshot({ path: `${out}/t${String(t).padStart(3, "0")}.png` });
}
const fps = await page.evaluate(
  () =>
    new Promise((done) => {
      let n = 0;
      const t0 = performance.now();
      const tick = () =>
        performance.now() - t0 > 2000 ? done(n / 2) : (n++, requestAnimationFrame(tick));
      tick();
    }),
);
console.log("frames per second", fps);
await browser.close();
