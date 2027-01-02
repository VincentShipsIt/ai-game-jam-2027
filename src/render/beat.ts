import { Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Giant } from "../sim/giant";
import { UP } from "./shapes";

const c = new Vector3();
const right = new Vector3();
const up = new Vector3();
const spot = new Vector3();

/** Half of a hand, as much of it as has to be in the picture. */
const HALF = 12;
/** The furthest it draws back. Beyond this the hunter is too small to steer. */
const MOST = 32;
/** Whoever is further from the blow than this has no part in it. */
const CLOSE = 45;
/** How much of the picture the hands and the hunter fill, and how far out the hunter may be. */
const FILL = 0.88;
const KEEP = 0.66;
/** It reckons this far ahead with the way the hunter leaps off, in seconds. */
const SOON = 0.25;
/** Seconds it stays after the blow, until the fingers have let go. */
const HOLD = 0.6;

/**
 * The moment the giant strikes its own hand off its wound. Both hands belong in the picture, so the
 * lens draws back and over for it. It never turns: where you look and steer stays yours.
 */
export class Beat {
  private after = HOLD;
  private was = false;
  private struck: Box | null = null;
  private x = 0;
  private y = 0;
  /** The middle of the hand that lies on the chest, and of the one that strikes. */
  private readonly lies = new Vector3();
  private readonly strikes = new Vector3();

  /** Notes whether the blow is coming, or the fingers are still letting go. */
  private isOn(g: Giant, me: Fighter, dt: number) {
    const { resting } = g;
    if (resting && g.slapIn !== null && g.isSet) {
      const at = g.slapAt;
      const local = resting.toLocal(at, spot);
      const { half } = resting;
      const isOnHand =
        Math.abs(local.x) < half.x + 2 &&
        Math.abs(local.y) < half.y + 4 &&
        Math.abs(local.z) < half.z + 2;
      const hand = g.hand.find((h) => g.strikes(h));
      this.was = isOnHand && !!hand && at.distanceTo(me.pos) < CLOSE;
      if (!this.was || !hand) return false;
      this.struck = resting;
      this.lies.copy(resting.pos);
      // Where it will strike, rather than where it is: the lens is there before it.
      this.strikes.copy(at).addScaledVector(g.slapOut, 18);
      this.after = 0;
      return true;
    }
    if (!this.was) return false;
    this.after += dt;
    // The hand that lets go is what there is to see now.
    if (this.struck) this.lies.copy(this.struck.pos);
    // It missed the hand, or hit whoever was still there: nothing to see.
    if (this.after > HOLD || g.bareFor <= 0) this.was = false;
    return this.was;
  }

  /**
   * The distance from which the hunter and both hands are seen, or `far` when there is nothing to
   * show. It also works out `slide`: how far the lens moves over, so that it needs to draw back less.
   */
  reach(
    g: Giant,
    me: Fighter,
    look: Vector3,
    tall: number,
    aspect: number,
    far: number,
    dt: number,
  ) {
    let x = 0,
      y = 0;
    // Looking away from it, no distance would bring it into the picture.
    if (this.isOn(g, me, dt) && c.copy(this.lies).sub(me.pos).dot(look) > -0.3 * c.length()) {
      const soon = Math.min(SOON, g.slapIn ?? 0);
      right.crossVectors(look, UP).normalize();
      up.crossVectors(right, look);
      let left = 0,
        most = 0,
        low = 0,
        high = 0,
        near = 0;
      for (const hand of [this.lies, this.strikes]) {
        // From where the hunter is when it lands.
        c.copy(hand).sub(me.pos).addScaledVector(me.vel, -soon);
        const beside = c.dot(right),
          above = c.dot(up);
        left = Math.min(left, beside - HALF);
        most = Math.max(most, beside + HALF);
        low = Math.min(low, above - HALF * 0.6);
        high = Math.max(high, above + HALF * 0.6);
        near = Math.min(near, c.dot(look));
      }
      const wide = tall * aspect;
      far = Math.max(
        far,
        Math.min(MOST, Math.max((most - left) / wide, (high - low) / tall) / (2 * FILL) - near),
      );
      // No further than the hunter stays well inside the picture.
      const clamp = (n: number, by: number) => Math.max(-by, Math.min(by, n));
      x = clamp((left + most) / 2, KEEP * wide * far);
      y = clamp((low + high) / 2, KEEP * tall * far);
    }
    const k = 1 - Math.exp(-5 * dt);
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
    return far;
  }

  /** Moves the lens over, where there is air for it. It looks the same way as before. */
  slide(lens: Vector3, look: Vector3, isClear: (at: Vector3) => boolean) {
    if (Math.abs(this.x) + Math.abs(this.y) < 0.01) return;
    right.crossVectors(look, UP).normalize();
    up.crossVectors(right, look);
    c.copy(right).multiplyScalar(this.x).addScaledVector(up, this.y);
    for (const share of [1, 0.75, 0.5, 0.25]) {
      if (!isClear(spot.copy(lens).addScaledVector(c, share))) continue;
      lens.copy(spot);
      // From here it goes on, so that it does not jump when the air is free again.
      this.x *= share;
      this.y *= share;
      return;
    }
    this.x = this.y = 0;
  }
}
