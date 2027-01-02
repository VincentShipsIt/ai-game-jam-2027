import { Vector3 } from "three";
import type { Fighter, Input } from "./fighter";
import type { Giant, Plate } from "./giant";
import { Runts } from "./runts";
import type { Move } from "./weapons";
import type { World } from "./world";

/** Seconds from the start of the opening, and metres. */
export const OPENING = {
  /** Where the hunter sets out, in front of the quay and behind the company. */
  start: -405,
  /** Breakpalm comes up from this far under its usual height, in `rise` seconds. */
  under: 74,
  rise: 2.9,
  /** Its first hand leaves the water after this, and comes down 1.6 s later. */
  wait: 1.4,
  bell: 3.7,
  /** The hunter runs by themself until the first key, or until this. */
  runs: 6.5,
  /** The small ones come out of the water. */
  runts: 5.2,
  /** Whoever has not met them by then goes on without them. */
  past: 28,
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
  | { type: "bell" }
  /** A blow met one of the small ones. */
  | { type: "swat"; who: number; move: Move; at: Vector3; weight: number; fell: boolean };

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
   * First the run with the small ones, then the first plate, until the player has left the giant
   * once. After that it is the hunt with all its rules.
   */
  phase: "run" | "plate" | "over" = "run";
  readonly runts = new Runts();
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
    return this.phase === "run";
  }
  /** It walks on, but strikes at nobody. */
  get holdsBack() {
    return this.phase !== "over";
  }
  /** The plate that shines: the nearest one on a leg, until the player has reached one. */
  plate: Plate | null = null;
  private left = 0;
  private hasLanded = false;
  readonly giant: Giant;

  constructor(
    private readonly world: World,
    readonly me: Fighter,
  ) {
    this.giant = world.giant as Giant;
    me.pos.set(-7, 0, OPENING.start);
    me.facing = Math.PI;
    this.giant.sink(OPENING.under);
    // Half its stride, so that learning costs the town nothing.
    this.giant.pace = 0.5;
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
    if (this.time >= OPENING.bell && this.time - dt < OPENING.bell) events.push({ type: "bell" });
    if (this.time < OPENING.runts) return;
    this.runts.step(this.me, this.look, dt);
    if (this.phase === "run") this.meet();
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

  /** The blows of the hunter meet the small ones, until the giant is what matters. */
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
      // It was no blow into the air after all.
      events.splice(i, e.type === "whiff" ? 1 : 0, ...hits);
      break;
    }
    if (!runts.isDone && !me.onGiant && !me.hook?.plate && this.time < OPENING.past) return;
    this.phase = "plate";
    this.shine();
    runts.leave();
  }
}
