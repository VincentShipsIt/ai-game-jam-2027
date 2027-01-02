import { Vector3 } from "three";
import { Box, random } from "./boxes";
import type { Floor } from "./inside";
import { LANDING } from "./street";
import { T } from "./tuning";

const TOP = LANDING.top;
/** The floor of the lung. Past its far end there is only the deep. */
export const BED: Floor = { x: 0, z: -121.7, hx: 17, hz: 18.3, top: TOP };
/** Half the thickness of a fold. */
export const FOLD = 1.5;
/** How close to a fold the middle of a body comes. */
const BODY = 0.5;

/** Lighter than air while the wind carries it. Strong enough to carry a hunter on a cable. */
export interface Fish {
  box: Box;
  /** Out of sight and out of reach between two breaths. */
  flies: boolean;
  vel: Vector3;
}

/**
 * Hushbill's lung. Breathing in, the wind blows toward the far edge and fish fly with it.
 * Breathing out, the floor folds into four walls that part the fighters and stop every shot.
 */
export class Lung {
  readonly folds: Floor[] = [-110, -118, -126, -134].map((z) => ({
    x: 0,
    z,
    hx: BED.hx,
    hz: FOLD,
    top: TOP,
    moves: true,
  }));
  readonly walls = this.folds.map((f) => {
    const box = new Box("fold", new Vector3(f.hx, T.inside.lung.tall / 2, FOLD));
    box.pos.set(0, -99, f.z);
    return box;
  });
  readonly fish: Fish[] = Array.from({ length: 3 }, () => ({
    box: new Box("fish", new Vector3(0.8, 0.7, 1.5)),
    flies: false,
    vel: new Vector3(0, 0, -T.inside.lung.fish),
  }));
  /** Seconds since the last breath in began. */
  clock = 0;
  breaths = 0;
  /** 0 is flat, 1 is folded up. */
  fold = 0;
  /** 0 to 1. */
  wind = 0;
  private sent = 0;
  private readonly rand = random(97);

  get isIn() {
    return this.clock < T.inside.lung.in;
  }
  /** The last moments before the floor folds. */
  get isWarning() {
    return this.isIn && this.clock > T.inside.lung.in - T.inside.lung.warn;
  }

  step(dt: number) {
    const L = T.inside.lung;
    this.clock += dt;
    if (this.clock >= L.in + L.out) {
      this.clock = 0;
      this.breaths++;
      this.sent = 0;
    }
    const blows = this.isIn && !this.isWarning ? Math.min(1, this.clock) : 0;
    this.wind += (blows - this.wind) * (1 - Math.exp(-4 * dt));
    // Up at once, and flat again before the next wind.
    const up = this.clock - L.in;
    const goal = up > 0 && up < L.out - L.rise ? 1 : 0;
    this.fold += Math.sign(goal - this.fold) * Math.min(Math.abs(goal - this.fold), dt / L.rise);
    for (const [i, f] of this.folds.entries()) {
      f.top = TOP + this.fold * L.tall;
      const box = this.walls[i];
      box.remember();
      box.pos.y = f.top - L.tall / 2;
    }
    if (this.isIn && this.sent < this.fish.length && this.clock > 0.4 + this.sent * 1.1) {
      const fish = this.fish[this.sent++];
      fish.flies = true;
      fish.box.pos.set((this.rand() - 0.5) * 20, TOP + 7 + this.rand() * 2, -96);
      fish.box.remember();
    }
    for (const { box, flies, vel } of this.fish) {
      if (!flies) continue;
      box.remember();
      box.pos.addScaledVector(vel, dt);
    }
    for (const fish of this.fish) if (fish.box.pos.z < -150) fish.flies = false;
  }

  /** The fold this point is inside of, if any. */
  inside(p: Vector3, pad = 0) {
    if (Math.abs(p.x) > BED.hx + pad) return null;
    return this.folds.find((f) => p.y < f.top - 0.01 && Math.abs(p.z - f.z) < FOLD + pad) ?? null;
  }
  /** Nobody walks or flies through a fold. `reach` is how high one may still step up. */
  keep(p: Vector3, vel: Vector3, reach: number) {
    const fold = this.inside(p, BODY);
    if (!fold || fold.top - p.y <= reach) return;
    const side = p.z >= fold.z ? 1 : -1;
    p.z = fold.z + side * (FOLD + BODY);
    vel.z = side * Math.max(0, vel.z * side);
  }
  /** True when a fold stands between two points. */
  hides(from: Vector3, to: Vector3) {
    return this.folds.some((f) => {
      const t = (f.z - from.z) / (to.z - from.z);
      return t > 0 && t < 1 && from.y + (to.y - from.y) * t < f.top - 0.3 && f.top > TOP + 0.5;
    });
  }
  /** For the camera. */
  near(p: Vector3, pad: number): Box | null {
    if (this.fold < 0.2) return null;
    const fold = this.inside(p, pad);
    return fold ? this.walls[this.folds.indexOf(fold)] : null;
  }
}
