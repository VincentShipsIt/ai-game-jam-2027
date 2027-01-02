import {
  type BufferAttribute,
  DynamicDrawUsage,
  Float32BufferAttribute,
  type Material,
  type Matrix4,
  Mesh,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { ease, Hide, mix, rgb, WEED, WOOD } from "./keelpicker-mesh";
import { woods } from "./keelpicker-timber";

const LINKS = 6;

export interface Strand {
  /** The frame it is caught on. */
  on: number;
  /** Where it is caught, in that frame. */
  at: Vector3;
  /** The way out of whatever holds it, in that frame. */
  out: Vector3;
  len: number;
  wide: number;
  rope?: boolean;
  seed: number;
}

const ropeTone = rgb("#6f675a");

/** Builds one strand lying along +y, with x across it and z out of it. */
function build(h: Hide, s: Strand) {
  const rand = random(s.seed * 31 + 7);
  const L = s.len;
  if (s.rope) {
    const turns = L * 1.6;
    h.tube(
      [
        [0, -0.8, 0, s.wide],
        [0, L * 0.5, 0, s.wide],
        [0, L, 0, s.wide * 0.85],
      ],
      6,
      Math.round(L * 3),
      (d, t, a) => {
        d.kind = WOOD;
        const tw = 0.5 + 0.5 * Math.sin(a * 3 + t * turns);
        d.c.copy(ropeTone).multiplyScalar(0.55 + 0.55 * tw);
        d.open = 0.6 + 0.4 * tw;
      },
      (t, a) => 1 + 0.18 * Math.sin(a * 3 + t * turns),
      new Vector3(0, 0, 1),
    );
    // Frayed end.
    for (let i = 0; i < 5; i++) {
      const x = (rand() - 0.5) * s.wide * 4,
        z = (rand() - 0.5) * s.wide * 3,
        e = 2 + rand() * 2.5;
      h.tube(
        [
          [x * 0.1, L - 0.3, z * 0.1, s.wide * 0.4],
          [x * 0.6, L + e * 0.5, z * 0.6, s.wide * 0.3],
          [x, L + e, z, 0.03],
        ],
        4,
        3,
        (d) => {
          d.kind = WOOD;
          d.c.copy(ropeTone);
        },
        undefined,
        new Vector3(0, 0, 1),
      );
    }
    return;
  }
  const col = woods.weed[Math.floor(rand() * 4)];
  const ph = rand() * 6;
  const twist = (rand() - 0.5) * 1.6;
  // A long blade: narrow where it is caught, broad in the middle, drawn out to a torn tip.
  h.sheet(2, 12, (u, v, d) => {
    const c = u * 2 - 1;
    const w =
      s.wide *
      (0.3 + 0.8 * Math.sin(Math.PI * Math.min(1, v * 0.95 + 0.04)) ** 0.6) *
      (1 - 0.85 * ease(0.7, 1, v)) *
      (1 + 0.12 * Math.sin(v * 13 + ph + c * 1.3));
    const tw = twist * v + 0.35 * Math.sin(v * 4 + ph);
    const across = c * w,
      deep = Math.abs(c) * w * (0.25 + 0.2 * Math.sin(v * 11 + ph + c * 2));
    d.set(
      across * Math.cos(tw) - deep * Math.sin(tw) + 0.6 * Math.sin(v * 3 + ph) * v,
      mix(-0.8, L, v),
      across * Math.sin(tw) + deep * Math.cos(tw),
    );
    d.kind = WEED;
    d.c.copy(col).multiplyScalar((0.7 + 0.7 * v) * (c ? 1.15 : 0.85));
    d.open = mix(0.6, 1, ease(0, 0.3, v));
    d.uv(u * 2 + ph, v * L);
  });
}

/** Kelp and torn rope that hang under their own weight and trail as the body moves. */
export class Hanging {
  readonly mesh: Mesh;
  private readonly local: Float32Array;
  private readonly localN: Float32Array;
  private readonly pos: BufferAttribute;
  private readonly nor: BufferAttribute;
  private readonly spans: number[] = [0];
  private readonly now: Float32Array;
  private readonly was: Float32Array;
  private fresh = true;

  constructor(
    private readonly strands: Strand[],
    material: Material,
  ) {
    const h = new Hide();
    for (const s of strands) {
      build(h, s);
      this.spans.push(h.count);
    }
    this.local = Float32Array.from(h.pos);
    this.localN = Float32Array.from(h.nor);
    const g = h.geometry();
    this.pos = new Float32BufferAttribute(h.count * 3, 3).setUsage(DynamicDrawUsage);
    this.nor = new Float32BufferAttribute(h.count * 3, 3).setUsage(DynamicDrawUsage);
    g.setAttribute("position", this.pos);
    g.setAttribute("normal", this.nor);
    this.now = new Float32Array(strands.length * (LINKS + 1) * 3);
    this.was = new Float32Array(this.now.length);
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.userData.soft = true;
    this.mesh.userData.solid = false;
  }

  /** `frames` place each strand's holder in the world. */
  draw(frames: Matrix4[], dt: number, time: number) {
    const step = Math.min(dt, 1 / 30);
    const P = this.pos.array as Float32Array,
      Nn = this.nor.array as Float32Array;
    const now = this.now,
      was = this.was;
    for (let i = 0; i < this.strands.length; i++) {
      const s = this.strands[i],
        m = frames[s.on];
      const scale = A.setFromMatrixColumn(m, 0).length();
      A.copy(s.at).applyMatrix4(m);
      O.copy(s.out).transformDirection(m);
      const link = (s.len / LINKS) * scale;
      const b = i * (LINKS + 1) * 3;
      const jump = Math.hypot(now[b] - A.x, now[b + 1] - A.y, now[b + 2] - A.z) > 25;
      if (this.fresh || jump || scale < 0.05) {
        for (let k = 0; k <= LINKS; k++) {
          const o = b + k * 3;
          now[o] = A.x + O.x * link * 0.3 * Math.min(k, 2);
          now[o + 1] = A.y - link * k;
          now[o + 2] = A.z + O.z * link * 0.3 * Math.min(k, 2);
          was[o] = now[o];
          was[o + 1] = now[o + 1];
          was[o + 2] = now[o + 2];
        }
      }
      now[b] = A.x;
      now[b + 1] = A.y;
      now[b + 2] = A.z;
      const drag = s.rope ? 0.94 : 0.9;
      const gust = Math.sin(time * 1.7 + s.seed * 2.1) * (s.rope ? 3 : 7);
      for (let k = 1; k <= LINKS; k++) {
        const o = b + k * 3;
        if (step > 0) {
          for (let c = 0; c < 3; c++) {
            const v = (now[o + c] - was[o + c]) * drag;
            was[o + c] = now[o + c];
            now[o + c] += v;
          }
          now[o + 1] -= 60 * step * step;
          now[o] += gust * step * step;
          now[o + 2] += gust * 0.6 * step * step;
        }
        D.set(now[o] - now[o - 3], now[o + 1] - now[o - 2], now[o + 2] - now[o - 1]);
        if (D.lengthSq() < 1e-8) D.set(0, -1, 0);
        D.normalize();
        // It leaves its hold outward and never swings back into what holds it.
        const into = D.dot(O),
          least = k === 1 ? 0.35 : k === 2 ? 0.1 : -0.05;
        if (into < least) D.addScaledVector(O, least - into).normalize();
        // Even at speed a strand keeps some of its weight.
        if (D.y > -0.2) {
          D.y = -0.2;
          D.normalize();
        }
        now[o] = now[o - 3] + D.x * link;
        now[o + 1] = Math.max(0.3, now[o - 2] + D.y * link);
        now[o + 2] = now[o - 1] + D.z * link;
      }
      // Lay the strand's own shape along its links.
      for (let k = 0; k <= LINKS; k++) {
        const p = b + Math.max(0, k - 1) * 3,
          n = b + Math.min(LINKS, k + 1) * 3;
        const Y = ys[k].set(now[n] - now[p], now[n + 1] - now[p + 1], now[n + 2] - now[p + 2]);
        if (Y.lengthSq() < 1e-10) Y.set(0, -1, 0);
        Y.normalize();
        const X = xs[k].crossVectors(Y, O);
        if (X.lengthSq() < 1e-6) X.set(1, 0, 0);
        X.normalize();
        zs[k].crossVectors(X, Y);
      }
      for (let v = this.spans[i] * 3, end = this.spans[i + 1] * 3; v < end; v += 3) {
        const x = this.local[v] * scale,
          y = this.local[v + 1],
          z = this.local[v + 2] * scale;
        const f = (y / s.len) * LINKS;
        const k = Math.max(0, Math.min(LINKS - 1, Math.floor(f)));
        const t = f - k,
          tc = Math.max(0, Math.min(1, t));
        const o = b + k * 3;
        X0.lerpVectors(xs[k], xs[k + 1], tc);
        Z0.lerpVectors(zs[k], zs[k + 1], tc);
        P[v] = mix(now[o], now[o + 3], t) + X0.x * x + Z0.x * z;
        P[v + 1] = mix(now[o + 1], now[o + 4], t) + X0.y * x + Z0.y * z;
        P[v + 2] = mix(now[o + 2], now[o + 5], t) + X0.z * x + Z0.z * z;
        const nx = this.localN[v],
          ny = this.localN[v + 1],
          nz = this.localN[v + 2];
        const Y = ys[k];
        Nn[v] = X0.x * nx + Y.x * ny + Z0.x * nz;
        Nn[v + 1] = X0.y * nx + Y.y * ny + Z0.y * nz;
        Nn[v + 2] = X0.z * nx + Y.z * ny + Z0.z * nz;
      }
    }
    this.fresh = false;
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
  }
}

const A = new Vector3(),
  O = new Vector3(),
  D = new Vector3(),
  X0 = new Vector3(),
  Z0 = new Vector3();
const ys = Array.from({ length: LINKS + 1 }, () => new Vector3());
const xs = Array.from({ length: LINKS + 1 }, () => new Vector3());
const zs = Array.from({ length: LINKS + 1 }, () => new Vector3());
