/**
 * Does the duel start without lag? `bun e2e/duel/start.ts [dist] [query]`
 * Plays 20 s in real time with real keys and reports the longest pictures from the first one on.
 */
import { loadavg } from "node:os";
import { launch, serve } from "../perf/browser";

const [dist = "dist", query = "hunter=new"] = process.argv.slice(2);
const site = serve(dist);
const browser = await launch(["--use-angle=metal", "--ignore-gpu-blocklist"]);
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("page error", e.message));
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") console.log("console", m.text());
});
await page.addInitScript(() => {
  const w = window as unknown as { gaps: number[]; duel?: unknown };
  w.gaps = [];
  let last = 0;
  const tick = (now: number) => {
    if (w.duel) {
      if (last) w.gaps.push(now - last);
      last = now;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const opened = performance.now();
await page.goto(`${site.url}/?duel&seed=7&picture=full&${query}`);
await page.waitForFunction(() => "duel" in window, null, { timeout: 60000 });
console.log(`ready after ${((performance.now() - opened) / 1000).toFixed(1)} s`);
const programs = () =>
  page.evaluate(
    () =>
      (window as unknown as { duel: { view: { renderer: { info: { programs: unknown[] } } } } })
        .duel.view.renderer.info.programs.length,
  );
const before = await programs();
const began = performance.now();
const wait = (ms: number) => page.waitForTimeout(ms);
await page.mouse.click(700, 450, { button: "right" });
for (let round = 0; performance.now() - began < 20000; round++) {
  await page.keyboard.down("KeyW");
  await wait(400);
  await page.keyboard.up("KeyW");
  for (let i = 0; i < 2; i++) {
    await page.mouse.click(700, 450);
    await wait(320);
  }
  if (round % 3 === 0) {
    await page.mouse.down();
    await wait(450);
    await page.mouse.up();
  } else if (round % 3 === 1) {
    await page.keyboard.press("Space");
    await page.mouse.click(700, 450);
    await wait(500);
    await page.mouse.down();
    await wait(400);
    await page.mouse.up();
  } else {
    await page.keyboard.press("KeyE");
    await wait(300);
    await page.keyboard.press("ShiftLeft");
  }
  await wait(700);
  await page.mouse.click(700, 450, { button: "right" });
  await wait(600);
}
const gaps = await page.evaluate(() => (window as unknown as { gaps: number[] }).gaps);
const sorted = [...gaps].sort((a, b) => a - b);
const long = gaps.map((g, i) => [i, g]).filter(([, g]) => g > 33.4);
console.log(
  `${gaps.length} pictures, median ${sorted[sorted.length >> 1].toFixed(1)} ms, longest ${sorted.at(-1)!.toFixed(1)} ms, over 33 ms: ${long.length}`,
);
for (const [i, g] of long.slice(0, 10)) console.log(`  picture ${i}: ${g.toFixed(1)} ms`);
console.log(`shaders ${before} before, ${await programs()} after; load ${loadavg()[0].toFixed(1)}`);
await browser.close();
site.stop();
