import { Vector3 } from "three";
import { type Box, rayBox } from "../src/sim/boxes";
import { ride } from "../src/sim/cable";
import { Fighter } from "../src/sim/fighter";
import { T } from "../src/sim/tuning";

/** Anchors, paths and stone for a flying company, either one hunter at a time or in bulk. */
export interface Flight {
  readonly count: number;
  step(time: number, dt: number): void;
  /** Writes position, velocity and anchor of everybody: nine numbers each. */
  read(out: Float64Array): void;
}

/** Repeatable numbers that depend only on the hunter and the throw, so both ways fly the same. */
const roll = (i: number, n: number, k: number) => {
  const x = Math.sin(i * 127.1 + n * 311.7 + k * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const PAD = 0.9;
const SWING = 1.5;
const BUDS = 6;

/** Picks the next anchor: a point on a part, in front, in range and not behind stone. */
const from = new Vector3(),
  to = new Vector3(),
  way = new Vector3();
function pick(i: number, n: number, pos: Vector3, parts: Box[], local: Vector3) {
  let best = -1,
    bestD = Infinity;
  const keep = new Vector3();
  for (let k = 0; k < BUDS; k++) {
    const j = Math.floor(roll(i, n, k) * parts.length);
    const b = parts[j];
    keep.set(
      (roll(i, n, k + 20) - 0.5) * 2 * b.half.x,
      roll(i, n, k + 40) * b.half.y,
      (roll(i, n, k + 60) < 0.5 ? -1 : 1) * b.half.z,
    );
    b.toWorld(keep, to);
    const d = to.distanceTo(pos);
    if (d < 8 || to.y < pos.y + 4 || d > bestD) continue;
    from.copy(pos);
    way.copy(to).sub(from).divideScalar(d);
    let hidden = false;
    for (const q of parts)
      if (q !== b && rayBox(from, way, q, d - 0.5) >= 0) {
        hidden = true;
        break;
      }
    if (hidden) continue;
    best = j;
    bestD = d;
    local.copy(keep);
  }
  return best;
}
const startAt = (i: number, parts: Box[], out: Vector3) => {
  const a = roll(i, 0, 99) * Math.PI * 2,
    r = 25 + 30 * roll(i, 0, 98),
    c = parts[0].pos;
  return out.set(c.x + Math.sin(a) * r, 8 + 30 * roll(i, 0, 97), c.z + Math.cos(a) * r);
};

/** As the game does it for the player today: objects, and each part turned again for each hunter. */
export function oneByOne(count: number, parts: Box[]): Flight {
  const at = new Vector3(),
    drift = new Vector3(),
    steer = new Vector3(),
    local = new Vector3(),
    local2 = new Vector3();
  const all = Array.from({ length: count }, (_, i) => {
    const f = new Fighter(i);
    startAt(i, parts, f.pos);
    return { f, n: 0, left: roll(i, 0, 96) * SWING, anchor: new Vector3() };
  });
  return {
    count,
    step(time, dt) {
      for (const one of all) {
        const { f } = one;
        one.left -= dt;
        if (one.left <= 0 || !f.hook) {
          one.left += SWING;
          one.n++;
          const j = pick(f.id, one.n, f.pos, parts, local2);
          if (j >= 0)
            f.hook = {
              flight: 0,
              box: parts[j],
              plate: null,
              local: local2.clone(),
              length: 999,
              hanging: true,
            };
        }
        if (f.hook) {
          f.hook.box.toWorld(f.hook.local, at);
          f.hook.box.velocityAt(f.hook.local, dt, drift);
          one.anchor.copy(at);
          const s = f.id % 2 ? 1 : -1;
          steer.set(-(at.z - f.pos.z) * s, 0, (at.x - f.pos.x) * s).normalize();
          ride(f, at, drift, steer, f.pos.distanceTo(at) > 22 ? T.swing.idle : 0, dt);
        } else {
          f.vel.y -= T.fighter.gravity * dt;
          f.pos.addScaledVector(f.vel, dt);
        }
        for (const b of parts) {
          b.toLocal(f.pos, local);
          const gx = b.half.x + PAD - Math.abs(local.x),
            gy = b.half.y + PAD - Math.abs(local.y),
            gz = b.half.z + PAD - Math.abs(local.z);
          if (gx <= 0 || gy <= 0 || gz <= 0) continue;
          if (gx <= gy && gx <= gz) local.x += Math.sign(local.x || 1) * gx;
          else if (gy <= gz) local.y += Math.sign(local.y || 1) * gy;
          else local.z += Math.sign(local.z || 1) * gz;
          b.toWorld(local, f.pos);
          f.vel.multiplyScalar(0.9);
          break;
        }
        if (f.pos.y < 0) {
          f.pos.y = 0;
          f.vel.y = Math.abs(f.vel.y) * 0.5;
        }
      }
    },
    read(out) {
      for (const [i, { f, anchor }] of all.entries())
        out.set(
          [f.pos.x, f.pos.y, f.pos.z, f.vel.x, f.vel.y, f.vel.z, anchor.x, anchor.y, anchor.z],
          i * 9,
        );
    },
  };
}

/** The same rules on flat arrays. Each part of the giant is turned into a matrix once a step. */
export class Bulk implements Flight {
  /** x y z, vx vy vz, anchor x y z. */
  readonly s: Float64Array;
  private readonly hook: Float64Array; // local x y z, length
  private readonly part: Int16Array;
  private readonly left: Float64Array;
  private readonly n: Int32Array;
  private readonly now: Float64Array; // 12 numbers a part: turn and place
  private readonly was: Float64Array;
  private readonly size: Float64Array; // half x y z, reach squared
  constructor(
    readonly count: number,
    private readonly parts: Box[],
  ) {
    this.s = new Float64Array(count * 9);
    this.hook = new Float64Array(count * 4);
    this.part = new Int16Array(count).fill(-1);
    this.left = new Float64Array(count);
    this.n = new Int32Array(count);
    this.now = new Float64Array(parts.length * 12);
    this.was = new Float64Array(parts.length * 12);
    this.size = new Float64Array(parts.length * 4);
    const p = new Vector3();
    for (let i = 0; i < count; i++) {
      startAt(i, parts, p).toArray(this.s, i * 9);
      this.left[i] = roll(i, 0, 96) * SWING;
    }
  }
  private turn(
    out: Float64Array,
    o: number,
    q: { x: number; y: number; z: number; w: number },
    p: Vector3,
  ) {
    const { x, y, z, w } = q;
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
  step(_time: number, dt: number) {
    const { s, hook, part, left, now: M, was: W, size: H, parts } = this,
      S = T.swing,
      P = parts.length;
    for (let j = 0; j < P; j++) {
      const b = parts[j];
      this.turn(M, j * 12, b.quat, b.pos);
      this.turn(W, j * 12, b.prevQuat, b.prevPos);
      H[j * 4] = b.half.x + PAD;
      H[j * 4 + 1] = b.half.y + PAD;
      H[j * 4 + 2] = b.half.z + PAD;
      H[j * 4 + 3] = H[j * 4] ** 2 + H[j * 4 + 1] ** 2 + H[j * 4 + 2] ** 2;
    }
    for (let i = 0, o = 0; i < this.count; i++, o += 9) {
      let px = s[o],
        py = s[o + 1],
        pz = s[o + 2],
        vx = s[o + 3],
        vy = s[o + 4],
        vz = s[o + 5];
      const h = i * 4;
      left[i] -= dt;
      if (left[i] <= 0 || part[i] < 0) {
        left[i] += SWING;
        this.n[i]++;
        const j = pick(i, this.n[i], here.set(px, py, pz), parts, spot);
        if (j >= 0) {
          part[i] = j;
          hook[h] = spot.x;
          hook[h + 1] = spot.y;
          hook[h + 2] = spot.z;
          hook[h + 3] = 999;
        }
      }
      if (part[i] >= 0) {
        const m = part[i] * 12,
          lx = hook[h],
          ly = hook[h + 1],
          lz = hook[h + 2];
        const ax = M[m] * lx + M[m + 1] * ly + M[m + 2] * lz + M[m + 3],
          ay = M[m + 4] * lx + M[m + 5] * ly + M[m + 6] * lz + M[m + 7],
          az = M[m + 8] * lx + M[m + 9] * ly + M[m + 10] * lz + M[m + 11];
        const dx = (ax - (W[m] * lx + W[m + 1] * ly + W[m + 2] * lz + W[m + 3])) / dt,
          dy = (ay - (W[m + 4] * lx + W[m + 5] * ly + W[m + 6] * lz + W[m + 7])) / dt,
          dz = (az - (W[m + 8] * lx + W[m + 9] * ly + W[m + 10] * lz + W[m + 11])) / dt;
        let tx = ax - px,
          ty = ay - py,
          tz = az - pz;
        const d = Math.sqrt(tx * tx + ty * ty + tz * tz),
          e = 1 / (d || 1);
        const g = i % 2 ? 1 : -1,
          across = 1 / (Math.sqrt(tx * tx + tz * tz) || 1),
          sx = -tz * g * across,
          sz = tx * g * across;
        tx *= e;
        ty *= e;
        tz *= e;
        const reel = d > 22 ? S.idle : 0;
        hook[h + 3] = Math.min(hook[h + 3], d);
        const k = sx * tx + sz * tz,
          a = S.steer * dt;
        vx += (sx - tx * k) * a;
        vy += -ty * k * a - T.fighter.gravity * dt;
        vz += (sz - tz * k) * a;
        let ux = vx - dx,
          uy = vy - dy,
          uz = vz - dz,
          inward = ux * tx + uy * ty + uz * tz;
        if (inward < 0) {
          vx -= tx * inward;
          vy -= ty * inward;
          vz -= tz * inward;
          ux -= tx * inward;
          uy -= ty * inward;
          uz -= tz * inward;
          inward = 0;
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
        const v = Math.sqrt(vx * vx + vy * vy + vz * vz),
          z = v > S.most ? S.most / v : v > S.fast ? 1 - S.air * dt : 1;
        vx *= z;
        vy *= z;
        vz *= z;
        px += vx * dt;
        py += vy * dt;
        pz += vz * dt;
        const qx = px - ax,
          qy = py - ay,
          qz = pz - az,
          l = Math.sqrt(qx * qx + qy * qy + qz * qz);
        if (l > hook[h + 3]) {
          const r = hook[h + 3] / l;
          px = ax + qx * r;
          py = ay + qy * r;
          pz = az + qz * r;
        }
        s[o + 6] = ax;
        s[o + 7] = ay;
        s[o + 8] = az;
      } else {
        vy -= T.fighter.gravity * dt;
        px += vx * dt;
        py += vy * dt;
        pz += vz * dt;
      }
      for (let j = 0; j < P; j++) {
        const m = j * 12,
          b = j * 4,
          rx = px - M[m + 3],
          ry = py - M[m + 7],
          rz = pz - M[m + 11];
        if (rx * rx + ry * ry + rz * rz >= H[b + 3]) continue;
        let x = M[m] * rx + M[m + 4] * ry + M[m + 8] * rz;
        const gx = H[b] - Math.abs(x);
        if (gx <= 0) continue;
        let y = M[m + 1] * rx + M[m + 5] * ry + M[m + 9] * rz;
        const gy = H[b + 1] - Math.abs(y);
        if (gy <= 0) continue;
        let z = M[m + 2] * rx + M[m + 6] * ry + M[m + 10] * rz;
        const gz = H[b + 2] - Math.abs(z);
        if (gz <= 0) continue;
        if (gx <= gy && gx <= gz) x += Math.sign(x || 1) * gx;
        else if (gy <= gz) y += Math.sign(y || 1) * gy;
        else z += Math.sign(z || 1) * gz;
        px = M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3];
        py = M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7];
        pz = M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11];
        vx *= 0.9;
        vy *= 0.9;
        vz *= 0.9;
        break;
      }
      if (py < 0) {
        py = 0;
        vy = Math.abs(vy) * 0.5;
      }
      s[o] = px;
      s[o + 1] = py;
      s[o + 2] = pz;
      s[o + 3] = vx;
      s[o + 4] = vy;
      s[o + 5] = vz;
    }
  }
  read(out: Float64Array) {
    out.set(this.s);
  }
}
const here = new Vector3(),
  spot = new Vector3();
