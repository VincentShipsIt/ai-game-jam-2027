import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { withBrowser } from "./browser";
import type { Fault } from "./detect";
import type { Replay } from "./replay";
import type { stage } from "./stage";

type Stage = ReturnType<typeof stage>;
type Page = typeof globalThis & { stage: Stage };

/** Seconds filmed before and after each fault. */
const BEFORE = 1.5,
  AFTER = 1.5;

export const filmName = (f: Fault) => `${f.map}-${f.player}-${f.seed}-${f.kind}-${f.step}`;

/** Films a few seconds around each fault of one replay in the real game. */
export async function film(jobs: { replay: Replay; faults: Fault[] }[], folder: string) {
  const out = resolve(folder);
  const root = resolve(import.meta.dir, "../..");
  const inside = relative(root, out);
  if (!inside.startsWith("..") && !isAbsolute(inside))
    throw new Error("Films go to a folder outside the repository");
  mkdirSync(out, { recursive: true });
  const made: string[] = [];
  await withBrowser(async (browser, url) => {
    for (const { replay, faults } of jobs) {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
      page.on("pageerror", (e) => console.log("page error:", e.message));
      await page.goto(
        `${url}?bot&manual&picture=full&seed=${replay.seed}&map=${replay.map}&friends=${replay.friends.join(",")}`,
      );
      await page.waitForFunction(() => "hunt" in window);
      await page.evaluate(async (r) => {
        const path = "/e2e/faults/stage.ts";
        const mod: { stage: typeof stage } = await import(/* @vite-ignore */ path);
        (globalThis as Page).stage = mod.stage(r);
      }, replay);
      for (const f of [...faults].sort((a, b) => a.step - b.step)) {
        const from = Math.max(0, f.step - BEFORE * 60);
        const to = Math.min(from + 6 * 60, Math.max(f.worst, f.step + f.seconds * 60) + AFTER * 60);
        await page.evaluate(([s, at, d]) => (globalThis as Page).stage.seek(s, at, d), [
          from,
          f.at,
          f.depth,
        ] as [number, number[], number]);
        const frames = mkdtempSync(join(tmpdir(), "fault-"));
        const name = filmName(f);
        const label = `${f.kind} ${f.depth} m in ${f.part}, ${f.doing}, seed ${f.seed}`;
        let still = false;
        for (let i = 0; ; i++) {
          const shot = await page.evaluate((l) => (globalThis as Page).stage.frame(l), label);
          const jpg = Buffer.from(shot.image, "base64");
          writeFileSync(join(frames, `${String(i).padStart(4, "0")}.jpg`), jpg);
          if (!still && shot.step >= f.worst) {
            still = true;
            writeFileSync(join(out, `${name}.jpg`), jpg);
          }
          if (shot.step >= to || i > 200) break;
        }
        const mp4 = join(out, `${name}.mp4`);
        const cut = Bun.spawnSync([
          "ffmpeg",
          "-loglevel",
          "error",
          "-y",
          "-framerate",
          "30",
          "-i",
          join(frames, "%04d.jpg"),
          "-c:v",
          "libx264",
          "-crf",
          "23",
          "-pix_fmt",
          "yuv420p",
          mp4,
        ]);
        if (cut.success) {
          rmSync(frames, { recursive: true });
          made.push(mp4);
        } else {
          console.log(`ffmpeg failed, frames stay in ${frames}`);
          made.push(frames);
        }
        console.log(`Film: ${made[made.length - 1]}`);
      }
      await page.close();
    }
  });
  return made;
}
