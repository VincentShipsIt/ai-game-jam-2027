/**
 * Measures the camera on recorded hunts, outside and inside, without a browser.
 *
 *   bun e2e/camera/measure.ts <folder> [--record] [--eyes same|live] [--most 75] [--once 1]
 *                             [--only outside,person] [--all] [--name before] [--phone]
 *
 * Recordings go to <folder>/hunts once and are used again after that, so that two cameras are
 * judged on the same hunts. Without --all only two hunts outside and one inside are looked at for
 * each player. --phone looks at them through a picture of 390 by 844. --once says how many run side by side. The folder lies outside the repository.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, resolve } from "node:path";
import { Vector3 } from "three";
import type { Setup, Track } from "./hunts";
import type { Result } from "./judge";

const args = process.argv.slice(2);
const option = (name: string, other: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? other : (args[i + 1] ?? other);
};
const folder = resolve(args[0] ?? "");
const inside = relative(resolve(import.meta.dir, "../.."), folder);
if (!args[0] || (!inside.startsWith("..") && !isAbsolute(inside)))
  throw new Error("Give a folder outside the repository");
const name = option("name", "result");
const eyes = option("eyes", "live") === "same" ? "same" : "live";
const most = Number(option("most", "75"));
const only = option("only", "").split(",").filter(Boolean);
const file = (s: Setup) => join(folder, "hunts", `${s.place}-${s.map}-${s.who}-${s.seed}.json`);

/** Whole hunts of Breakpalm, and the ways through all three giants. */
const SETUPS: Setup[] = [];
for (const who of ["person", "computer"] as const) {
  // Two of them run until the giant lies down.
  for (const seed of who === "person" ? [1, 2, 3, 4, 5, 6] : [5, 8])
    SETUPS.push({ place: "outside", who, seed, map: 0, most: seed > 5 ? 330 : most });
  // The giant with the wheel.
  SETUPS.push({ place: "outside", who, seed: 12, map: 1, most });
  // The first stretch is the same in all three, so each way in gets seeds of its own.
  for (const map of [0, 1, 2])
    for (const seed of who === "person" ? [1, 2] : [3])
      SETUPS.push({ place: "inside", who, seed: seed + 10 * map, map, most: 240 });
}

async function work(s: Setup) {
  // Nothing by chance: shaking is counted by its size, not drawn.
  Math.random = () => 0.5;
  const { record } = await import("./hunts");
  const { judge } = await import("./judge");
  let track: Track;
  if (!args.includes("--record") && existsSync(file(s))) {
    track = JSON.parse(readFileSync(file(s), "utf8"));
    for (const f of track.frames) {
      const { x, y, z } = f.gaze.at;
      f.gaze.at = new Vector3(x, y, z);
    }
  } else {
    track = record(s);
    writeFileSync(file(s), JSON.stringify(track));
  }
  return judge(track, eyes, args.includes("--phone") ? 390 / 844 : 16 / 9);
}

const share = (part: number, whole: number) => `${((100 * part) / (whole || 1)).toFixed(1)}%`;
const rank = (all: number[], k: number) =>
  all.toSorted((p, q) => p - q)[Math.min(all.length - 1, Math.floor(all.length * k))] ?? 0;

function row(all: Result[]) {
  const sum = (f: (r: Result) => number) => all.reduce((n, r) => n + f(r), 0);
  const top = (f: (r: Result) => number) => Math.max(0, ...all.map(f));
  const time = sum((r) => r.seconds);
  const still = all.flatMap((r) => r.still);
  const hits = all.flatMap((r) => r.hits);
  const duel = all.flatMap((r) => r.duel);
  const middle = (f: (d: Result["duel"][number]) => number) =>
    rank(
      duel.map(f).filter((v) => v !== null && Number.isFinite(v)),
      0.5,
    );
  const hands = sum((r) => r.handTime);
  const cost = all.flatMap((r) => r.cost);
  return {
    seconds: Math.round(time),
    "fight seconds": Math.round(sum((r) => r.fight)),
    "target in the picture": share(
      sum((r) => r.targetIn),
      sum((r) => r.fight),
    ),
    "target visible": share(
      sum((r) => r.targetSeen),
      sum((r) => r.fight),
    ),
    "hunter and target visible": share(
      sum((r) => r.bothSeen),
      sum((r) => r.fight),
    ),
    "target visible, without looking away": share(
      sum((r) => r.meantSeen),
      sum((r) => r.meant),
    ),
    "hunter hidden or outside": share(
      sum((r) => r.hidden),
      time,
    ),
    "longest hidden or outside, s": top((r) => r.hiddenLongest).toFixed(2),
    "longest outside, s": top((r) => r.outLongest).toFixed(2),
    "turn without input, worst deg/s": Math.round(rank(still, 1)),
    "turn without input, 99th deg/s": Math.round(rank(still, 0.99)),
    "time without input above 60 deg/s": share(still.filter((v) => v > 60).length, still.length),
    "against the hand, s a minute": !hands ? "-" : ((60 * sum((r) => r.against)) / time).toFixed(1),
    "against the hand, s": !hands ? "-" : sum((r) => r.against).toFixed(1),
    jumps: sum((r) => r.cuts),
    "jumps a minute": ((60 * sum((r) => r.cuts)) / time).toFixed(1),
    "hunter set elsewhere by the rules": sum((r) => r.set),
    "pictures of sweeping after them": sum((r) => r.sweep),
    "shake, s a minute": ((60 * sum((r) => r.shake)) / time).toFixed(1),
    "background at a hit, px a picture: middle": rank(hits, 0.5).toFixed(1),
    "background at a hit, 99th": rank(hits, 0.99).toFixed(1),
    "background at a hit, worst": rank(hits, 1).toFixed(1),
    "on foot near the target: hunter across": share(
      middle((d) => d.hunter),
      1,
    ),
    "target across": share(
      middle((d) => d.target),
      1,
    ),
    "hunter's height": share(
      middle((d) => d.tall),
      1,
    ),
    "lens away, m": middle((d) => d.far).toFixed(1),
    "angle of view, deg": middle((d) => d.fov).toFixed(0),
    "company before the hunter": share(
      sum((r) => r.covers),
      time,
    ),
    "company at the lens": share(
      sum((r) => r.close),
      time,
    ),
    "camera cost, ms: middle": rank(cost, 0.5).toFixed(3),
    "camera cost, ms: 99.9th": rank(cost, 0.999).toFixed(2),
    "camera cost, ms: worst": rank(cost, 1).toFixed(2),
    "drift of the replay, m": top((r) => r.drift),
  };
}

const one = args.indexOf("--one");
if (one >= 0) {
  const result = await work(SETUPS[Number(args[one + 1])]);
  writeFileSync(join(folder, "parts", `${name}-${args[one + 1]}.json`), JSON.stringify(result));
} else {
  for (const sub of ["hunts", "parts"]) mkdirSync(join(folder, sub), { recursive: true });
  const few = (s: Setup) =>
    s.place === "outside" ? [2, 3, 8, 12].includes(s.seed) : s.map === 0 && s.seed !== 2;
  const jobs = SETUPS.map((s, i) => ({ s, i })).filter(
    ({ s }) =>
      (args.includes("--all") || few(s)) &&
      only.every(
        (o) => o === s.place || o === s.who || o === String(s.map) || o === `seed${s.seed}`,
      ),
  );
  const todo = [...jobs];
  const failed: string[] = [];
  const pass = args.filter((a, i) => i > 0 && a !== "--once");
  await Promise.all(
    Array.from({ length: Number(option("once", "1")) }, async () => {
      for (let job = todo.shift(); job; job = todo.shift()) {
        const run = Bun.spawn(["bun", import.meta.path, folder, ...pass, "--one", String(job.i)], {
          stdout: "ignore",
          stderr: "pipe",
        });
        const text = await new Response(run.stderr).text();
        if ((await run.exited) !== 0) failed.push(`${file(job.s)}: ${text.slice(-600)}`);
      }
    }),
  );
  if (failed.length) throw new Error(failed.join("\n"));
  const results: Result[] = jobs.map(({ i }) =>
    JSON.parse(readFileSync(join(folder, "parts", `${name}-${i}.json`), "utf8")),
  );
  const table: Record<string, Record<string, unknown>> = {};
  for (const place of ["outside", "inside"])
    for (const wheel of [false, true])
      for (const who of ["person", "computer"]) {
        const all = results.filter(
          (r) =>
            r.place === place && r.who === who && wheel === (place === "outside" && r.map === 1),
        );
        if (all.length) table[`${place}${wheel ? " wheel" : ""}, ${who}`] = row(all);
      }
  const moments = results.flatMap((r) =>
    r.moments.map((m) => ({ place: r.place, who: r.who, map: r.map, seed: r.seed, ...m })),
  );
  const causes = results.map(({ place, who, seed, map, cutCauses, turned, lostBy }) => ({
    place,
    who,
    seed,
    map,
    cutCauses,
    turned,
    lostBy,
  }));
  writeFileSync(join(folder, `${name}.json`), JSON.stringify({ table, causes, moments }, null, 1));
  const names = Object.keys(table);
  const lines = Object.keys(Object.values(table)[0] ?? {}).map(
    (key) => `| ${key} | ${names.map((n) => table[n][key]).join(" | ")} |`,
  );
  process.stdout.write(
    `| | ${names.join(" | ")} |\n|${"---|".repeat(names.length + 1)}\n${lines.join("\n")}\n`,
  );
}
