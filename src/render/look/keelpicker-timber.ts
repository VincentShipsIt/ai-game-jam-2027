import { type Color, Vector3 } from "three";
import { type Dot, type Hide, mix, path, rgb, tau, WOOD } from "./keelpicker-mesh";

export const woods = {
  /** Soaked, tarred and long in the sea. */
  wet: ["#3e322a", "#342b25", "#4a3d32", "#2e2722", "#433a33"].map(rgb),
  /** Old oak, a little warmer, for keels, ribs and masts. */
  oak: ["#5a4636", "#503e31", "#624d3b"].map(rgb),
  fresh: ["#9c8262", "#8a7054", "#a88e6c", "#7c644c"].map(rgb),
  raw: rgb("#b09a7c"),
  rope: rgb("#5e5244"),
  weed: ["#34402a", "#3e442c", "#2c3a2a", "#474a32"].map(rgb),
  shell: rgb("#6f6a60"),
};

export interface Timber {
  /** Points along the middle. */
  pts: number[][];
  /** Half width and half thickness. */
  w: number;
  t: number;
  /** Which way the thickness faces. */
  up: Vector3;
  color: Color;
  rand: () => number;
  round?: boolean;
  /** How splintered each end is, in metres. */
  ends?: [number, number];
  steps?: number;
  tar?: number;
  taper?: number;
  twist?: number;
  raw?: Color;
  open?: number;
  /** Its underside lies against something and is never seen. */
  buried?: boolean;
  /** How fresh each break is, from 0 (as dark as the rest) to 1. */
  breaks?: [number, number];
  /** Sides of a round piece. */
  sides?: number;
}

/** One broken piece of timber with hard corners and splintered ends. */
export function timber(h: Hide, o: Timber) {
  const { rand, w, t } = o;
  const along = path(o.pts);
  let len = 0;
  for (let i = 1; i < o.pts.length; i++)
    len += Math.hypot(
      o.pts[i][0] - o.pts[i - 1][0],
      o.pts[i][1] - o.pts[i - 1][1],
      o.pts[i][2] - o.pts[i - 1][2],
    );
  const steps = o.steps ?? Math.max(1, Math.min(8, Math.round(len / 6)));
  const [e0, e1] = o.ends ?? [w * 1.5, w * 1.5];
  const sides = o.round ? (o.sides ?? 7) : 4;
  // Corners of the section. Planks get a middle point on each wide face for a split.
  const sec: [number, number][] = o.round
    ? Array.from({ length: sides }, (_, i) => [
        Math.cos((i / sides) * tau),
        Math.sin((i / sides) * tau),
      ])
    : [
        [-1, -1],
        [0, -1],
        [1, -1],
        [1, 1],
        [0.1, 1],
        [-1, 1],
      ];
  const n = sec.length;
  const frames: { c: Vector3; x: Vector3; y: Vector3; d: Vector3 }[] = [];
  const x = new Vector3(),
    y = o.up.clone().normalize();
  for (let j = 0; j <= steps; j++) {
    const s = j / steps;
    const c = new Vector3().fromArray(along(s));
    const d = new Vector3()
      .fromArray(along(Math.min(1, s + 0.05)))
      .sub(new Vector3().fromArray(along(Math.max(0, s - 0.05))))
      .normalize();
    x.crossVectors(y, d);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0).cross(d);
    x.normalize();
    y.crossVectors(d, x);
    const fx = x.clone(),
      fy = y.clone();
    if (o.twist) {
      fx.applyAxisAngle(d, o.twist * s);
      fy.applyAxisAngle(d, o.twist * s);
    }
    frames.push({ c, x: fx, y: fy, d });
  }
  const cut0 = sec.map(() => (rand() - 0.3) * e0),
    cut1 = sec.map(() => (rand() - 0.3) * e1);
  // One long splinter at each end.
  cut0[Math.floor(rand() * n)] += e0 * 1.3;
  cut1[Math.floor(rand() * n)] += e1 * 1.3;
  const seed = rand() * 100;
  const shade = 0.8 + rand() * 0.35;
  const tar = o.tar ?? 0.15;
  const at = (k: number, j: number, out: Vector3) => {
    const f = frames[j],
      [a, b] = sec[k % n];
    const sc = mix(1, o.taper ?? 1, j / steps);
    out
      .copy(f.c)
      .addScaledVector(f.x, a * w * sc)
      .addScaledVector(f.y, b * t * sc);
    if (j === 0) out.addScaledVector(f.d, -cut0[k % n]);
    if (j === steps) out.addScaledVector(f.d, cut1[k % n]);
    return out;
  };
  const paint = (d: Dot, u: number, j: number) => {
    d.kind = WOOD;
    d.c.copy(o.color).multiplyScalar(shade);
    d.wear = tar;
    d.open = o.open ?? 1;
    d.uv(u + seed, (j / steps) * len + seed);
  };
  const per = o.round ? (tau * w) / n : 0;
  if (o.round) {
    h.sheet(
      n,
      steps,
      (_u, _v, d, i, j) => {
        at(i, j, d.p);
        paint(d, i * per, j);
      },
      undefined,
      true,
    );
  } else {
    // Faces: bottom (0-2), side (2-3), top (3-5), side (5-6).
    let run = 0;
    for (const [k0, k1] of [
      [0, 2],
      [2, 3],
      [3, 5],
      [5, 6],
    ]) {
      const span = k1 - k0 === 2 ? 2 * w : 2 * t;
      const r0 = run;
      if (k0 === 0 && o.buried) {
        run += span;
        continue;
      }
      h.sheet(k1 - k0, steps, (u, _v, d, i, j) => {
        at(k0 + i, j, d.p);
        paint(d, r0 + u * span, j);
        if (k0 === 0) d.open *= 0.7;
      });
      run += span;
    }
  }
  // Broken ends show paler wood.
  for (const j of [0, steps]) {
    if (o.buried && j === 0 && e0 < 0.5) continue;
    const f = frames[j];
    const mid = f.c.clone().addScaledVector(f.d, (j ? -1 : 1) * 0.3 * (j ? e1 : e0));
    h.sheet(n, 1, (_u, v, d, i) => {
      if (v) at(i, j, d.p);
      else d.p.copy(mid);
      paint(d, i * 0.7, j);
      d.v += v * 2;
      const fresh = o.breaks ? o.breaks[j ? 1 : 0] : 0.55;
      d.c.lerp(o.raw ?? woods.raw, fresh);
      d.wear = tar * (1 - fresh);
    });
  }
}

/** A clump of barnacles on a surface. */
export function barnacles(
  h: Hide,
  at: Vector3,
  nor: Vector3,
  spread: number,
  count: number,
  rand: () => number,
) {
  const a = new Vector3(0.3, 1, 0.2).cross(nor).normalize(),
    b = new Vector3().crossVectors(nor, a);
  for (let i = 0; i < count; i++) {
    const r = 0.35 + rand() ** 2 * 0.75;
    const ang = rand() * tau,
      dist = spread * Math.sqrt(rand());
    const c = at
      .clone()
      .addScaledVector(a, Math.cos(ang) * dist)
      .addScaledVector(b, Math.sin(ang) * dist);
    const shade = 0.6 + rand() * 0.5;
    h.sheet(
      5,
      2,
      (u, _v, d, k, j) => {
        const rr = r * [1.1, 0.55, 0.2][j];
        d.p
          .copy(c)
          .addScaledVector(a, Math.cos(u * tau) * rr)
          .addScaledVector(b, Math.sin(u * tau) * rr)
          .addScaledVector(nor, r * [-0.4, 0.9, 0.5][j]);
        d.kind = 1;
        d.c.copy(woods.shell).multiplyScalar(j === 2 ? 0.15 : shade * (k % 2 ? 0.8 : 1));
        d.open = j === 0 ? 0.5 : 1;
        d.uv(u * 3, j);
      },
      c.clone().addScaledVector(nor, -2),
    );
  }
}
