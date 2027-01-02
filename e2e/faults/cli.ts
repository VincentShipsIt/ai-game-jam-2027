// Finds where hunter, camera and cable go inside the drawn giant. See e2e/faults/README.md.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { NAMES } from "./drawn";
import { playersFor } from "./players";
import { parse } from "./replay";
import { again, badness, faultTable, type Played, play, show, showMeshes, summarize } from "./run";

const { values: o } = parseArgs({
  args: process.argv.slice(2),
  options: {
    map: { type: "string" },
    seeds: { type: "string", default: "2" },
    minutes: { type: "string", default: "3" },
    players: { type: "string" },
    fps: { type: "string", default: "60" },
    out: { type: "string", default: "test-results/faults" },
    replay: { type: "string" },
    meshes: { type: "boolean", default: false },
  },
});

const git = Bun.spawnSync(["git", "rev-parse", "--short=10", "HEAD"], { stderr: "ignore" });
const commit = git.success ? git.stdout.toString().trim() : "";
const out = resolve(o.out);
mkdirSync(out, { recursive: true });
const save = (name: string, data: unknown) => {
  const path = join(out, name);
  writeFileSync(path, JSON.stringify(data, null, 1));
  return path;
};

if (o.replay) {
  const replay = parse(readFileSync(o.replay, "utf8"));
  if (
    replay.commit &&
    commit &&
    !commit.startsWith(replay.commit) &&
    !replay.commit.startsWith(commit)
  )
    console.log(`Recorded on ${replay.commit}, played on ${commit}. The hunt may differ.`);
  const { hunt, meshes, unknown } = again(replay);
  if (unknown.length) console.log(`Unknown notes, ignored: ${unknown.join(", ")}`);
  console.log(show(summarize(hunt.map, [hunt])));
  console.log(`\nAll faults:\n${faultTable(hunt.faults)}`);
  if (o.meshes) console.log(showMeshes(meshes));
  console.log(`\nJSON: ${save("replay-faults.json", { commit, hunt, meshes })}`);
} else {
  const maps = o.map === undefined ? NAMES.map((_, i) => i) : o.map.split(",").map(Number);
  const rates = o.fps.split(",").map(Number);
  const seeds = Number(o.seeds);
  const minutes = Number(o.minutes);
  console.log(`Counted on commit ${commit || "unknown"}`);
  const report = [];
  for (const map of maps) {
    const played: Played[] = [];
    for (const fps of rates)
      for (const who of o.players?.split(",") ?? playersFor(map))
        for (let seed = 1; seed <= seeds; seed++)
          played.push(play(map, seed, who, minutes, { fps, commit }));
    const hunts = played.map((p) => p.hunt);
    const summary = summarize(map, hunts);
    const meshes = played[0].meshes;
    console.log(`\n${show(summary)}\n`);
    if (o.meshes) console.log(showMeshes(meshes));
    else {
      const used = meshes.filter((m) => m.used).length;
      console.log(`Meshes: ${used} used, ${meshes.length - used} left out (--meshes lists them)`);
    }
    const replays: string[] = [];
    for (const f of [...summary.worst].sort((a, b) => badness(b) - badness(a))) {
      const p = played.find((x) => x.hunt.faults.includes(f))!;
      const name = `replay-${map}-${f.player}-${f.seed}-${f.fps}.json`;
      if (replays.includes(name)) continue;
      writeFileSync(join(out, name), JSON.stringify(p.replay));
      replays.push(name);
    }
    report.push({ summary, meshes, replays, hunts });
  }
  console.log(`\nJSON: ${save("faults.json", { commit, giants: report })}`);
}
