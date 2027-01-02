import { Vector3 } from "three";
import { CAMP, Logs } from "./camp";
import type { Fighter, Input } from "./fighter";
import type { Giant, Plate } from "./giant";
import { RUNTS, Runts } from "./runts";
import type { Move } from "./weapons";
import type { World } from "./world";

/** Seconds from the start of the opening, and metres. */
export const OPENING = {
  /** Where the hunter sets out, in front of the quay and as far from the camp as the run is long. */
  start: CAMP.at.z + 110,
  /** The company waits this far behind its usual place, and before the camp stands it comes no nearer. */
  company: 198,
  hold: 45,
  /** Breakpalm comes up from this far under its usual height, in `rise` seconds. */
  under: 74,
  rise: 2.9,
  /** Its first hand leaves the water after this, and comes down 1.6 s later. */
  wait: 1.4,
  /** The hunter runs by themself until the first key, or until this. */
  runs: 6.5,
  /** The small ones come out of the water. */
  runts: 5.2,
  /** The rest of them come up this long after the camp was begun. */
  rest: 4.2,
  /** Whoever has not brought the wood by then finds that the company did. */
  past: 28,
  /** So does whoever has run this far past the place. */
  beyond: 30,
  /** On the giant this long counts as having been there. */
  clung: 0.4,
  /** Blows on the first plate before the way off is shown, or seconds. */
  blows: 3,
  stays: 6,
  /** Another plate has to be this much nearer before the light moves over to it. */
  sways: 14,
  /** The first blow after it was left comes from a hand. After this the feet strike too. */
  hand: 15,
  /** At the latest then it strikes back, also at someone who never came. */
  patience: 75,
} as const;

export type OpeningEvent =
  /** The first knuckle comes down in the surf. */
  | { type: "surf"; at: Vector3 }
  /** The camp begins to stand, and its bell says that it is done. */
  | { type: "camp" }
  | { type: "bell" }
  /** A log reached the hunter. */
  | { type: "wood"; at: Vector3 }
  /** A blow met one of the small ones. */
  | { type: "swat"; who: number; move: Move; at: Vector3; weight: number; fell: boolean };

/** On the side of the land, so that the camp and the giant behind it are the first thing to see. */
export const HERE = new Vector3(-3.5, 0, 14);

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/**
 * The first minute of a first visit, laid over the same hunt. It has no random source of its own
 * and everything in it follows from the steps and the inputs, so a saved hunt replays it.
 */
export class Opening {
  time = 0;
  /** The player has taken over. Until then the hunter runs toward the giant. */
  isSteered = false;
  /**
   * First the run with the small ones and their wood, then the camp that it builds, then the first
   * plate, until the player has left the giant once. After that it is the hunt with all its rules.
   */
  phase: "run" | "camp" | "plate" | "over" = "run";
  readonly runts = new Runts();
  readonly logs = new Logs();
  /** How much of the camp stands, 0 to 1. */
  built = 0;
  /** What the player has done so far, so that its hint can go away. */
  readonly done = { ran: false, struck: 0, heavy: 0, cuts: 0 };
  /** Seconds the player has clung to the giant. */
  clung = 0;
  private readonly look = new Vector3(0, 0, -1);
  get isOver() {
    return this.phase === "over";
  }
  /** Nothing of the hunt itself has happened yet. */
  get isPrelude() {
    return this.phase === "run" || this.phase === "camp";
  }
  /** It walks on, but strikes at nobody. */
  get holdsBack() {
    return this.phase !== "over";
  }
  /** The plate that shines: the nearest one on a leg, until the player has reached one. */
  plate: Plate | null = null;
  /** Where to go now, for the light that shows it. */
  get light() {
    if (this.phase === "run") return this.hasWood ? CAMP.at : null;
    return this.plate?.box.pos ?? null;
  }
  get hasWood() {
    return this.logs.held >= CAMP.needs;
  }
  private left = 0;
  private hasLanded = false;
  readonly giant: Giant;

  constructor(
    private readonly world: World,
    readonly me: Fighter,
  ) {
    this.giant = world.giant as Giant;
    // Beside the fire of the camp to come, for whoever only runs.
    me.pos.set(-3.5, 0, OPENING.start);
    me.facing = Math.PI;
    this.giant.sink(OPENING.under);
    // It wades on the spot until the camp stands.
    this.giant.pace = 0;
    for (const f of world.fighters) if (f !== me) f.pos.z += OPENING.company;
  }

  /** Straight to the finished camp, with the wood of everybody who would have crossed the way. */
  skip() {
    if (!this.isPrelude) return;
    const { me, giant, logs } = this;
    this.isSteered = true;
    this.hasLanded = true;
    this.time = Math.max(this.time, OPENING.runs);
    giant.sink(2);
    logs.held = Math.max(logs.held, RUNTS.first);
    logs.all.length = 0;
    me.pos.copy(CAMP.at).add(HERE);
    me.vel.set(0, 0, 0);
    me.facing = Math.PI;
    for (const f of this.world.fighters)
      if (f !== me) f.pos.z = Math.min(f.pos.z, CAMP.at.z + OPENING.hold + (f.id % 9) * 4);
    if (this.phase === "run") this.begin();
    this.built = 1;
  }

  /** The company keeps its distance until the bell rings. */
  waits(f: Fighter) {
    if (!this.isPrelude) return false;
    const isHere = f.pos.z < CAMP.at.z + OPENING.hold;
    if (this.time > OPENING.runts && !isHere) return false;
    f.vel.set(0, 0, 0);
    return true;
  }

  /** Before the giant moves. */
  before(dt: number) {
    const { giant } = this;
    this.time += dt;
    if (this.time < OPENING.rise) {
      giant.drop = 2 + (OPENING.under - 2) * (1 - smooth(this.time / OPENING.rise));
      if (this.time < OPENING.wait) giant.clock = 0;
    }
  }

  /** What the hunter does with this input. */
  steer(f: Fighter, input: Input): Input {
    if (f !== this.me) return input;
    this.look.copy(input.look);
    this.done.ran ||= !!(input.x || input.y);
    if (this.isSteered) return input;
    const { x, y, hook, strike, dodge, brace, call } = input;
    this.isSteered = !!(x || y || hook || strike || dodge || brace || call);
    return this.isSteered || this.time > OPENING.runs ? input : { ...input, y: 1 };
  }

  /** After everybody has moved. */
  after(dt: number) {
    const { events } = this.world;
    if (!this.hasLanded) {
      const knuckle = events.find((e) => e.type === "impact");
      if (knuckle?.type === "impact") {
        this.hasLanded = true;
        events.push({ type: "surf", at: knuckle.at });
      }
    }
    if (this.time < OPENING.runts) return;
    this.runts.step(this.me, this.look, dt);
    if (this.phase !== "over") this.meet();
    if (this.logs.step(this.me, dt)) events.push({ type: "wood", at: this.me.pos.clone() });
    if (this.phase === "run") this.carry();
    else if (this.phase === "camp") this.raise(dt);
    else if (this.phase === "plate") this.learn(dt);
    else if (this.time > this.left + OPENING.hand) this.giant.lendsHand = false;
  }

  /** The first plate. Whoever has been on the giant and leaves it has learned enough. */
  private learn(dt: number) {
    const { me, done, world } = this;
    if (me.state === "climb") this.clung += dt;
    this.shine();
    for (const e of world.events)
      if (e.type === "blow" && e.who === me.id && e.on === "armour") done.cuts++;
    const hasLeft = this.clung >= OPENING.clung && !me.onGiant;
    if (!hasLeft && this.time < OPENING.patience) return;
    this.phase = "over";
    this.runts.leave();
    this.giant.pace = 1;
    this.plate = null;
    // The first warning is the one that is seen best: it lifts its hand.
    this.giant.lendsHand = hasLeft;
    this.left = this.time;
  }

  private shine() {
    const far = (p: Plate) => p.box.pos.distanceTo(this.me.pos);
    const [near] = this.giant.holds.filter((p) => !p.broken).sort((p, q) => far(p) - far(q));
    if (this.clung > 0 || !near) this.plate = null;
    else if (!this.plate || far(near) < far(this.plate) - OPENING.sways) this.plate = near;
  }

  /** Wood comes to the hunter, and with enough of it the camp begins. */
  private carry() {
    const { me } = this;
    const far = Math.hypot(me.pos.x - CAMP.at.x, me.pos.z - CAMP.at.z);
    const isPast = me.pos.z < CAMP.at.z - OPENING.beyond || me.onGiant || !!me.hook?.plate;
    if ((this.hasWood && far < CAMP.near) || isPast || this.time > OPENING.past) this.begin();
  }
  private begin() {
    this.phase = "camp";
    this.runts.moveOn(OPENING.rest);
    this.world.events.push({ type: "camp" });
  }
  private raise(dt: number) {
    this.built = Math.min(1, this.built + dt / CAMP.time);
    if (this.built < 1) return;
    this.phase = "plate";
    this.giant.pace = 1;
    this.shine();
    this.world.events.push({ type: "bell" });
  }

  /** The blows of the hunter meet the small ones, and each that falls drops its log. */
  private meet() {
    const { me, runts, done } = this;
    const { events } = this.world;
    for (const [i, e] of events.entries()) {
      if ((e.type !== "whiff" && e.type !== "blow") || e.who !== me.id) continue;
      const met = runts.struck(me, e.move, this.look);
      if (!met.length) continue;
      if (e.move === "quick") done.struck++;
      else done.heavy++;
      const weight = e.type === "blow" ? e.weight : e.move === "quick" ? 0.25 : 1;
      const hits = met.map((r) => ({
        type: "swat" as const,
        who: me.id,
        move: e.move,
        at: r.pos.clone().setY(r.pos.y + 1.1),
        weight,
        fell: r.health <= 0,
      }));
      for (const r of met) if (r.health <= 0) this.logs.drop(r.pos);
      // It was no blow into the air after all.
      events.splice(i, e.type === "whiff" ? 1 : 0, ...hits);
      break;
    }
  }
}
