import { Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Giant } from "../sim/giant";
import { T } from "../sim/tuning";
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
/** Half of the hand that strikes. It comes level, fingertips first along +Z. */
const HAND = new Vector3(12, 5, 16.5);
/** Half of its head, which hangs in front of its chest, as it is drawn. */
const HEAD = new Vector3(12, 15, 12);
/** The places it tries: the arm of the lens turned, lifted, and how long. */
const TURNS = [0, 0.2, -0.2, 0.4, -0.4, 0.6, -0.6];
const LIFTS = [0, 0.2, 0.4, -0.2];
const FARS = [11, 14, 17, 20, 25, 30];
/** The arm that reaches for the hand is this thick, with the air the lens needs. */
const ARM = 9;
/**
 * A place with more than this against it hides the hunter or the blow. Then the lens stays where it
 * always is. Found by playing seeded hunts: with more, the hunter is out of sight for longer than
 * without all this; with less, it hardly ever draws back.
 */
const WORTH = 11;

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

/** The hand on the wound, when the other one has made up its mind to strike that very place. */
function struckHand(g: Giant) {
  const { resting } = g;
  if (!resting || g.slapIn === null || !g.isSet || !g.hand.some((h) => g.strikes(h))) return null;
  const { half } = resting;
  const at = resting.toLocal(g.slapAt, c);
  const isOnHand =
    Math.abs(at.x) < half.x + 2 && Math.abs(at.y) < half.y + 4 && Math.abs(at.z) < half.z + 2;
  return isOnHand ? resting : null;
}

/** From the moment it strikes at its own hand until that hand has let go. */
export const strikesItself = (g: Giant) =>
  !!struckHand(g) ||
  (T.guard.reel - g.bareFor < HOLD && g.bareFor <= T.guard.reel && g.arms.some((a) => a.isLeaving));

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
  /** Each picture tries two turns, as all at once would be felt. The best so far, and its price. */
  private tried = 0;
  private best = Number.POSITIVE_INFINITY;
  private readonly pick = { far: 0, turn: 0, lift: 0 };
  private was = false;
  /** There was no fit place when it last looked. */
  private isLost = true;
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
    const resting = struckHand(g);
    if (resting) {
      const at = g.slapAt;
      const side = g.hand.findIndex((h) => g.strikes(h));
      // Whoever still holds that hand leaps in a moment, and would drag a lens that is far out along.
      this.was = at.distanceTo(me.pos) < CLOSE && me.on?.box !== resting;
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

  /** Could the lens stand where it is now? Nothing may sweep over it. */
  private isFit(shot: Shot) {
    if (this.beyond(hunter, shot, 0.72) > 0) return false;
    for (const hand of [this.strikes, this.waits]) {
      const { x, y, z } = c.copy(lens).sub(hand);
      if (Math.abs(x) < HAND.x + 2 && Math.abs(y) < HAND.y + 2 && z > -HAND.z - 2) return false;
      if (this.toArm(lens, hand) < ARM) return false;
    }
    return shot.isClear(lens);
  }

  /** What speaks against the place where `lens` is now: how little it shows of both hands. */
  private cost(shot: Shot) {
    let cost = 3 * this.beyond(this.lies, shot, 0.8) + 5 * this.beyond(this.strikes, shot, 0.85);
    if (inside(this.lies, lens, this.strikes, HAND) > 0.15) cost += 2;
    for (const hand of [this.strikes, this.waits]) {
      if (inside(hunter, lens, hand, HAND) > 0.02) cost += 3;
      for (const share of [0.25, 0.5, 0.75])
        if (this.toArm(spot.copy(hunter).lerp(lens, share), hand) < 7) {
          cost += 2;
          break;
        }
    }
    // Its head must not fill the picture, nor hang in front of what there is to see.
    c.copy(this.head).sub(lens);
    const deep = c.dot(shot.look);
    if (deep > -HEAD.y && this.beyond(this.head, shot, 1.3) < 1)
      cost += 2.5 * Math.min(2, HEAD.y / (Math.max(4, deep) * shot.tall)) ** 2;
    for (const at of [this.lies, this.strikes])
      if (inside(at, lens, this.head, HEAD) > 0.02) cost += 3;
    return cost;
  }

  /**
   * Looks for the best place. False when there is nothing to show, or no place to show it from:
   * then the lens does what it always does.
   */
  watch(g: Giant, shot: Shot, dt: number) {
    const { me, look } = shot;
    const wasOn = this.was;
    if (!this.isOn(g, me, dt)) return false;
    // Looking away from it, no place would bring it into the picture.
    if (c.copy(this.lies).sub(me.pos).dot(look) < -0.3 * c.length()) return false;
    // Once it has struck the lens holds still around the hunter, until the fingers have let go.
    if (this.after > 0) return !this.isLost;
    if (!wasOn) {
      this.isLost = true;
      this.tried = 0;
    }
    if (this.tried === 0) this.best = Number.POSITIVE_INFINITY;
    this.head.copy(g.head.pos);
    right.crossVectors(look, UP).normalize();
    up.crossVectors(right, look);
    hunter.copy(me.pos).addScaledVector(me.vel, Math.min(SOON, g.slapIn ?? 0));
    hunter.y += 1;
    const level = Math.hypot(look.x, look.z),
      yaw = Math.atan2(-look.x, -look.z),
      pitch = Math.atan2(-look.y, level);
    held.copy(shot.now).sub(me.pos).normalize();
    for (const t of TURNS.slice(this.tried, this.tried + 2))
      for (const l of LIFTS) {
        const a = yaw + t,
          b = Math.max(-1.2, Math.min(1.25, pitch + l));
        arm.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b));
        // A long way from where it is now would swing the picture about.
        const swing = Math.abs(t) + Math.abs(l) + held.angleTo(arm) * 2.5;
        if (swing >= this.best) continue;
        const free = shot.free(hunter, arm, FARS[FARS.length - 1]);
        for (const f of FARS) {
          // The dearer part of the price is only reckoned for a place that can still win.
          const known = swing + f * 0.015 + (!this.isLost && f !== this.far ? 0.3 : 0);
          if (f > free) break;
          if (known >= this.best) continue;
          lens.copy(hunter).addScaledVector(arm, f);
          if (!this.isFit(shot)) continue;
          const cost = known + this.cost(shot);
          if (cost >= this.best) continue;
          this.best = cost;
          this.pick.far = f;
          this.pick.turn = t;
          this.pick.lift = l;
        }
      }
    this.tried += 2;
    if (this.tried >= TURNS.length) {
      this.tried = 0;
      this.isLost = this.best > WORTH;
      Object.assign(this, this.pick);
    }
    return !this.isLost;
  }
}
