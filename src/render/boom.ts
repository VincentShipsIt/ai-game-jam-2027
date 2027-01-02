import { Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Air } from "./stones";

/** The lens needs this much air around it. The sculpted stone bulges a little out of its boxes. */
const AIR = 0.9;
/** Air above the ground or the water below the lens. */
const OVER = 0.35;
/** Nearer than this it only comes when nothing else shows the hunter, and never nearer than that. */
const NEAR = 2.8;
const NEAREST = 1.1;
/** Seconds ahead in which stone that comes into the way is seen. */
const SOON = 0.3;
/** Half the height of the ball that holds the swinging, diving body of the hunter. */
const BALL = 0.75;
/** The part of the picture, from its middle, in which that ball stays. */
const KEEP = 0.8;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** How hard every movement may brake. */
const STOP = 100;
/** The fastest the lens comes closer, in metres a second. */
const PULL = 42;

/** One axis that travels to a goal with limited speed and acceleration. */
class Axis {
  x = 0;
  v = 0;
  go(to: number, most: number, gain: number, dt: number) {
    const stop = Math.max(gain, STOP);
    const off = to - this.x;
    // Slow enough to come to rest at the goal.
    const want =
      Math.sign(off) * Math.min(most, Math.sqrt(1.4 * stop * Math.abs(off)), Math.abs(off) * 12);
    // It brakes harder than it sets off, so that it never runs past its goal.
    const change = want - this.v;
    const limit = (change * this.v < 0 ? stop : gain) * dt;
    this.v += clamp(change, -limit, limit);
    this.x += this.v * dt;
  }
}

/**
 * Where the hunter may stand in the picture, as shares of half its width and height. The first is
 * the best: a little under the middle, so that the cross is free.
 */
const PLACES: (readonly [number, number])[] = [];
for (const y of [-0.24, -0.5, 0.05, -0.75, 0.35, 0.6])
  for (const x of [0, 0.22, -0.22, 0.45, -0.45, 0.63, -0.63]) PLACES.push([x, y]);

export interface Shot {
  /** The middle of the hunter, and how fast they move. */
  at: Vector3;
  vel: Vector3;
  /** The axes of the picture: ahead, to the right and up. */
  ahead: Vector3;
  right: Vector3;
  up: Vector3;
  /** Half the picture's width and height at a distance of one. */
  wide: number;
  tall: number;
  /** The distance it likes, and the most it may take to show the target too. */
  far: number;
  most: number;
  /** What the fight is about. */
  target: Box | null;
}

const d = new Vector3(),
  p = new Vector3(),
  q = new Vector3(),
  soon = new Vector3();

/**
 * The arm that carries the lens. It never turns the view: the direction is given. It decides where
 * in the picture the hunter stands and how far away they are, and puts the lens there. So the
 * hunter is in the picture whichever way the player looks, and stone in the way is avoided by
 * moving aside or closer. Everything moves with limited speed.
 */
export class Boom {
  /** The point the arm turns about, and where the lens is. */
  readonly at = new Vector3();
  readonly lens = new Vector3();
  private readonly x = new Axis();
  private readonly y = new Axis();
  /** The logarithm of the distance, so that the size of the hunter changes evenly. */
  private readonly far = new Axis();
  private goal = { x: 0, y: PLACES[0][1], far: 8, place: PLACES[0] };
  private score = 0;
  /** Seconds the hunter has been behind stone. */
  hidden = 0;
  /** How far back it really is, where the ground cuts the arm short. */
  reach = 8;
  private isNew = true;

  get distance() {
    return Math.exp(this.far.x);
  }
  /** The next step starts at its best place instead of travelling there. */
  reset() {
    this.isNew = true;
  }

  follow(air: Air, s: Shot, dt: number) {
    const { x, y, far, goal } = this;
    this.at.copy(s.at);
    this.foresee(air, s);
    const room = this.isNew ? 0 : this.room(air, s, x.x, y.x, this.distance);
    const isHidden = !this.isNew && room < this.distance - 0.1;
    this.hidden = isHidden ? this.hidden + dt : 0;
    const isTight = isHidden || (!this.isNew && air.air(this.lens) < AIR * 0.5);
    this.choose(air, s);
    if (this.isNew) {
      this.isNew = false;
      x.x = goal.x;
      y.x = goal.y;
      far.x = Math.log(goal.far);
      this.reach = goal.far;
      x.v = y.v = far.v = 0;
    } else {
      // In the open it takes its time. Stone that hides the hunter makes it hurry.
      const k = isTight ? 5 : 1;
      x.go(goal.x, 1 * k, 4 * k * k, dt);
      y.go(goal.y, 1 * k, 4 * k * k, dt);
      const isIn = goal.far < this.distance;
      const most = isIn ? Math.min(2.4 * k, PULL / this.distance) : 0.9;
      far.go(Math.log(goal.far), most, isIn ? 14 * k * k : 5, dt);
      if (this.distance < NEAREST) {
        far.x = Math.log(NEAREST);
        far.v = Math.max(0, far.v);
      }
    }
    // The same place in a narrower or closer picture may be past its edge.
    const mx = this.edge(s.wide, this.distance, 0.63),
      my = this.edge(s.tall, this.distance, 0.75);
    x.x = clamp(x.x, -mx, mx);
    y.x = clamp(y.x, -my, my);
    const reach = this.ground(air, s, x.x, y.x, my);
    // Closer as fast as it may, and out again as slowly as ever.
    const last = Math.min(this.reach, this.distance);
    this.reach = clamp(reach, last - PULL * dt, last * (1 + 1.5 * dt) + 0.01);
    this.lens.copy(this.at).addScaledVector(d, -this.reach);
    this.lens.y = Math.max(this.lens.y, air.floor(this.lens) + OVER);
  }

  /**
   * Keeps the lens above the ground below it: the hunter sinks in the picture as far as they may,
   * and only then the lens comes closer. Leaves the way in `d`.
   */
  private ground(air: Air, s: Shot, x: number, y: number, edge: number) {
    const far = this.distance;
    const deep = () => {
      const floor = air.floor(p.copy(this.at).addScaledVector(d, -far));
      return d.y * far - (this.at.y - floor - OVER);
    };
    this.way(s, x, y);
    if (deep() <= 0) return far;
    let high = y,
      low = -edge;
    this.way(s, x, low);
    if (deep() > 0) {
      const over = d.y * far - deep();
      return Math.max(NEAREST * 0.8, over / d.y);
    }
    for (let i = 0; i < 8; i++) {
      const y = (high + low) / 2;
      this.way(s, x, y);
      if (deep() > 0) high = y;
      else low = y;
    }
    this.way(s, x, low);
    return far;
  }

  /** How far from the middle the hunter may stand at this distance. */
  private edge(half: number, far: number, most: number) {
    return clamp(KEEP - BALL / (far * half), Math.min(most, far < NEAR ? 0.7 : 0.1), most);
  }

  /** The way from the lens to the hunter who stands at this place in the picture. */
  private way(s: Shot, x: number, y: number) {
    return d
      .copy(s.ahead)
      .addScaledVector(s.right, x * s.wide)
      .addScaledVector(s.up, y * s.tall)
      .normalize();
  }

  /** Where the hunter will be in a moment. */
  private foresee(air: Air, s: Shot) {
    soon.copy(s.at).addScaledVector(s.vel, SOON);
    const ahead = soon.distanceTo(s.at);
    if (ahead < 0.1) return;
    d.subVectors(soon, s.at).divideScalar(ahead);
    const run = air.free(s.at, d, ahead, 0.3);
    if (run < ahead) soon.copy(s.at).addScaledVector(d, Math.max(0, run - 0.5));
  }

  /** How far the lens can go back from the hunter and still see them. */
  private room(air: Air, s: Shot, x: number, y: number, far: number, pad = 0) {
    this.way(s, x, y).negate();
    const free = air.free(s.at, d, far + pad, pad) - pad;
    return Math.min(far, free);
  }

  private choose(air: Air, s: Shot) {
    const { goal } = this;
    this.score = Number.NEGATIVE_INFINITY;
    const last = goal.place;
    const x0 = this.x.x,
      y0 = this.y.x,
      l0 = this.far.x;
    for (const far of s.most > s.far ? [s.far, s.most] : [s.far]) {
      const mx = this.edge(s.wide, far, 0.63),
        my = this.edge(s.tall, far, 0.75);
      for (const place of PLACES) {
        const isFirst = place === PLACES[0];
        const x = clamp(place[0], -mx, mx),
          y = clamp(place[1], -my, my);
        let score = -Math.abs(place[0]) * 5 - Math.abs(place[1] - PLACES[0][1]) * 5;
        if (isFirst) score += 0.6;
        if (place === last) score += 1.5;
        if (far > s.far) score -= 2;
        // The most a target can add.
        if (score + 7 <= this.score) continue;
        this.way(s, x, y).negate();
        const now = air.free(s.at, d, far + AIR, 0.5) - 0.6,
          then = air.free(soon, d, far + AIR, 0.5, SOON) - 0.6;
        let reach = Math.min(far, now, Math.max(NEAR, (now + then) / 2));
        // Down to the ground it goes at a slant, and comes closer there.
        const over = s.at.y - air.floor(p.copy(s.at).addScaledVector(d, reach)) - OVER;
        if (-d.y * reach > over) reach = Math.max(0.1, over / -d.y);
        if (reach < far) score -= (1 - reach / far) * 9;
        if (reach < NEAR) score -= 4 + (NEAR - reach) * 4;
        if (reach < NEAREST) score -= 12;
        reach = Math.max(NEAREST, reach);
        if (!this.isNew)
          score -= Math.hypot(x - x0, y - y0) * 1.5 + Math.abs(Math.log(reach) - l0) * 0.8;
        if (score + 7 <= this.score) continue;
        if (s.target) score += this.shows(air, s, s.target, reach);
        if (score <= this.score) continue;
        this.score = score;
        goal.x = x;
        goal.y = y;
        goal.far = reach;
        goal.place = place;
      }
    }
  }

  /** What it is worth that the target is in the picture, and not behind stone, from back there. */
  private shows(air: Air, s: Shot, box: Box, reach: number) {
    p.copy(s.at).addScaledVector(d, reach);
    q.subVectors(box.pos, p);
    const deep = q.dot(s.ahead);
    if (deep < 0.5) return 0;
    if (Math.abs(q.dot(s.right)) > deep * s.wide * 0.95) return 0;
    if (Math.abs(q.dot(s.up)) > deep * s.tall * 0.95) return 0;
    const far = q.length();
    const own = Math.min(box.half.x, box.half.y, box.half.z) + 1.2;
    if (far <= own) return 7;
    return air.free(p, q.divideScalar(far), far - own, 0, 0, box) < far - own - 0.01 ? 3 : 7;
  }
}
