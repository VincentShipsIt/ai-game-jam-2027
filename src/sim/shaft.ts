/**
 * The shape of Breakpalm's salt shaft: a tall hollow with ledges at three heights, white salt that
 * breaks and grows back, and salt pillars that hang over the ledges. Only what is solid lives here.
 */
import { Vector3 } from "three";
import { Box, type Face } from "./boxes";
import { T } from "./tuning";

/** The open space inside the walls. `front` is where you come in, `back` faces the heart. */
export const ROOM = { half: 22, front: -86, back: -164, floor: 6, roof: 82 };
/** The middle of the open air, along the room. */
export const CORE = -124;
/** The floor, three heights of ledges, and two more under the bud. */
export const LEVELS = [6, 16, 26, 36, 45, 54] as const;
export const BUD = new Vector3(-2, 66, -139);
/** The way in, low in the front wall, and the way out behind the bud. */
export const MOUTH = { half: 9, top: 28 };
export const OUTLET = { half: 7, low: 58, high: 73 };
/** The passage from the outlet down into the hall of the heart. */
export const PASSAGE = [
  new Vector3(0, 65, -162),
  new Vector3(0, 62, -172),
  new Vector3(0, 54, -182),
  new Vector3(0, 44, -190),
  new Vector3(0, 38, -194),
];

export type Stuff =
  "wall" | "floor" | "rock" | "root" | "rib" | "salt" | "pillar" | "knot" | "fold";

/** One solid piece. All of them stand square to the room. */
export class Solid {
  readonly box: Box;
  readonly min: Vector3;
  readonly max: Vector3;
  isThere = true;
  /** The place this piece belongs to: all tiles of one salt ledge share it. */
  place: Place | null = null;
  constructor(
    readonly stuff: Stuff,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
  ) {
    this.min = new Vector3(x0, y0, z0);
    this.max = new Vector3(x1, y1, z1);
    this.box = new Box(stuff, new Vector3().subVectors(this.max, this.min).multiplyScalar(0.5));
    this.box.pos.addVectors(this.min, this.max).multiplyScalar(0.5);
    this.box.remember();
  }
  get top() {
    return this.max.y;
  }
  /** Whether a point lies over or under it. */
  covers(x: number, z: number, pad = 0) {
    return (
      x > this.min.x - pad && x < this.max.x + pad && z > this.min.z - pad && z < this.max.z + pad
    );
  }
  holds(p: Vector3, pad = 0) {
    return this.covers(p.x, p.z, pad) && p.y > this.min.y - pad && p.y < this.max.y + pad;
  }
  /** Distance along a ray to this piece, or -1. */
  ray(from: Vector3, dir: Vector3, far: number, face?: Face) {
    let near = 0;
    let end = far;
    let axis = -1;
    let sign: 1 | -1 = 1;
    for (let a = 0; a < 3; a++) {
      const p = a === 0 ? from.x : a === 1 ? from.y : from.z;
      const v = a === 0 ? dir.x : a === 1 ? dir.y : dir.z;
      const lo = a === 0 ? this.min.x : a === 1 ? this.min.y : this.min.z;
      const hi = a === 0 ? this.max.x : a === 1 ? this.max.y : this.max.z;
      if (Math.abs(v) < 1e-9) {
        if (p < lo || p > hi) return -1;
        continue;
      }
      const t1 = ((v > 0 ? lo : hi) - p) / v;
      const t2 = ((v > 0 ? hi : lo) - p) / v;
      if (t1 > near) {
        near = t1;
        axis = a;
        sign = v > 0 ? -1 : 1;
      }
      if (t2 < end) end = t2;
      if (near > end) return -1;
    }
    if (axis < 0) return -1;
    if (face) {
      face.axis = axis as 0 | 1 | 2;
      face.sign = sign;
    }
    return near;
  }
}

/** Somewhere to stand, or to hook on the way up. */
export interface Place {
  name: string;
  stuff: Stuff;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
  thick: number;
  parts: Solid[];
}

/** One tile of a salt ledge. */
export interface Crust {
  x: number;
  z: number;
  /** 0 is whole. At 1 it gives way. */
  crack: number;
  /** Seconds until it drops, once it gives way. */
  giving: number;
  /** Seconds until it has grown back. Above zero there is only a hole. */
  gone: number;
  top: number;
  solid: Solid;
}

/** A pillar of salt that hangs by a thin neck. Cut, it falls on what is below. */
export interface Pillar {
  solid: Solid;
  /** Where it hangs from. */
  home: Vector3;
  state: "hangs" | "trembles" | "falls" | "gone";
  clock: number;
  speed: number;
  /** Height of its tip. */
  tip: number;
  long: number;
  /** The floor it will land on. */
  under: number;
}

const { half: W, front: F, back: B, floor: G, roof: R } = ROOM;
const [, L1, L2, L3, L4, TOP] = LEVELS;

type Plan = [string, Stuff, number, number, number, number, number, number];
/**
 * Name, stuff, left, right, back, front, top, thickness. The way winds upward around an open
 * middle, and little hangs over the places where guards fight, so that there is air for the lens.
 */
const PLAN: Plan[] = [
  ["left shelf", "rock", -W, -8, -130, -114, L1, 2],
  ["right shelf", "rock", 8, W, -124, -108, L1, 2],
  ["low salt", "salt", -8, 8, -124, -116, L1, 1],
  // A knuckle of bone rises from the floor, off the back wall. In the cleft behind it you kick
  // from wall to wall up to its top.
  ["knuckle", "rib", -W, -8, -153, -139, L2, L2 - G],
  ["far shelf", "rock", 7, W, -146, -128, L2, 2],
  ["root", "root", -8, 7, -147, -139, L2, 1.6],
  ["front shelf", "rock", -W, -10, -106, -94, L2, 2],
  ["high shelf", "rock", -W, -8, -138, -123, L3, 2],
  ["upper shelf", "rock", 8, W, -120, -104, L3, 2],
  ["high salt", "salt", 0, 8, -116, -108, L3, 1],
  // Up here the stone stands free of the walls.
  ["anvil", "rock", 3, 16, -142, -127, L4, 2],
  ["perch", "rock", -16, -6, -144, -136, L4, 2],
  ["crown", "rock", -10, 5, -155, -141, TOP, 2],
];
/** Knots of root high on the walls, to hook and hang from. */
const KNOTS: [number, number, number][] = [
  [-W, 58, -136],
  [W, 60, -152],
  [-W, 48, -108],
  [W, 50, -118],
  [-16, 66, B],
  [16, 68, B],
  [6, 46, F],
];
/** Where pillars hang: x, z, the height they hang from, and their length. */
const PILLARS: [number, number, number, number][] = [
  [-14, -121, 33, 6],
  [14, -116, 34, 6],
  [14, -144.5, 44, 6],
  [-14, -128, 54, 6],
];

const a = new Vector3();
const c = new Vector3();
const leg = new Vector3();
const AXES = ["y", "x", "z"] as const;
const span = [0, 1];
/** Narrows `span` to the part of a line inside one slab. */
function clip(p: number, d: number, lo: number, hi: number) {
  if (Math.abs(d) < 1e-9) return p > lo && p < hi;
  let t0 = (lo - p) / d;
  let t1 = (hi - p) / d;
  if (t0 > t1) [t0, t1] = [t1, t0];
  if (t0 > span[0]) span[0] = t0;
  if (t1 < span[1]) span[1] = t1;
  return span[0] < span[1];
}
const AROUND: [number, number, number][] = [];
for (const x of [-1, 0, 1])
  for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) AROUND.push([x, y, z]);

export class Shaft {
  readonly solids: Solid[] = [];
  readonly places: Place[] = [];
  readonly crusts: Crust[] = [];
  readonly pillars: Pillar[] = [];
  /** Folds of flesh across the way in and the way out. */
  readonly mouth: Solid;
  readonly outlet: Solid;
  readonly ground: Place;
  /** Salt that dropped in this step, and pillars that burst. */
  dropped: Crust[] = [];
  burst: Pillar[] = [];
  private readonly byBox = new Map<Box, Solid>();

  constructor() {
    // Thick, so that nothing looking for open air finds any behind them.
    const t = 60;
    this.ground = this.place(["floor", "floor", -W, W, B, F, G, t]);
    this.add("wall", -W - t, -W, G - t, R + t, B - t, F + t);
    this.add("wall", W, W + t, G - t, R + t, B - t, F + t);
    this.add("wall", -W, W, R, R + t, B - t, F + t);
    // Front wall around the mouth, back wall around the outlet.
    this.add("wall", -W, -MOUTH.half, G - t, R, F, F + t);
    this.add("wall", MOUTH.half, W, G - t, R, F, F + t);
    this.add("wall", -MOUTH.half, MOUTH.half, MOUTH.top, R, F, F + t);
    this.add("wall", -MOUTH.half, MOUTH.half, G - t, G, F, F + t);
    this.mouth = this.add("fold", -MOUTH.half, MOUTH.half, G, MOUTH.top, F, F + t);
    this.mouth.isThere = false;
    this.add("wall", -W, -OUTLET.half, G - t, R, B - t, B);
    this.add("wall", OUTLET.half, W, G - t, R, B - t, B);
    this.add("wall", -OUTLET.half, OUTLET.half, G - t, OUTLET.low, B - t, B);
    this.add("wall", -OUTLET.half, OUTLET.half, OUTLET.high, R, B - t, B);
    this.outlet = this.add("fold", -OUTLET.half, OUTLET.half, OUTLET.low, OUTLET.high, B - t, B);
    for (const p of PLAN) this.place(p);
    for (const [x, y, z] of KNOTS) {
      const ix = Math.abs(x) === W ? -Math.sign(x) * 1.5 : 0;
      const iz = ix ? 0 : z === F ? -1.5 : 1.5;
      this.add(
        "knot",
        x + Math.min(0, ix * 2) - (ix ? 0 : 1.5),
        x + Math.max(0, ix * 2) + (ix ? 0 : 1.5),
        y - 1.5,
        y + 1.5,
        z + Math.min(0, iz * 2) - (iz ? 0 : 1.5),
        z + Math.max(0, iz * 2) + (iz ? 0 : 1.5),
      );
    }
    for (const [x, z, y, long] of PILLARS) {
      const solid = this.add("pillar", x - 1.3, x + 1.3, y - long, y, z - 1.3, z + 1.3);
      this.pillars.push({
        solid,
        home: new Vector3(x, y, z),
        state: "hangs",
        clock: 0,
        speed: 0,
        tip: y - long,
        long,
        under: this.floorAt(x, z, y - long - 1),
      });
    }
  }

  private add(
    stuff: Stuff,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
  ) {
    const s = new Solid(stuff, x0, x1, y0, y1, z0, z1);
    this.solids.push(s);
    this.byBox.set(s.box, s);
    return s;
  }
  private place([name, stuff, x0, x1, z0, z1, top, thick]: Plan): Place {
    const place: Place = { name, stuff, x0, x1, z0, z1, top, thick, parts: [] };
    const nx = stuff === "salt" ? Math.max(1, Math.round((x1 - x0) / 4)) : 1;
    const nz = stuff === "salt" ? Math.max(1, Math.round((z1 - z0) / 4)) : 1;
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < nz; j++) {
        const w = (x1 - x0) / nx;
        const d = (z1 - z0) / nz;
        const s = this.add(
          stuff,
          x0 + i * w,
          x0 + (i + 1) * w,
          top - thick,
          top,
          z0 + j * d,
          z0 + (j + 1) * d,
        );
        s.place = place;
        place.parts.push(s);
        if (stuff === "salt")
          this.crusts.push({
            x: s.box.pos.x,
            z: s.box.pos.z,
            top,
            crack: 0,
            giving: 0,
            gone: 0,
            solid: s,
          });
      }
    this.places.push(place);
    return place;
  }

  named(name: string) {
    return this.places.find((p) => p.name === name)!;
  }
  of(box: Box | null | undefined) {
    return box ? (this.byBox.get(box) ?? null) : null;
  }
  /** Inside the walls, or on the way through them. */
  static holds(p: Vector3) {
    return p.z < F + 1 && p.z > B - 1 && Math.abs(p.x) < W + 1 && p.y > G - 2;
  }

  /** The highest top at or a little above `y`. */
  under(x: number, z: number, y: number, up = 0.6): Solid | null {
    let best: Solid | null = null;
    for (const s of this.solids) {
      if (!s.isThere || !s.place) continue;
      if (s.top > y + up || (best && s.top <= best.top) || !s.covers(x, z)) continue;
      best = s;
    }
    return best;
  }
  floorAt(x: number, z: number, y: number, up = 0.6) {
    return this.under(x, z, y, up)?.top ?? Number.NEGATIVE_INFINITY;
  }
  touching(p: Vector3, pad: number, skip?: Solid | null): Solid | null {
    for (const s of this.solids) if (s.isThere && s !== skip && s.holds(p, pad)) return s;
    return null;
  }
  /** What a body with its feet at `p` runs into. */
  body(p: Vector3, wide = 0.4, tall = 1.8, skip?: Solid | null): Solid | null {
    for (const s of this.solids) {
      if (!s.isThere || s === skip) continue;
      if (
        p.x > s.min.x - wide &&
        p.x < s.max.x + wide &&
        p.z > s.min.z - wide &&
        p.z < s.max.z + wide &&
        p.y < s.max.y &&
        p.y + tall > s.min.y
      )
        return s;
    }
    return null;
  }
  /** The first piece along a ray. */
  cast(from: Vector3, dir: Vector3, far: number, face?: Face, skip?: Solid | null) {
    let best: Solid | null = null;
    let t = far;
    for (const s of this.solids) {
      if (!s.isThere || s === skip) continue;
      const d = s.ray(from, dir, t, face);
      if (d < 0) continue;
      t = d;
      best = s;
    }
    return best ? { solid: best, t } : null;
  }
  /** Nothing solid between two points. */
  clear(from: Vector3, to: Vector3, slack = 0.3) {
    a.subVectors(to, from);
    const d = a.length();
    if (d <= slack) return true;
    a.divideScalar(d);
    for (const s of this.solids) if (s.isThere && s.ray(from, a, d - slack) >= 0) return false;
    return true;
  }

  /**
   * Moves a body and keeps it out of everything solid, one axis at a time, in steps shorter than
   * the thinnest piece. Returns the side it ran into, with the way out of it in `out`.
   */
  move(p: Vector3, vel: Vector3, dt: number, out: Vector3, wide = 0.4, tall = 1.8): Solid | null {
    let met: Solid | null = null;
    let ground: Solid | null = null;
    out.set(0, 0, 0);
    const steps = Math.max(1, Math.ceil((vel.length() * dt) / 0.4));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      for (const axis of AXES) {
        const v = vel[axis];
        if (v === 0) continue;
        const was = p[axis];
        p[axis] += v * h;
        const s = this.body(p, wide, tall);
        if (!s) continue;
        if (axis === "y")
          p.y = v > 0 ? Math.max(was, s.min.y - tall - 0.001) : Math.min(was, s.max.y);
        else
          p[axis] =
            v > 0
              ? Math.max(was, s.min[axis] - wide - 0.001)
              : Math.min(was, s.max[axis] + wide + 0.001);
        vel[axis] = 0;
        // Ground under the feet counts before a wall at the side.
        if (axis === "y" && v < 0) ground = s;
        if (ground) {
          met = ground;
          out.set(0, 1, 0);
          continue;
        }
        met = s;
        out.set(0, 0, 0)[axis] = v > 0 ? -1 : 1;
      }
    }
    return met;
  }
  /**
   * One step along a way that was tested before. Takes the points reached off `path`. Returns
   * what stopped the body, if anything moved into the way.
   */
  follow(p: Vector3, vel: Vector3, path: Vector3[], speed: number, dt: number, out: Vector3) {
    let left = speed * dt;
    const from = c.copy(p);
    out.set(0, 0, 0);
    let met: Solid | null = null;
    while (path.length && left > 1e-6 && !met) {
      const to = path[0];
      leg.subVectors(to, p);
      const d = leg.length();
      const go = Math.min(d, left);
      if (d > 1e-6) {
        leg.multiplyScalar(go / d / dt);
        met = this.move(p, leg, dt, out);
      }
      left -= go;
      if (go === d && !met) {
        // Rounding aside, the body is there.
        p.copy(to);
        path.shift();
      } else if (met) break;
    }
    vel.subVectors(p, from).divideScalar(dt);
    return met;
  }
  /** What holds up a body with its feet at `p`: any ground under its width. */
  support(p: Vector3, wide = 0.41): Solid | null {
    let best: Solid | null = null;
    for (const s of this.solids) {
      if (!s.isThere || !s.place || Math.abs(s.top - p.y) > 0.05) continue;
      if (!s.covers(p.x, p.z, wide)) continue;
      if (s.covers(p.x, p.z)) return s;
      best ??= s;
    }
    return best;
  }
  /**
   * What becomes of a guard that came down on `s`. False when there is nothing to stand on, as
   * on a pillar, a knot or only an edge: then `vel` carries it off.
   */
  footing(s: Solid, p: Vector3, vel: Vector3, wide: number) {
    if (s.place && this.under(p.x, p.z, s.top, 0.05)?.top === s.top) return true;
    const off = new Vector3(p.x - s.box.pos.x, 0, p.z - s.box.pos.z);
    if (s.place)
      off.set(
        p.x < s.min.x ? -1 : p.x > s.max.x ? 1 : 0,
        0,
        p.z < s.min.z ? -1 : p.z > s.max.z ? 1 : 0,
      );
    else {
      // Toward the open middle, never into a wall.
      off.x -= s.box.pos.x * 0.05;
      off.z -= (s.box.pos.z - CORE) * 0.05;
    }
    if (off.lengthSq() < 1e-6) off.set(1, 0, 0);
    off.normalize();
    const away = p.clone().addScaledVector(off, wide + 0.3);
    away.y += 0.05;
    if (s.place && this.body(away, wide, 1.8)) return true;
    vel.copy(off).multiplyScalar(5);
    return false;
  }
  /** Whether a body at `p` is in the open air inside the walls. */
  isOpen(p: Vector3, wide = 0.4, tall = 1.8) {
    return (
      Math.abs(p.x) <= ROOM.half - wide + 0.01 &&
      p.z <= ROOM.front - wide + 0.01 &&
      p.z >= ROOM.back + wide - 0.01 &&
      p.y >= ROOM.floor - 0.01 &&
      p.y <= ROOM.roof - tall + 0.01 &&
      !this.body(p, wide, tall)
    );
  }
  /** The open spot nearest to `p`, for choosing where to go. */
  nearest(p: Vector3, out: Vector3, wide = 0.45) {
    out.set(
      Math.max(-ROOM.half + wide, Math.min(ROOM.half - wide, p.x)),
      Math.max(ROOM.floor, Math.min(ROOM.roof - 2, p.y)),
      Math.max(ROOM.back + wide, Math.min(ROOM.front - wide, p.z)),
    );
    if (this.isOpen(out, wide)) return out;
    const from = out.clone();
    for (let r = 0.5; r < 30; r += 0.5) {
      let best = Infinity;
      for (const [x, y, z] of AROUND) {
        c.set(from.x + x * r, from.y + y * r, from.z + z * r);
        const d = c.distanceTo(from);
        if (d < best && this.isOpen(c, wide)) {
          best = d;
          out.copy(c);
        }
      }
      if (best < Infinity) return out;
    }
    return out;
  }

  /** Whether a body can travel straight from one spot to another. */
  open(from: Vector3, to: Vector3, wide = 0.4) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    for (const s of this.solids) {
      if (!s.isThere) continue;
      // The piece grown by the size of the body, against the line its feet travel.
      span[0] = 0;
      span[1] = 1;
      if (
        clip(from.x, dx, s.min.x - wide, s.max.x + wide) &&
        clip(from.z, dz, s.min.z - wide, s.max.z + wide) &&
        clip(from.y, dy, s.min.y - 1.8, s.max.y)
      )
        return false;
    }
    return true;
  }
  /** Whether every leg of a way is open. */
  isWay(from: Vector3, path: readonly Vector3[]) {
    let at = from;
    for (const p of path) {
      if (!this.open(at, p)) return false;
      at = p;
    }
    return true;
  }
  /** Up beside an edge and over it onto `to`, or nothing when that way is shut. */
  over(from: Vector3, to: Vector3): Vector3[] | null {
    const lift = Math.max(from.y, to.y) + 0.4;
    const path = [new Vector3(from.x, lift, from.z), new Vector3(to.x, lift, to.z), to.clone()];
    return this.isWay(from, path) ? path : null;
  }
  /**
   * A way through open air from one spot to another: straight when it can, else by one or two
   * points beside, above or in the open middle. Empty when there is none.
   */
  route(from: Vector3, to: Vector3): Vector3[] {
    if (this.open(from, to)) return [to.clone()];
    const top = Math.max(from.y, to.y) + 2.5;
    const low = Math.min(from.y, to.y) - 4;
    const mid = new Vector3().lerpVectors(from, to, 0.5);
    const tries: Vector3[][] = [
      [new Vector3(from.x, top, from.z)],
      [new Vector3(to.x, top, to.z)],
      [new Vector3(from.x, top, from.z), new Vector3(to.x, top, to.z)],
      [new Vector3(mid.x, top + 4, mid.z)],
      [new Vector3(to.x, from.y, to.z)],
      [new Vector3(from.x, to.y, from.z)],
      [new Vector3(from.x, low, from.z), new Vector3(to.x, low, to.z)],
    ];
    for (const z of [mid.z, CORE, F - 18])
      for (const y of [top, mid.y]) {
        const core = new Vector3(0, y, z);
        tries.push([core]);
        tries.push([
          new Vector3(from.x * 0.3, from.y + 1, from.z),
          new Vector3(0, top, z),
          new Vector3(to.x * 0.5, top, to.z),
        ]);
      }
    // Out from under whatever is overhead, on every side.
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      for (const r of [5, 9, 14]) {
        const o = new Vector3(from.x + dx * r, from.y + 0.5, from.z + dz * r);
        tries.push([o, new Vector3(o.x, top, o.z)]);
        const q = new Vector3(to.x + dx * r, to.y + 1, to.z + dz * r);
        tries.push([new Vector3(q.x, from.y + 0.5, q.z), q]);
      }
    let best: Vector3[] = [];
    let least = Infinity;
    for (const t of tries) {
      const path = [...t, to];
      let len = 0;
      let at = from;
      for (const p of path) {
        len += at.distanceTo(p);
        at = p;
      }
      if (len >= least) continue;
      if (!t.every((p) => this.isOpen(p)) || !this.isWay(from, path)) continue;
      least = len;
      best = path.map((p) => p.clone());
    }
    return best;
  }

  /** The separate places a hook can reach from here: ledges, knots and pillars. */
  holds(from: Vector3, range: number, own?: Place | null) {
    const found = new Set<Place | Solid>();
    const dir = new Vector3();
    const at = new Vector3();
    for (const s of this.solids) {
      const key = s.place ?? s;
      if (!s.isThere || found.has(key) || key === own) continue;
      if (s.stuff === "wall" || s.stuff === "floor" || s.stuff === "fold") continue;
      const { pos, half } = s.box;
      const near = from.clone().clamp(s.min, s.max).lerp(pos, 0.2);
      const tries = [
        near,
        pos.clone(),
        ...[-0.8, 0.8].flatMap((i) =>
          [-0.8, 0.8].map((j) => new Vector3(pos.x + i * half.x, pos.y, pos.z + j * half.z)),
        ),
      ];
      for (const t of tries) {
        dir.subVectors(at.copy(t), from);
        if (dir.length() > range) continue;
        const hit = this.cast(from, dir.normalize(), range);
        if (hit && (hit.solid.place ?? hit.solid) === key) {
          found.add(key);
          break;
        }
      }
    }
    return [...found];
  }

  // ---------------------------------------------------------------- salt

  crustAt(x: number, z: number, y: number) {
    for (const c of this.crusts) if (Math.abs(c.top - y) < 0.3 && c.solid.covers(x, z)) return c;
    return null;
  }
  crustOf(s: Solid | null | undefined) {
    return s?.stuff === "salt" ? (this.crusts.find((c) => c.solid === s) ?? null) : null;
  }
  /** The same salt as ever: running wears it down and leaves time to get off, a hard landing does not. */
  press(c: Crust | null, amount: number, isHard = false) {
    if (!c || c.gone > 0) return;
    const whole = c.crack < 1;
    c.crack = Math.min(1, c.crack + amount);
    if (c.crack < 1) return;
    if (isHard) this.drop(c);
    else if (whole) c.giving = T.inside.salt.give;
  }
  private drop(c: Crust) {
    c.gone = T.inside.salt.back;
    c.giving = 0;
    c.solid.isThere = false;
    this.dropped.push(c);
  }
  pillarOf(s: Solid | null | undefined) {
    return s?.stuff === "pillar" ? (this.pillars.find((p) => p.solid === s) ?? null) : null;
  }
  /** The neck gives. */
  cut(p: Pillar) {
    if (p.state !== "hangs") return false;
    p.state = "trembles";
    p.clock = 0;
    return true;
  }

  /** `isTaken` says whether someone is where salt would grow back. */
  step(dt: number, isTaken: (s: Solid) => boolean = () => false) {
    const S = T.inside.salt;
    this.dropped = [];
    this.burst = [];
    for (const c of this.crusts) {
      if (c.gone > 0) {
        // Salt does not grow through a body. It waits beside it.
        if (c.gone <= dt && isTaken(c.solid)) continue;
        c.gone = Math.max(0, c.gone - dt);
        if (c.gone === 0) {
          c.crack = 0;
          c.solid.isThere = true;
        }
      } else if (c.giving > 0) {
        c.giving -= dt;
        if (c.giving <= 0) this.drop(c);
      } else c.crack = Math.max(0, c.crack - S.heal * dt);
    }
    for (const p of this.pillars) {
      p.clock += dt;
      if (p.state === "trembles" && p.clock >= T.shaft.pillar.tremble) {
        p.state = "falls";
        p.clock = p.speed = 0;
        p.solid.isThere = false;
      } else if (p.state === "falls") {
        p.speed += T.fighter.gravity * 1.4 * dt;
        p.tip -= p.speed * dt;
        p.under = this.floorAt(p.home.x, p.home.z, p.home.y - p.long - 1);
        if (p.tip <= p.under) this.shatter(p);
      } else if (p.state === "gone" && p.clock >= S.back && !isTaken(p.solid)) {
        p.state = "hangs";
        p.clock = 0;
        p.tip = p.home.y - p.long;
        p.solid.isThere = true;
      }
    }
  }
  shatter(p: Pillar) {
    p.state = "gone";
    p.clock = 0;
    this.burst.push(p);
  }
}
