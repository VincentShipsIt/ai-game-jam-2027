// Finds where hunter, camera and cable go inside the drawn giant. See e2e/faults/README.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { readReplay } from "../../src/replay";
import { World } from "../../src/sim/world";
import { drawCustom, loadLook } from "./custom";
import { Drawn, makeLook, NAMES } from "./drawn";
import { FIT_HEAD, fit, fitRows } from "./fit";
import { playersFor } from "./players";
import { type Job, playAll } from "./pool";
import { mark } from "./replay";
import {
  again,
  badness,
  byPerson,
  faultTable,
  type Hunt,
  replayName,
  show,
  showMeshes,
  summarize,
  table,
  told,
} from "./run";
import { LATEST, standard } from "./standard";

const args = process.argv
  .slice(2)
  .map((a, i, all) =>
    a === "--standard" && !/^\d+$/.test(all[i + 1] ?? "") ? `--standard=${LATEST}` : a,
  );
const { values: o } = parseArgs({
  args,
  options: {
    map: { type: "string" },
    seeds: { type: "string" },
    minutes: { type: "string" },
    players: { type: "string" },
    fps: { type: "string" },
    standard: { type: "string" },
    out: { type: "string", default: "test-results/faults" },
    replay: { type: "string" },
    meshes: { type: "boolean", default: false },
    boxes: { type: "boolean", default: false },
    company: { type: "boolean", default: false },
    look: { type: "string" },
    film: { type: "string" },
    worst: { type: "string", default: "5" },
    at: { type: "string" },
    workers: { type: "string" },
    engine: { type: "string" },
  },
});

const fixed = o.standard === undefined ? null : standard(Number(o.standard));
if (fixed && (o.seeds || o.minutes || o.players || o.fps))
  throw new Error("--standard fixes seeds, minutes, players and fps");

const git = Bun.spawnSync(["git", "rev-parse", "--short=10", "HEAD"], { stderr: "ignore" });
const commit = git.success ? git.stdout.toString().trim() : "";
const out = resolve(o.out);
mkdirSync(out, { recursive: true });
const save = (name: string, data: unknown) => {
  const path = join(out, name);
  writeFileSync(path, JSON.stringify(data, null, 1));
  return path;
};
const custom = o.look ? await loadLook(o.look) : null;

function compare(map: number) {
  const g = new World(1, map).giant;
  const { frame, drawn } = custom
    ? drawCustom(custom, g)
    : { frame: g, drawn: new Drawn(g, (s) => makeLook(s, g), `map${map}`) };
  const fits = fit(drawn, frame.parts, frame.plates ?? []);
  console.log(`\n== ${custom?.name ?? NAMES[map]}: drawn surface against the boxes, metres ==`);
  console.log(table(FIT_HEAD, fitRows(fits)));
  return { fits, meshes: drawn.listed };
}

/** The worst faults of hunter and camera, or of any kind when those are missing. */
function pick(hunts: Hunt[], n: number) {
  const all = hunts.flatMap((h) => h.faults).sort((a, b) => badness(b) - badness(a));
  const main = all.filter((f) => f.kind === "hunter" || f.kind === "camera");
  return (main.length ? main : all).slice(0, n);
}

const maps =
  o.map === undefined ? (custom ? [0] : NAMES.map((_, i) => i)) : o.map.split(",").map(Number);

if (o.replay) {
  const text = readFileSync(o.replay, "utf8");
  const replay = readReplay(text);
  if (
    replay.commit &&
    commit &&
    !commit.startsWith(replay.commit) &&
    !replay.commit.startsWith(commit)
  )
    console.log(`Recorded on ${replay.commit}, played on ${commit}. The hunt may differ.`);
  const more = told(o.replay);
  if (o.fps) more.fps = Number(o.fps);
  const inBrowser = o.engine ? o.engine === "chromium" : byPerson(o.replay) && !custom;
  if (inBrowser)
    console.log("Checking in Chromium, where this hunt was saved (--engine bun skips that).");
  const { hunt, meshes } = inBrowser
    ? await (await import("./browser")).againInBrowser(text, {
        fps: more.fps,
        player: more.player ?? "person",
      })
    : again(text, { ...more, make: custom?.make });
  console.log(show(summarize(hunt.map, [hunt]), [hunt]));
  console.log(`\nAll faults:\n${faultTable(hunt.faults)}`);
  if (o.meshes) console.log(showMeshes(meshes));
  console.log(`\nJSON: ${save("replay-faults.json", { commit, hunt, meshes })}`);
  if (o.film) {
    const { film } = await import("./film");
    const at = o.at?.split(",").map(Number);
    const faults = at
      ? hunt.faults.filter((f) => at.includes(f.step))
      : pick([hunt], Number(o.worst));
    await film([{ replay: text, faults }], o.film);
  }
} else if (o.company) {
  const { showCompany, watchCompany } = await import("./company");
  const report = [];
  for (const map of maps) {
    const all = [];
    for (const who of o.players?.split(",") ?? ["bot"])
      for (let seed = 1; seed <= Number(o.seeds ?? 2); seed++)
        all.push(watchCompany(map, seed, who, Number(o.minutes ?? 1)));
    console.log(`\n${showCompany(map, all)}`);
    report.push(...all);
  }
  console.log(`\nJSON: ${save("company.json", { commit, hunts: report })}`);
} else if (o.boxes || custom?.frame) {
  const all = maps.map((map) => ({ map, ...compare(map) }));
  if (o.meshes) for (const a of all) console.log(showMeshes(a.meshes));
  console.log(`\nJSON: ${save("boxes.json", { commit, giants: all })}`);
} else {
  const rates = fixed ? [fixed.fps] : (o.fps ?? "60").split(",").map(Number);
  const seeds = fixed?.seeds ?? Number(o.seeds ?? 2);
  const minutes = fixed?.minutes ?? Number(o.minutes ?? 3);
  console.log(`Counted on commit ${commit || "unknown"}${fixed ? `, standard ${o.standard}` : ""}`);
  const report = [];
  const jobs: Job[] = [];
  for (const map of maps)
    for (const fps of rates)
      for (const player of fixed?.players[map] ?? o.players?.split(",") ?? playersFor(map))
        for (let seed = 1; seed <= seeds; seed++)
          jobs.push({
            map,
            seed,
            player,
            minutes,
            fps,
            commit,
            look: o.look,
            standard: fixed ? Number(o.standard) : undefined,
          });
  const everything = await playAll(jobs, o.workers ? Number(o.workers) : undefined);
  for (const map of maps) {
    const played = everything.filter((p) => p.hunt.map === map);
    const hunts = played.map((p) => p.hunt);
    const summary = summarize(map, hunts, custom?.name);
    const meshes = played[0].meshes;
    console.log(`\n${show(summary, hunts)}\n`);
    if (o.meshes) console.log(showMeshes(meshes));
    else {
      const used = meshes.filter((m) => m.used).length;
      console.log(`Meshes: ${used} used, ${meshes.length - used} left out (--meshes lists them)`);
    }
    const replays: Record<number, string> = {};
    for (const [i, j] of summary.worst) {
      if (replays[i]) continue;
      const { hunt, replay } = played[i];
      const name = replayName(hunt);
      // `?replay` in the game opens it shortly before its worst fault.
      writeFileSync(join(out, name), mark(replay, hunt.faults[j]));
      replays[i] = name;
    }
    const { fits } = compare(map);
    report.push({ summary, meshes, replays, boxes: fits, hunts });
  }
  console.log(
    `\nJSON: ${save("faults.json", { commit, standard: fixed ? Number(o.standard) : null, giants: report })}`,
  );
  if (o.film) {
    const { film } = await import("./film");
    const chosen = pick(
      everything.map((p) => p.hunt),
      Number(o.worst),
    );
    await film(
      everything
        .map((p) => ({ replay: p.replay, faults: chosen.filter((f) => p.hunt.faults.includes(f)) }))
        .filter((j) => j.faults.length),
      o.film,
    );
  }
}
