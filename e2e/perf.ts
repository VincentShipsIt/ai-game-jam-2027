// What one frame costs against 300 frames a second:
// bun run perf [folder ...] [--scenes a,b] [--sizes 1920x1080,phone] [--repeats n] [--json file] [--full] [--slow]
import { writeFileSync } from "node:fs";
import { availableParallelism, loadavg } from "node:os";
import { parseArgs } from "node:util";
import {
  findMoments,
  graphics,
  isSoftware,
  launch,
  load,
  openStage,
  play,
  prepare,
  type Reached,
  reason,
  type Site,
  type Size,
  type Stage,
  serve,
  throttle,
  type Unreached,
} from "./perf/browser";
import { measureMemory } from "./perf/memory";
import type { Played } from "./perf/page";
import { cardLoad, Quiet } from "./perf/quiet";
import {
  type Growth,
  isMeasured,
  type Load,
  type Measured,
  print,
  type Report,
  type Row,
} from "./perf/report";
import { choose, GIANTS, LONG, MIXED, planFor, type Scene } from "./perf/scenes";
import { apart, BUDGET, fastest, median, summarise } from "./perf/stats";

/** How many of the heaviest scenes also run at the other sizes. */
const FEW = 2;
/** Fewer repeats for the extra measurements of `--full` keep that run shorter. */
const EXTRA = 3;

const desk = (width: number, height: number): Size => ({
  name: `${width}x${height}`,
  width,
  height,
  ratio: 1,
  phone: false,
});
const PHONE: Size = {
  name: "phone 390x844 at 3x with touch: this computer's processor slowed 4x, with this computer's graphics card",
  width: 390,
  height: 844,
  ratio: 3,
  phone: true,
};
function sizeOf(text: string): Size {
  if (text === "phone" || text === "390x844") return PHONE;
  const m = /^(\d+)x(\d+)$/.exec(text);
  if (!m) throw new Error(`"${text}" is no size. Write 1920x1080 or phone.`);
  return desk(Number(m[1]), Number(m[2]));
}

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}

function options() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: {
        scenes: { type: "string" },
        sizes: { type: "string" },
        repeats: { type: "string" },
        json: { type: "string" },
        full: { type: "boolean", default: false },
        slow: { type: "boolean", default: false },
      },
    });
    const repeats = Number(values.repeats ?? 5);
    if (!Number.isInteger(repeats) || repeats < 1)
      throw new Error("--repeats takes a whole number from 1.");
    const scenes = choose(values.scenes);
    const sizes = values.sizes
      ? values.sizes.split(",").map(sizeOf)
      : values.full
        ? [desk(1920, 1080), desk(3440, 1440), desk(1280, 720), PHONE]
        : [desk(1920, 1080)];
    const sites = (positionals.length ? positionals : ["dist"]).map(serve);
    return { values, repeats, scenes, sizes, sites };
  } catch (e) {
    return stop(reason(e));
  }
}
const { values, repeats, scenes, sizes, sites } = options();
if (new Set(sites.map((s) => s.name)).size < sites.length)
  for (const [i, s] of sites.entries()) s.name = `${i + 1}:${s.name}`;

const now = (): Load => ({ cpu: loadavg(), cores: availableParallelism(), card: cardLoad() });
const before = now();
const began = performance.now();
const quiet = new Quiet();

const browser = await launch([
  ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
  "--ignore-gpu-blocklist",
  "--enable-precise-memory-info",
  "--disable-gpu-vsync",
  "--disable-frame-rate-limit",
]);
const card = await graphics(browser);
if (!card || isSoftware(card)) {
  await browser.close();
  stop(
    `No times measured: ${card ? `this browser draws in software (${card})` : "this browser has no WebGL 2"}. Times need a graphics card. \`bun run perf:guard\` works without one.`,
  );
}
console.error(`Measuring on ${card}`);

interface Job {
  site: Site;
  found: Reached | Unreached;
  company?: number;
  runs: Played[];
  busy: number;
  failed?: string;
  memory?: { bytes: number; gc?: { count: number; longest: number } };
}
const job = (site: Site, found: Reached | Unreached, company?: number): Job => ({
  site,
  found,
  company,
  runs: [],
  busy: 0,
  failed: "failed" in found ? found.failed : undefined,
});

/** Seconds spent on each part of the run. */
const spent: Record<string, number> = {};
async function spend<T>(part: string, work: () => Promise<T>) {
  const from = performance.now();
  try {
    return await work();
  } finally {
    spent[part] = (spent[part] ?? 0) + (performance.now() - from) / 1000;
  }
}

async function open(stage: Stage, j: Job) {
  const f = j.found as Reached;
  const plan = planFor(f.step);
  await spend("loading pages", () => load(stage, j.site, f.scene, f.seed, j.company));
  await spend("skipping and warming up", () => prepare(stage, plan));
  return plan;
}

async function pass(stage: Stage, size: Size, j: Job, pattern: number[]) {
  if (j.failed) return;
  try {
    // Asked before the page loads, while none of our own frames are on the card.
    const busy = await quiet.wait();
    const plan = await open(stage, j);
    if (size.phone) await throttle(stage, 4);
    j.runs.push(await spend("drawing frames", () => play(stage, plan, pattern)));
    if (busy) j.busy++;
  } catch (e) {
    j.failed = reason(e);
  } finally {
    if (size.phone) await throttle(stage, 1);
  }
}

function shuffled<T>(items: T[]) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const k = Math.floor(Math.random() * (i + 1));
    [out[i], out[k]] = [out[k], out[i]];
  }
  return out;
}

interface How {
  repeats: number;
  control: boolean;
  pattern: number[];
  memory: boolean;
}

/** Runs every job once per round in random order, so that all of them share the same load. */
async function measure(stage: Stage, size: Size, jobs: Job[], how: How) {
  const twinOf = how.control ? jobs.find((j) => !j.failed) : undefined;
  const twin = twinOf && job(twinOf.site, twinOf.found, twinOf.company);
  const all = twin ? [...jobs, twin] : jobs;
  for (let r = 0; r < how.repeats; r++)
    for (const j of shuffled(all)) await pass(stage, size, j, how.pattern);
  if (how.memory)
    for (const j of jobs.filter((x) => !x.failed))
      try {
        const plan = await open(stage, j);
        const { bytes, gc } = await spend("memory", () => measureMemory(stage, plan, true));
        j.memory = { bytes, gc };
      } catch (e) {
        j.failed = `memory run: ${reason(e)}`;
      }
  return jobs.map((j) => {
    const row = rowOf(j, size);
    if (j === twinOf && twin && !twin.failed && isMeasured(row)) {
      const frame = median(fastest(twin.runs.map((p) => p.frames.blocks)));
      row.control = { frame, apart: apart(frame, row.times.frame.median) };
    }
    return row;
  });
}

function rowOf(j: Job, size: Size): Row {
  const id = { scene: j.found.scene.name, build: j.site.name, size: size.name };
  if (j.failed || "failed" in j.found) return { ...id, failed: j.failed ?? "not found" };
  const { programs, geometries, textures, width, height } = j.runs[0];
  return {
    ...id,
    about: j.found.scene.about,
    seed: j.found.seed,
    moment: j.found.what,
    at: j.found.step / 60,
    company: j.found.company,
    repeats: j.runs.length,
    busy: j.busy,
    programs,
    geometries,
    textures,
    width,
    height,
    ...summarise(j.runs.map((r) => r.frames)),
    ...j.memory,
  };
}

const say = (text: string) =>
  console.error(
    `[${String(Math.round((performance.now() - began) / 1000)).padStart(4)} s] ${text}`,
  );

const rows: Row[] = [];
const growth: Growth[] = [];
const notes: string[] = [];
const extra = values.repeats ? repeats : EXTRA;
if (before.card === null)
  notes.push("This system does not tell how busy the graphics card is, so that check was skipped.");
else notes.push('"busy": repeats that began while other programs used 10% or more of the card.');
if (repeats < 2) notes.push("One repeat cannot tell noise from cost.");
else notes.push('"noise": the odd and the even repeats differ by more than 10%.');
if ((values.full || sizes.length > 1) && extra < repeats)
  notes.push(`Growth and the other sizes use ${extra} repeats.`);
notes.push(
  'Sound is off in these runs. "would lighten picture": the game\'s own quality control would step down.',
);
if (sites.length === 1)
  notes.push(
    `With one build, the control runs on the first scene at each size${values.full ? " and in growth" : ""}.`,
  );
if (!values.full) notes.push("`--full` adds growth with the company and three more sizes.");

try {
  const stage = await openStage(browser, sizes[0]);
  say("Finding the moments");
  const found: (Reached | Unreached)[][] = [];
  for (const site of sites)
    found.push(await spend("finding moments", () => findMoments(stage, site, scenes)));
  const jobsFor = (i: number) => sites.map((site, k) => job(site, found[k][i]));
  const measureAll = async (at: Stage, size: Size, list: number[], memory: boolean) => {
    let controlled = false;
    for (const i of list) {
      say(`${scenes[i].name} at ${size.name}`);
      const how = {
        repeats: memory ? repeats : extra,
        control: sites.length > 1 || !controlled,
        pattern: MIXED,
        memory,
      };
      const got = await measure(at, size, jobsFor(i), how);
      controlled ||= got.some((r) => isMeasured(r) && r.control);
      rows.push(...got);
    }
  };
  await measureAll(stage, sizes[0], [...scenes.keys()], true);

  const weight = (i: number) =>
    Math.max(
      -1,
      ...rows
        .filter(isMeasured)
        .filter((r) => r.scene === scenes[i].name)
        .map((r) => r.times.frame.median),
    );
  const ranked = [...scenes.keys()]
    .filter((i) => weight(i) >= 0)
    .sort((a, b) => weight(b) - weight(a));

  const grow = async (giant: string, scene: Scene, i: number) => {
    say(`${scene.name} with 1x, 2x and 4x the company`);
    const jobs: { times: number; j: Job }[] = [];
    for (const [k, site] of sites.entries()) {
      const base = found[k][i];
      if ("failed" in base) continue;
      jobs.push({ times: 1, j: job(site, base) });
      for (const times of [2, 4]) {
        const company = base.company * times;
        const [f] = await spend("finding moments", () =>
          findMoments(stage, site, [scene], company),
        );
        const deaf = !("failed" in f) && f.company !== company;
        const known = deaf ? { scene, failed: "this build does not know `?company`" } : f;
        jobs.push({ times, j: job(site, known, company) });
      }
    }
    const got = await measure(
      stage,
      sizes[0],
      jobs.map((x) => x.j),
      { repeats: extra, control: true, pattern: [LONG], memory: false },
    );
    for (const site of sites) {
      const steps = jobs.flatMap((x, n) =>
        x.j.site === site ? [{ times: x.times, row: got[n] }] : [],
      );
      if (steps.length) growth.push({ giant, scene: scene.name, build: site.name, steps });
    }
  };
  for (const [giant, name] of values.full ? GIANTS.entries() : []) {
    const i = ranked.find((k) => scenes[k].giant === giant && scenes[k].grows);
    if (i !== undefined) await grow(name, scenes[i], i);
  }
  if (growth.length)
    notes.push(
      "Growth uses each giant's heaviest scene on the shore: `?company` changes how many fight there, and inside only how many lives you have.",
    );
  await stage.context.close();

  const others = values.sizes ? [...scenes.keys()] : ranked.slice(0, FEW);
  if (!values.sizes && sizes.length > 1 && others.length)
    notes.push(
      `Other sizes show the ${others.length} heaviest scenes. Memory is measured at ${sizes[0].name}.`,
    );
  for (const size of sizes.slice(1)) {
    const next = await openStage(browser, size);
    await measureAll(next, size, others, false);
    await next.context.close();
  }
} finally {
  await browser.close();
  for (const s of sites) s.stop();
}

const drawn = rows.find((r): r is Measured => isMeasured(r) && r.size === PHONE.name);
if (drawn)
  notes.push(`The phone run draws ${drawn.width}x${drawn.height} pixels, the game's own limit.`);

const after = now();
if ([before, after].some((l) => l.cpu[0] > l.cores))
  notes.unshift("NOISY: this computer had more work than cores during the run.");

const report: Report = {
  graphics: card,
  budget: BUDGET,
  repeats,
  builds: sites.map((s) => s.name),
  before,
  after,
  seconds: (performance.now() - began) / 1000,
  waited: quiet.waited / 1000,
  spent,
  rows,
  growth,
  notes,
};
if (values.json) writeFileSync(values.json, `${JSON.stringify(report, null, 2)}\n`);
print(report, values.slow);
