import { type Quaternion, Vector3 } from "three";
import { type Box, faceNormal, random } from "./boxes";
import { contact, Solids } from "./collide";
import { type Colossus, Danger } from "./colossus";
import type { Fighter, Hook, State } from "./fighter";
import type { Plate } from "./giant";
import { addArmour } from "./route";
import { T } from "./tuning";
import type { Ring } from "./world";

const C = T.company;
const L = T.flight;
const F = T.fighter;
const S = T.swing;

/** What a hunter of the company is doing. */
export const OUT = 0;
export const GROUND = 1;
export const TETHER = 2;
export const AIR = 3;
export const SWING = 4;
export const ZIP = 5;
export const CLING = 6;
export const DOWN = 7;
const SHOWN: State[] = ["ground", "ground", "tether", "air", "swing", "zip", "climb", "down"];

/** Numbers per hunter in `body`: place, speed, and the point the hook holds. */
export const STRIDE = 9;
/** How close to stone a hunter in flight comes, and how much further below an overhang. */
const PAD = T.flight.gap;
const TALL = T.cut.tall;
/** How close to stone a walker comes. */
const STEP = 0.8;
const NEVER = 1e9;
/** Further than this in one step, and the limb has jerked out from under whoever held it. */
const JERK = 4;

/** What the company needs of the battle around it. */
export interface Field {
  readonly giant: Colossus;
  readonly fighters: Fighter[];
  readonly friends: readonly { readonly parts: Box[] }[];
  readonly rings: Ring[];
  readonly time: number;
  readonly outcome: string;
  readonly callLeft: number;
  reserves: number;
}
/** What only the battle itself may do. */
export interface Hands {
  /** Tears at a plate, by `most` at the very most. */
  tear(plate: Plate, pull: number, most: number): void;
  hurt(f: Fighter, damage: number, from: Vector3, push: number): void;
  place(f: Fighter): void;
  look(id: number): Vector3 | undefined;
}

function turn(out: Float64Array, o: number, q: Quaternion, p: Vector3) {
  const x = q.x,
    y = q.y,
    z = q.z,
    w = q.w;
  out[o] = 1 - 2 * (y * y + z * z);
  out[o + 1] = 2 * (x * y - w * z);
  out[o + 2] = 2 * (x * z + w * y);
  out[o + 3] = p.x;
  out[o + 4] = 2 * (x * y + w * z);
  out[o + 5] = 1 - 2 * (x * x + z * z);
  out[o + 6] = 2 * (y * z - w * x);
  out[o + 7] = p.y;
  out[o + 8] = 2 * (x * z - w * y);
  out[o + 9] = 2 * (y * z + w * x);
  out[o + 10] = 1 - 2 * (x * x + y * y);
  out[o + 11] = p.z;
}

const began = new Vector3(),
  ends = new Vector3(),
  going = new Vector3();
const met = contact();
const more = new Float64Array(6);

/**
 * Everything solid of a giant, each part as a matrix worked out once a step. This is the one place
 * where the company asks what it runs into and what its hooks can reach.
 */
export class Stone {
  readonly boxes: Box[] = [];
  /** How many of them are parts of the giant itself. Armour follows, then what only stops walkers. */
  readonly parts: number;
  private readonly own: number;
  count: number;
  /** Twelve numbers a part: three rows of turn and place. Now and one step ago. */
  now: Float64Array;
  was: Float64Array;
  /** Half sizes, and how far from its middle a part reaches at most, squared. */
  half: Float64Array;
  /** The part each piece belongs to. Armour belongs to the part it sits on. */
  owner: Int16Array;
  /** 1 while it stops those who fly. */
  solid: Uint8Array;
  /** 1 while the announced blow will shake it. */
  doomed: Uint8Array;
  /** What stops walkers now: everything solid near the ground. */
  walks: Int16Array;
  private walking = 0;
  /** What the giant itself counts as stopping walkers. */
  readonly floor: Int16Array;
  floors = 0;
  /** The answer of the last question: a point, a normal, and a distance. */
  x = 0;
  y = 0;
  z = 0;
  nx = 0;
  ny = 0;
  nz = 0;
  far = 0;
  private lowX = 0;
  private lowY = 0;
  private lowZ = 0;
  private highX = 0;
  private highY = 0;
  private highZ = 0;
  private mood = "";
  /** The same stone and armour as every other movement meets it. */
  private readonly air = new Solids(PAD, TALL);
  private readonly near = new Solids(T.flight.off, TALL);
  private readonly index = new Map<Box, number>();

  constructor(private readonly giant: Colossus) {
    this.parts = giant.parts.length;
    for (const b of giant.parts) this.boxes.push(b);
    for (const p of giant.plates) this.boxes.push(p.box);
    for (const b of giant.solids) if (!this.boxes.includes(b)) this.boxes.push(b);
    this.own = this.count = this.boxes.length;
    const n = this.own;
    this.now = new Float64Array(n * 12);
    this.was = new Float64Array(n * 12);
    this.half = new Float64Array(n * 4);
    this.owner = new Int16Array(n);
    this.solid = new Uint8Array(n);
    this.doomed = new Uint8Array(n);
    this.walks = new Int16Array(n);
    this.floor = new Int16Array(n);
    for (let j = 0; j < this.own; j++) {
      this.index.set(this.boxes[j], j);
      this.owner[j] = j;
      this.size(j);
    }
    for (let k = 0; k < giant.plates.length; k++)
      this.owner[this.parts + k] = Math.max(0, giant.parts.indexOf(giant.plates[k].part));
    this.update([], false);
  }
  /** Once, when a giant that comes to help brings parts of its own. */
  private grow(n: number) {
    const owner = new Int16Array(n);
    owner.set(this.owner);
    this.owner = owner;
    this.now = new Float64Array(n * 12);
    this.was = new Float64Array(n * 12);
    this.half = new Float64Array(n * 4);
    this.solid = new Uint8Array(n);
    this.doomed = new Uint8Array(n);
    this.walks = new Int16Array(n);
    for (let j = 0; j < this.own; j++) this.size(j);
  }
  private size(j: number) {
    const { x, y, z } = this.boxes[j].half;
    const H = this.half;
    H[j * 4] = x;
    H[j * 4 + 1] = y;
    H[j * 4 + 2] = z;
    H[j * 4 + 3] = Math.sqrt(x * x + y * y + z * z);
  }
  /** The piece of armour `k`. */
  armour(k: number) {
    return this.parts + k;
  }

  update(friends: Field["friends"], isWarned: boolean) {
    const g = this.giant;
    const armour = this.parts + g.plates.length;
    this.count = this.own;
    let guests = 0;
    for (let i = 0; i < friends.length; i++) guests += friends[i].parts.length;
    if (this.own + guests > this.solid.length) this.grow(this.own + guests);
    for (let i = 0; i < friends.length; i++) {
      const parts = friends[i].parts;
      for (let k = 0; k < parts.length; k++) {
        this.index.set(parts[k], this.count);
        this.boxes[this.count] = parts[k];
        this.owner[this.count] = this.count;
        this.size(this.count++);
      }
    }
    let lx = 1e9,
      ly = 1e9,
      lz = 1e9,
      hx = -1e9,
      hy = -1e9,
      hz = -1e9;
    this.air.clear();
    this.near.clear();
    for (let j = 0; j < this.count; j++) {
      const b = this.boxes[j];
      turn(this.now, j * 12, b.quat, b.pos);
      turn(this.was, j * 12, b.prevQuat, b.prevPos);
      const o = this.owner[j];
      if (j < this.parts) {
        this.solid[j] = g.strikes(b) ? 0 : 1;
        this.doomed[j] = isWarned && g.endangers(b) ? 1 : 0;
      } else if (j < armour) {
        this.solid[j] = g.plates[j - this.parts].broken ? 0 : this.solid[o];
        this.doomed[j] = this.doomed[o];
      } else {
        this.solid[j] = j < this.own ? 0 : 1;
        this.doomed[j] = 0;
      }
      if (this.solid[j]) {
        const plate = j >= this.parts && j < armour ? g.plates[j - this.parts] : null;
        if (g.bulge(b, more)) {
          this.air.add(b, plate, more);
          this.near.add(b, plate, more);
        } else if (plate) {
          addArmour(this.air, plate, g.isDirect);
          addArmour(this.near, plate, g.isDirect);
        } else {
          this.air.add(b);
          this.near.add(b);
        }
      }
      const r = this.half[j * 4 + 3] + 24;
      const { x, y, z } = b.pos;
      if (x - r < lx) lx = x - r;
      if (y - r < ly) ly = y - r;
      if (z - r < lz) lz = z - r;
      if (x + r > hx) hx = x + r;
      if (y + r > hy) hy = y + r;
      if (z + r > hz) hz = z + r;
    }
    this.lowX = lx;
    this.lowY = ly;
    this.lowZ = lz;
    this.highX = hx;
    this.highY = hy;
    this.highZ = hz;
    // What stops walkers changes only with what the giant does.
    if (g.mood !== this.mood) {
      this.mood = g.mood;
      this.floors = 0;
      for (const b of g.solids) {
        const j = this.boxes.indexOf(b);
        if (j >= 0) this.floor[this.floors++] = j;
      }
    }
    this.walking = 0;
    for (let j = 0; j < this.count; j++)
      if (this.solid[j] && this.now[j * 12 + 7] - this.half[j * 4 + 3] < 3)
        this.walks[this.walking++] = j;
    for (let k = 0; k < this.floors; k++)
      if (!this.solid[this.floor[k]]) this.walks[this.walking++] = this.floor[k];
  }

  /** A point of part `j` on the shore. The answer is in x, y, z. */
  out(j: number, x: number, y: number, z: number, M = this.now) {
    const m = j * 12;
    this.x = M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3];
    this.y = M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7];
    this.z = M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11];
  }
  /** A direction of part `j` on the shore. The answer is in nx, ny, nz. */
  way(j: number, x: number, y: number, z: number) {
    const M = this.now,
      m = j * 12;
    this.nx = M[m] * x + M[m + 1] * y + M[m + 2] * z;
    this.ny = M[m + 4] * x + M[m + 5] * y + M[m + 6] * z;
    this.nz = M[m + 8] * x + M[m + 9] * y + M[m + 10] * z;
  }
  /** A point of the shore in the space of part `j`. The answer is in x, y, z. */
  into(j: number, x: number, y: number, z: number) {
    const M = this.now,
      m = j * 12;
    const rx = x - M[m + 3],
      ry = y - M[m + 7],
      rz = z - M[m + 11];
    this.x = M[m] * rx + M[m + 4] * ry + M[m + 8] * rz;
    this.y = M[m + 1] * rx + M[m + 5] * ry + M[m + 9] * rz;
    this.z = M[m + 2] * rx + M[m + 6] * ry + M[m + 10] * rz;
  }

  /**
   * The piece that is closer than `pad` to this point, or -1. First the distance to each middle,
   * then the exact shape. Leaves the nearest way out in x, y, z and its normal in nx, ny, nz.
   * Pieces that belong to part `skip` do not count.
   */
  meet(px: number, py: number, pz: number, pad: number, skip = -1, upTo = this.count) {
    if (
      px < this.lowX ||
      px > this.highX ||
      py > this.highY ||
      pz < this.lowZ ||
      pz > this.highZ ||
      py < this.lowY
    )
      return -1;
    const M = this.now,
      H = this.half;
    for (let j = 0; j < upTo; j++) {
      if (!this.solid[j]) continue;
      const m = j * 12,
        b = j * 4;
      const rx = px - M[m + 3],
        ry = py - M[m + 7],
        rz = pz - M[m + 11];
      const r = H[b + 3] + pad * 1.75;
      if (rx * rx + ry * ry + rz * rz >= r * r || this.owner[j] === skip) continue;
      let x = M[m] * rx + M[m + 4] * ry + M[m + 8] * rz;
      const gx = H[b] + pad - Math.abs(x);
      if (gx <= 0) continue;
      let y = M[m + 1] * rx + M[m + 5] * ry + M[m + 9] * rz;
      const gy = H[b + 1] + pad - Math.abs(y);
      if (gy <= 0) continue;
      let z = M[m + 2] * rx + M[m + 6] * ry + M[m + 10] * rz;
      const gz = H[b + 2] + pad - Math.abs(z);
      if (gz <= 0) continue;
      let ax = 0,
        ay = 0,
        az = 0;
      if (gx <= gy && gx <= gz) {
        ax = x < 0 ? -1 : 1;
        x += ax * gx;
      } else if (gy <= gz) {
        ay = y < 0 ? -1 : 1;
        y += ay * gy;
      } else {
        az = z < 0 ? -1 : 1;
        z += az * gz;
      }
      this.out(j, x, y, z);
      this.way(j, ax, ay, az);
      return j;
    }
    return -1;
  }

  /**
   * Moves body `o` of `B` on from where it began this step, past whatever it meets on the way, by
   * the same rule as a person. Returns the piece met first, or -1, and leaves its normal in nx, ny, nz.
   */
  move(B: Float64Array, o: number, bx: number, by: number, bz: number, dt: number, stops = false) {
    const x = B[o],
      y = B[o + 1],
      z = B[o + 2];
    if (
      Math.max(x, bx) < this.lowX ||
      Math.min(x, bx) > this.highX ||
      Math.min(y, by) > this.highY ||
      Math.max(z, bz) < this.lowZ ||
      Math.min(z, bz) > this.highZ
    )
      return -1;
    began.set(bx, by, bz);
    ends.set(x, y, z);
    going.set(B[o + 3], B[o + 4], B[o + 5]);
    const hit = (stops ? this.near : this.air).move(began, ends, going, dt, met, stops);
    B[o] = ends.x;
    B[o + 1] = ends.y;
    B[o + 2] = ends.z;
    if (!hit.box) return -1;
    B[o + 3] = going.x;
    B[o + 4] = going.y;
    B[o + 5] = going.z;
    this.nx = hit.normal.x;
    this.ny = hit.normal.y;
    this.nz = hit.normal.z;
    return this.index.get(hit.box) ?? -1;
  }
  /** Whether a body has room at this place. `skip` leaves out one part and its armour. */
  isClear(x: number, y: number, z: number, slack = 0, skip = -1) {
    if (x < this.lowX || x > this.highX || y > this.highY || z < this.lowZ || z > this.highZ)
      return true;
    return !this.air.holder(ends.set(x, y, z), slack, skip < 0 ? null : this.boxes[skip]);
  }
  /** Room around a body at this place, up to `far`. */
  space(x: number, y: number, z: number, far: number, skip = -1) {
    return this.near.space(ends.set(x, y, z), far, skip < 0 ? null : this.boxes[skip]);
  }
  /** Moves a clinging body out from what has grown under it. The answer is in x, y, z. */
  reseat(j: number, x: number, y: number, z: number) {
    ends.set(x, y, z);
    going.set(this.nx, this.ny, this.nz);
    const by = this.near.exit(ends, going, this.boxes[this.owner[j]]);
    this.x = x + this.nx * by;
    this.y = y + this.ny * by;
    this.z = z + this.nz * by;
    return by;
  }
  /**
   * Whether a body can cling well at this spot: away from the ends of a limb, where joints bulge,
   * and with open air around and in front.
   */
  holds(j: number, x: number, y: number, z: number, ax: number, ay: number, az: number) {
    const own = this.owner[j];
    this.seat(j, x, y, z, ax, ay, az);
    const sx = this.x,
      sy = this.y,
      sz = this.z,
      nx = this.nx,
      ny = this.ny,
      nz = this.nz;
    if (this.space(sx, sy, sz, 1) < -0.05) return false;
    if (this.space(sx, sy, sz, L.elbow, own) < L.elbow) return false;
    if (this.space(sx + nx * 3, sy + ny * 3, sz + nz * 3, 1) < 1) return false;
    // Along a limb, which runs along its y, the middle is the surest hold.
    const H = this.half,
      b = own * 4;
    if (H[b + 1] > Math.max(H[b], H[b + 2]) * 1.05) {
      this.into(own, sx, sy, sz);
      if (Math.abs(this.y) > H[b + 1] * 0.75) return false;
    }
    return true;
  }
  /** Whether a body flies straight from one place to another without touching anything. */
  isWay(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    return this.near.cast(began.set(x, y, z), ends.set(tx, ty, tz)) >= 1;
  }
  /** Where `stands` last found a hold, in the space of that piece. */
  readonly spot = new Float64Array(6);
  /** Whether a body that came down at this place on piece `j` can stay there. */
  stands(j: number, x: number, y: number, z: number, pad: number = PAD) {
    const nx = this.nx,
      ny = this.ny,
      nz = this.nz;
    this.into(j, x - nx * pad, y - ny * pad, z - nz * pad);
    const lx = this.x,
      ly = this.y,
      lz = this.z;
    this.into(j, x - nx * (pad - 1), y - ny * (pad - 1), z - nz * (pad - 1));
    const ax = this.x - lx,
      ay = this.y - ly,
      az = this.z - lz;
    const ok = this.holds(j, lx, ly, lz, ax, ay, az);
    if (ok) {
      this.seat(j, lx, ly, lz, ax, ay, az);
      this.into(j, this.x, this.y, this.z);
      const S = this.spot;
      S[0] = this.x;
      S[1] = this.y;
      S[2] = this.z;
      S[3] = ax;
      S[4] = ay;
      S[5] = az;
    }
    this.nx = nx;
    this.ny = ny;
    this.nz = nz;
    return ok;
  }
  /**
   * Where a body clings to piece `j` at the local point and normal: out from it until clear of the
   * part and its armour. The answer is in x, y, z and nx, ny, nz.
   */
  seat(j: number, x: number, y: number, z: number, ax: number, ay: number, az: number) {
    this.out(j, x, y, z);
    this.way(j, ax, ay, az);
    const off = this.near.room(this.ny);
    ends.set(this.x + this.nx * off, this.y + this.ny * off, this.z + this.nz * off);
    going.set(this.nx, this.ny, this.nz);
    ends.addScaledVector(going, this.near.exit(ends, going, this.boxes[this.owner[j]]));
    this.x = ends.x;
    this.y = ends.y;
    this.z = ends.z;
  }

  /**
   * Keeps a walker out of everything solid that reaches down to the ground, armour included. True
   * when it moved, to x and z. The way out is level and leads on through whatever lies behind.
   */
  keepOut(px: number, pz: number) {
    if (px < this.lowX || px > this.highX || pz < this.lowZ || pz > this.highZ) return false;
    // What rolls over people hits them and does not push them aside.
    if (!this.floors) return false;
    const j = this.under(px, pz);
    if (j < 0) return false;
    let least = Infinity,
      bx = px,
      bz = pz;
    const M = this.now,
      m = j * 12;
    for (let k = 0; k < 18; k++) {
      let dx: number, dz: number;
      if (k < 6) {
        const a = k >> 1,
          sign = k & 1 ? 1 : -1;
        dx = M[m + a] * sign;
        dz = M[m + 8 + a] * sign;
        const l = Math.sqrt(dx * dx + dz * dz);
        if (l < 0.3) continue;
        dx /= l;
        dz /= l;
      } else {
        const t = ((k - 6) / 12) * Math.PI * 2;
        dx = Math.sin(t);
        dz = Math.cos(t);
      }
      let gone = 0,
        at = j;
      for (let n = 0; n < 8 && at >= 0 && gone < least; n++) {
        gone += this.leave(at, px + dx * gone, pz + dz * gone, dx, dz) + 0.02;
        at = this.under(px + dx * gone, pz + dz * gone);
      }
      if (at >= 0 || gone >= least) continue;
      least = gone;
      bx = px + dx * gone;
      bz = pz + dz * gone;
    }
    if (least === Infinity) return false;
    this.x = bx;
    this.z = bz;
    return true;
  }
  /** Whether a walker can stand at this place. */
  isGround(px: number, pz: number) {
    return !this.floors || this.under(px, pz) < 0;
  }
  /** The piece that holds a walker at this place, or -1. */
  private under(px: number, pz: number) {
    const M = this.now,
      H = this.half;
    for (let k = 0; k < this.walking; k++) {
      const j = this.walks[k],
        m = j * 12,
        b = j * 4;
      const rx = px - M[m + 3],
        ry = 1 - M[m + 7],
        rz = pz - M[m + 11];
      const r = H[b + 3] + 2;
      if (rx * rx + ry * ry + rz * rz >= r * r) continue;
      if (Math.abs(M[m] * rx + M[m + 4] * ry + M[m + 8] * rz) >= H[b] + STEP) continue;
      if (Math.abs(M[m + 1] * rx + M[m + 5] * ry + M[m + 9] * rz) >= H[b + 1] + STEP) continue;
      if (Math.abs(M[m + 2] * rx + M[m + 6] * ry + M[m + 10] * rz) >= H[b + 2] + STEP) continue;
      return j;
    }
    return -1;
  }
  /** How far a walker inside piece `j` goes along (dx, dz) to be out of it. */
  private leave(j: number, px: number, pz: number, dx: number, dz: number) {
    this.into(j, px, 1, pz);
    const M = this.now,
      m = j * 12;
    let t = Infinity;
    for (let a = 0; a < 3; a++) {
      const v = M[m + a] * dx + M[m + 8 + a] * dz;
      if (Math.abs(v) < 1e-6) continue;
      const l = a === 0 ? this.x : a === 1 ? this.y : this.z;
      const edge = (v > 0 ? 1 : -1) * (this.half[j * 4 + a] + STEP);
      t = Math.min(t, (edge - l) / v);
    }
    return Math.max(0, t);
  }

  /**
   * The first piece a ray meets within `far`, or -1. `far` then holds the distance, x, y, z the
   * point in that piece's space and nx, ny, nz the normal of its face, in the same space.
   */
  cast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number) {
    const M = this.now,
      H = this.half;
    let best = -1;
    for (let j = 0; j < this.count; j++) {
      if (!this.solid[j]) continue;
      const m = j * 12,
        b = j * 4;
      const rx = ox - M[m + 3],
        ry = oy - M[m + 7],
        rz = oz - M[m + 11];
      let t = -(rx * dx + ry * dy + rz * dz);
      t = t < 0 ? 0 : Math.min(t, far);
      const cx = rx + dx * t,
        cy = ry + dy * t,
        cz = rz + dz * t;
      const r = H[b + 3];
      if (cx * cx + cy * cy + cz * cz > r * r) continue;
      let near = 0,
        end = far,
        axis = -1,
        sign = 1;
      for (let a = 0; a < 3; a++) {
        const h = H[b + a];
        const p = M[m + a] * rx + M[m + 4 + a] * ry + M[m + 8 + a] * rz;
        const v = M[m + a] * dx + M[m + 4 + a] * dy + M[m + 8 + a] * dz;
        if (Math.abs(v) < 1e-8) {
          if (Math.abs(p) > h) {
            end = -1;
            break;
          }
          continue;
        }
        const s = v > 0 ? 1 : -1;
        const t1 = (-s * h - p) / v,
          t2 = (s * h - p) / v;
        if (t1 > near) {
          near = t1;
          axis = a;
          sign = -s;
        }
        if (t2 < end) end = t2;
        if (near > end) break;
      }
      if (near > end || axis < 0) continue;
      far = near;
      best = j;
      this.into(j, ox + dx * near, oy + dy * near, oz + dz * near);
      this.nx = axis === 0 ? sign : 0;
      this.ny = axis === 1 ? sign : 0;
      this.nz = axis === 2 ? sign : 0;
    }
    this.far = far;
    return best;
  }
}

const between = (r: readonly [number, number], k: number) => r[0] + (r[1] - r[0]) * k;
const v = new Vector3();
const w = new Vector3();

/**
 * The hunters of the company that the computer drives. They run, throw hooks, swing, cling, cut
 * and get away from blows, all of them together in flat arrays. On the cable they follow the same
 * rules as `ride` in cable.ts. What the rest of the battle reads of a fighter is kept up to date.
 */
export class Company {
  readonly count: number;
  readonly stone: Stone;
  /** Place, speed and hook point of each hunter. */
  readonly body: Float64Array;
  /** Place and hook point one step ago, six numbers each. */
  readonly before: Float64Array;
  readonly mode: Uint8Array;
  /** How much of the cable is out, 0 to 1, and how much was one step ago. */
  readonly paid: Float32Array;
  readonly paidBefore: Float32Array;
  /** Which way each hunter faces, as a level direction. */
  readonly facing: Float64Array;
  /** Out of the stone for those who cling. */
  readonly normal: Float64Array;
  /** Counts up with every step, so that the picture knows there is something new. */
  steps = 0;
  /** Counts up whenever a hunter was put somewhere else at once. */
  readonly jumps: Uint16Array;
  /** How many hunters work at each plate right now. */
  readonly taken: Int16Array;
  /** How many cling to each part or are on their way there. */
  private readonly crowd: Int16Array;
  private readonly perched: Int16Array;
  readonly danger = new Danger();

  private readonly rand: () => number;
  private readonly flies: Uint8Array;
  /** The piece the hook holds or the hunter clings to. */
  private readonly part: Int16Array;
  /** That point and the normal there, in the piece's space. */
  private readonly hold: Float64Array;
  private readonly length: Float64Array;
  /** Seconds until the thrown hook bites. */
  private readonly flight: Float64Array;
  private readonly straight: Uint8Array;
  /** Seconds left of what the hunter does now. */
  private readonly left: Float64Array;
  private readonly age: Float64Array;
  private readonly links: Int8Array;
  private readonly spin: Int8Array;
  private readonly high: Float64Array;
  private readonly cable: Float64Array;
  private readonly heed: Float64Array;
  private readonly slow: Uint8Array;
  private warnedFor = 0;
  /** Extra room given to the ground a limb is about to sweep. */
  private berth = 0;
  /** Seconds the hunter still keeps away. */
  private readonly wary: Float64Array;
  /** The plate worked at, or -1. */
  private readonly work: Int16Array;
  /** The plate the hook is meant for, or -1. */
  private readonly aim: Int16Array;
  private readonly owed: Float64Array;
  private readonly beat: Float64Array;
  private readonly goal: Float64Array;
  private readonly shown: State[];
  private readonly hooks: Hook[];
  private readonly holds: Int16Array;
  private readonly isHold: Uint8Array;
  /** Parts worth swinging from: those that carry armour and their neighbours count more often. */
  private readonly perches: Int16Array;
  /** Middle of each person, and the place their eyes look from. */
  private readonly people: Float64Array;
  private persons = 0;
  private readonly who: Int32Array;
  private isCalled = false;
  private isWarned = false;
  private isCalm = false;
  private isOver = false;

  constructor(
    private readonly field: Field,
    seed: number,
    private readonly hands: Hands,
  ) {
    const g = field.giant;
    const n = field.fighters.length;
    this.count = n;
    this.stone = new Stone(g);
    this.rand = random((seed ^ 0x5bd1e995) >>> 0);
    const f64 = (k = 1) => new Float64Array(n * k);
    const i16 = () => new Int16Array(n).fill(-1);
    this.body = f64(STRIDE);
    this.before = f64(6);
    this.mode = new Uint8Array(n);
    this.paid = new Float32Array(n);
    this.paidBefore = new Float32Array(n);
    this.facing = f64(2);
    this.normal = f64(3);
    this.jumps = new Uint16Array(n);
    this.flies = new Uint8Array(n);
    this.part = i16();
    this.hold = f64(6);
    this.length = f64();
    this.flight = f64();
    this.straight = new Uint8Array(n);
    this.left = f64();
    this.age = f64();
    this.links = new Int8Array(n);
    this.spin = new Int8Array(n);
    this.high = f64();
    this.cable = f64();
    this.heed = f64();
    this.slow = new Uint8Array(n);
    this.wary = f64();
    this.work = i16();
    this.aim = i16();
    this.owed = f64();
    this.beat = f64();
    this.goal = f64(2);
    this.who = new Int32Array(n);
    this.people = f64(6);
    this.shown = field.fighters.map((f) => f.state);
    this.taken = new Int16Array(g.plates.length);
    this.crowd = new Int16Array(g.parts.length);
    this.perched = i16();
    this.holds = Int16Array.from(g.holds.map((p) => g.plates.indexOf(p)));
    this.isHold = new Uint8Array(g.plates.length);
    for (const k of this.holds) this.isHold[k] = 1;
    const perches: number[] = [];
    for (let j = 0; j < g.parts.length; j++) {
      const part = g.parts[j];
      let near = 1e9;
      for (const p of g.plates) near = Math.min(near, p.box.pos.distanceTo(part.pos));
      const often = g.plates.some((p) => p.part === part) ? 4 : near < 30 ? 3 : near < 50 ? 1 : 0;
      for (let n = 0; n < (g.plates.length ? often : 1); n++) perches.push(j);
    }
    if (!perches.length) for (let j = 0; j < g.parts.length; j++) perches.push(j);
    this.perches = Int16Array.from(perches);
    this.hooks = field.fighters.map(() => ({
      flight: 0,
      box: g.torso,
      plate: null,
      local: new Vector3(),
      length: 0,
      hanging: false,
    }));
    // Spread evenly over the time between two thoughts, in an order of the seed's own.
    const order = field.fighters.map((f) => f.id);
    for (let i = n - 1; i > 0; i--) {
      const k = Math.floor(this.rand() * (i + 1));
      [order[i], order[k]] = [order[k], order[i]];
    }
    for (let i = 0; i < n; i++) {
      const f = field.fighters[i];
      f.brain.think = ((order[i] + this.rand()) / n) * L.think;
      // Every so many one stays down, so that even a small company has both.
      this.flies[i] = Math.floor((i + 1) * L.afoot) > Math.floor(i * L.afoot) ? 0 : 1;
      this.left[i] = this.rand() * L.start;
      this.spin[i] = this.rand() < 0.5 ? -1 : 1;
      this.high[i] = between(L.high, this.rand());
      this.cable[i] = between(L.cable, this.rand());
      this.heed[i] = between(L.heed, this.rand());
      this.beat[i] = this.rand() * L.cut;
      this.adopt(i);
    }
  }

  /** True for a hunter who takes to the air. */
  isFlyer(i: number) {
    return this.flies[i] === 1;
  }
  /** The plate this hunter works at, or null. */
  worksAt(i: number) {
    return this.work[i] < 0 ? null : this.field.giant.plates[this.work[i]];
  }
  /** The part this hunter holds on to, or null. */
  holdsOn(i: number) {
    return this.part[i] < 0 ? null : this.stone.boxes[this.stone.owner[this.part[i]]];
  }
  /** True while a blow is on its way to where this hunter is. */
  isThreatened(i: number) {
    if (!this.isWarned) return false;
    const mode = this.mode[i];
    if (mode === OUT || mode === DOWN) return false;
    const j = this.part[i];
    if (j >= 0 && mode !== TETHER) {
      if (this.danger.all || this.stone.doomed[j]) return true;
    }
    const o = i * STRIDE;
    const B = this.body;
    const more = 4 + this.berth;
    if (this.covers(B[o], B[o + 1], B[o + 2], more)) return true;
    if (mode === GROUND || mode === TETHER || mode === CLING) return false;
    // Or to where this flight carries them in a moment.
    const t = 0.8;
    const y = Math.max(0, B[o + 1] + B[o + 4] * t - (mode === AIR ? 0.5 * F.gravity * t * t : 0));
    return this.covers(B[o] + B[o + 3] * t, y, B[o + 2] + B[o + 5] * t, more);
  }
  private covers(x: number, y: number, z: number, more: number) {
    const d = this.danger;
    if (d.radius <= 0 || y > d.top + more) return false;
    const ax = d.from.x,
      ay = d.from.y,
      az = d.from.z;
    const bx = d.to.x - ax,
      by = d.to.y - ay,
      bz = d.to.z - az;
    const len = bx * bx + by * by + bz * bz;
    let t = len > 0 ? ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / len : 0;
    t = t < 0 ? 0 : Math.min(t, 1);
    const qx = x - ax - bx * t,
      qy = d.top < 1e6 ? 0 : y - ay - by * t,
      qz = z - az - bz * t;
    const r = d.radius + more;
    return qx * qx + qy * qy + qz * qz < r * r;
  }
  /** The way out of the danger from this point, into `v`. */
  private away(x: number, y: number, z: number, i: number) {
    const d = this.danger;
    const g = this.field.giant.body;
    // Out from under a sweeping limb means away from the body that swings it.
    if (d.radius <= 0 || this.berth > 0) v.set(x - g.x, 0, z - g.z);
    else {
      const bx = d.to.x - d.from.x,
        by = d.to.y - d.from.y,
        bz = d.to.z - d.from.z;
      const len = bx * bx + by * by + bz * bz;
      let t = len > 0 ? ((x - d.from.x) * bx + (y - d.from.y) * by + (z - d.from.z) * bz) / len : 0;
      t = t < 0 ? 0 : Math.min(t, 1);
      v.set(x - d.from.x - bx * t, 0, z - d.from.z - bz * t);
    }
    if (v.lengthSq() < 1) v.set(this.facing[i * 2], 0, this.facing[i * 2 + 1]);
    v.normalize();
    // Stone in that way: the nearest way beside it that is open.
    const low = this.mode[i] === GROUND || this.mode[i] === TETHER;
    const x0 = v.x,
      z0 = v.z;
    for (let n = 0; n < 9; n++) {
      const turn = (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.6;
      const c = Math.cos(turn),
        s = Math.sin(turn);
      const dx = x0 * c - z0 * s,
        dz = x0 * s + z0 * c;
      let open = true;
      for (let far = 3; far <= 12 && open; far += 3)
        open = low
          ? this.stone.isGround(x + dx * far, z + dz * far)
          : this.stone.space(x + dx * far, y, z + dz * far, 0.5) > 0;
      if (open) return v.set(dx, 0, dz);
    }
    return v;
  }

  // ---------------------------------------------------------------- fighters and arrays

  /** Takes over what the fighter says. */
  private adopt(i: number) {
    const f = this.field.fighters[i];
    const o = i * STRIDE;
    const B = this.body;
    const was = this.mode[i];
    this.drop(i);
    this.paid[i] = this.paidBefore[i] = 0;
    B[o] = B[o + 6] = f.pos.x;
    B[o + 1] = B[o + 7] = f.pos.y;
    B[o + 2] = B[o + 8] = f.pos.z;
    B[o + 3] = f.vel.x;
    B[o + 4] = f.vel.y;
    B[o + 5] = f.vel.z;
    this.facing[i * 2] = Math.sin(f.facing);
    this.facing[i * 2 + 1] = Math.cos(f.facing);
    this.age[i] = 0;
    this.links[i] = 0;
    this.wary[i] = 0;
    if (f.driver === "person") this.mode[i] = OUT;
    else if (f.state === "down") this.mode[i] = DOWN;
    else if (f.state === "ground" || (f.state === "tether" && f.pos.y <= 0)) {
      this.mode[i] = GROUND;
      f.state = "ground";
      f.release();
      if (was !== OUT && was !== GROUND) this.left[i] = between(L.rest, this.rand());
      if (was === OUT && this.steps > 0) this.left[i] = this.rand() * L.start;
      this.goal[i * 2] = f.pos.x;
      this.goal[i * 2 + 1] = f.pos.z;
      if (!f.isCarrying && this.steps > 0) this.post(i);
    } else {
      this.mode[i] = AIR;
      f.state = "air";
      f.on = null;
      f.release();
      this.left[i] = NEVER;
    }
    f.brain.plate = null;
    this.shown[i] = f.state;
    this.settle(i);
  }
  /** Nothing to mix between two steps. */
  private settle(i: number) {
    const o = i * STRIDE,
      k = i * 6;
    for (let a = 0; a < 3; a++) {
      this.before[k + a] = this.body[o + a];
      this.before[k + 3 + a] = this.body[o + 6 + a];
    }
    this.paidBefore[i] = this.paid[i];
    this.jumps[i]++;
  }
  private enter(i: number, mode: number) {
    this.mode[i] = mode;
    this.age[i] = 0;
  }
  private take(i: number, k: number) {
    this.quit(i);
    if (k < 0) return;
    this.work[i] = k;
    this.taken[k]++;
    this.owed[i] = 0;
    this.field.fighters[i].brain.plate = this.field.giant.plates[k];
  }
  private quit(i: number) {
    const k = this.work[i];
    if (k < 0) return;
    this.taken[k]--;
    this.work[i] = -1;
    this.field.fighters[i].brain.plate = null;
  }
  /** Lets go of whatever is held. */
  private drop(i: number) {
    this.quit(i);
    if (this.perched[i] >= 0) {
      this.crowd[this.perched[i]]--;
      this.perched[i] = -1;
    }
    this.part[i] = -1;
    this.aim[i] = -1;
    this.flight[i] = 0;
    const f = this.field.fighters[i];
    if (f.hook === this.hooks[i]) f.hook = null;
  }
  private show(i: number, k: number, hanging: boolean) {
    const h = this.hooks[i];
    const plate = k >= 0 ? this.field.giant.plates[k] : null;
    const j = this.part[i];
    h.box = this.stone.boxes[j];
    h.plate = plate;
    h.local.set(this.hold[i * 6], this.hold[i * 6 + 1], this.hold[i * 6 + 2]);
    h.length = this.length[i];
    h.hanging = hanging;
    h.flight = 0;
    this.field.fighters[i].hook = h;
  }

  // ---------------------------------------------------------------- one step

  step(dt: number) {
    const field = this.field;
    const g = field.giant;
    this.steps++;
    this.isCalm = field.outcome === "calm";
    this.isOver = field.outcome === "won" || field.outcome === "lost";
    this.isCalled = field.callLeft > 0;
    const wasWarned = this.isWarned;
    this.isWarned = !this.isCalm && !this.isOver && g.danger(this.danger);
    this.berth = 0;
    if (!this.isWarned) this.danger.isOn = false;
    else {
      if (g.sweeper && !this.danger.all) this.berth = g.sweep.radius;
      if (!wasWarned || this.danger.age < this.warnedFor) this.notice();
      this.warnedFor = this.danger.age;
    }
    this.stone.update(field.friends, this.isWarned);
    this.gather();
    if (!this.isCalm && !this.isOver) this.blows();

    const B = this.body,
      P = this.before,
      ease = 1 - Math.exp(-7 * dt);
    for (let i = 0; i < this.count; i++) {
      const f = field.fighters[i];
      const o = i * STRIDE,
        k = i * 6;
      let mode = this.mode[i];
      if (f.driver === "person") {
        if (mode !== OUT) this.adopt(i);
        continue;
      }
      if (mode === OUT || f.state !== this.shown[i]) {
        this.adopt(i);
        mode = this.mode[i];
      } else {
        // Wind and the like move fighters from outside.
        const mx = f.pos.x - B[o],
          my = f.pos.y - B[o + 1],
          mz = f.pos.z - B[o + 2];
        if (mx !== 0 || my !== 0 || mz !== 0) {
          B[o] = f.pos.x;
          B[o + 1] = f.pos.y;
          B[o + 2] = f.pos.z;
          if (mx * mx + my * my + mz * mz > 25) {
            this.adopt(i);
            mode = this.mode[i];
          }
        }
      }
      P[k] = B[o];
      P[k + 1] = B[o + 1];
      P[k + 2] = B[o + 2];
      P[k + 3] = B[o + 6];
      P[k + 4] = B[o + 7];
      P[k + 5] = B[o + 8];
      this.paidBefore[i] = this.paid[i];

      if (mode === DOWN) {
        if (!this.isCalm && !this.isOver) {
          f.downFor += dt;
          if (f.downFor > C.respawn && field.reserves > 0) {
            field.reserves--;
            this.hands.place(f);
            this.adopt(i);
            continue;
          }
        }
        if (B[o + 1] > 0) {
          // Struck down in the air, they fall on with the speed the blow gave them.
          B[o + 4] -= F.gravity * dt;
          B[o] += B[o + 3] * dt;
          B[o + 1] = Math.max(0, B[o + 1] + B[o + 4] * dt);
          B[o + 2] += B[o + 5] * dt;
          f.pos.set(B[o], B[o + 1], B[o + 2]);
        }
        continue;
      }
      f.sinceHurt += dt;
      if (f.dodge > 0) f.dodge = Math.max(0, f.dodge - dt);
      if (f.health < 100 && f.sinceHurt > F.regenDelay)
        f.health = Math.min(100, f.health + F.regen * dt);
      this.age[i] += dt;
      this.left[i] -= dt;
      // Nobody comes back while the blow is still on its way.
      if (this.wary[i] > 0 && !(this.isWarned && this.wary[i] < L.wary * 0.4)) this.wary[i] -= dt;

      const mind = f.brain;
      mind.think -= dt;
      if (this.isCalm && f.isCarrying) {
        this.goal[i * 2] = mind.goal.x;
        this.goal[i * 2 + 1] = mind.goal.z;
      }
      if (mind.think <= 0) {
        mind.think += L.think;
        if (mind.think <= 0) mind.think = L.think;
        if (!this.isOver) this.think(i, f);
      }
      if (this.isOver && this.part[i] >= 0) this.letGo(i);
      // Each heeds a warning after a moment of their own.
      if (this.isWarned && this.danger.age >= this.heed[i] && this.wary[i] < L.wary * 0.5)
        if (this.isThreatened(i)) this.flee(i, f);

      mode = this.mode[i];
      if (this.flight[i] > 0) {
        this.flight[i] -= dt;
        this.anchor(i);
        const j = this.part[i];
        if (!this.stone.solid[j]) this.drop(i);
        else if (this.flight[i] <= 0) {
          this.bite(i);
          mode = this.mode[i];
        } else this.paid[i] = Math.min(1, this.paid[i] + (T.hook.speed * dt) / this.length[i]);
      } else if (this.part[i] < 0 && this.paid[i] > 0)
        this.paid[i] = Math.max(0, this.paid[i] - dt * 4);

      switch (mode) {
        case GROUND:
          this.run(i, f, dt, ease);
          break;
        case TETHER:
          this.pull(i);
          break;
        case AIR:
          this.fall(i, dt);
          break;
        case SWING:
          this.swing(i, dt);
          break;
        case ZIP:
          this.zip(i, dt);
          break;
        case CLING:
          this.cling(i, dt);
          break;
      }
      if (this.persons > 0 && !this.isCalm && !this.isOver) this.makeRoom(i, dt);

      f.pos.x = B[o];
      f.pos.y = B[o + 1];
      f.pos.z = B[o + 2];
      f.vel.x = B[o + 3];
      f.vel.y = B[o + 4];
      f.vel.z = B[o + 5];
      mode = this.mode[i];
      const state = mode === SWING && this.work[i] >= 0 ? "tether" : SHOWN[mode];
      if (state !== this.shown[i]) {
        f.state = this.shown[i] = state;
        f.facing = Math.atan2(this.facing[i * 2], this.facing[i * 2 + 1]);
      }
    }
  }

  /** Where the people are, and from where each of them is watched. */
  private gather() {
    const all = this.field.fighters;
    const Q = this.people;
    this.persons = 0;
    for (let i = 0; i < this.count; i++) {
      const f = all[i];
      if (f.driver !== "person" || f.state === "down") continue;
      const q = this.persons * 6;
      this.who[this.persons++] = i;
      Q[q] = f.pos.x;
      Q[q + 1] = f.pos.y + 1;
      Q[q + 2] = f.pos.z;
      const look = this.hands.look(i);
      if (look) v.copy(look).negate();
      else v.set(0, 0, 1);
      // Beside someone who clings to cut, the eyes stay on the open side.
      if (f.on && this.field.giant.isDirect) {
        faceNormal(f.on.face, f.on.box, w);
        if (w.y < 0.55) v.lerp(w, 0.7).normalize();
      }
      const back = f.state === "tether" && f.hook?.hanging ? 19 : f.on ? 11 : 8;
      Q[q + 3] = Q[q] + v.x * back;
      Q[q + 4] = Math.max(0.6, Q[q + 1] + v.y * back + 1);
      Q[q + 5] = Q[q + 2] + v.z * back;
    }
  }
  /** How deep a point is inside the space kept free around people. Leaves the way out in `w`. */
  intrusion(x: number, y: number, z: number, more = 0) {
    const Q = this.people;
    let deepest = 0;
    for (let p = 0; p < this.persons; p++) {
      const q = p * 6;
      const cx = Q[q],
        cy = Q[q + 1],
        cz = Q[q + 2];
      const rx = x - cx,
        ry = y + 1 - cy,
        rz = z - cz;
      const reach = 20 + L.space + more;
      if (rx > reach || rx < -reach || rz > reach || rz < -reach || ry > reach || ry < -reach)
        continue;
      let d = Math.sqrt(rx * rx + ry * ry + rz * rz);
      let deep = L.space + more - d;
      if (deep > deepest) {
        deepest = deep;
        if (d < 1e-3) w.set(1, 0, 0);
        else w.set(rx / d, ry / d, rz / d);
      }
      const bx = Q[q + 3] - cx,
        by = Q[q + 4] - cy,
        bz = Q[q + 5] - cz;
      const len = bx * bx + by * by + bz * bz || 1;
      let t = (rx * bx + ry * by + rz * bz) / len;
      if (t <= 0) continue;
      if (t > 1) t = 1;
      const sx = rx - bx * t,
        sy = ry - by * t,
        sz = rz - bz * t;
      d = Math.sqrt(sx * sx + sy * sy + sz * sz);
      deep = L.sight + more - d;
      if (deep > deepest) {
        deepest = deep;
        if (d < 1e-3) w.set(bz, 0, -bx).normalize();
        else w.set(sx / d, sy / d, sz / d);
      }
    }
    return deepest;
  }
  /** Open ground below this place, or as near to it as there is. */
  footing(at: Vector3, out: Vector3) {
    out.set(at.x, 0, at.z);
    if (this.stone.keepOut(at.x, at.z)) out.set(this.stone.x, 0, this.stone.z);
    return out;
  }

  /** The place a person's eyes are taken to be. */
  eyesOf(id: number, out: Vector3) {
    for (let p = 0; p < this.persons; p++)
      if (this.who[p] === id) return out.fromArray(this.people, p * 6 + 3);
    return null;
  }

  private makeRoom(i: number, dt: number) {
    const B = this.body,
      o = i * STRIDE;
    const mode = this.mode[i];
    const shy = L.shy - L.space;
    const near = this.intrusion(B[o], B[o + 1], B[o + 2], shy);
    if (near <= 0) return;
    const isLow = mode === GROUND || mode === TETHER;
    if (mode === CLING) {
      // Off the stone before a person gets there.
      if (near > shy * 0.5) this.leap(i, L.flee * 0.7, true);
    } else if (mode === ZIP) {
      if (near > shy * 0.6) this.letGo(i);
    } else if (mode === TETHER) {
      if (near > shy * 0.6) this.letGo(i);
    } else if (!isLow) {
      const push = (near / shy) * 90 * dt;
      B[o + 3] += w.x * push;
      B[o + 4] += w.y * push;
      B[o + 5] += w.z * push;
    } else {
      const push = Math.min(1, near / shy) * 14 * dt;
      B[o] += w.x * push;
      B[o + 2] += w.z * push;
    }
    // Whoever is still inside is carried out.
    for (let n = 0; n < 4; n++) {
      const deep = this.intrusion(B[o], B[o + 1], B[o + 2]);
      if (deep <= 0) return;
      let x = w.x,
        y = w.y,
        z = w.z;
      const now = this.mode[i];
      const low = now === GROUND || now === TETHER;
      if (now === CLING || now === ZIP || now === TETHER) this.letGo(i);
      const level = low || (y < 0 && B[o + 1] + y * deep < 0);
      if (level) {
        let l = Math.sqrt(x * x + z * z);
        if (l < 0.05) {
          x = this.facing[i * 2];
          z = this.facing[i * 2 + 1];
          l = 1;
        }
        x /= l;
        z /= l;
        y = 0;
      }
      const by = deep + 0.02;
      const into = B[o + 3] * x + B[o + 4] * y + B[o + 5] * z;
      if (into < 0) {
        B[o + 3] -= x * into;
        B[o + 4] -= y * into;
        B[o + 5] -= z * into;
      }
      if (this.isFree(B[o] + x * by, B[o + 1] + y * by, B[o + 2] + z * by, low)) {
        B[o] += x * by;
        B[o + 1] += y * by;
        B[o + 2] += z * by;
        continue;
      }
      // Stone that way: look round for another way out.
      if (this.slip(i, low)) return;
      B[o] += x * by;
      B[o + 1] += y * by;
      B[o + 2] += z * by;
    }
  }
  private isFree(x: number, y: number, z: number, low: boolean) {
    return low ? this.stone.isGround(x, z) : y >= 0 && this.stone.isClear(x, y, z, PAD * 0.5);
  }
  private slip(i: number, low: boolean) {
    const B = this.body,
      o = i * STRIDE;
    for (let far = 1; far <= 2 * L.space + 2; far += 1.5)
      for (let n = 0; n < (low ? 12 : 24); n++) {
        const a = ((n % 12) / 12) * Math.PI * 2;
        const rise = n < 12 ? 0 : 0.7;
        const flat = n < 12 ? 1 : 0.7;
        const x = B[o] + Math.sin(a) * far * flat,
          y = B[o + 1] + rise * far,
          z = B[o + 2] + Math.cos(a) * far * flat;
        if (this.intrusion(x, y, z) > 0 || !this.isFree(x, y, z, low)) continue;
        B[o] = x;
        B[o + 1] = y;
        B[o + 2] = z;
        return true;
      }
    return false;
  }

  // ---------------------------------------------------------------- blows

  /** A new warning: each hunter finds out how soon they will heed this one. */
  private notice() {
    for (let i = 0; i < this.count; i++) {
      const nerve = this.field.fighters[i].brain.nerve;
      const isSlow = this.rand() < L.slow * (0.5 + nerve);
      this.slow[i] = isSlow ? 1 : 0;
      this.heed[i] = between(isSlow ? L.late : L.heed, this.rand());
    }
  }
  /** True for a hunter who heeds the present warning too late. */
  isSlow(i: number) {
    return this.slow[i] === 1;
  }
  /** Whether this hunter keeps away from the danger they know of. */
  private shuns(i: number) {
    return this.isWarned && !this.slow[i];
  }

  /**
   * Something heavy came down on the ground. True when it is the blow that was announced. Only
   * such a blow kills, and it reaches those who fly low over that spot too.
   */
  lands(kind: string, at: Vector3, radius: number, damage: number) {
    const isBlow =
      kind !== "step" &&
      kind !== "knuckle" &&
      this.isWarned &&
      !this.danger.all &&
      this.danger.top < 1e6 &&
      this.covers(at.x, 0, at.z, 0);
    const top = isBlow ? L.reach : 3;
    for (let i = 0; i < this.count; i++) {
      const f = this.field.fighters[i];
      if (f.driver === "person" || !f.alive || f.pos.y >= top || f.safe) continue;
      const dx = f.pos.x - at.x,
        dz = f.pos.z - at.z;
      if (dx * dx + dz * dz >= radius * radius) continue;
      if (isBlow) this.hands.hurt(f, damage * L.crush, at, 24);
      else this.graze(f, damage, at, 24);
    }
    return isBlow;
  }
  /** Harm that came without a warning, or only the edge of a blow: it throws down and never kills. */
  graze(f: Fighter, damage: number, from: Vector3, push: number) {
    this.hands.hurt(f, Math.max(0, Math.min(damage, f.health - 5)), from, push);
  }

  /** The giant's hand came down on its own body. */
  slapped(at: Vector3) {
    const R = T.hit.slap.radius;
    for (let i = 0; i < this.count; i++) {
      if (!this.isAloft(i)) continue;
      const o = i * STRIDE;
      const dx = this.body[o] - at.x,
        dy = this.body[o + 1] - at.y,
        dz = this.body[o + 2] - at.z;
      if (dx * dx + dy * dy + dz * dz < R * R) this.strike(i, T.hit.slap.damage);
    }
  }
  /** A hard step shakes off whoever clings to that leg. An announced one hits them in full. */
  jolt(at: Vector3, isBlow: boolean) {
    const g = this.field.giant;
    for (let i = 0; i < this.count; i++)
      if (this.mode[i] === CLING && g.jolts(this.holdsOn(i)!, at)) {
        if (isBlow) this.strike(i, T.hit.stomp.damage);
        else this.throwOff(i, g.isDirect ? T.hit.thrown : 9);
      }
  }
  /** Caught by an announced blow in the air or on the stone. */
  private strike(i: number, damage: number) {
    const f = this.field.fighters[i];
    if (f.state !== this.shown[i]) return;
    this.throwOff(i, 0);
    const o = i * STRIDE,
      B = this.body;
    f.pos.set(B[o], B[o + 1], B[o + 2]);
    w.set(B[o] - B[o + 3], 0, B[o + 2] - B[o + 5]);
    this.hands.hurt(f, damage * L.crush, w, 20);
  }
  private isAloft(i: number) {
    const mode = this.mode[i];
    return mode === CLING || mode === SWING || mode === ZIP || mode === AIR;
  }

  private blows() {
    const g = this.field.giant;
    const spills = g.spills;
    const heaving = (g.shaken ?? 0) - T.giant.shakeWarn;
    if (spills || g.heaves)
      for (let i = 0; i < this.count; i++) {
        const mode = this.mode[i];
        if (mode === CLING) {
          // Not all in the same instant.
          if (spills || heaving > this.heed[i] % 0.5)
            this.throwOff(i, spills ? 15 : g.isDirect ? T.hit.thrown : 10);
        } else if (spills && (mode === SWING || mode === ZIP)) this.throwOff(i, 15);
      }
    const hand = g.sweeper;
    if (!hand) return;
    const sx = (hand.pos.x - hand.prevPos.x) / T.step,
      sy = (hand.pos.y - hand.prevPos.y) / T.step,
      sz = (hand.pos.z - hand.prevPos.z) / T.step;
    if (sx * sx + sy * sy + sz * sz < 22 * 22 || hand.pos.y > 12) return;
    const { radius, damage } = g.sweep;
    const top = hand.pos.y + Math.max(hand.half.y, 6) + 4;
    for (let i = 0; i < this.count; i++) {
      const mode = this.mode[i];
      if (mode === OUT || mode === DOWN) continue;
      const f = this.field.fighters[i];
      if (f.sinceHurt <= 0.8 || f.state !== this.shown[i] || f.safe) continue;
      const o = i * STRIDE;
      const dx = this.body[o] - hand.pos.x,
        dz = this.body[o + 2] - hand.pos.z;
      const held = mode === CLING && this.holdsOn(i) === hand;
      if (!held && (dx * dx + dz * dz > radius * radius || this.body[o + 1] > top)) continue;
      this.drop(i);
      if (this.isWarned) this.hands.hurt(f, damage * L.crush, hand.pos, 26);
      else this.graze(f, damage, hand.pos, 26);
      this.adopt(i);
    }
  }

  /** Thrown off, out from the stone and up. */
  private throwOff(i: number, damage: number) {
    const f = this.field.fighters[i];
    if (f.state !== this.shown[i]) return;
    const B = this.body,
      o = i * STRIDE;
    let x = this.normal[i * 3],
      y = this.normal[i * 3 + 1],
      z = this.normal[i * 3 + 2];
    if (this.mode[i] !== CLING) {
      const g = this.field.giant.body;
      x = B[o] - g.x;
      z = B[o + 2] - g.z;
      y = 0;
      const l = Math.sqrt(x * x + z * z) || 1;
      x /= l;
      z /= l;
    }
    this.drop(i);
    this.enter(i, AIR);
    this.links[i] = 0;
    this.left[i] = NEVER;
    B[o] += x * 0.5;
    B[o + 1] += y * 0.5;
    B[o + 2] += z * 0.5;
    B[o + 3] = x * 13;
    B[o + 4] = y * 13 + 7;
    B[o + 5] = z * 13;
    f.health = Math.max(5, f.health - damage);
    f.sinceHurt = 0;
    f.state = this.shown[i] = "air";
  }

  // ---------------------------------------------------------------- thinking

  private think(i: number, f: Fighter) {
    const mode = this.mode[i];
    if (this.isCalm) {
      if (mode === GROUND && !f.isCarrying) this.post(i);
      return;
    }
    f.facing = Math.atan2(this.facing[i * 2], this.facing[i * 2 + 1]);
    switch (mode) {
      case GROUND:
        this.thinkAfoot(i);
        break;
      case TETHER:
        if (this.left[i] <= 0) this.letGo(i);
        break;
      case SWING:
        if (this.left[i] > 0 && this.age[i] > 0.4 && this.isFouled(i)) this.left[i] = 0;
        if (this.left[i] <= 0) {
          // Near a plate with room, the swing turns into a pull straight to it.
          const k = this.aim[i];
          if (
            k >= 0 &&
            this.links[i] > 0 &&
            this.hasPerch(k) &&
            this.crowd[this.stone.owner[this.part[i]]] < L.crowd &&
            this.rand() < 0.5
          )
            this.drawIn(i);
          else this.letGo(i);
        }
        break;
      case CLING:
        if (this.left[i] <= 0) this.leap(i, F.leap, false);
        break;
    }
  }

  /** The next hook of a flight, the moment the free part of it is over. */
  private again(i: number) {
    if (this.links[i] <= 0 || this.isOver) {
      this.left[i] = NEVER;
      return;
    }
    if (this.wary[i] > 0) {
      this.left[i] = this.wary[i] + 0.01;
      return;
    }
    if (!this.cast(i)) this.left[i] = this.age[i] < 1.2 ? 0.3 : NEVER;
  }
  /** Stone has come between the hunter and the hook. */
  private isFouled(i: number) {
    const B = this.body,
      o = i * STRIDE;
    const dx = B[o + 6] - B[o],
      dy = B[o + 7] - B[o + 1],
      dz = B[o + 8] - B[o + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 4) return false;
    return this.stone.cast(B[o], B[o + 1], B[o + 2], dx / d, dy / d, dz / d, d - 2.5) >= 0;
  }

  private post(i: number) {
    const f = this.field.fighters[i];
    const angle = (f.id * 2.4 + this.field.time * 0.04) % (Math.PI * 2);
    this.field.giant.post(f, angle, this.isCalm, f.brain.goal);
    // A post where a blow is about to land has to wait.
    const goal = f.brain.goal;
    if (this.shuns(i) && this.crosses(i, goal.x, goal.z)) {
      this.goal[i * 2] = this.body[i * STRIDE];
      this.goal[i * 2 + 1] = this.body[i * STRIDE + 2];
      return;
    }
    this.goal[i * 2] = f.brain.goal.x;
    this.goal[i * 2 + 1] = f.brain.goal.z;
  }
  /** Whether the way on foot to this place leads through the danger. */
  private crosses(i: number, x: number, z: number) {
    const o = i * STRIDE;
    const dx = x - this.body[o],
      dz = z - this.body[o + 2];
    for (let n = 1; n <= 6; n++)
      if (
        this.covers(this.body[o] + (dx * n) / 6, 0, this.body[o + 2] + (dz * n) / 6, 4 + this.berth)
      )
        return true;
    return false;
  }
  /** Aloft, hunters only work at armour that is cut. Elsewhere cables from the ground tear it. */
  private hasPerch(k: number) {
    return this.field.giant.isDirect && this.hasRoom(k);
  }
  private hasRoom(k: number) {
    return (
      this.isHold[k] === 1 &&
      !this.field.giant.plates[k].broken &&
      this.taken[k] < C.maxAiHooksPerPlate * (this.isCalled ? 2 : 1)
    );
  }

  private thinkAfoot(i: number) {
    if (this.part[i] >= 0 || this.wary[i] > 0) return;
    const g = this.field.giant;
    const o = i * STRIDE;
    const x = this.body[o],
      z = this.body[o + 2];
    if (this.flies[i] && (this.left[i] <= 0 || this.isCalled)) {
      this.links[i] = Math.round(between(L.links, this.rand()));
      if (this.cast(i)) return;
      this.links[i] = 0;
      this.left[i] = 0.4 + this.rand() * 0.8;
    }
    // Flyers only pull from the ground while they wait, and seldom.
    const chance = (this.isCalled ? L.pullCalled : L.pull) * L.think * (this.flies[i] ? 0.3 : 1);
    if (this.rand() < chance) {
      let best = -1,
        far: number = this.isCalled ? 60 : 36;
      for (let h = 0; h < this.holds.length; h++) {
        const k = this.holds[h];
        if (!this.hasRoom(k)) continue;
        const at = g.plates[k].box.pos;
        const d = Math.sqrt((at.x - x) ** 2 + (at.z - z) ** 2);
        if (d < far) {
          best = k;
          far = d;
        }
      }
      if (best >= 0 && !(this.shuns(i) && this.covers(x, 0, z, 6 + this.berth))) {
        this.tether(i, best);
        return;
      }
    }
    this.post(i);
  }

  private tether(i: number, k: number) {
    const j = this.stone.armour(k);
    const H = this.stone.half;
    const h = i * 6;
    this.part[i] = j;
    this.aim[i] = k;
    this.hold[h] = (this.rand() - 0.5) * 8;
    this.hold[h + 1] = (this.rand() - 0.5) * 10;
    this.hold[h + 2] = H[j * 4 + 2];
    this.hold[h + 3] = this.hold[h + 4] = 0;
    this.hold[h + 5] = 1;
    this.length[i] = 0;
    this.take(i, k);
    this.enter(i, TETHER);
    this.left[i] = 2.5 + this.rand() * 3;
    this.anchor(i, true);
    this.paid[i] = 1;
    this.show(i, k, false);
  }

  /** Where the held point is now. */
  private anchor(i: number, isNew = false) {
    const s = this.stone,
      h = i * 6,
      o = i * STRIDE;
    s.out(this.part[i], this.hold[h], this.hold[h + 1], this.hold[h + 2]);
    this.body[o + 6] = s.x;
    this.body[o + 7] = s.y;
    this.body[o + 8] = s.z;
    if (isNew) {
      this.before[h + 3] = s.x;
      this.before[h + 4] = s.y;
      this.before[h + 5] = s.z;
    }
  }

  /**
   * Looks for somewhere to throw the hook and throws it. Either a plate to fly straight to, or
   * stone above and ahead to swing from. False when nothing is in reach.
   */
  private cast(i: number) {
    const g = this.field.giant;
    const s = this.stone;
    const B = this.body,
      o = i * STRIDE;
    const shuns = this.shuns(i);
    if (shuns && this.danger.all) return false;
    // Under an overhang there is no way up.
    if (this.mode[i] === GROUND && !s.isClear(B[o], 1, B[o + 2])) return false;
    const x = B[o],
      y = B[o + 1] + 1.2,
      z = B[o + 2];
    const range = T.hook.range;
    const plates = g.plates.length;
    const wantsPlate = this.rand() < (this.isCalled ? 0.8 : L.straight);
    const isLow = this.mode[i] === GROUND;

    let best = -1,
      most = -1e9,
      plate = -1;
    let hx = 0,
      hy = 0,
      hz = 0,
      nx = 0,
      ny = 0,
      nz = 0;
    // Around the giant, the way this hunter turns.
    let ox = x - g.body.x,
      oz = z - g.body.z;
    const ol = Math.sqrt(ox * ox + oz * oz) || 1;
    ox /= ol;
    oz /= ol;
    const tx = oz * this.spin[i],
      tz = -ox * this.spin[i];

    for (let n = 0; n < 7; n++) {
      let j: number,
        k = -1;
      if (wantsPlate ? n < 4 : n === 0) {
        k = Math.floor(this.rand() * plates);
        // Armour the company works at comes first.
        if (this.holds.length && n < 2) k = this.holds[Math.floor(this.rand() * this.holds.length)];
        const p = g.plates[k];
        if (p.broken || (p === g.chest && !g.gives)) continue;
        j = s.armour(k);
      } else j = this.perches[Math.floor(this.rand() * this.perches.length)];
      if (!s.solid[j] || (shuns && s.doomed[j])) continue;
      const H = s.half,
        b = j * 4;
      s.out(
        j,
        (this.rand() - 0.5) * 1.3 * H[b],
        (this.rand() - 0.3) * 1.2 * H[b + 1],
        (this.rand() - 0.5) * 1.3 * H[b + 2],
      );
      let dx = s.x - x,
        dy = Math.max(s.y, 4) - y,
        dz = s.z - z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < 8 || d > range + H[b + 3]) continue;
      dx /= d;
      dy /= d;
      dz /= d;
      const hit = s.cast(x, y, z, dx, dy, dz, range);
      if (hit < 0 || (shuns && s.doomed[hit]) || s.far < 8) continue;
      const far = s.far;
      let lx = s.x,
        ly = s.y,
        lz = s.z;
      const ax = s.nx,
        ay = s.ny,
        az = s.nz;
      const px = x + dx * far,
        py = y + dy * far,
        pz = z + dz * far;
      const onPlate = hit >= s.parts && hit < s.parts + plates ? hit - s.parts : -1;
      if (hit >= s.parts + plates) continue;
      if (onPlate >= 0 && g.plates[onPlate] === g.chest && !g.gives) continue;
      const crowd = this.crowd[s.owner[hit]];
      // Where the armour is crowded, bare stone beside it will do.
      const straight = wantsPlate && (onPlate >= 0 || n >= 4) && crowd < L.crowd;
      if (shuns && this.covers(px, py, pz, 8 + this.berth)) continue;
      if (this.persons > 0) {
        if (this.intrusion(px, py, pz, L.shy) > 0) continue;
        // Nor a way that leads past a person.
        if (this.intrusion(x + dx * far * 0.5, y + dy * far * 0.5, z + dz * far * 0.5, 2) > 0)
          continue;
      }
      let score: number;
      if (straight) {
        if (py < 4) continue;
        s.way(hit, ax, ay, az);
        if (s.ny < -0.6) continue;
        if (!s.holds(hit, lx, ly, lz, ax, ay, az)) {
          // Nearer the middle of that side.
          if (!ax) lx *= 0.4;
          if (!ay) ly *= 0.4;
          if (!az) lz *= 0.4;
          if (!s.holds(hit, lx, ly, lz, ax, ay, az)) continue;
        }
        s.seat(hit, lx, ly, lz, ax, ay, az);
        if (!s.isWay(B[o], Math.max(B[o + 1], 0.5), B[o + 2], s.x, s.y, s.z)) continue;
        score =
          (onPlate >= 0 ? 30 : 10) -
          far * 0.2 -
          crowd * 3 +
          (onPlate >= 0 && this.hasPerch(onPlate) ? 15 : 0);
      } else {
        if (py < (isLow ? Math.max(18, far * 0.45) : Math.max(12, y + 2))) continue;
        // Above the height this hunter likes, ahead on the way round, and not far behind the giant.
        score =
          -Math.abs(py - (this.high[i] + 16)) * 0.6 -
          Math.abs(far - 34) * 0.4 +
          (isLow ? 0 : (dx * tx + dz * tz) * 18) -
          Math.max(0, g.body.z - 10 - pz) * 0.5;
      }
      if (score <= most) continue;
      most = score;
      best = hit;
      plate = onPlate;
      hx = lx;
      hy = ly;
      hz = lz;
      nx = ax;
      ny = ay;
      nz = az;
      this.length[i] = far;
      this.straight[i] = straight ? 1 : 0;
    }
    if (best < 0) return false;
    const h = i * 6;
    this.part[i] = best;
    this.aim[i] = plate;
    this.hold[h] = hx;
    this.hold[h + 1] = hy;
    this.hold[h + 2] = hz;
    this.hold[h + 3] = nx;
    this.hold[h + 4] = ny;
    this.hold[h + 5] = nz;
    this.flight[i] = Math.max(0.05, this.length[i] / T.hook.speed);
    this.paid[i] = this.paidBefore[i] = 0;
    this.anchor(i, true);
    return true;
  }

  /** The thrown hook bites. */
  private bite(i: number) {
    const B = this.body,
      o = i * STRIDE;
    this.flight[i] = 0;
    this.paid[i] = 1;
    this.links[i]--;
    let dx = B[o + 6] - B[o],
      dy = B[o + 7] - B[o + 1],
      dz = B[o + 8] - B[o + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
    this.length[i] = d;
    if (this.straight[i]) {
      this.drawIn(i);
      return;
    }
    if (this.mode[i] === GROUND) {
      B[o + 3] += dx * S.launch;
      B[o + 4] = dy * S.launch + S.lift;
      B[o + 5] += dz * S.launch;
    } else if (this.age[i] < S.chain) {
      const sp = Math.sqrt(B[o + 3] ** 2 + B[o + 4] ** 2 + B[o + 5] ** 2);
      if (sp > 1) {
        const k = (sp + S.boost * (1 - this.age[i] / S.chain)) / sp;
        B[o + 3] *= k;
        B[o + 4] *= k;
        B[o + 5] *= k;
      }
    }
    this.enter(i, SWING);
    this.left[i] = between(L.swing, this.rand());
    const k = this.aim[i];
    if (k >= 0 && this.hasPerch(k)) {
      this.take(i, k);
      this.show(i, k, true);
    } else this.show(i, -1, false);
  }
  private drawIn(i: number) {
    const k = this.aim[i];
    const own = this.stone.owner[this.part[i]];
    this.perched[i] = own;
    this.crowd[own]++;
    if (this.work[i] < 0 && k >= 0 && this.hasPerch(k)) this.take(i, k);
    this.enter(i, ZIP);
    this.show(i, this.work[i], false);
  }

  /** Off the cable with all the speed there is. */
  private letGo(i: number) {
    const mode = this.mode[i];
    this.drop(i);
    if (mode === TETHER) {
      this.enter(i, GROUND);
      this.left[i] = this.flies[i] ? this.rand() * L.rest[0] : 0;
      return;
    }
    if (mode === GROUND || mode === AIR) return;
    const o = i * STRIDE;
    if (mode === ZIP) {
      this.body[o + 3] *= 0.6;
      this.body[o + 4] = this.body[o + 4] * 0.6 + 6;
      this.body[o + 5] *= 0.6;
    }
    this.enter(i, AIR);
    this.left[i] = this.links[i] > 0 ? between(L.free, this.rand()) : NEVER;
  }

  /** Kicks off the stone. */
  private leap(i: number, speed: number, aside: boolean) {
    const B = this.body,
      o = i * STRIDE,
      n = i * 3;
    const s = this.stone;
    const j = this.part[i];
    let x = this.normal[n],
      y = this.normal[n + 1],
      z = this.normal[n + 2];
    // What the giant adds of its own speed.
    let tx = 0,
      ty = 0,
      tz = 0;
    if (j >= 0) {
      const h = i * 6;
      s.out(j, this.hold[h], this.hold[h + 1], this.hold[h + 2], s.was);
      tx = (B[o] - s.x) / T.step;
      ty = (B[o + 1] - s.y) / T.step;
      tz = (B[o + 2] - s.z) / T.step;
      const t = Math.sqrt(tx * tx + ty * ty + tz * tz);
      if (t > S.toss) {
        tx *= S.toss / t;
        ty *= S.toss / t;
        tz *= S.toss / t;
      }
    }
    if (aside) {
      // Along the way out, but never into the stone.
      const into = w.x * x + w.y * y + w.z * z;
      x = x * 0.6 + w.x - (into < 0 ? x * into : 0);
      y = y * 0.6 + w.y - (into < 0 ? y * into : 0);
      z = z * 0.6 + w.z - (into < 0 ? z * into : 0);
      const l = Math.sqrt(x * x + y * y + z * z) || 1;
      x /= l;
      y /= l;
      z /= l;
    }
    if (!aside && y > 0.55) {
      // Off a top there is no wall to kick from: outward.
      const g = this.field.giant.body;
      const ox = B[o] - g.x,
        oz = B[o + 2] - g.z;
      const l = Math.sqrt(ox * ox + oz * oz) || 1;
      x = ox / l;
      z = oz / l;
      y = 0.3;
    }
    this.drop(i);
    this.enter(i, AIR);
    B[o + 3] = tx + x * speed;
    B[o + 4] = ty + Math.max(0, y) * speed + F.leap * 0.7;
    B[o + 5] = tz + z * speed;
    this.left[i] = this.links[i] > 0 ? between(L.free, this.rand()) + 0.15 : NEVER;
  }

  /** Away from a blow that is coming. */
  private flee(i: number, f: Fighter) {
    const B = this.body,
      o = i * STRIDE;
    const mode = this.mode[i];
    this.away(B[o], B[o + 1], B[o + 2], i);
    const ax = v.x,
      az = v.z;
    this.wary[i] = L.wary + this.rand();
    if (mode === GROUND || mode === TETHER) {
      if (mode === TETHER) this.letGo(i);
      else this.drop(i);
      const far = this.danger.radius + this.berth + 14;
      this.goal[i * 2] = B[o] + ax * far;
      this.goal[i * 2 + 1] = B[o + 2] + az * far;
      // Off with a dash.
      if (f.dodge <= 0) {
        f.dodge = F.dodgeTime;
        B[o + 3] = ax * 20;
        B[o + 5] = az * 20;
      }
      return;
    }
    this.links[i] = Math.min(this.links[i], 2);
    if (mode === CLING) {
      w.set(ax, 0, az);
      this.leap(i, L.flee, true);
    } else {
      this.letGo(i);
      // What speed they had toward the danger is lost.
      const on = Math.max(0, (B[o + 3] * ax + B[o + 5] * az) * 0.3);
      B[o + 3] = ax * (L.flee + on);
      B[o + 4] = Math.max(B[o + 4], 8);
      B[o + 5] = az * (L.flee + on);
    }
    // Scatter: each a little to their own side.
    const side = (this.rand() - 0.5) * 14;
    B[o + 3] += -az * side;
    B[o + 5] += ax * side;
    this.left[i] = this.wary[i];
  }

  // ---------------------------------------------------------------- moving

  private run(i: number, f: Fighter, dt: number, ease: number) {
    const B = this.body,
      o = i * STRIDE;
    const x = B[o],
      z = B[o + 2];
    const rings = this.field.rings;
    // Brave fighters react late to a ring. That is why some of them fall.
    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      const rx = x - ring.at.x,
        rz = z - ring.at.z;
      const gap = Math.sqrt(rx * rx + rz * rz) - ring.radius;
      if (gap > 0 && gap < 3.5 && f.dodge <= 0 && f.lastRing !== ring.id) {
        if (this.rand() < 0.9) f.lastRing = ring.id;
        f.dodge = F.dodgeTime;
      }
    }
    let dx = this.goal[i * 2] - x,
      dz = this.goal[i * 2 + 1] - z;
    const d = Math.sqrt(dx * dx + dz * dz);
    const pace = f.isCarrying
      ? T.carry.speed
      : F.run * (0.86 + f.brain.nerve * 0.16) * (this.wary[i] > 0 ? 1.3 : 1);
    const speed = d > 3 && !this.isOver ? pace : 0;
    const go = (f.dodge > 0 ? 20 : speed) / (d || 1);
    dx *= go;
    dz *= go;
    const vx = B[o + 3] + (dx - B[o + 3]) * ease,
      vz = B[o + 5] + (dz - B[o + 5]) * ease;
    B[o + 3] = vx;
    B[o + 4] = 0;
    B[o + 5] = vz;
    B[o] = x + vx * dt;
    B[o + 1] = 0;
    B[o + 2] = z + vz * dt;
    if (speed > 0) this.face(i, vx, vz);
    if (this.isCalm) this.keepOff(i);
    else if (this.stone.keepOut(B[o], B[o + 2])) {
      B[o] = this.stone.x;
      B[o + 2] = this.stone.z;
    }
  }
  private face(i: number, x: number, z: number) {
    const l = Math.sqrt(x * x + z * z);
    if (l < 1e-3) return;
    this.facing[i * 2] = x / l;
    this.facing[i * 2 + 1] = z / l;
  }
  private blocked(x: number, z: number) {
    return this.stone.meet(x, 1.2, z, 0.5, -1, this.stone.parts) >= 0;
  }
  /** The fallen body is one big obstacle. Slide along it. */
  private keepOff(i: number) {
    const B = this.body,
      o = i * STRIDE;
    const x = B[o],
      z = B[o + 2];
    if (!this.blocked(x, z)) return;
    const wasX = x - B[o + 3] * T.step,
      wasZ = z - B[o + 5] * T.step;
    if (!this.blocked(x, wasZ)) B[o + 2] = wasZ;
    else if (!this.blocked(wasX, z)) B[o] = wasX;
    else if (!this.blocked(wasX, wasZ)) {
      B[o] = wasX;
      B[o + 2] = wasZ;
    } else
      for (let n = 0; n < 160; n++) {
        const a = (n % 8) * (Math.PI / 4);
        const far = 0.1 * (1 + Math.floor(n / 8));
        B[o] = x + Math.sin(a) * far;
        B[o + 2] = z + Math.cos(a) * far;
        if (!this.blocked(B[o], B[o + 2])) return;
      }
  }

  /** What the company may still take off a plate. */
  private wear(k: number, pull: number) {
    const p = this.field.giant.plates[k];
    const room = p.toughness * C.aiLimit - p.tear;
    if (room <= 0 || pull <= 0 || p.broken) return;
    this.hands.tear(p, pull, room);
  }

  /** Holding a plate from the ground. */
  private pull(i: number) {
    const k = this.work[i];
    const s = this.stone;
    if (k < 0 || this.field.giant.plates[k].broken) {
      this.letGo(i);
      return;
    }
    const B = this.body,
      o = i * STRIDE,
      h = i * 6;
    this.anchor(i);
    const ax = s.x,
      ay = s.y,
      az = s.z;
    s.out(this.part[i], this.hold[h], this.hold[h + 1], this.hold[h + 2], s.was);
    let dx = ax - B[o],
      dy = ay - B[o + 1],
      dz = az - B[o + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= d;
    dy /= d;
    dz /= d;
    B[o + 3] = B[o + 4] = B[o + 5] = 0;
    this.face(i, dx, dz);
    const moved = (ax - s.x) * dx + (ay - s.y) * dy + (az - s.z) * dz;
    if (this.field.giant.isDirect) this.wear(k, L.pace * T.step);
    else if (moved > 0) this.wear(k, moved * C.aiTear);
    if (d > 50) this.left[i] = 0;
    // Stone comes over the spot where they stand.
    if (s.keepOut(B[o], B[o + 2])) {
      B[o] = s.x;
      B[o + 2] = s.z;
      this.letGo(i);
    }
  }

  private fall(i: number, dt: number) {
    const B = this.body,
      o = i * STRIDE;
    if (this.left[i] <= 0 && this.part[i] < 0) this.again(i);
    let vx = B[o + 3],
      vy = B[o + 4] - F.gravity * dt,
      vz = B[o + 5];
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
    if (sp > S.fast) {
      const k = sp > S.most ? S.most / sp : 1 - S.air * dt;
      vx *= k;
      vy *= k;
      vz *= k;
    }
    B[o] += vx * dt;
    B[o + 1] += vy * dt;
    B[o + 2] += vz * dt;
    B[o + 3] = vx;
    B[o + 4] = vy;
    B[o + 5] = vz;
    if (vx * vx + vz * vz > 4) this.face(i, vx, vz);
    if (!this.isCalm) {
      const j = this.slide(i, dt);
      // Come down on top of stone: stand there, as a person would.
      if (j >= 0 && this.stone.ny > 0.55 && this.age[i] > F.clear && this.part[i] < 0) {
        const unsafe =
          this.wary[i] > 0 ||
          (this.shuns(i) &&
            (this.danger.all ||
              this.stone.doomed[j] === 1 ||
              this.covers(B[o], B[o + 1], B[o + 2], 4 + this.berth)));
        if (
          this.isOver ||
          unsafe ||
          !this.flies[i] ||
          j >= this.stone.parts + this.field.giant.plates.length ||
          !this.stone.stands(j, B[o], B[o + 1], B[o + 2])
        ) {
          // Off it, toward open ground.
          const m = j * 12;
          let ox = B[o] - this.stone.now[m + 3],
            oz = B[o + 2] - this.stone.now[m + 11];
          const l = Math.sqrt(ox * ox + oz * oz) || 1;
          ox /= l;
          oz /= l;
          B[o + 3] = ox * 16;
          B[o + 5] = oz * 16;
        } else this.land(i, j);
        return;
      }
    }
    if (B[o + 1] <= 0) {
      B[o + 1] = 0;
      B[o + 4] = 0;
      if (this.part[i] >= 0) return;
      this.enter(i, GROUND);
      this.links[i] = 0;
      this.left[i] = between(L.rest, this.rand());
      if (!this.isOver && this.wary[i] <= 0) this.post(i);
    }
  }

  /** Stone in the way: stay outside it and lose the speed into it. */
  private slide(i: number, dt: number) {
    const B = this.body,
      o = i * STRIDE,
      s = this.stone;
    const P = this.before,
      k = i * 6;
    const x = B[o],
      y = B[o + 1],
      z = B[o + 2];
    const j = s.move(B, o, P[k], P[k + 1], P[k + 2], dt);
    if (j < 0) return -1;
    const mx = x - B[o],
      my = y - B[o + 1],
      mz = z - B[o + 2];
    // Swept along by a limb: let go and get clear of it.
    if (mx * mx + my * my + mz * mz > 4 && this.mode[i] === SWING) {
      this.letGo(i);
      B[o + 3] = s.nx * 14;
      B[o + 4] = Math.max(4, s.ny * 14);
      B[o + 5] = s.nz * 14;
    }
    return j;
  }

  /** One step on a tight cable, by the rules of `ride`. */
  private swing(i: number, dt: number) {
    const B = this.body,
      o = i * STRIDE,
      h = i * 6,
      s = this.stone;
    const j = this.part[i];
    if (!s.solid[j]) {
      this.letGo(i);
      return;
    }
    const rounds = this.round(i, j, dt);
    const lx = this.hold[h],
      ly = this.hold[h + 1],
      lz = this.hold[h + 2];
    s.out(j, lx, ly, lz, s.was);
    const wx = s.x,
      wy = s.y,
      wz = s.z;
    this.anchor(i);
    const ax = s.x,
      ay = s.y,
      az = s.z;
    if ((ax - wx) ** 2 + (ay - wy) ** 2 + (az - wz) ** 2 > JERK * JERK) {
      this.letGo(i);
      return;
    }
    const dx = (ax - wx) / dt,
      dy = (ay - wy) / dt,
      dz = (az - wz) / dt;
    const px = B[o],
      py = B[o + 1],
      pz = B[o + 2];
    let tx = ax - px,
      ty = ay - py,
      tz = az - pz;
    const d = Math.sqrt(tx * tx + ty * ty + tz * tz),
      e = 1 / (d || 1);
    tx *= e;
    ty *= e;
    tz *= e;

    // Round the part the hook sits in, keeping some air between.
    const own = s.owner[j];
    const m = own * 12;
    let rx = px - s.now[m + 3],
      rz = pz - s.now[m + 11];
    const r = Math.sqrt(rx * rx + rz * rz) || 1;
    rx /= r;
    rz /= r;
    const H = s.half;
    const girth = Math.min(H[own * 4], H[own * 4 + 2], 14);
    const keep = Math.max(-0.6, Math.min(1.2, (girth + L.room - r) / 6));
    const g = this.spin[i];
    const vx = B[o + 3],
      vz = B[o + 5];
    // Push round only up to a good pace. Above it they glide.
    const pace = Math.sqrt(vx * vx + vz * vz);
    const drive = Math.max(0, Math.min(1, (L.cruise - pace) / 12));
    let sx = rz * g * drive + rx * keep,
      sz = -rx * g * drive + rz * keep;
    const sl = Math.sqrt(sx * sx + sz * sz);
    if (sl > 1) {
      sx /= sl;
      sz /= sl;
    }

    // Draw in until the hunter hangs at the height they like, and sooner low over the water.
    const want = Math.max(L.cable[0] * 0.8, Math.min(this.cable[i], ay - this.high[i] + 10));
    const reel = py < 6 && d > 10 ? S.reel * 0.7 : d > want ? L.reel : 0;
    ride(B, o, this.length, i, ax, ay, az, dx, dy, dz, sx, 0, sz, reel, dt);
    if (B[o + 1] < 0.4) {
      B[o + 1] = 0.4;
      if (B[o + 4] < 0) B[o + 4] = 0;
    }
    if (B[o + 3] * B[o + 3] + B[o + 5] * B[o + 5] > 4) this.face(i, B[o + 3], B[o + 5]);
    const k = this.work[i];
    if (k >= 0) this.wear(k, L.pace * dt);
    if (d < 3) {
      this.letGo(i);
      return;
    }
    // Round the far side the cable would run through the stone: let go there.
    s.way(j, this.hold[h + 3], this.hold[h + 4], this.hold[h + 5]);
    const open = -(tx * s.nx + ty * s.ny + tz * s.nz);
    this.slide(i, dt);
    if (!rounds && open < -0.1 && this.age[i] > 0.3 && this.mode[i] === SWING) this.letGo(i);
  }

  /**
   * Round an upright limb the cable bears on the side the hunter is on, as a line laid round a
   * post does. So a swing can carry on round a leg. False where the hook holds one fixed point.
   */
  private round(i: number, j: number, dt: number) {
    const s = this.stone,
      H = s.half,
      b = j * 4,
      h = i * 6,
      o = i * STRIDE;
    const hx = H[b],
      hz = H[b + 2];
    if (this.hold[h + 4] !== 0 || s.now[j * 12 + 5] < 0.7) return false;
    if (hx > hz * 1.6 || hz > hx * 1.6 || hx > 12 || H[b + 1] < hx) return false;
    s.into(j, this.body[o], this.body[o + 1], this.body[o + 2]);
    const now = Math.atan2(this.hold[h] / hx, this.hold[h + 2] / hz);
    let turn = Math.atan2(s.x / hx, s.z / hz) - now;
    turn -= Math.PI * 2 * Math.round(turn / (Math.PI * 2));
    // It lags a little behind the hunter.
    const most = 4 * dt;
    const a = now + Math.max(-most, Math.min(most, turn * 0.8));
    const ux = Math.sin(a),
      uz = Math.cos(a);
    const edge = 1 / Math.max(Math.abs(ux), Math.abs(uz));
    this.hold[h] = ux * edge * hx;
    this.hold[h + 2] = uz * edge * hz;
    const onX = Math.abs(ux) > Math.abs(uz);
    this.hold[h + 3] = onX ? Math.sign(ux) : 0;
    this.hold[h + 5] = onX ? 0 : Math.sign(uz);
    return true;
  }

  /** Straight to the hook, as `haste` in cable.ts has it. */
  private zip(i: number, dt: number) {
    const B = this.body,
      o = i * STRIDE,
      h = i * 6,
      s = this.stone;
    const j = this.part[i];
    if (!s.solid[j]) {
      this.letGo(i);
      return;
    }
    this.anchor(i);
    const H = this.hold;
    s.seat(j, H[h], H[h + 1], H[h + 2], H[h + 3], H[h + 4], H[h + 5]);
    let dx = s.x - B[o],
      dy = s.y - B[o + 1],
      dz = s.z - B[o + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx /= d || 1;
    dy /= d || 1;
    dz /= d || 1;
    const along = B[o + 3] * dx + B[o + 4] * dy + B[o + 5] * dz;
    const speed = Math.min(T.hook.zip, Math.max(S.start, along) + S.winch * dt);
    if (d < speed * dt + 1) {
      this.arrive(i, j);
      return;
    }
    B[o + 3] = dx * speed;
    B[o + 4] = dy * speed;
    B[o + 5] = dz * speed;
    B[o] += B[o + 3] * dt;
    B[o + 1] += B[o + 4] * dt;
    B[o + 2] += B[o + 5] * dt;
    this.face(i, dx, dz);
    // Stone that moved into the way ends the flight where it is.
    const k = i * 6,
      P = this.before;
    const wall = s.move(B, o, P[k], P[k + 1], P[k + 2], dt, true);
    if (wall >= 0 && s.owner[wall] === s.owner[j] && d <= 4) this.arrive(i, j);
    else if (
      wall >= 0 &&
      wall < s.parts + this.field.giant.plates.length &&
      !s.doomed[wall] &&
      s.stands(wall, B[o], B[o + 1], B[o + 2], L.off)
    ) {
      // Met stone on the way: hold on there.
      this.drop(i);
      this.land(i, wall);
      if (this.aim[i] >= 0 && this.hasPerch(this.aim[i])) this.take(i, this.aim[i]);
      this.left[i] = between(L.cling, this.rand());
    } else if (wall >= 0) {
      B[o + 3] = s.nx * 10;
      B[o + 4] = 6;
      B[o + 5] = s.nz * 10;
      this.drop(i);
      this.enter(i, AIR);
      this.left[i] = this.links[i] > 0 ? between(L.free, this.rand()) : NEVER;
    }
  }

  /** Holds on where the hook bit. */
  private arrive(i: number, j: number) {
    const s = this.stone,
      H = this.hold,
      h = i * 6;
    s.seat(j, H[h], H[h + 1], H[h + 2], H[h + 3], H[h + 4], H[h + 5]);
    s.into(j, s.x, s.y, s.z);
    H[h] = s.x;
    H[h + 1] = s.y;
    H[h + 2] = s.z;
    this.perch(i, j);
  }

  /** Holds on where a fall ended. */
  private land(i: number, j: number) {
    const s = this.stone,
      h = i * 6;
    for (let a = 0; a < 6; a++) this.hold[h + a] = s.spot[a];
    this.part[i] = j;
    this.aim[i] = j >= s.parts ? j - s.parts : -1;
    this.perched[i] = s.owner[j];
    this.crowd[s.owner[j]]++;
    this.perch(i, j);
    // Only for a moment. Then on with one more throw.
    this.left[i] = 0.3 + this.rand() * 0.8;
    if (this.links[i] <= 0) this.links[i] = 1;
  }

  private perch(i: number, j: number) {
    const h = i * 6,
      o = i * STRIDE,
      B = this.body;
    this.stone.out(j, this.hold[h], this.hold[h + 1], this.hold[h + 2]);
    B[o] = this.stone.x;
    B[o + 1] = this.stone.y;
    B[o + 2] = this.stone.z;
    B[o + 3] = B[o + 4] = B[o + 5] = 0;
    this.field.fighters[i].hook = null;
    this.paid[i] = 0;
    this.enter(i, CLING);
    this.left[i] = between(L.cling, this.rand());
    this.cling(i, 0);
  }

  private cling(i: number, dt: number) {
    const B = this.body,
      o = i * STRIDE,
      h = i * 6,
      s = this.stone;
    const j = this.part[i];
    if (!s.solid[j]) {
      this.leap(i, F.leap * 0.6, false);
      return;
    }
    s.out(j, this.hold[h], this.hold[h + 1], this.hold[h + 2]);
    if ((s.x - B[o]) ** 2 + (s.y - B[o + 1]) ** 2 + (s.z - B[o + 2]) ** 2 > JERK * JERK) {
      this.drop(i);
      this.leap(i, F.leap * 0.6, false);
      return;
    }
    s.way(j, this.hold[h + 3], this.hold[h + 4], this.hold[h + 5]);
    B[o] = s.x;
    B[o + 1] = s.y;
    B[o + 2] = s.z;
    this.normal[i * 3] = s.nx;
    this.normal[i * 3 + 1] = s.ny;
    this.normal[i * 3 + 2] = s.nz;
    if (s.nx * s.nx + s.nz * s.nz > 0.05) this.face(i, -s.nx, -s.nz);
    if (dt > 0) {
      // Loose armour carries whoever clings to it outward.
      if (s.reseat(j, B[o], B[o + 1], B[o + 2]) > 0.01) {
        B[o] = s.x;
        B[o + 1] = s.y;
        B[o + 2] = s.z;
        s.into(j, B[o], B[o + 1], B[o + 2]);
        this.hold[h] = s.x;
        this.hold[h + 1] = s.y;
        this.hold[h + 2] = s.z;
      }
      // Another limb closes over the place.
      if (s.space(B[o], B[o + 1], B[o + 2], 1, s.owner[j]) < 0.5) {
        this.leap(i, F.leap, false);
        return;
      }
    }
    if (B[o + 1] < 0.3) {
      B[o + 1] = 0;
      this.drop(i);
      this.enter(i, GROUND);
      this.left[i] = between(L.rest, this.rand());
      return;
    }
    const k = this.work[i];
    if (k < 0 || dt === 0) return;
    // Cuts come one by one.
    this.owed[i] += L.pace * dt;
    this.beat[i] -= dt;
    if (this.beat[i] <= 0) {
      this.beat[i] += L.cut;
      this.wear(k, this.owed[i]);
      this.owed[i] = 0;
    }
  }
}

/**
 * The rules of `ride` in cable.ts, on flat numbers: gravity, a push across the cable, a reel that
 * draws in, and a cable that never gets longer.
 */
export function ride(
  B: Float64Array,
  o: number,
  lengths: Float64Array,
  i: number,
  ax: number,
  ay: number,
  az: number,
  dx: number,
  dy: number,
  dz: number,
  sx: number,
  sy: number,
  sz: number,
  reel: number,
  dt: number,
) {
  let px = B[o],
    py = B[o + 1],
    pz = B[o + 2],
    vx = B[o + 3],
    vy = B[o + 4],
    vz = B[o + 5];
  let tx = ax - px,
    ty = ay - py,
    tz = az - pz;
  const d = Math.sqrt(tx * tx + ty * ty + tz * tz),
    e = 1 / (d || 1);
  tx *= e;
  ty *= e;
  tz *= e;
  const out = Math.min(0, reel);
  const length = Math.min(lengths[i], d) - out * dt;
  lengths[i] = length;
  const k = sx * tx + sy * ty + sz * tz,
    a = S.steer * dt;
  vx += (sx - tx * k) * a;
  vy += (sy - ty * k) * a - F.gravity * dt;
  vz += (sz - tz * k) * a;
  let ux = vx - dx,
    uy = vy - dy,
    uz = vz - dz;
  let inward = ux * tx + uy * ty + uz * tz;
  if (inward < out) {
    const c = out - inward;
    vx += tx * c;
    vy += ty * c;
    vz += tz * c;
    ux += tx * c;
    uy += ty * c;
    uz += tz * c;
    inward = out;
  }
  if (inward < reel) {
    const r = Math.min(reel - inward, S.winch * dt);
    vx += tx * r;
    vy += ty * r;
    vz += tz * r;
  }
  const c = (0.6 * inward * dt) / Math.max(S.near, d);
  vx += (ux - tx * inward) * c;
  vy += (uy - ty * inward) * c;
  vz += (uz - tz * inward) * c;
  const sp = Math.sqrt(vx * vx + vy * vy + vz * vz);
  if (sp > S.fast) {
    const z = sp > S.most ? S.most / sp : 1 - S.air * dt;
    vx *= z;
    vy *= z;
    vz *= z;
  }
  px += vx * dt;
  py += vy * dt;
  pz += vz * dt;
  const qx = px - ax,
    qy = py - ay,
    qz = pz - az;
  const l = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (l > length) {
    const r = length / l;
    px = ax + qx * r;
    py = ay + qy * r;
    pz = az + qz * r;
  }
  B[o] = px;
  B[o + 1] = py;
  B[o + 2] = pz;
  B[o + 3] = vx;
  B[o + 4] = vy;
  B[o + 5] = vz;
}
