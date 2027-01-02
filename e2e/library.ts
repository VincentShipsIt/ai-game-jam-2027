// bun e2e/library.ts <output folder>

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import { build } from "vite";

const out = resolve(process.argv[2] ?? "test-results/library");
mkdirSync(out, { recursive: true });
for (const baseline of [true, false]) {
  const file = baseline ? "baseline.js" : "study.js";
  await build({
    define: { "import.meta.env.VITE_LIBRARY_BASELINE": String(baseline) },
    configFile: false,
    base: "./",
    build: {
      target: "es2023",
      outDir: out,
      emptyOutDir: false,
      rollupOptions: { input: "src/library.ts", output: { format: "iife", entryFileNames: file } },
    },
  });
  const js = readFileSync(resolve(out, file));
  console.log(file, js.length, "bytes,", gzipSync(js).length, "gzip");
}
writeFileSync(
  resolve(out, "study.html"),
  '<!doctype html><body style="margin:0"><canvas></canvas><script src="./study.js"></script>',
);
type Study = typeof globalThis & { draw: (on: boolean) => { calls: number; triangles: number } };
const browser = await chromium.launch({ args: ["--use-angle=metal", "--ignore-gpu-blocklist"] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  page.on("pageerror", (error) => console.error(error));
  await page.addInitScript(() => {
    Object.defineProperty(window, "fetch", {
      value() {
        throw new Error("Offline study used fetch");
      },
    });
  });
  await page.goto(`${pathToFileURL(resolve(out, "study.html")).href}?picture=full`);
  await page.waitForFunction(() => "draw" in window);
  for (const on of [false, true]) {
    console.log(on, await page.evaluate((on) => (globalThis as Study).draw(on), on));
    await page.screenshot({ path: resolve(out, on ? "after.png" : "before.png") });
  }
  const result = await page.evaluate(async () => {
    const gl = document.querySelector("canvas")!.getContext("webgl2")!;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const pixel = new Uint8Array(4);
    const samples = [[], []] as [number[][], number[][]];
    for (let i = 0; i < 132; i++) {
      await new Promise(requestAnimationFrame);
      const on = (i ^ (i >> 1)) & 1;
      const start = performance.now();
      (globalThis as Study).draw(!!on);
      const submitted = performance.now();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      if (i >= 12) samples[on].push([submitted - start, performance.now() - start]);
    }
    return { renderer: gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER), samples };
  });
  console.log(result.renderer);
  writeFileSync(resolve(out, "timings.json"), JSON.stringify(result));
  for (const samples of result.samples)
    for (const key of [0, 1]) {
      const sorted = samples.map((s) => s[key]).sort((a, b) => a - b);
      console.log(
        key ? "through readback" : "submission",
        "median, p95, max",
        sorted[30],
        sorted[56],
        sorted[59],
      );
    }
  await page.setViewportSize({ width: 1280, height: 1536 });
  const capture = (name: string) =>
    `data:image/png;base64,${readFileSync(resolve(out, name)).toString("base64")}`;
  await page.setContent(`<style>body{margin:0;background:#101926;color:#f5d2a4;font:20px/48px Arial}img{display:block;width:1280px}header{padding-left:22px}</style>
<header>GOLIATH FALLS &nbsp; / &nbsp; Current shore</header><img alt="Current shore" src="${capture("before.png")}">
<header>GOLIATH FALLS &nbsp; / &nbsp; Landing study</header><img alt="Landing study" src="${capture("after.png")}">`);
  await page.evaluate(() => Promise.all(Array.from(document.images, (img) => img.decode())));
  await page.screenshot({ path: resolve(out, "comparison.png") });
} finally {
  await browser.close();
}
