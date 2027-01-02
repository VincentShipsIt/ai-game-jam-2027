// Pictures of the view while hanging from the chest plate: bun e2e/chest.ts <folder>
import { chromium } from "@playwright/test";
import { openHunt } from "./hunt";

const [out] = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on("pageerror", (e) => console.log("error", e.message));
await openHunt(page, "http://localhost:4173/?bot&manual&seed=1");
let shots = 0;
for (let i = 0; i < 1400 && shots < 6; i++) {
  const hanging = await page.evaluate(() => {
    const { hunt } = window as unknown as {
      hunt: {
        me: { state: string; hook: { hanging: boolean; plate: { kind: string } | null } | null };
        skip(s: number): void;
        draw(ms: number): void;
      };
    };
    const h = hunt.me.hook;
    const yes = hunt.me.state === "tether" && !!h?.hanging && h.plate?.kind === "chest";
    if (yes) for (let n = 0; n < 50; n++) hunt.draw(16.67);
    else hunt.skip(0.2);
    return yes;
  });
  if (hanging) await page.screenshot({ path: `${out}/chest-${shots++}.png` });
}
console.log(shots, "pictures");
await browser.close();
