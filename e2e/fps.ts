// Frames a second inside the giant, on this computer: bun e2e/fps.ts
import { chromium } from "@playwright/test";

const browser = await chromium.launch({
  args: ["--use-angle=metal", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto("http://localhost:4173/?bot&inside&seed=3");
await page.waitForTimeout(1500);
const result = await page.evaluate(
  () =>
    new Promise((done) => {
      const start = performance.now();
      let frames = 0;
      const tick = () => {
        frames++;
        if (performance.now() - start < 4000) {
          requestAnimationFrame(tick);
          return;
        }
        const { view } = (
          window as unknown as {
            hunt: {
              view: { renderer: { info: { render: { calls: number; triangles: number } } } };
            };
          }
        ).hunt;
        const { calls, triangles } = view.renderer.info.render;
        done({ fps: Math.round(frames / 4), calls, triangles });
      };
      tick();
    }),
);
console.log(JSON.stringify(result));
await browser.close();
