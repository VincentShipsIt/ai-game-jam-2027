import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import type { Page as Tab } from "@playwright/test";
import { readReplay, type Saved } from "../../src/replay";
import { withBrowser } from "./browser";
import type { Fault } from "./detect";

import { checkLength, mustReopen, span } from "./span";
import type { stage } from "./stage";

type Stage = ReturnType<typeof stage>;
type Page = typeof globalThis & { stage: Stage };

export const filmName = (f: Fault) => `${f.map}-${f.player}-${f.seed}-${f.kind}-${f.step}`;

/** Films a few seconds around each fault of one replay in the real game. */
export async function film(jobs: { replay: string; faults: Fault[] }[], folder: string) {
  const out = resolve(folder);
  const root = resolve(import.meta.dir, "../..");
  const inside = relative(root, out);
  if (!inside.startsWith("..") && !isAbsolute(inside))
    throw new Error("Films go to a folder outside the repository");
  mkdirSync(out, { recursive: true });
  const made: string[] = [];
  await withBrowser(async (browser, url) => {
    for (const { replay, faults } of jobs) {
      const length = readReplay(replay).steps;
      // The game starts a replay at its marked fault. Here it starts at the beginning.
      const saved: Saved = JSON.parse(replay);
      saved.notes = [
        { step: 0, kind: "fault", data: { until: length, seconds: length / 60 } },
        ...saved.notes.filter((n) => n.kind !== "fault"),
      ];
      const text = JSON.stringify(saved);
      const open = async () => {
        const tab = await browser.newPage({ viewport: { width: 960, height: 540 } });
        tab.on("pageerror", (e) => console.log("page error:", e.message));
        await tab.goto(`${url}?replay&manual&picture=full`);
        await tab.getByLabel("Saved hunt").setInputFiles({
          name: "hunt.json",
          mimeType: "application/json",
          buffer: Buffer.from(text),
        });
        await tab.waitForFunction(
          () => "hunt" in window && !document.querySelector('input[type="file"]'),
        );
        await tab.waitForFunction(() => "hunt" in window);
        await tab.evaluate(async (r) => {
          const path = "/e2e/faults/stage.ts";
          const mod: { stage: typeof stage } = await import(/* @vite-ignore */ path);
          (globalThis as Page).stage = mod.stage(r);
        }, text);
        return tab;
      };
      let tab: Tab | null = null;
      let now: number | null = null;
      for (const f of [...faults].sort((a, b) => a.step - b.step)) {
        const { from, to, pictures } = span(f, length);
        if (!tab || mustReopen(now, from)) {
          await tab?.close();
          tab = await open();
        }
        const page = tab;
        await page.evaluate(([s, at, d]) => (globalThis as Page).stage.seek(s, at, d), [
          from,
          f.at,
          f.depth,
        ] as [number, number[], number]);
        const frames = mkdtempSync(join(tmpdir(), "fault-"));
        const name = filmName(f);
        const label = `${f.kind} ${f.depth} m in ${f.part}, ${f.doing}, seed ${f.seed}`;
        let still = false;
        let count = 0;
        for (let i = 0; i < pictures; i++) {
          const shot = await page.evaluate((l) => (globalThis as Page).stage.frame(l), label);
          const jpg = Buffer.from(shot.image, "base64");
          writeFileSync(join(frames, `${String(i).padStart(4, "0")}.jpg`), jpg);
          count++;
          now = shot.step;
          if (!still && (shot.step >= f.worst || i === pictures - 1)) {
            still = true;
            writeFileSync(join(out, `${name}.jpg`), jpg);
          }
          if (shot.step >= to) break;
        }
        checkLength(name, count, pictures);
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
          const probe = Bun.spawnSync([
            "ffprobe",
            "-v",
            "error",
            "-count_packets",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=nb_read_packets",
            "-of",
            "csv=p=0",
            mp4,
          ]);
          checkLength(name, Number(probe.stdout.toString().trim()) || 0, pictures);
          rmSync(frames, { recursive: true });
          made.push(mp4);
        } else {
          console.log(`ffmpeg failed, frames stay in ${frames}`);
          made.push(frames);
        }
        console.log(`Film: ${made[made.length - 1]}`);
      }
      await tab?.close();
    }
  });
  return made;
}
