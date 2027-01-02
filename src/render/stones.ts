import { Matrix4, type Vector3 } from "three";
import type { Box } from "../sim/boxes";

/** The stone the lens keeps out of. */
export interface Stony {
  giant?: { plates: readonly { box: Box; broken: boolean }[]; parts?: readonly Box[] };
  friends?: readonly { parts: readonly Box[] }[];
}

/** What the lens may move through. `t` is how many seconds ahead. */
export interface Air {
  /** Air around a point. Below nothing inside stone. */
  air(p: Vector3, t?: number): number;
  /** How far a ray runs free, up to `far`. `own` is no obstacle. */
  free(from: Vector3, d: Vector3, far: number, pad: number, t?: number, own?: Box | null): number;
  /** The ground or the water below a point. */
  floor(p: Vector3): number;
}

const m = new Matrix4();
const N = 18;
/**
 * The boxes near the hunter, laid out flat for many quick questions: centre, three axes, half
 * sizes and speed.
 */
export class Stones implements Air {
  private a = new Float64Array(N * 64);
  n = 0;
  private readonly holds: boolean[] = [];
  private readonly boxes: Box[] = [];
  private add(b: Box, at: Vector3, reach: number) {
    const r = b.half.length() + reach;
    if (b.pos.distanceToSquared(at) > r * r) return;
    if ((this.n + 1) * N > this.a.length) {
      const more = new Float64Array(this.a.length * 2);
      more.set(this.a);
      this.a = more;
    }
    const e = m.makeRotationFromQuaternion(b.quat).elements;
    const a = this.a,
      o = this.n * N;
    a[o] = b.pos.x;
    a[o + 1] = b.pos.y;
    a[o + 2] = b.pos.z;
    a[o + 3] = e[0];
    a[o + 4] = e[1];
    a[o + 5] = e[2];
    a[o + 6] = e[4];
    a[o + 7] = e[5];
    a[o + 8] = e[6];
    a[o + 9] = e[8];
    a[o + 10] = e[9];
    a[o + 11] = e[10];
    a[o + 12] = b.half.x;
    a[o + 13] = b.half.y;
    a[o + 14] = b.half.z;
    const vx = (b.pos.x - b.prevPos.x) * 60,
      vy = (b.pos.y - b.prevPos.y) * 60,
      vz = (b.pos.z - b.prevPos.z) * 60;
    const k = Math.hypot(vx, vy, vz) > 80 ? 0 : 1;
    a[o + 15] = vx * k;
    a[o + 16] = vy * k;
    a[o + 17] = vz * k;
    this.boxes[this.n] = b;
    this.holds[this.n] = this.gap(this.n++, at) < 0.05;
  }
  gather(world: Stony, at: Vector3, reach: number) {
    this.n = 0;
    for (const b of world.giant?.parts ?? []) this.add(b, at, reach);
    for (const p of world.giant?.plates ?? []) if (!p.broken) this.add(p.box, at, reach);
    for (const f of world.friends ?? []) for (const b of f.parts) this.add(b, at, reach);
  }
  /** Air between a point and one box. Below nothing inside. */
  gap(i: number, p: Vector3, t = 0) {
    const a = this.a,
      o = i * N;
    const x = p.x - a[o] - a[o + 15] * t,
      y = p.y - a[o + 1] - a[o + 16] * t,
      z = p.z - a[o + 2] - a[o + 17] * t;
    return Math.max(
      Math.abs(x * a[o + 3] + y * a[o + 4] + z * a[o + 5]) - a[o + 12],
      Math.abs(x * a[o + 6] + y * a[o + 7] + z * a[o + 8]) - a[o + 13],
      Math.abs(x * a[o + 9] + y * a[o + 10] + z * a[o + 11]) - a[o + 14],
    );
  }
  /** Air around a point. */
  air(p: Vector3, t = 0) {
    let least = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.n; i++) least = Math.min(least, this.gap(i, p, t));
    return least;
  }
  /** How far a ray runs free, up to `far`. Stone that holds the hunter does not count. */
  free(from: Vector3, d: Vector3, far: number, pad: number, t = 0, own: Box | null = null) {
    const a = this.a;
    let best = far;
    for (let i = 0; i < this.n; i++) {
      if (this.holds[i] || (own && this.boxes[i] === own)) continue;
      const o = i * N;
      const x = from.x - a[o] - a[o + 15] * t,
        y = from.y - a[o + 1] - a[o + 16] * t,
        z = from.z - a[o + 2] - a[o + 17] * t;
      let t0 = 0,
        t1 = best;
      let hit = true;
      for (let k = 0; k < 3; k++) {
        const j = o + 3 + k * 3;
        const p = x * a[j] + y * a[j + 1] + z * a[j + 2];
        const v = d.x * a[j] + d.y * a[j + 1] + d.z * a[j + 2];
        const h = a[o + 12 + k] + pad;
        if (Math.abs(v) < 1e-9) {
          if (Math.abs(p) > h) {
            hit = false;
            break;
          }
          continue;
        }
        let s = (-h - p) / v,
          e = (h - p) / v;
        if (s > e) {
          const t = s;
          s = e;
          e = t;
        }
        if (s > t0) t0 = s;
        if (e < t1) t1 = e;
        if (t0 > t1) {
          hit = false;
          break;
        }
      }
      if (!hit) continue;
      if (t0 <= 0 && pad > 0) {
        // Starting within the padding: only the stone itself counts.
        t0 = this.bare(o, x, y, z, d, best);
        if (t0 < 0) continue;
      }
      if (t0 < best) best = t0;
    }
    return best;
  }
  private bare(o: number, x: number, y: number, z: number, d: Vector3, far: number) {
    const a = this.a;
    let t0 = 0,
      t1 = far;
    for (let k = 0; k < 3; k++) {
      const j = o + 3 + k * 3;
      const p = x * a[j] + y * a[j + 1] + z * a[j + 2];
      const v = d.x * a[j] + d.y * a[j + 1] + d.z * a[j + 2];
      const h = a[o + 12 + k];
      if (Math.abs(v) < 1e-9) {
        if (Math.abs(p) > h) return -1;
        continue;
      }
      const s = (-h - p) / v,
        e = (h - p) / v;
      t0 = Math.max(t0, Math.min(s, e));
      t1 = Math.min(t1, Math.max(s, e));
      if (t0 > t1) return -1;
    }
    return t0;
  }
  /** The sea lies at nothing everywhere outside. */
  floor() {
    return 0;
  }
}
