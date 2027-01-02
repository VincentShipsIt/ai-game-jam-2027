// A short, fixed check for pull requests: bun run faults:guard [--strict] [--write]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KINDS, type Kind } from "./detect";
import { NAMES } from "./drawn";
import { type Job, playAll } from "./pool";
import { summarize, table } from "./run";
import { standard } from "./standard";

const FILE = join(import.meta.dir, "limits.json");
const GUARD = { standard: 2, seeds: [1, 2], minutes: 1, players: ["bot", "swing", "wild"] };

type Numbers = Record<Kind, number> & { deep: number; time: number };
interface Limits {
  commit: string;
  guard: typeof GUARD;
  limits: Record<string, Numbers>;
}

const s = standard(GUARD.standard);
const jobs: Job[] = NAMES.flatMap((_, map) =>
  GUARD.players.flatMap((player) =>
    GUARD.seeds.map((seed) => ({
      map,
      seed,
      player,
      minutes: GUARD.minutes,
      fps: s.fps,
      standard: GUARD.standard,
    })),
  ),
);
const began = performance.now();
const hunts = (await playAll(jobs)).map((p) => p.hunt);
const now: Record<string, Numbers> = {};
NAMES.forEach((name, map) => {
  const sum = summarize(
    map,
    hunts.filter((h) => h.map === map),
  );
  const [hunter, camera, rope, hover] = sum.kinds;
  now[name] = {
    hunter: hunter.perMinute,
    camera: camera.perMinute,
    rope: rope.perMinute,
    hover: hover.perMinute,
    deep: Math.round((hunter.depths[2].perMinute + camera.depths[2].perMinute) * 100) / 100,
    time: Math.round(hunter.share * 10000) / 100,
  };
});

if (process.argv.includes("--write")) {
  const git = Bun.spawnSync(["git", "rev-parse", "--short=10", "HEAD"], { stderr: "ignore" });
  const limits: Limits = { commit: git.stdout.toString().trim(), guard: GUARD, limits: now };
  writeFileSync(FILE, `${JSON.stringify(limits, null, 2)}\n`);
  console.log("Wrote e2e/faults/limits.json");
}
const { limits, commit } = JSON.parse(readFileSync(FILE, "utf8")) as Limits;
const keys = [...KINDS, "deep", "time"] as const;
let over = 0;
const rows = NAMES.flatMap((name) =>
  keys.map((k) => {
    const v = now[name][k],
      l = limits[name]?.[k] ?? 0;
    if (v > l) over++;
    const label = k === "time" ? "hunter % of time" : k === "deep" ? "over 2 m /min" : `${k} /min`;
    return [name, label, v.toFixed(2), l.toFixed(2), v > l ? "OVER" : "ok"];
  }),
);
console.log(table(["giant", "", "now", `limit (${commit})`, ""], rows));
const strict = process.argv.includes("--strict");
console.log(
  `\n${over} of ${rows.length} numbers over the limit, in ${((performance.now() - began) / 1000).toFixed(0)} s.` +
    (strict ? "" : " Not enforced yet (--strict fails on them)."),
);
if (strict && over) process.exit(1);
