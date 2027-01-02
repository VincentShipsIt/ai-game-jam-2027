import { Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Giant } from "../sim/giant";
import { UP } from "./shapes";

const c = new Vector3();
const lens = new Vector3();
const hunter = new Vector3();
const right = new Vector3();
const up = new Vector3();
const way = new Vector3();
const arm = new Vector3();
const held = new Vector3();
const spot = new Vector3();

/** Whoever is further from the blow than this has no part in it. */
const CLOSE = 45;
/** Seconds it stays after the blow, until the fingers have let go. */
const HOLD = 0.6;
/** It reckons this far ahead with the way the hunter leaps off, in seconds. */
const SOON = 0.25;
/** Seconds between two looks for a better place. */
const AGAIN = 0.05;
/** Half of the hand that strikes. It comes level, fingertips first along +Z. */
const HAND = new Vector3(12, 5, 16.5);
/** Half of its head, which hangs in front of its chest, as it is drawn. */
const HEAD = new Vector3(12, 15, 12);
/** The places it tries: the arm of the lens turned, lifted, and how long. */
const TURNS = [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6];
const LIFTS = [0, 0.2, 0.4, -0.2];
const FARS = [16, 20, 25, 30];

/** How much of the way from `a` to `b` lies inside a level box of half `h` around `at`. */
function inside(a: Vector3, b: Vector3, at: Vector3, h: Vector3) {
  let from = 0,
    to = 1;
  for (const axis of ["x", "y", "z"] as const) {
    const d = b[axis] - a[axis] || 1e-6;
    const t0 = (at[axis] - h[axis] - a[axis]) / d,
      t1 = (at[axis] + h[axis] - a[axis]) / d;
    from = Math.max(from, Math.min(t0, t1));
    to = Math.min(to, Math.max(t0, t1));
  }
  return Math.max(0, to - from);
}

/** What the lens shows of the moment: everything the choice of its place needs. */
export interface Shot {
  me: Fighter;
  look: Vector3;
  /** Half the height of the picture at a distance of one, and its width by its height. */
  tall: number;
  aspect: number;
  /** Where the lens is now. */
  now: Vector3;
  isClear: (at: Vector3) => boolean;
  /** How far it is free from here this way, up to `far`. */
  free: (from: Vector3, way: Vector3, far: number) => number;
}

/**
 * The moment the giant strikes its own hand off its wound. Both hands belong in the picture, and
 * the one that strikes comes from where the lens usually is. So the lens draws back and aside for
 * it. It never turns for that: where you look and steer stays yours.
 */
export class Beat {
  /** How long the arm of the lens should be, and how far it is swung around the hunter. */
  far = 0;
  turn = 0;
  lift = 0;
  private after = HOLD;
  private wait = 0;
  private was = false;
  private struck: Box | null = null;
  private shoulder: Box | null = null;
  /** The middle of the hand that lies on the chest, and of the other one as it strikes. */
  private readonly lies = new Vector3();
  private readonly strikes = new Vector3();
  /** Where that one waits beside the spot until it comes down. */
  private readonly waits = new Vector3();
  private readonly head = new Vector3();

  /** Is the blow coming, or are the fingers still letting go? */
  private isOn(g: Giant, me: Fighter, dt: number) {
    const { resting } = g;
    if (resting && g.slapIn !== null && g.isSet) {
      const at = g.slapAt;
      const local = resting.toLocal(at, c);
      const { half } = resting;
      const isOnHand =
        Math.abs(local.x) < half.x + 2 &&
        Math.abs(local.y) < half.y + 4 &&
        Math.abs(local.z) < half.z + 2;
      const side = g.hand.findIndex((h) => g.strikes(h));
      this.was = isOnHand && side >= 0 && at.distanceTo(me.pos) < CLOSE;
      if (!this.was) return false;
      this.struck = resting;
      this.shoulder = g.shoulders[side];
      this.lies.copy(resting.pos);
      this.strikes.copy(at).addScaledVector(g.slapOut, HAND.z + 1);
      this.waits.copy(this.strikes).addScaledVector(g.slapOut, 4);
      this.waits.x += side ? 20 : -20;
      this.waits.y += 4;
      this.after = 0;
      return true;
    }
    if (!this.was) return false;
    this.after += dt;
    // The hand that lets go is what there is to see now.
    if (this.struck) this.lies.copy(this.struck.pos);
    // It hit whoever was still there: nothing to see.
    if (this.after > HOLD || g.bareFor <= 0) this.was = false;
    return this.was;
  }

  /** How far this point lies outside the share `most` of the picture. */
  private beyond(at: Vector3, { look, tall, aspect }: Shot, most: number) {
    c.copy(at).sub(lens);
    const deep = Math.max(0.5, c.dot(look)) * tall;
    const out = Math.max(Math.abs(c.dot(right)) / (deep * aspect), Math.abs(c.dot(up)) / deep);
    return Math.min(2, Math.max(0, out - most));
  }

  /** How far this point is from the arm that reaches from its shoulder to a hand here. */
  private toArm(at: Vector3, hand: Vector3) {
    if (!this.shoulder) return Number.POSITIVE_INFINITY;
    way.copy(this.shoulder.pos).sub(hand);
    c.copy(at).sub(hand);
    const k = Math.max(0, Math.min(1, c.dot(way) / way.lengthSq()));
    return way.multiplyScalar(k).distanceTo(c);
  }

  /** What speaks against the place where `lens` is now. */
  private cost(shot: Shot) {
    let cost = 8 * this.beyond(hunter, shot, 0.72);
    cost += 3 * this.beyond(this.lies, shot, 0.8) + 3.5 * this.beyond(this.strikes, shot, 0.85);
    // The way of the hand and of its arm is no place to be, nor behind it.
    for (const hand of [this.strikes, this.waits]) {
      if (inside(hunter, lens, hand, HAND) > 0.02) cost += 4;
      if (inside(this.lies, lens, hand, HAND) > 0.15) cost += 2;
      const { x, y, z } = c.copy(lens).sub(hand);
      if (Math.abs(x) < HAND.x + 4 && Math.abs(y) < HAND.y + 4 && z > -HAND.z - 4) cost += 8;
      if (this.toArm(lens, hand) < 13) cost += 6;
      for (const share of [0.25, 0.5, 0.75])
        if (this.toArm(spot.copy(hunter).lerp(lens, share), hand) < 8) {
          cost += 3;
          break;
        }
    }
    // Its head must not fill the picture either, nor hang in front of what there is to see.
    c.copy(this.head).sub(lens);
    const deep = c.dot(shot.look);
    if (deep > -HEAD.y && this.beyond(this.head, shot, 1.3) < 1)
      cost += 2.5 * Math.min(2, HEAD.y / (Math.max(4, deep) * shot.tall)) ** 2;
    for (const at of [hunter, this.lies, this.strikes])
      if (inside(at, lens, this.head, HEAD) > 0.02) cost += 3;
    if (!shot.isClear(lens)) cost += 6;
    return cost;
  }

  /** Looks for the best place. False when there is nothing to show. */
  watch(g: Giant, shot: Shot, dt: number) {
    const { me, look } = shot;
    const wasOn = this.was;
    if (!this.isOn(g, me, dt)) return false;
    // Looking away from it, no place would bring it into the picture.
    if (c.copy(this.lies).sub(me.pos).dot(look) < -0.3 * c.length()) return false;
    this.wait -= dt;
    if (wasOn && this.wait > 0) return true;
    this.wait = AGAIN;
    this.head.copy(g.head.pos);
    right.crossVectors(look, UP).normalize();
    up.crossVectors(right, look);
    hunter.copy(me.pos).addScaledVector(me.vel, Math.min(SOON, g.slapIn ?? 0));
    hunter.y += 1;
    const level = Math.hypot(look.x, look.z),
      yaw = Math.atan2(-look.x, -look.z),
      pitch = Math.atan2(-look.y, level);
    let best = Number.POSITIVE_INFINITY;
    const { far } = this;
    held.copy(shot.now).sub(me.pos).normalize();
    for (const t of TURNS)
      for (const l of LIFTS) {
        const a = yaw + t,
          b = Math.max(-1.2, Math.min(1.25, pitch + l));
        arm.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
        const free = shot.free(hunter, arm, FARS[FARS.length - 1]);
        for (const f of FARS) {
          lens.copy(hunter).addScaledVector(arm, f);
          let cost = this.cost(shot) + Math.abs(t) + Math.abs(l) + f * 0.04;
          // With stone in between the arm would not get there.
          if (f > free) cost += 5;
          // A long way from where it is now would swing the picture about.
          cost += held.angleTo(arm) * 2.5;
          if (wasOn && f !== far) cost += 0.3;
          if (cost >= best) continue;
          best = cost;
          this.far = f;
          this.turn = t;
          this.lift = l;
        }
      }
    return true;
  }
}
