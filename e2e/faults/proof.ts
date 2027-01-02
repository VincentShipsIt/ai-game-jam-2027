// Proves that a hunt saved in the game with K gives the same faults as the hunt played directly:
// bun e2e/faults/proof.ts <folder outside the repository> [seconds]
import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readReplay } from "../../src/replay";
import type { Gear } from "../../src/sim/gear";
import type { Perks } from "../../src/sim/town";
import { withBrowser } from "./browser";
import type { live } from "./live";
import type { Hunt } from "./run";

type Page = typeof globalThis & { live: ReturnType<typeof live> };
const out = resolve(process.argv[2] ?? ".");
const seconds = Number(process.argv[3] ?? 40);
const seed = 5;
mkdirSync(out, { recursive: true });

const { file, direct } = await withBrowser(async (browser, url) => {
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
    page.on("pageerror", (e) => console.log("page error:", e.message));
    await page.goto(`${url}?manual&picture=light&seed=${seed}&map=0`);
    await page.waitForFunction(() => "hunt" in window);
    await page.locator("#play").click();
    return page;
  };
  const save = async (page: Awaited<ReturnType<typeof open>>, name: string) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.keyboard.press("KeyK"),
    ]);
    const path = join(out, name);
    await download.saveAs(path);
    return path;
  };
  // What a fresh town gives the hunter, read from a hunt of one step.
  const first = await open();
  await first.evaluate(() => {
    const { hunt } = globalThis as unknown as {
      hunt: { controls: { active: boolean }; draw(ms: number): void };
    };
    hunt.controls.active = true;
    for (let i = 0; i < 3; i++) hunt.draw(20);
  });
  const { notes } = readReplay(readFileSync(await save(first, "first.json"), "utf8"));
  await first.close();
  const perks = notes.find((n) => n.kind === "perks")?.data as Perks;
  const gear = notes.find((n) => n.kind === "gear")?.data as Gear;

  const page = await open();
  await page.evaluate(
    async ([s, p, g]) => {
      const path = "/e2e/faults/live.ts";
      const mod: { live: typeof live } = await import(/* @vite-ignore */ path);
      (globalThis as Page).live = mod.live(s, p, g);
    },
    [seed, perks, gear] as [number, Perks, Gear],
  );
  for (let i = 0; i < seconds; i++) await page.evaluate(() => (globalThis as Page).live.play(60));
  const direct = await page.evaluate(() => (globalThis as Page).live.finish());
  return { file: await save(page, "saved-with-k.json"), direct };
});

const run = Bun.spawnSync(
  [process.execPath, join(import.meta.dir, "cli.ts"), "--replay", file, "--out", out],
  { stdout: "ignore", stderr: "inherit" },
);
if (!run.success) throw new Error("bun run faults --replay failed");
const { hunt } = JSON.parse(readFileSync(join(out, "replay-faults.json"), "utf8")) as {
  hunt: Hunt;
};
const same =
  hunt.steps === direct.steps &&
  isDeepStrictEqual(hunt.inside, direct.inside) &&
  isDeepStrictEqual(hunt.faults, JSON.parse(JSON.stringify(direct.faults)));
console.log(
  `${direct.steps} steps: ${direct.faults.length} faults played directly, ${hunt.faults.length} from ${file}`,
);
console.log(same ? "Identical." : "DIFFERENT.");
if (!same)
  for (const [i, f] of direct.faults.entries())
    if (!isDeepStrictEqual(f, hunt.faults[i]))
      console.log(JSON.stringify(f), "\n", JSON.stringify(hunt.faults[i]));
if (!same || !direct.faults.length) process.exit(1);
