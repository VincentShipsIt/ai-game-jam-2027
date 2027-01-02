// Finds where hunter, camera and cable go inside the drawn giant. See e2e/faults/README.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { World } from "../../src/sim/world";
import { drawCustom, loadLook } from "./custom";
import { Drawn, makeLook, NAMES } from "./drawn";
import { FIT_HEAD, fit, fitRows } from "./fit";
import { playersFor } from "./players";
import { parse } from "./replay";
import { again, faultTable, type Played, play, show, showMeshes, summarize, table } from "./run";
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
    look: { type: "string" },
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

const maps =
  o.map === undefined ? (custom ? [0] : NAMES.map((_, i) => i)) : o.map.split(",").map(Number);

if (o.replay) {
  const replay = parse(readFileSync(o.replay, "utf8"));
  if (
    replay.commit &&
    commit &&
    !commit.startsWith(replay.commit) &&
    !replay.commit.startsWith(commit)
  )
    console.log(`Recorded on ${replay.commit}, played on ${commit}. The hunt may differ.`);
  const { hunt, meshes, unknown } = again(replay, {
    fps: o.fps ? Number(o.fps) : undefined,
    make: custom?.make,
  });
  if (unknown.length) console.log(`Unknown notes, ignored: ${unknown.join(", ")}`);
  console.log(show(summarize(hunt.map, [hunt]), [hunt]));
  console.log(`\nAll faults:\n${faultTable(hunt.faults)}`);
  if (o.meshes) console.log(showMeshes(meshes));
  console.log(`\nJSON: ${save("replay-faults.json", { commit, hunt, meshes })}`);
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
  for (const map of maps) {
    const played: Played[] = [];
    const who = fixed?.players[map] ?? o.players?.split(",") ?? playersFor(map);
    for (const fps of rates)
      for (const name of who)
        for (let seed = 1; seed <= seeds; seed++)
          played.push(play(map, seed, name, minutes, { fps, commit, make: custom?.make }));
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
    for (const [i] of summary.worst) {
      const { hunt, replay } = played[i];
      const name = `replay-${map}-${hunt.player}-${hunt.seed}-${hunt.fps}.json`;
      writeFileSync(join(out, name), JSON.stringify(replay));
      replays[i] = name;
    }
    const { fits } = compare(map);
    report.push({ summary, meshes, replays, boxes: fits, hunts });
  }
  console.log(
    `\nJSON: ${save("faults.json", { commit, standard: fixed ? Number(o.standard) : null, giants: report })}`,
  );
}
