import {
  type EndingName,
  type HuntReport,
  KILLERS,
  MOVES,
  STEPS,
  type StepName,
  WEAPONS,
} from "./format";

/**
 * An event of the rules, read loosely: fights that are still being built bring events and fields
 * of their own, and those must not break the counting.
 */
export interface Heard {
  readonly type: string;
  readonly who?: unknown;
  readonly move?: unknown;
  readonly hit?: unknown;
  readonly caught?: unknown;
  readonly by?: unknown;
  readonly why?: unknown;
  readonly choice?: unknown;
}
export interface Hunter {
  readonly id: number;
  readonly hook: unknown;
}

export const bit = (step: StepName) => 1 << STEPS.indexOf(step);
const HOOK = bit("hook");
const CUT = bit("cut");
const PLATE = bit("plate");
const OPEN = bit("open");
const HEART = bit("heart");
const FELL = bit("fell");

const index = (names: readonly string[]) => new Map(names.map((name, i) => [name as unknown, i]));
const MOVE = index(MOVES);
const KILLER = index(KILLERS);
const STRIKE = MOVES.indexOf("strike");
const HAUL = MOVES.indexOf("haul");
const UNKNOWN = KILLERS.indexOf("unknown");
const INSIDE = KILLERS.indexOf("inside");
/** Seconds without input before the time counts as idle. */
const PATIENCE = 1;

export const weaponOf = (name: unknown) => WEAPONS.find((w) => w === name) ?? "hook";

/** One hunt as it is counted. */
export class Hunt {
  readonly report: HuntReport;
  /** The steps this hunt reached. */
  steps = 0;
  /** Grows with every change. */
  changes = 1;
  /** The fight has moves that begin. Their blows are not counted again as strikes. */
  hasMoves = false;
  /** What hurt the hunter last. */
  killer = -1;
  private still = 0;
  private x = 0;
  private y = 0;
  private z = 0;

  constructor(n: number, map: number, weapon: unknown = "hook") {
    this.report = {
      n,
      map,
      ending: "going",
      weapon: weaponOf(weapon),
      outside: 0,
      within: 0,
      idle: 0,
      plates: 0,
      moves: MOVES.map(() => 0),
      deaths: Array.from({ length: KILLERS.length }, () => 0),
      lowered: 0,
      firstDrop: 0,
    };
  }
  get isGoing() {
    return this.report.ending === "going";
  }
  end(ending: EndingName) {
    if (!this.isGoing) return;
    this.report.ending = ending;
    this.changes++;
  }
  /** Time passed in the fight. `x`, `y` and `z` say where the hunter looks. */
  pass(seconds: number, isInside: boolean, isHeld: boolean, x: number, y: number, z: number) {
    if (seconds <= 0) return;
    const r = this.report;
    if (isInside) r.within += seconds;
    else r.outside += seconds;
    const hasTurned = Math.abs(x - this.x) + Math.abs(y - this.y) + Math.abs(z - this.z) > 1e-4;
    this.x = x;
    this.y = y;
    this.z = z;
    if (isHeld || hasTurned) this.still = 0;
    else {
      this.still += seconds;
      if (this.still > PATIENCE) r.idle += Math.min(seconds, this.still - PATIENCE);
    }
    this.changes++;
  }
  lower(times: number) {
    const r = this.report;
    if (r.lowered === 0) r.firstDrop = r.outside + r.within;
    r.lowered += times;
    this.changes++;
  }
  hurt(by: unknown, otherwise: number) {
    this.killer = KILLER.get(by) ?? otherwise;
  }
  die(otherwise: number) {
    this.report.deaths[this.killer < 0 ? otherwise : this.killer]++;
    this.killer = -1;
    this.changes++;
  }
  move(i: number | undefined) {
    if (i === undefined) return;
    this.report.moves[i]++;
    this.changes++;
  }
}

/** What happened outside in one step. */
export function hearOutside(hunt: Hunt, events: readonly Heard[], me: Hunter) {
  if (!hunt.isGoing) return;
  for (let i = 0; i < events.length && !hunt.hasMoves; i++)
    if (events[i].type === "begin") hunt.hasMoves = true;
  for (let i = 0; i < events.length && hunt.isGoing; i++) {
    const e = events[i];
    const mine = e.who === me.id;
    switch (e.type) {
      case "hook":
        // Outside, this event does not say whose hook it is.
        if (e.who === undefined ? me.hook : mine) hunt.steps |= HOOK;
        break;
      case "begin":
        if (mine) hunt.move(MOVE.get(e.move));
        break;
      case "blow":
        if (mine) hunt.steps |= CUT;
        break;
      case "strike":
        if (!mine) break;
        if (!hunt.hasMoves) hunt.move(STRIKE);
        if (e.hit === true) hunt.steps |= CUT;
        break;
      case "haul":
        if (!mine) break;
        if (!hunt.hasMoves) hunt.move(HAUL);
        if (e.caught === true) hunt.steps |= CUT;
        break;
      case "rip":
        hunt.report.plates++;
        hunt.steps |= PLATE;
        hunt.changes++;
        break;
      case "hurt":
        if (mine) hunt.hurt(e.by, UNKNOWN);
        break;
      case "fell":
        if (mine) hunt.die(UNKNOWN);
        break;
      case "won":
        hunt.steps |= OPEN;
        break;
      case "lost":
        if (e.why === "town" || e.why === "company") hunt.end(e.why);
        break;
    }
  }
}

/** What happened inside the giant in one step. Moves and plates are only counted outside. */
export function hearInside(hunt: Hunt, events: readonly Heard[], me: Hunter) {
  if (!hunt.isGoing) return;
  for (let i = 0; i < events.length && hunt.isGoing; i++) {
    const e = events[i];
    const mine = e.who === me.id;
    switch (e.type) {
      case "hurt":
        if (mine) hunt.hurt(e.by, INSIDE);
        break;
      case "fell":
        if (mine) hunt.die(INSIDE);
        break;
      case "kneel":
        hunt.steps |= HEART;
        break;
      case "end":
        if (e.choice !== "take" && e.choice !== "spare") break;
        hunt.steps |= FELL;
        hunt.end(e.choice);
        break;
      case "lost":
        hunt.end("inside");
        break;
    }
  }
}
