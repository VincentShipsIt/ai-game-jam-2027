// Pictures of the way through the giant: bun e2e/inside.ts <folder> [seconds,seconds,...]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { openHunt } from "./hunt";

const [out, at = "0,4,9,22,31,40,58,68,76,90,97"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("error", e.message));
page.on("console", (m) => m.type() === "error" && console.log("error", m.text()));
await openHunt(page, "http://localhost:4173/?bot&manual&inside&seed=3");
let now = 0;
for (const t of at.split(",").map(Number)) {
  await page.evaluate(
    (s) => {
      const { hunt } = window as unknown as {
        hunt: { skip(s: number): void; draw(ms: number): void };
      };
      hunt.skip(s);
      for (let i = 0; i < 45; i++) hunt.draw(16.67);
    },
    Math.max(0, t - now),
  );
  now = t + 0.75;
  await page.screenshot({ path: `${out}/${String(t).padStart(3, "0")}.png` });
}
await browser.close();
