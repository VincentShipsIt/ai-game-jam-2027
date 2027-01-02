import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "@playwright/test";

if (!process.argv[2]) throw Error("Supply an output directory outside the checkout");
const out = resolve(process.argv[2]);
const stills = resolve(out, "silhouettes");
mkdirSync(stills, { recursive: true });
const url = pathToFileURL(resolve(process.argv[3] ?? "trial/dist", "hunter.html"));
url.search = "?capture";
const browser = await chromium.launch({ args: ["--use-angle=default"] });
try {
  const page = await browser.newPage({ offline: true });
  await page.goto(url.href);
  await page.waitForFunction(() => window.draw);
  const { shots, duration } = await page.evaluate(() => ({
    shots: window.shots,
    duration: window.duration,
  }));
  const render = async (t, far = false, silhouette = false) => {
    const data = await page.evaluate(
      ([t, far, silhouette]) => {
        window.draw(t, far, far, silhouette);
        return document
          .querySelector("canvas")
          .toDataURL(silhouette ? "image/png" : "image/jpeg", 0.98)
          .split(",")[1];
      },
      [t, far, silhouette],
    );
    return Buffer.from(data, "base64");
  };
  const blows = {
    Quick: 0.81,
    Heavy: 0.4,
    Flight: 0.56,
    Dive: 0.55,
    Rising: 0.64,
    Counter: 0.5,
    Wrench: 0.67,
  };
  for (const [name, p] of Object.entries(blows)) {
    const shot = shots.find((s) => s.name === name);
    writeFileSync(
      resolve(stills, `${name}.png`),
      await render(shot.start + p * shot.length, false, true),
    );
  }
  if (!process.argv.includes("--stills")) {
    const fps = 30;
    const ffmpeg = spawn(
      "ffmpeg",
      [
        "-nostdin",
        "-loglevel",
        "error",
        "-y",
        "-f",
        "image2pipe",
        "-framerate",
        String(fps),
        "-vcodec",
        "mjpeg",
        "-i",
        "pipe:0",
        "-c:v",
        "libx264",
        "-preset",
        "fast",
        "-crf",
        "15",
        "-pix_fmt",
        "yuv420p",
        "-an",
        "-movflags",
        "+faststart",
        resolve(out, "compare.mp4"),
      ],
      { stdio: ["pipe", "ignore", "inherit"] },
    );
    const finished = once(ffmpeg, "close");
    try {
      for (const far of [false, true])
        for (let i = 0; i < Math.round(fps * duration); i++) {
          const frame = await render(i / fps, far);
          if (!ffmpeg.stdin.write(frame)) await once(ffmpeg.stdin, "drain");
        }
    } finally {
      ffmpeg.stdin.end();
    }
    const [code] = await finished;
    if (code !== 0) throw Error("Video encoding failed");
  }
} finally {
  await browser.close();
}
