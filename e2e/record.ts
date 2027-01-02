// Records a computer-played hunt frame by frame: bun e2e/record.ts <folder> <from> <to> [seed]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { openHunt } from "./hunt";

const [out, from, to, seed = "1"] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({
  args: ["--use-angle=metal", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("error", e.message));
await openHunt(
  page,
  `http://localhost:4173/?bot&manual&seed=${seed}${process.env.INSIDE ? "&inside" : ""}`,
);
type Hunt = { hunt: { skip(s: number): void; draw(ms: number): void } };
await page.evaluate((s) => {
  const { hunt } = window as unknown as Hunt;
  hunt.skip(s);
  for (let i = 0; i < 40; i++) hunt.draw(16.67);
}, Number(from));
const frames = Math.round((Number(to) - Number(from)) * 30);
for (let i = 0; i < frames; i++) {
  await page.evaluate(() => {
    const { hunt } = window as unknown as Hunt;
    hunt.draw(16.67);
    hunt.draw(16.67);
  });
  await page.screenshot({
    path: `${out}/${String(i).padStart(4, "0")}.jpg`,
    type: "jpeg",
    quality: 92,
  });
}
await browser.close();
