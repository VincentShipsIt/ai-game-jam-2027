import type { Vector3 } from "three";
import type { Fighter, Input } from "./fighter";
import type { Giant } from "./giant";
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
} as const;

export type OpeningEvent =
  /** The first knuckle comes down in the surf. */
  { type: "surf"; at: Vector3 } | { type: "bell" };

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
  /** From here on it is the hunt with all its rules. */
  isOver = false;
  /** Nothing of the hunt itself has happened yet. */
  get isPrelude() {
    return !this.isOver;
  }
  private hasLanded = false;
  private readonly giant: Giant;

  constructor(
    private readonly world: World,
    readonly me: Fighter,
  ) {
    this.giant = world.giant as Giant;
    me.pos.set(-7, 0, OPENING.start);
    me.facing = Math.PI;
    this.giant.drop = OPENING.under;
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
    if (f !== this.me || this.isSteered) return input;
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
    if (this.time > OPENING.runs) this.isOver = true;
  }
}
