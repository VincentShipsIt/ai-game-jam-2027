import { readFileSync, writeFileSync } from "node:fs";
import { loadLook } from "./custom";
import type { Job } from "./pool";
import { play } from "./run";
import { standard } from "./standard";

const file = process.argv[2];
const jobs: Job[] = JSON.parse(readFileSync(file, "utf8"));
const make = jobs[0]?.look ? (await loadLook(jobs[0].look)).make : undefined;
if (jobs[0]?.standard) standard(jobs[0].standard);
const played = jobs.map((j) =>
  play(j.map, j.seed, j.player, j.minutes, {
    fps: j.fps,
    commit: j.commit,
    kinds: j.kinds,
    make,
    giant: j.giant,
  }),
);
writeFileSync(`${file}.out`, JSON.stringify(played));
