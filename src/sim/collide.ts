/**
 * Everything solid that a hunter can run into, stone and armour alike, and the one way to move
 * past it. `move` follows the whole way of a step against each part as that part moves in the same
 * step. Where the way meets a surface it goes on along it and keeps the speed along it.
 *
 * The hunter is an upright body standing on `pos`: it needs `radius` of room to every side and
 * `tall` more above, so that under an overhang the head stays out too.
 */
import { type Quaternion, Vector3 } from "three";
import type { Axis, Box, Face } from "./boxes";
import type { Plate } from "./giant";

/** Numbers per part: the three axes (rows of the turn into the world) and the place. */
const M = 12;
/** Numbers per part: how far it reaches toward -x, -y, -z and +x, +y, +z, with the body's room. */
const E = 6;
/** Kept between body and surface, so that the next step starts outside. */
const SKIN = 0.002;
const SLIDES = 4;

export interface Contact {
  /** The part met first in this move, or null. */
  box: Box | null;
  /** The limb it belongs to: the part itself, or the one that wears this armour. */
  limb: Box | null;
  plate: Plate | null;
  /** The side of `box` that was met, and its way out in the world. */
  face: Face;
  normal: Vector3;
  /** How fast the hunter went into it, relative to the part. */
  into: number;
  /** How fast the part itself came at the hunter. */
  push: number;
  /** Share of the way that was free before the first contact. */
  share: number;
}

export const contact = (): Contact => ({
  box: null,
  limb: null,
  plate: null,
  face: { axis: 0, sign: 1 },
  normal: new Vector3(),
  into: 0,
  push: 0,
  share: 1,
});

export type Pose = Pick<Box, "pos" | "quat" | "prevPos" | "prevQuat" | "half">;

interface Part {
  box: Box;
  limb: Box;
  plate: Plate | null;
}

const was = new Vector3();
const at = new Vector3();
const rest = new Vector3();
const n = new Vector3();
const first = new Vector3();
const drift = new Vector3();
const tmp = new Vector3();
const lo = new Float64Array(3);
const hi = new Float64Array(3);

export class Solids {
  private readonly parts: Part[] = [];
  private now = new Float64Array(0);
  private before = new Float64Array(0);
  /** Bare reach of each part in its own space. */
  private bare = new Float64Array(0);
  /** Reach grown by the hunter's body. */
  private grown = new Float64Array(0);
  /** Middle and radius around each part over the whole step. */
  private ball = new Float64Array(0);
  private on = new Uint8Array(0);
  count = 0;
  // What the last cast found.
  private hitPart = -1;
  private hitAxis = 0;
  private hitSign = 1;

  constructor(
    readonly radius: number,
    readonly tall: number,
  ) {}

  /** Room the body needs in front of a surface whose way out has this height. */
  room(ny: number) {
    return this.radius + this.tall * Math.max(0, -ny);
  }

  clear() {
    this.count = 0;
  }

  /**
   * Adds a part for this step. `more` grows it on each side: -x -y -z +x +y +z. `pose` is where it
   * really is, when that is not where its box is.
   */
  add(box: Box, plate: Plate | null = null, more?: ArrayLike<number>, pose: Pose = box) {
    if (this.count === this.on.length) this.grow();
    const i = this.count++;
    const part = this.parts[i];
    part.box = box;
    part.plate = plate;
    part.limb = plate ? plate.part : box;
    const o = i * M;
    frame(this.now, o, pose.quat, pose.pos);
    frame(this.before, o, pose.prevQuat, pose.prevPos);
    const e = i * E;
    const { half } = pose;
    for (let a = 0; a < 3; a++) {
      const h = a === 0 ? half.x : a === 1 ? half.y : half.z;
      this.bare[e + a] = -h - (more ? more[a] : 0);
      this.bare[e + 3 + a] = h + (more ? more[3 + a] : 0);
      // Height of this axis in the world.
      const up = this.now[o + 3 + a];
      this.grown[e + a] = this.bare[e + a] - this.room(-up);
      this.grown[e + 3 + a] = this.bare[e + 3 + a] + this.room(up);
    }
    let r = 0;
    for (let a = 0; a < 3; a++) {
      const g = Math.max(-this.grown[e + a], this.grown[e + 3 + a]);
      r += g * g;
    }
    const moved = Math.hypot(
      this.now[o + 9] - this.before[o + 9],
      this.now[o + 10] - this.before[o + 10],
      this.now[o + 11] - this.before[o + 11],
    );
    const b = i * 4;
    this.ball[b] = this.now[o + 9];
    this.ball[b + 1] = this.now[o + 10];
    this.ball[b + 2] = this.now[o + 11];
    // A turning part sweeps a little wider than its middle moved.
    this.ball[b + 3] = Math.sqrt(r) * 1.05 + moved + 1;
  }

  private grow() {
    const size = Math.max(48, this.on.length * 2);
    const more = (old: Float64Array, k: number) => {
      const next = new Float64Array(size * k);
      next.set(old);
      return next;
    };
    this.now = more(this.now, M);
    this.before = more(this.before, M);
    this.bare = more(this.bare, E);
    this.grown = more(this.grown, E);
    this.ball = more(this.ball, 4);
    this.on = new Uint8Array(size);
    while (this.parts.length < size)
      this.parts.push({ box: null as unknown as Box, limb: null as unknown as Box, plate: null });
  }

  private local(m: Float64Array, i: number, p: Vector3, out: Vector3) {
    const o = i * M;
    const x = p.x - m[o + 9],
      y = p.y - m[o + 10],
      z = p.z - m[o + 11];
    return out.set(
      m[o] * x + m[o + 3] * y + m[o + 6] * z,
      m[o + 1] * x + m[o + 4] * y + m[o + 7] * z,
      m[o + 2] * x + m[o + 5] * y + m[o + 8] * z,
    );
  }
  private world(i: number, p: Vector3, out: Vector3) {
    const m = this.now,
      o = i * M;
    const { x, y, z } = p;
    return out.set(
      m[o] * x + m[o + 1] * y + m[o + 2] * z + m[o + 9],
      m[o + 3] * x + m[o + 4] * y + m[o + 5] * z + m[o + 10],
      m[o + 6] * x + m[o + 7] * y + m[o + 8] * z + m[o + 11],
    );
  }
  private out(i: number, axis: number, sign: number, out: Vector3) {
    const m = this.now,
      o = i * M + axis;
    return out.set(m[o] * sign, m[o + 3] * sign, m[o + 6] * sign);
  }

  /** How far outside the reach `r` of part `i` a local point is. Negative inside. */
  private gap(r: Float64Array, i: number, p: Vector3) {
    const e = i * E;
    const x = Math.max(r[e] - p.x, p.x - r[e + 3]),
      y = Math.max(r[e + 1] - p.y, p.y - r[e + 4]),
      z = Math.max(r[e + 2] - p.z, p.z - r[e + 5]);
    if (x <= 0 && y <= 0 && z <= 0) return Math.max(x, y, z);
    const a = Math.max(x, 0),
      b = Math.max(y, 0),
      c = Math.max(z, 0);
    return Math.sqrt(a * a + b * b + c * c);
  }

  private isNear(i: number, p: Vector3, reach: number) {
    const b = i * 4;
    const x = p.x - this.ball[b],
      y = p.y - this.ball[b + 1],
      z = p.z - this.ball[b + 2];
    const r = this.ball[b + 3] + reach;
    return x * x + y * y + z * z < r * r;
  }

  /** Room left around a body at `p`: negative where it is too close. Looks no further than `far`. */
  space(p: Vector3, far = 20, skip?: Box | null) {
    let best = far;
    for (let i = 0; i < this.count; i++) {
      if (!this.isNear(i, p, best) || (skip && this.parts[i].limb === skip)) continue;
      const d = this.gap(this.grown, i, this.local(this.now, i, p, tmp));
      if (d < best) best = d;
    }
    return best;
  }

  /** Room left between a body at `p` and one limb with its armour. */
  spaceOn(p: Vector3, limb: Box, far = 20) {
    let best = far;
    for (let i = 0; i < this.count; i++) {
      if (this.parts[i].limb !== limb || !this.isNear(i, p, best)) continue;
      best = Math.min(best, this.gap(this.grown, i, this.local(this.now, i, p, tmp)));
    }
    return best;
  }

  /** The limb whose body room holds `p`, the deepest one. */
  holder(p: Vector3, slack = 0, skip?: Box | null): Box | null {
    let best = -slack,
      found: Box | null = null;
    for (let i = 0; i < this.count; i++) {
      if (!this.isNear(i, p, 0) || (skip && this.parts[i].limb === skip)) continue;
      const d = this.gap(this.grown, i, this.local(this.now, i, p, tmp));
      if (d < best) {
        best = d;
        found = this.parts[i].limb;
      }
    }
    return found;
  }

  /** How deep `p` itself is inside bare stone or armour. Zero outside. */
  depth(p: Vector3) {
    let best = 0;
    for (let i = 0; i < this.count; i++) {
      if (!this.isNear(i, p, 0)) continue;
      best = Math.max(best, -this.gap(this.bare, i, this.local(this.now, i, p, tmp)));
    }
    return best;
  }

  /**
   * How far a body at `p` has to go along `dir` to be out of `limb` and its armour. Zero when it
   * is out already.
   */
  exit(p: Vector3, dir: Vector3, limb: Box) {
    let gone = 0;
    for (let round = 0; round < 4; round++) {
      let moved = false;
      for (let i = 0; i < this.count; i++) {
        if (this.parts[i].limb !== limb) continue;
        spot.copy(p).addScaledVector(dir, gone);
        if (!this.isNear(i, spot, 0)) continue;
        const q = this.local(this.now, i, spot, this.p0);
        if (this.gap(this.grown, i, q) >= -1e-6) continue;
        const m = this.now,
          o = i * M,
          e = i * E;
        let t = Infinity;
        for (let a = 0; a < 3; a++) {
          const v = m[o + a] * dir.x + m[o + 3 + a] * dir.y + m[o + 6 + a] * dir.z;
          if (Math.abs(v) < 1e-6) continue;
          const edge = v > 0 ? this.grown[e + 3 + a] : this.grown[e + a];
          t = Math.min(t, (edge - q.getComponent(a)) / v);
        }
        gone += t + SKIN;
        moved = true;
      }
      if (!moved) break;
    }
    return gone;
  }

  /**
   * The level way out of the part among `limbs` in which a body standing at `p` is deepest, or
   * null when it is in none. Through the nearest side, which is the one it came in by, and never
   * up or down.
   */
  aside(p: Vector3, limbs: readonly Box[], to: Vector3): Vector3 | null {
    let worst = -1,
      deepest = -1e-6;
    for (let i = 0; i < this.count; i++) {
      if (!this.isNear(i, p, 0) || !limbs.includes(this.parts[i].limb)) continue;
      const d = this.gap(this.grown, i, this.local(this.now, i, p, tmp));
      if (d < deepest) {
        deepest = d;
        worst = i;
      }
    }
    if (worst < 0) return null;
    const q = this.local(this.now, worst, p, this.p0);
    let least = Infinity;
    for (let k = 0; k < 6; k++) {
      const axis = k >> 1,
        sign = k & 1 ? 1 : -1;
      this.out(worst, axis, sign, way);
      const level = Math.hypot(way.x, way.z);
      if (level < 1e-3) continue;
      const edge = this.grown[worst * E + axis + (k & 1 ? 3 : 0)];
      const far = (edge - q.getComponent(axis)) * sign;
      const gone = far / level + SKIN;
      if (gone >= least) continue;
      least = gone;
      to.set(p.x + (way.x / level) * gone, p.y, p.z + (way.z / level) * gone);
    }
    return to;
  }

  /**
   * Sets the reach of part `i` for a way that starts at local `p`. A body that already stands
   * closer than its room, as one that clings does, may go on along or away but no closer.
   */
  private reachFrom(i: number, p: Vector3) {
    const e = i * E;
    const { bare, grown } = this;
    let k = -Infinity;
    for (let a = 0; a < 3; a++) {
      const v = a === 0 ? p.x : a === 1 ? p.y : p.z;
      const below = (bare[e + a] - v) / (bare[e + a] - grown[e + a]);
      const above = (v - bare[e + 3 + a]) / (grown[e + 3 + a] - bare[e + 3 + a]);
      k = Math.max(k, below, above);
    }
    const s = k >= 1 ? 1 : Math.max(0, k);
    for (let a = 0; a < 3; a++) {
      lo[a] = bare[e + a] + (grown[e + a] - bare[e + a]) * s;
      hi[a] = bare[e + 3 + a] + (grown[e + 3 + a] - bare[e + 3 + a]) * s;
    }
    return k;
  }

  /** Share of the local way from `p` by `d` until it enters lo..hi, or 2. */
  private enter(i: number, p: Vector3, d: Vector3, best: number) {
    let t0 = -Infinity,
      t1 = Infinity,
      axis = 0,
      sign = 1;
    for (let a = 0; a < 3; a++) {
      const o = a === 0 ? p.x : a === 1 ? p.y : p.z;
      const v = a === 0 ? d.x : a === 1 ? d.y : d.z;
      if (v > -1e-12 && v < 1e-12) {
        if (o <= lo[a] + 1e-9 || o >= hi[a] - 1e-9) return 2;
        continue;
      }
      const near = ((v > 0 ? lo[a] : hi[a]) - o) / v;
      const far = ((v > 0 ? hi[a] : lo[a]) - o) / v;
      if (near > t0) {
        t0 = near;
        axis = a;
        sign = v > 0 ? -1 : 1;
      }
      if (far < t1) t1 = far;
      if (t0 > t1) return 2;
    }
    if (t1 <= 0 || t0 >= best || t0 === -Infinity) return 2;
    if (t0 < 0) {
      // Starting on the face itself.
      if (this.inside(p)) return 2;
      t0 = 0;
    }
    this.hitPart = i;
    this.hitAxis = axis;
    this.hitSign = sign;
    return t0;
  }
  private inside(p: Vector3) {
    return (
      p.x > lo[0] + 1e-6 &&
      p.x < hi[0] - 1e-6 &&
      p.y > lo[1] + 1e-6 &&
      p.y < hi[1] - 1e-6 &&
      p.z > lo[2] + 1e-6 &&
      p.z < hi[2] - 1e-6
    );
  }

  private readonly p0 = new Vector3();
  private readonly p1 = new Vector3();

  /**
   * How much of the straight way from `from` to `to` is free, 0 to 1, with every part where it is
   * now. `skip` leaves out one limb and its armour. Fills `hit` when given.
   */
  cast(from: Vector3, to: Vector3, skip?: Box | null, hit?: Contact) {
    const len = from.distanceTo(to);
    const ux = (to.x - from.x) / (len || 1),
      uy = (to.y - from.y) / (len || 1),
      uz = (to.z - from.z) / (len || 1);
    let best = 1;
    this.hitPart = -1;
    for (let i = 0; i < this.count; i++) {
      const k = i * 4;
      const ox = this.ball[k] - from.x,
        oy = this.ball[k + 1] - from.y,
        oz = this.ball[k + 2] - from.z;
      const m = Math.max(0, Math.min(len, ox * ux + oy * uy + oz * uz));
      const qx = ox - ux * m,
        qy = oy - uy * m,
        qz = oz - uz * m;
      const r = this.ball[k + 3];
      if (qx * qx + qy * qy + qz * qz >= r * r) continue;
      if (skip && this.parts[i].limb === skip) continue;
      this.local(this.now, i, from, this.p0);
      this.local(this.now, i, to, this.p1).sub(this.p0);
      if (this.reachFrom(i, this.p0) < -1e-3) {
        // Begins inside: nothing is free.
        this.hitPart = i;
        this.shallow(i, this.p0);
        best = 0;
        break;
      }
      // A way that ends on the surface, where one clings, is free.
      if (this.gap(this.grown, i, tmp.addVectors(this.p0, this.p1)) > -SKIN * 2) {
        for (let a = 0; a < 3; a++) {
          lo[a] += SKIN * 4;
          hi[a] -= SKIN * 4;
        }
      }
      const t = this.enter(i, this.p0, this.p1, best);
      if (t < best) best = t;
    }
    if (hit) this.tell(hit, best);
    return best;
  }

  /** The limb first met on the straight way, or null. */
  blocks(from: Vector3, to: Vector3, skip?: Box | null) {
    this.cast(from, to, skip);
    return this.hitPart < 0 ? null : this.parts[this.hitPart].limb;
  }

  private tell(hit: Contact, share: number) {
    const i = this.hitPart;
    hit.share = share;
    hit.into = hit.push = 0;
    if (i < 0) {
      hit.box = hit.limb = hit.plate = null;
      return;
    }
    const part = this.parts[i];
    hit.box = part.box;
    hit.limb = part.limb;
    hit.plate = part.plate;
    hit.face.axis = this.hitAxis as Axis;
    hit.face.sign = this.hitSign as 1 | -1;
    this.out(i, this.hitAxis, this.hitSign, hit.normal);
  }

  private shallow(i: number, p: Vector3) {
    const e = i * E;
    let least = Infinity;
    for (let a = 0; a < 3; a++) {
      const v = p.getComponent(a);
      const down = v - this.grown[e + a],
        up = this.grown[e + 3 + a] - v;
      if (down < least) {
        least = down;
        this.hitAxis = a;
        this.hitSign = -1;
      }
      if (up < least) {
        least = up;
        this.hitAxis = a;
        this.hitSign = 1;
      }
    }
    return least;
  }

  /**
   * Moves a body from `from` to `to` over one step of `dt` seconds, while the parts move too.
   * Writes where it ends to `to` and takes the speed into what it met out of `vel`. With `stops`
   * the move ends at the first contact. Returns `hit`.
   */
  move(from: Vector3, to: Vector3, vel: Vector3 | null, dt: number, hit: Contact, stops = false) {
    this.hitPart = -1;
    this.tell(hit, 1);
    at.copy(from);
    rest.subVectors(to, from);
    const len = rest.length();
    // Only the parts near this way matter.
    let any = 0;
    for (let i = 0; i < this.count; i++) {
      this.on[i] = this.isNear(i, from, len) ? 1 : 0;
      any += this.on[i];
    }
    if (!any) return hit;
    this.free(at);

    let t = 0;
    for (let slides = 0; slides < SLIDES; slides++) {
      let best = 1;
      this.hitPart = -1;
      const left = 1 - t;
      for (let i = 0; i < this.count; i++) {
        if (!this.on[i]) continue;
        this.between(i, at, t, this.p0);
        this.local(this.now, i, tmp.addVectors(at, rest), this.p1).sub(this.p0);
        if (this.p1.lengthSq() < 1e-16) continue;
        if (this.reachFrom(i, this.p0) < -1e-3) continue;
        const s = this.enter(i, this.p0, this.p1, best);
        if (s < best) best = s;
      }
      if (this.hitPart < 0) {
        at.add(rest);
        break;
      }
      const i = this.hitPart;
      this.out(i, this.hitAxis, this.hitSign, n);
      at.addScaledVector(rest, best);
      t += left * best;
      // Where the part carries this spot for the rest of the step.
      this.between(i, at, t, this.p0);
      this.world(i, this.p0, was);
      drift.subVectors(was, at);
      // How fast the part itself moves this way, over the whole step.
      this.local(this.before, i, at, this.p1);
      const push = dt > 0 ? this.world(i, this.p1, tmp).sub(at).dot(n) / dt : 0;
      if (!hit.box) {
        this.tell(hit, t);
        hit.push = push;
        hit.into = vel ? push - vel.dot(n) : 0;
      }
      // The part takes the body along.
      const carry = Math.max(0, drift.dot(n));
      rest.multiplyScalar(1 - best);
      const into = rest.dot(n) - carry;
      if (into < 0) rest.addScaledVector(n, -into);
      if (vel) {
        // A moving part takes the body along without throwing it.
        const v = vel.dot(n);
        if (v < 0) vel.addScaledVector(n, -v);
      }
      if (stops || slides === SLIDES - 1) {
        at.addScaledVector(n, carry + SKIN);
        break;
      }
      if (slides > 0 && rest.dot(first) < 0) {
        // In a corner between two surfaces: on along their crease.
        tmp.crossVectors(first, n);
        if (tmp.lengthSq() < 1e-8) rest.set(0, 0, 0);
        else rest.copy(tmp.normalize()).multiplyScalar(rest.dot(tmp));
        if (vel) {
          const along = vel.dot(tmp);
          vel.copy(tmp).multiplyScalar(along);
        }
      }
      first.copy(n);
      rest.addScaledVector(n, SKIN);
      at.addScaledVector(n, SKIN);
    }
    // Pressed by one part into another: squeezed out sideways, the nearest way.
    if (hit.box && this.depth(at) > 1e-3) this.escape(this.now, at);
    to.copy(at);
    return hit;
  }

  /** Local place of `p` in part `i` at share `t` of the step. */
  private between(i: number, p: Vector3, t: number, out: Vector3) {
    if (t <= 0) return this.local(this.before, i, p, out);
    this.local(this.now, i, p, out);
    if (t >= 1) return out;
    this.local(this.before, i, p, mid);
    return out.lerp(mid, 1 - t);
  }

  /**
   * Someone who begins a step inside stone, put there from outside or caught between two limbs,
   * is let out the shortest way that leads into the open.
   */
  free(p: Vector3) {
    return this.escape(this.before, p);
  }

  private escape(m: Float64Array, p: Vector3) {
    let worst = -1,
      deepest = -1e-4;
    for (let i = 0; i < this.count; i++) {
      if (!this.isNear(i, p, 0)) continue;
      const d = this.gap(this.bare, i, this.local(m, i, p, this.p0));
      if (d < deepest) {
        deepest = d;
        worst = i;
      }
    }
    if (worst < 0) return p;
    let least = Infinity;
    // Out through each side of the part, and on through whatever lies behind that side.
    for (let k = 0; k < 6 + WAYS.length; k++) {
      if (k < 6) this.out(worst, k >> 1, k & 1 ? 1 : -1, way);
      else way.copy(WAYS[k - 6]);
      let gone = 0;
      for (let round = 0; round < 6 && gone < least; round++) {
        spot.copy(p).addScaledVector(way, gone);
        let more = 0;
        for (let i = 0; i < this.count; i++) {
          if (!this.isNear(i, spot, 0)) continue;
          const q = this.local(m, i, spot, this.p0);
          // The first part lets go only outside the body's room, later ones once outside them.
          if (round > 0 && this.gap(this.bare, i, q) >= 0) continue;
          if (this.gap(this.grown, i, q) >= 0) continue;
          const o = i * M,
            e = i * E;
          let t = Infinity;
          for (let a = 0; a < 3; a++) {
            const v = m[o + a] * way.x + m[o + 3 + a] * way.y + m[o + 6 + a] * way.z;
            if (Math.abs(v) < 1e-6) continue;
            const edge = v > 0 ? this.grown[e + 3 + a] : this.grown[e + a];
            t = Math.min(t, (edge - q.getComponent(a)) / v);
          }
          more = Math.max(more, t + SKIN);
        }
        if (more <= 0) break;
        gone += more;
        if (round === 5) gone = Infinity;
      }
      if (gone >= least) continue;
      spot.copy(p).addScaledVector(way, gone);
      if (spot.y < 0) continue;
      least = gone;
      out.copy(spot);
    }
    return least < Infinity ? p.copy(out) : p;
  }
}

/** Ways out beside the sides of a part: aslant between them. */
const WAYS: Vector3[] = [];
for (const x of [-1, 0, 1])
  for (const y of [-1, 0, 1])
    for (const z of [-1, 0, 1]) if (x || y || z) WAYS.push(new Vector3(x, y, z).normalize());
const way = new Vector3();

const mid = new Vector3();
const spot = new Vector3();
const out = new Vector3();

function frame(m: Float64Array, o: number, q: Quaternion, p: Vector3) {
  const { x, y, z, w } = q;
  m[o] = 1 - 2 * (y * y + z * z);
  m[o + 1] = 2 * (x * y - w * z);
  m[o + 2] = 2 * (x * z + w * y);
  m[o + 3] = 2 * (x * y + w * z);
  m[o + 4] = 1 - 2 * (x * x + z * z);
  m[o + 5] = 2 * (y * z - w * x);
  m[o + 6] = 2 * (x * z - w * y);
  m[o + 7] = 2 * (y * z + w * x);
  m[o + 8] = 1 - 2 * (x * x + y * y);
  m[o + 9] = p.x;
  m[o + 10] = p.y;
  m[o + 11] = p.z;
}
