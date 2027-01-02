import { ok } from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const server = await createServer({ server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
await server.listen();
const browser = await chromium.launch({ args: ["--use-angle=default"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(new URL("trial/hunter.html?capture", server.resolvedUrls.local[0]).href);
  await page.waitForFunction(() => window.draw);
  const results = await page.evaluate(async () => {
    const { draw, asset, renderer, right, left, view } = window;
    let gripError = 0;
    let limit = 0;
    for (let i = 0; i < 720; i++) {
      const t = i / 30;
      draw(t);
      for (const actor of [left, right]) {
        for (const name of ["right", "left", "heavy"]) {
          const blade = actor.gear[name];
          if (!blade.visible) continue;
          const tip = blade.position.clone();
          if (name === "heavy") tip.set(0.085, 1.439, 0);
          else tip.set(0.158, 0.942, 0);
          blade.localToWorld(tip).project(view);
          limit = Math.max(limit, Math.abs(tip.x), Math.abs(tip.y));
        }
      }
      if (t >= 17.85 && t <= 19.44) {
        const { hand_l: l, hand_r: r } = right.joints;
        const a = l.localToWorld(l.position.clone().set(0.034, 0.073, 0));
        const b = r.localToWorld(r.position.clone().set(-0.034, 0.073, 0));
        gripError = Math.max(gripError, Math.abs(a.distanceTo(b) - 0.15));
      }
    }
    const { measure } = await import("/trial/measure.ts");
    return {
      limit,
      gripError,
      clips: asset.animations.map((a) => a.name),
      ...(await measure(renderer, asset)),
    };
  });
  ok(!errors.length, errors.join("\n"));
  ok(results.clips.length === 8);
  ok(results.limit < 1, "A weapon tip left the viewport");
  ok(results.gripError < 0.001, "The heavy grip moved by more than 1 mm");
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser.close();
  await server.close();
}
