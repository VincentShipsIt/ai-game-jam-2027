// Checks what a frame costs in numbers that are the same on every machine:
// bun run perf:guard [--write] [--scenes a,b] [folder]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { findMoments, graphics, launch, load, openStage, prepare, reason, serve } from "./browser";
import { ruleGrowth } from "./growth";
import { measureMemory } from "./memory";
import { choose, GIANTS, planFor } from "./scenes";
import { median } from "./stats";

interface Cost {
  calls: number;
  triangles: number;
  /** Kilobytes made per frame. */
  memory: number;
}
interface Limits {
  scenes: Record<string, Cost>;
  growth: Record<string, number>;
}

const FILE = join(import.meta.dir, "limits.json");
const ADVICE =
  "Find the cause rather than raise the limit. If something was added on purpose, run `bun run perf:guard --write`, commit the new limits, and write in the pull request what was added and what it costs.";
// Room over the highest of several runs. Repeated runs gave the same counts (2% covers rounding
// on other processors), memory within 3% and growth within 3%. Growth gets more room because
// another kind of processor can shift the ratio.
const MARGIN = { calls: 0.02, triangles: 0.02, memory: 0.1, growth: 0.2 };
const WRITING = 3;
const NAMES: Record<keyof Cost, string> = {
  calls: "draw calls",
  triangles: "triangles",
  memory: "KB made per frame",
};
const KEYS = Object.keys(NAMES) as (keyof Cost)[];

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { write: { type: "boolean", default: false }, scenes: { type: "string" } },
});
const writing = values.write;
const scenes = choose(values.scenes);
const limits: Limits = existsSync(FILE)
  ? JSON.parse(readFileSync(FILE, "utf8"))
  : { scenes: {}, growth: {} };
if (!writing && !existsSync(FILE)) {
  console.error("No limits yet. Write them with `bun run perf:guard --write`.");
  process.exit(1);
}

const failures: string[] = [];
const fail = (text: string) => {
  failures.push(text);
  console.log(`FAIL ${text}`);
};
function check(what: string, value: number, limit: number | undefined) {
  if (limit === undefined) fail(`${what} is ${value} and has no limit.`);
  else if (value > limit) fail(`${what} is ${value}, over the limit of ${limit}. ${ADVICE}`);
}
const up = (value: number, margin: number, digits = 0) =>
  Math.ceil(value * (1 + margin) * 10 ** digits) / 10 ** digits;

const began = performance.now();
const site = serve(positionals[0] ?? "dist");
const browser = await launch([
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  // Painting the game's textures through software 3D takes many seconds a page.
  "--disable-accelerated-2d-canvas",
  // When the optimizing compiler steps in depends on timing, and moves memory by up to 17%.
  "--js-flags=--no-opt",
]);
try {
  console.log(`Drawing with ${await graphics(browser)}`);
  const stage = await openStage(browser, {
    name: "guard",
    width: 320,
    height: 180,
    ratio: 1,
    phone: false,
  });
  for (const found of await findMoments(stage, site, scenes)) {
    const { name } = found.scene;
    if ("failed" in found) {
      fail(`${name}: ${found.failed}`);
      continue;
    }
    // Filling pixels in software is slow and changes none of these numbers.
    const plan = { ...planFor(found.step), countOnly: true };
    const once = async (): Promise<Cost> => {
      await load(stage, site, found.scene, found.seed);
      await prepare(stage, plan);
      const { bytes, played } = await measureMemory(stage, plan, false);
      return {
        calls: Math.max(...played.frames.calls),
        triangles: Math.round(Math.max(...played.frames.triangles)),
        memory: Math.round(bytes / 1024),
      };
    };
    try {
      const runs = [await once()];
      const limit = limits.scenes[name];
      // Memory is sampled. A single high sample is asked again before it counts.
      const again = writing ? WRITING - 1 : limit && runs[0].memory > limit.memory ? 2 : 0;
      for (let i = 0; i < again; i++) runs.push(await once());
      const pick = (k: keyof Cost) => runs.map((r) => r[k]);
      const cost: Cost = {
        calls: Math.max(...pick("calls")),
        triangles: Math.max(...pick("triangles")),
        memory: writing ? Math.max(...pick("memory")) : median(pick("memory")),
      };
      console.log(
        `${name.padEnd(18)} ${KEYS.map((k) => `${NAMES[k]} ${cost[k]}${writing ? ` [${pick(k).join(" ")}]` : ` / ${limit?.[k] ?? "-"}`}`).join(", ")}`,
      );
      if (writing)
        limits.scenes[name] = {
          calls: up(cost.calls, MARGIN.calls),
          triangles: up(cost.triangles, MARGIN.triangles),
          memory: up(cost.memory, MARGIN.memory),
        };
      else for (const k of KEYS) check(`${name}: ${NAMES[k]}`, cost[k], limit?.[k]);
    } catch (e) {
      fail(`${name}: ${reason(e)}`);
    }
  }
} finally {
  await browser.close();
  site.stop();
}

if (!values.scenes)
  for (const [map, giant] of GIANTS.entries()) {
    const once = () => Math.round(ruleGrowth(map) * 100) / 100;
    const limit = limits.growth[giant];
    let ratio = once();
    if (writing) {
      const runs = [ratio, once()];
      console.log(`${giant.padEnd(18)} rule step growth 1x to 4x [${runs.join(" ")}]`);
      limits.growth[giant] = up(Math.max(...runs), MARGIN.growth, 2);
      continue;
    }
    // A busy machine can bend one measurement.
    if (limit !== undefined && ratio > limit) ratio = median([ratio, once(), once()]);
    console.log(`${giant.padEnd(18)} rule step growth 1x to 4x ${ratio} / ${limit ?? "-"}`);
    check(`${giant}: growth of a rule step from 1x to 4x the company`, ratio, limit);
  }

if (writing && !failures.length) {
  writeFileSync(FILE, `${JSON.stringify(limits, null, 2)}\n`);
  console.log("Wrote e2e/perf/limits.json");
}
console.log(`Took ${Math.round((performance.now() - began) / 1000)} s.`);
if (failures.length) {
  console.error(`${failures.length} failed.`);
  process.exit(1);
}
