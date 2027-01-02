import { Vector3 } from "three";
import type { Fighter } from "./fighter";
import type { Felled } from "./monsters";

/** The first thing people own here, on the shore where every hunt for Breakpalm begins. */
export const CAMP = {
  /** Between the two feet, so that the giant steps over it. */
  at: new Vector3(0, 0, -470),
  /** With this much wood it builds itself, as soon as somebody brings it this near. */
  needs: 5,
  near: 33,
  /** Seconds from the first log to the bell. */
  time: 3,
} as const;

/** What the town gets for the logs. They count once, however often somebody plays the opening again. */
export const woodFor = (hunts: number, held = 0): Felled =>
  hunts || !held ? {} : { "small-timber": held };

const LOG = {
  /** It jumps out of whoever carried it, and floats. */
  toss: 0.45,
  high: 2.2,
  /** Nearer than this it flies to the hunter, in `fly` seconds. */
  reach: 5,
  fly: 0.3,
};

export interface Log {
  readonly pos: Vector3;
  mood: "toss" | "float" | "fly" | "held";
  clock: number;
  readonly from: Vector3;
}

/** The wood that lies in the surf until the hunter runs past it. */
export class Logs {
  readonly all: Log[] = [];
  held = 0;

  drop(at: Vector3) {
    const from = at.clone();
    this.all.push({ pos: from.clone(), mood: "toss", clock: 0, from });
  }

  /** Returns how many reached the hunter in this step. */
  step(me: Fighter, dt: number) {
    let more = 0;
    for (const log of this.all) {
      log.clock += dt;
      if (log.mood === "toss") {
        const k = Math.min(1, log.clock / LOG.toss);
        log.pos.copy(log.from);
        log.pos.y = log.from.y * (1 - k) + LOG.high * 4 * k * (1 - k);
        if (k >= 1) this.set(log, "float");
      } else if (log.mood === "float") {
        if (Math.hypot(log.pos.x - me.pos.x, log.pos.z - me.pos.z) < LOG.reach && me.pos.y < 6)
          this.set(log, "fly");
      } else if (log.mood === "fly") {
        const k = Math.min(1, log.clock / LOG.fly);
        log.pos.lerpVectors(log.from, me.pos, k * k);
        log.pos.y += 1.2 * k;
        if (k < 1) continue;
        this.set(log, "held");
        more++;
      }
    }
    this.held += more;
    return more;
  }

  private set(log: Log, mood: Log["mood"]) {
    log.mood = mood;
    log.clock = 0;
    log.from.copy(log.pos);
  }
}
