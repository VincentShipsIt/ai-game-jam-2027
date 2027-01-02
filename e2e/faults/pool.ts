import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Kind } from "./detect";
import type { Played } from "./run";

export interface Job {
  map: number;
  seed: number;
  player: string;
  minutes: number;
  fps: number;
  commit?: string;
  kinds?: Kind[];
  look?: string;
  giant?: string;
  standard?: number;
}

/** Plays hunts side by side in several processes. The results keep the order of the jobs. */
export async function playAll(jobs: Job[], workers = Math.min(6, availableParallelism())) {
  const n = Math.max(1, Math.min(workers, jobs.length));
  const dir = mkdtempSync(join(tmpdir(), "faults-"));
  try {
    // Neighbouring jobs share a process, which then prepares the shapes of a giant once.
    const order = jobs.map((job, i) => ({ job, i }));
    const cut = (w: number) => Math.floor((w * jobs.length) / n);
    const shares = Array.from({ length: n }, (_, w) => order.slice(cut(w), cut(w + 1)));
    const done = await Promise.all(
      shares.map(async (share, w) => {
        const file = join(dir, `${w}.json`);
        writeFileSync(
          file,
          JSON.stringify(share.map(({ job }) => ({ ...job, look: job.look && resolve(job.look) }))),
        );
        const child = Bun.spawn([process.execPath, join(import.meta.dir, "worker.ts"), file], {
          stdout: "inherit",
          stderr: "inherit",
        });
        if ((await child.exited) !== 0) throw new Error("A worker failed");
        const played: Played[] = JSON.parse(readFileSync(`${file}.out`, "utf8"));
        return played.map((p, k) => [share[k].i, p] as const);
      }),
    );
    return done
      .flat()
      .sort((a, b) => a[0] - b[0])
      .map(([, p]) => p);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
