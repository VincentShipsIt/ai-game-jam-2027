import type { Vector3 } from "three";
import { random } from "../../sim/boxes";
import {
  bell,
  blend,
  clamp,
  crease,
  curve,
  Form,
  fbm,
  mix,
  type P,
  type Stuff,
  ss,
  tau,
} from "./breakpalm-form";
import { BACK, BELLY, BONE, GAP, HIDE, HORN, OLD_BONE, SLATE, SLATE2 } from "./breakpalm-hide";
import { type Surf, scar, shingle, shingles } from "./breakpalm-kit";

/** Angle wrapped to -PI..PI. */
export const wrapA = (a: number) => a - tau * Math.round(a / tau);

/** Folds of loose hide across a limb: rounded rolls between sharp creases. */
export function folds(x: number, seed = 0) {
  const w = x + 0.35 * Math.sin(x * 0.37 + seed) + 0.2 * Math.sin(x * 1.13 + seed * 2);
  const f = w - Math.floor(w);
  // A roll that overhangs the crease below it.
  return Math.sin(Math.PI * f) ** 0.7 * (0.6 + 0.4 * f) - 0.55;
}

/** A claw of horn that grows out of a digit. Points run from inside the digit to the tip. */
export function claw(f: Form, pts: number[][], up: P = [0, 1, 0], seed = 1, sides = 10) {
  f.tube(
    pts,
    sides,
    12,
    (t, a) => {
      const top = Math.cos(a);
      const c = blend(
        blend(HORN, OLD_BONE, ss(0.3, 0.9, t) * 0.8 + 0.2 * Math.max(0, top)),
        BONE,
        ss(0.7, 1, t) * 0.6,
      );
      return {
        c,
        bone: 1,
        l: 0.75 + 0.35 * Math.max(0, top) + 0.1 * Math.sin(t * 40 + seed),
        ao: mix(0.35, 1.05, ss(0.15, 0.5, t)) * (top < -0.3 ? 0.7 : 1),
        wet: 0.8,
      };
    },
    {
      up,
      // A keel along the top and growth rings around the root.
      shape: (t, a) =>
        1 +
        0.22 * crease(wrapA(a), 0.7) +
        0.05 * Math.sin(t * 46 + seed) * (1 - t) -
        0.12 * ss(0.2, 1, -Math.cos(a)) -
        0.06 * crease(wrapA(a - 1.9), 0.25) -
        0.06 * crease(wrapA(a + 1.9), 0.25),
    },
  );
}

/** A cluster of barnacles on a surface that faces `n`. */
export function barnacles(f: Form, c: P, n: P, size: number, count: number, rand: () => number) {
  const l = Math.hypot(...n) || 1;
  const N: P = [n[0] / l, n[1] / l, n[2] / l];
  const ref: P = Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let A: P = [
    N[1] * ref[2] - N[2] * ref[1],
    N[2] * ref[0] - N[0] * ref[2],
    N[0] * ref[1] - N[1] * ref[0],
  ];
  const la = Math.hypot(...A);
  A = [A[0] / la, A[1] / la, A[2] / la];
  const B: P = [N[1] * A[2] - N[2] * A[1], N[2] * A[0] - N[0] * A[2], N[0] * A[1] - N[1] * A[0]];
  for (let i = 0; i < count; i++) {
    const ang = rand() * tau,
      d = i ? size * (0.8 + rand() * 1.8) : 0;
    const r = size * (i ? 0.35 + rand() * 0.5 : 0.9);
    const o: P = [0, 1, 2].map(
      (k) => c[k] + (A[k] * Math.cos(ang) + B[k] * Math.sin(ang)) * d,
    ) as P;
    const tone = 0.7 + rand() * 0.4;
    const ring = [
      [1.15, -0.5],
      [0.8, 0.45],
      [0.42, 0.85],
      [0, 0.35],
    ];
    f.grid(
      6,
      3,
      (u, _v, k, j) => {
        const a = u * tau;
        const rr = ring[j][0] * r * (k % 2 ? 0.86 : 1.05),
          h = ring[j][1] * r;
        const p = [0, 1, 2].map(
          (q) => o[q] + (A[q] * Math.cos(a) + B[q] * Math.sin(a)) * rr + N[q] * h,
        ) as P;
        return [
          p,
          {
            c: j > 2 ? "#1a1714" : "#a39a86",
            bone: 1,
            l: tone * (k % 2 ? 0.8 : 1.05),
            ao: j === 0 ? 0.5 : j > 2 ? 0.3 : 1,
          },
        ];
      },
      { wrap: true, inside: o },
    );
  }
}

interface Muscle {
  a: number;
  t: number;
  len: number;
  wide: number;
  h: number;
  twist?: number;
}

/** One long bone of a limb under muscle and hide. t runs from the lower joint (0) to the upper (1). */
function limb(
  f: Form,
  h: Vector3,
  o: {
    profile: number[][];
    muscles: Muscle[];
    cols: number;
    rows: number;
    from: number;
    to: number;
    seed: number;
    side: number;
    extra?: (t: number, a: number, y: number) => number;
    limit?: (y: number, r: number, a: number) => number;
    paint?: (t: number, a: number, y: number, relief: number) => Partial<Stuff>;
  },
) {
  const prof = curve(o.profile);
  const row: number[] = [];
  const sample = (a: number, y: number) => {
    const v = (y - o.from) / (o.to - o.from);
    const t = (y + h.y) / (2 * h.y);
    const [, base, ox = 0, oz = 0] = prof(t, row);
    let m = 0;
    for (const mu of o.muscles) {
      const dt = (t - mu.t) / mu.len;
      if (Math.abs(dt) > 1.6) continue;
      const da = wrapA(a - mu.a - (mu.twist ?? 0) * dt) / mu.wide;
      m += mu.h * Math.exp(-dt * dt * 1.6 - da * da * 1.6);
    }
    const ex = o.extra ? o.extra(t, a, y) : 0;
    const grain = fbm(Math.sin(a) * 2 + o.seed, y * 0.25, Math.cos(a) * 2) * 0.03;
    const cap = ss(0, 0.06, v) * ss(1, 0.94, v);
    let r = Math.max(0, base) * (1 + (m + ex + grain) * cap);
    // Slightly square, so that the corners of the box are not left empty.
    const sq = (Math.abs(Math.sin(a)) ** 2.6 + Math.abs(Math.cos(a)) ** 2.6) ** (-1 / 2.6);
    r *= h.x * sq;
    if (o.limit) r = o.limit(y, r, a);
    const end = Math.min(y - o.from, o.to - y);
    const bend = clamp(end / 1.45);
    r *= Math.sqrt(1 - (1 - bend) ** 2);
    return { r, t, m, ex, ox: ox * cap, oz: oz * cap };
  };
  f.grid(
    o.cols,
    o.rows,
    (u, v) => {
      // Give the compressed folds more rings and wrap the texture under the joint.
      const end = Math.min(v, 1 - v);
      const d = end * (o.to - o.from);
      const distance = d < 3 ? (d * d) / 3 : d;
      const y = v < 0.5 ? o.from + distance : o.to - distance;
      // a = 0 faces forward, positive a turns to the outside of the body.
      const a = (u - 0.5) * tau;
      const { r, t, m, ex, ox, oz } = sample(a, y);
      const x = o.side * (Math.sin(a) * r + ox),
        z = Math.cos(a) * r + oz;
      const front = Math.cos(a);
      const c = blend(
        blend(HIDE, BACK, ss(0.2, -0.8, front) * 0.7),
        BELLY,
        ss(0, -0.9, Math.sin(a)) * 0.55,
      );
      const s: Stuff = {
        c,
        l: 0.9 + m * 1.2,
        ao: clamp(0.85 + m * 1.5 + ex * 5, 0.35, 1.15),
        wet: 0.5,
        wear: 0.08 + 0.2 * ss(0.05, 0.15, m),
        uv: [u * tau * h.x, y + Math.sign(y) * h.x * ss(1.65, 0, distance)],
        ...o.paint?.(t, a, y, m + ex),
      };
      if (distance < 1.65) {
        const seam = ss(1.65, 0, distance);
        s.c = blend(s.c, GAP, 0.65 * seam);
        s.ao = (s.ao ?? 1) * (1 - seam * 0.45);
        s.wear = 0;
      }
      return [[x, y, z], s];
    },
    { wrap: true, inside: (p) => [0, p[1], 0] },
  );
  /** The same surface for laying slabs: x in metres around, never far outside the box. */
  const surf: Surf = (x, y, lift) => {
    const a = wrapA(x / h.x);
    const r = sample(a, clamp(y, o.from + 1.35, o.to - 1.35)).r + lift;
    return [o.side * Math.sin(a) * r, y, Math.cos(a) * r];
  };
  return surf;
}

/** Dark hide in the gaps between slabs. */
const between = (k: number): Partial<Stuff> =>
  k > 0.05 ? { c: blend(HIDE, GAP, k * 0.8), ao: mix(0.85, 0.35, k) } : {};

export function upperArm(h: Vector3, side: number) {
  const f = new Form();
  const rand = random(40 + side);
  // Slabs cover the front, outside and back; the inside stays soft.
  const cover = (a: number, t: number) => ss(-1.3, -0.7, a) * ss(0.49, 0.64, t);
  const surf = limb(f, h, {
    side,
    seed: 3 + side,
    cols: 24,
    rows: 32,
    from: -h.y - 0.35,
    to: h.y + 0.35,
    profile: [
      [-0.11, 0],
      [-0.08, 0.6],
      [-0.03, 0.85],
      [0.05, 0.9],
      [0.15, 0.8],
      [0.4, 0.82],
      [0.7, 0.88],
      [0.92, 0.95],
      [1.02, 0.9],
      [1.09, 0.6],
      [1.12, 0],
    ],
    muscles: [
      { a: 0.1, t: 0.42, len: 0.3, wide: 0.75, h: 0.18 },
      { a: 2.7, t: 0.5, len: 0.32, wide: 0.8, h: 0.18 },
      { a: 1.5, t: 0.9, len: 0.2, wide: 1.2, h: 0.12 },
      { a: -1.5, t: 0.3, len: 0.25, wide: 0.5, h: 0.1 },
      { a: 3.14, t: 0.02, len: 0.08, wide: 0.6, h: 0.22 },
      { a: 1.57, t: 0.04, len: 0.06, wide: 0.4, h: 0.14 },
      { a: -1.57, t: 0.04, len: 0.06, wide: 0.4, h: 0.14 },
    ],
    extra: (t, a, y) => {
      const elbow = ss(0.22, 0.08, t) * ss(-0.05, 0.03, t) * (0.5 + 0.5 * Math.cos(a));
      const pit = ss(0.75, 0.9, t) * ss(0.2, -0.8, Math.sin(a));
      return 0.07 * folds(y * 0.55 + Math.sin(a * 2) * 0.4, 1) * (elbow + pit);
    },
    paint: (t, a) => between(cover(a, t)),
  });
  f.cavity(0.8);
  // The shoulder plate lies over the outside, from y = -1 to 19.
  shingles(f, surf, rand, {
    x0: -1.1 * h.x,
    x1: 3.6 * h.x,
    y0: 4,
    y1: 21,
    w: 3.0,
    len: 8,
    lift: 1.3,
    thick: 1.1,
    point: 0.7,
    keep: (x, y) => {
      const a = wrapA(x / h.x);
      if (Math.abs(a - 1.57) < 1.0 && y > -1 && y < 22) return 0;
      return 1;
    },
  });
  f.fit(h);
  return f;
}

export function foreArm(h: Vector3, side: number) {
  const f = new Form();
  const surf = limb(f, h, {
    side,
    seed: 11 + side,
    cols: 29,
    rows: 51,
    from: -h.y - 0.35,
    to: h.y + 0.35,
    profile: [
      [-0.075, 0],
      [-0.05, 0.55],
      [0, 0.86],
      [0.1, 0.81],
      [0.25, 0.74],
      [0.5, 0.9],
      [0.75, 0.88],
      [0.92, 0.86],
      [1.02, 0.8],
      [1.1, 0.55],
      [1.135, 0],
    ],
    muscles: [
      { a: 0.9, t: 0.72, len: 0.3, wide: 0.6, h: 0.14, twist: 0.5 },
      { a: -0.5, t: 0.66, len: 0.3, wide: 0.6, h: 0.13, twist: -0.4 },
      { a: 2.2, t: 0.7, len: 0.28, wide: 0.6, h: 0.12, twist: 0.3 },
      { a: -2.1, t: 0.74, len: 0.26, wide: 0.65, h: 0.15, twist: -0.3 },
      { a: 3.14, t: 0.98, len: 0.1, wide: 0.55, h: 0.18 },
      // Tendons run down to the wrist.
      { a: 0.35, t: 0.25, len: 0.25, wide: 0.16, h: 0.1 },
      { a: -0.3, t: 0.27, len: 0.25, wide: 0.16, h: 0.1 },
      { a: 1.3, t: 0.25, len: 0.22, wide: 0.18, h: 0.09 },
      { a: -1.4, t: 0.25, len: 0.22, wide: 0.18, h: 0.09 },
      { a: 2.5, t: 0.25, len: 0.22, wide: 0.2, h: 0.08 },
      { a: 1.57, t: 0.12, len: 0.06, wide: 0.35, h: 0.16 },
    ],
    extra: (t, a, y) => {
      const wrist = ss(0.24, 0.1, t);
      const elbow = ss(0.86, 0.97, t) * (0.4 + 0.6 * Math.max(0, Math.cos(a)));
      const line = y * 0.54 + 0.65 * Math.cos(a) + 0.24 * Math.sin(2 * a + side);
      return 0.14 * folds(line, 4) * (wrist + elbow * 0.7);
    },
    paint: (t, a) => ({
      wet: mix(0.91, 0.55, ss(0.1, 0.5, t)),
      ...between(ss(0.66, 0.85, t) * ss(0.5, 1.2, a)),
    }),
  });
  f.cavity(0.75);
  // Only the outside of the elbow takes the surf. The long extensor below
  // it stays bare down to the creased wrist.
  for (const [a, y, w, len] of [
    [1.8, 20, 4.2, 10],
    [1.14, 18, 3.8, 9],
    [2.43, 17, 3.6, 8],
    [1.66, 14, 3.3, 9],
  ])
    shingle(f, surf, {
      x: a * h.x,
      y,
      w,
      len,
      lift: 1.05,
      thick: 0.9,
      keel: 0.6,
      dir: 0.13,
      seed: 200 + y + side * 9,
      sink: 0.8,
      point: 0.42,
    });
  if (side < 0) {
    for (const offset of [0, 1.4]) {
      const points: P[] = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        points.push(surf(-5 + 9 * t + offset, 6 - 7 * t - offset + 0.32 * Math.sin(t * 7), 0.02));
      }
      scar(f, points, 0.18 - offset * 0.04, [0, 0, 1]);
    }
  }
  f.fit(h);
  return f;
}

/** Thigh or shin. Under its plate the leg is slimmer; above and below, hide rolls over the rim. */
export function leg(
  h: Vector3,
  side: number,
  thigh: boolean,
  plate: { y: number; r: number; h: number },
) {
  const f = new Form();
  const top = plate.y + plate.h,
    bot = plate.y - plate.h;
  const core = plate.r - 2.3;
  const surf = limb(f, h, {
    side,
    seed: (thigh ? 21 : 31) + side,
    cols: 36,
    rows: 56,
    from: -h.y - 0.35,
    to: h.y + 0.35,
    profile: thigh
      ? [
          [0, 0.73],
          [0.06, 0.85],
          [0.18, 0.91],
          [0.62, 0.94],
          [0.82, 1.02],
          [1, 0.86],
        ]
      : [
          [0, 0.77],
          [0.12, 0.86],
          [0.64, 0.95],
          [0.86, 0.88],
          [0.94, 0.78],
          [1, 0.72],
        ],
    muscles: [
      { a: 0, t: thigh ? 0.02 : 0.98, len: 0.1, wide: 0.5, h: 0.12 },
      { a: 1.2, t: thigh ? 0.0 : 1.0, len: 0.08, wide: 0.4, h: 0.12 },
      { a: -1.2, t: thigh ? 0.0 : 1.0, len: 0.08, wide: 0.4, h: 0.12 },
      { a: 1.4, t: 0.95, len: 0.15, wide: 0.9, h: thigh ? 0.15 : 0 },
      { a: 3.14, t: 0.05, len: 0.12, wide: 0.3, h: thigh ? 0 : 0.14 },
    ],
    extra: (t, a, y) => {
      const knee = thigh ? ss(0.2, 0.05, t) : ss(0.82, 0.95, t);
      const back = 0.35 + 0.65 * ss(0.3, -0.7, Math.cos(a));
      const ankle = thigh ? ss(0.85, 1, t) : ss(0.18, 0.04, t);
      const line = y * 0.57 - 0.65 * Math.cos(a) + 0.24 * Math.sin(3 * a + side);
      const cord = bell(Math.abs(a) - 0.73, 0.19);
      return (
        0.165 * folds(line, 7) * (knee * back + ankle * 0.6) +
        knee * (0.12 * cord - 0.1 * bell(a, 0.6))
      );
    },
    limit: (y, r, a) => {
      const wob = 0.6 * Math.sin(a * 3 + side) + 0.3 * Math.sin(a * 7);
      const inside = ss(bot - 1.2, bot + 1.2, y + wob) * ss(top + 1.0, top - 1.2, y + wob);
      // The roll of hide that the shell grows out of.
      const roll = bell(y + wob - top - 0.5, 1.1) * 1.5 + bell(y + wob - bot + 0.6, 1.0) * 0.8;
      return mix(r + roll, Math.min(r, core), inside);
    },
    paint: (_t, _a, y) => {
      const near = Math.min(Math.abs(y - top), Math.abs(y - bot));
      return y > bot && y < top ? { ao: 0.4 } : near < 1 ? { ao: 0.6 } : {};
    },
  });
  f.cavity(0.7);
  const rand = random((thigh ? 300 : 310) + side);
  // The patella sits between the two tendons. A broad, abraded shield
  // overlaps the shorter leaves on each cheek of the joint.
  const edge = thigh ? -h.y : h.y;
  for (const sign of [-1, 1]) {
    const x = sign * h.x;
    shingle(f, surf, {
      x,
      y: edge + (thigh ? 4.3 : 0),
      w: 2.45,
      len: thigh ? 4.2 : 3.8,
      lift: 0.85,
      thick: 0.85,
      point: 0.45,
      dir: sign * 0.19,
      c: SLATE,
      seed: rand() * 51,
      sink: 0.7,
    });
  }
  // Continue the knee around the end of each bone. The lower lip
  // disappears into the hinge, so it can fold back on itself when kneeling.
  // Distance from the hinge, depth, half width, and light across the bevel.
  const profile = thigh
    ? [
        [4.8, 5, 3.2, 0.4],
        [3.4, 6.7, 4.35, 0.74],
        [2.35, 7.66, 4.8, 1],
        [1.0, 7.72, 4.6, 1.08],
        [0.26, 7.42, 4.25, 1.16],
        [-0.24, 6.84, 3.9, 0.82],
        [-0.42, 4.2, 3.1, 0.64],
        [-0.21, 3.55, 2.85, 0.48],
        [0.85, 3.38, 2.65, 0.32],
      ]
    : [
        [4.6, 4.2, 1.2, 0.3],
        [3.2, 6.35, 1.9, 0.67],
        [2.0, 6.75, 2.65, 0.92],
        [1.45, 6.45, 3.35, 0.68],
        [1.05, 6.14, 3.85, 0.38],
        [0.48, 6.48, 4.2, 0.85],
        [0.07, 6.27, 4.4, 1.1],
        [-0.34, 5.44, 4.6, 0.85],
        [-0.38, 3.54, 4.7, 0.56],
        [0.48, 2.5, 4.65, 0.32],
      ];
  f.grid(
    20,
    profile.length - 1,
    (u, v, _i, j) => {
      const [y, z, w, l] = profile[j];
      const k = 2 * u - 1;
      const lip = ss(0.65, 1, Math.abs(k));
      const roll = folds(k * 2 + v * 3, side);
      const ridge = 1 - Math.abs(k + 0.07 * side);
      const chip = bell(k - side * 0.46, 0.12) * bell(v - 0.57, 0.17);
      const x = w * k + side * 0.25 * v;
      const dy = y + lip * 1.35 + k * k * 0.48 + 0.3 * chip;
      const depth =
        z - k * k * 1.15 - lip * 1.7 + 0.35 * ridge + (thigh ? 0.085 : 0.23) * roll - 0.4 * chip;
      return [
        [x, edge + (thigh ? dy : -dy), depth],
        {
          c: thigh ? blend(SLATE, SLATE2, ridge) : blend(HIDE, BACK, lip),
          shell: thigh ? -1 : 0,
          ring: v * 3 + k * k * 0.36,
          l: l * (0.86 + ridge * 0.25),
          ao: (1 - lip * 0.64) * (0.86 + 0.16 * roll),
          wear: (thigh ? 0.32 : 0.21) * bell(v - 0.54, 0.18) * (1 - lip),
          wet: 0.71,
        },
      ];
    },
    { inside: [0, edge + (thigh ? 2 : -2), 3], hard: thigh ? [3, 4, 5, 7] : [] },
  );
  f.fit(h);
  return f;
}

/** A heavy foot with four splayed, clawed toes. */
export function foot(h: Vector3, side: number) {
  const f = new Form();
  const rand = random(90 + side);
  // Heel and instep.
  const sec = curve([
    [-1, 0.3, 0.3, -0.4],
    [-0.9, 0.7, 0.75, -0.15],
    [-0.6, 0.88, 0.98, 0],
    [-0.25, 0.95, 1.05, 0.05],
    [0.1, 1, 0.9, -0.1],
    [0.4, 1.02, 0.72, -0.28],
    [0.55, 0.9, 0.5, -0.45],
    [0.62, 0, 0, -0.6],
  ]);
  const row: number[] = [];
  f.grid(
    24,
    20,
    (u, v) => {
      const t = mix(-1.04, 0.62, v);
      const [, w, hh, cy] = t < -1 ? [0, 0, 0, -0.4] : sec(t, row);
      const a = u * tau;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const e = 0.7;
      const X = Math.sign(sa) * Math.abs(sa) ** e,
        Y = Math.sign(ca) * Math.abs(ca) ** e;
      const ankle = ss(0.3, -0.2, t) * ss(-0.2, 0.6, ca);
      const fold = 0.35 * folds(t * 9 + Math.sin(a * 3) * 0.5, 2) * ankle;
      const tendon = 0.3 * Math.cos(X * 4 * Math.PI) * ss(0, 0.3, t) * ss(0.3, 0.9, ca);
      const y = (cy + Y * hh) * h.y + fold + tendon;
      return [
        [X * w * h.x * (1 + fold * 0.05), Math.max(-h.y, y), t * h.z],
        {
          c: blend(HIDE, BACK, ss(0, 1, ca) * 0.5),
          ao: clamp(0.8 + fold + tendon + (ca < -0.5 ? -0.4 : 0), 0.3, 1.1),
          wet: 0.8,
          wear: 0.15 * ss(0.5, 1, ca),
        },
      ];
    },
    { wrap: true, inside: (p) => [0, -1, p[2]] },
  );
  for (let i = 0; i < 4; i++) {
    const k = (i - 1.5) / 1.5;
    const x0 = k * h.x * 0.62,
      x1 = k * h.x * 0.86;
    const len = h.z * (0.86 - Math.abs(k) * 0.1) + rand() * 0.6;
    const r = 2.25 - Math.abs(k) * 0.2;
    f.tube(
      [
        [x0, -0.6, 1, r * 1.05, 2.9],
        [mix(x0, x1, 0.5), -0.9, len * 0.6, r, 2.9],
        [x1, -1.2, len * 0.85, r * 1.02, 2.6],
        [x1 * 1.02, -1.5, len, r * 0.8, 2.1],
        [x1 * 1.02, -1.6, len + 0.8, r * 0.5, 1.4],
      ],
      10,
      10,
      (t, a) => ({
        c: HIDE,
        ao: clamp(
          0.75 + 0.5 * folds(t * 6, i) * ss(0.3, 0.5, t) - (Math.cos(a) < 0 ? 0.3 : 0),
          0.3,
          1.1,
        ),
        wet: 0.8,
        wear: 0.2 * ss(0.5, 1, Math.cos(a)),
      }),
      { shape: (t) => 1 + 0.08 * folds(t * 6, i) * ss(0.3, 0.5, t) },
    );
    claw(
      f,
      [
        [x1, -1.2, len - 2, 1.3, 1.5],
        [x1 * 1.03, -0.9, len + 0.6, 1.45, 1.75],
        [x1 * 1.06, -1.6, len + 2.4, 1.05, 1.3],
        [x1 * 1.08, -2.9, len + 3.6, 0.5, 0.65],
        [x1 * 1.09, -3.9, len + 4.1, 0.05, 0.05],
      ],
      [0, 1, 0],
      i,
    );
  }
  f.cavity(0.5);
  f.fit(h);
  return f;
}

/**
 * The hand. Its back is one level floor at the top of the box, from the heel to the knuckles,
 * because hunters run up it. Three fingers part below that floor and end in claws.
 */
export function hand(h: Vector3, side: number) {
  const f = new Form();
  const R = h.x / 3;
  const top = h.y;
  const rand = random(side > 0 ? 731 : 51);

  // Relief that is only painted on the level back: tendons, knuckles and the clefts.
  const painted = (x: number, z: number) => {
    const k = clamp(Math.round(x / (2 * R)), -1, 1);
    const spread = mix(0.45, 1, ss(-12, 8, z));
    const cx = k * 2 * R * spread;
    const tendon = bell(x - cx, 1.1) * ss(-14, -6, z);
    const cleft = bell(Math.abs(x) - R * mix(0.6, 1, ss(-6, 8, z)), 0.7) * ss(-8, 6, z);
    const knuckle = bell(z - 7.5, 2.2) * bell(x - k * 2 * R, 2.6);
    const wrinkle = folds(z * 0.9 + Math.abs(x - cx) * 0.25, k) * bell(z - 9, 2.5);
    const heel = folds(z * 0.7 + Math.abs(x) * 0.12, 3) * ss(-8, -13, z);
    return { tendon, cleft, knuckle, wrinkle, heel };
  };

  for (const k of [-1, 0, 1]) {
    const cx = k * 2 * R;
    const outer = k * side; // 1 for the outer finger
    const lead = k === 0 ? 0.5 : outer > 0 ? -0.2 : 0;
    const end = h.z - 2.2 + lead; // where the flesh ends
    const cols = 36,
      rows = 30;
    const section = (z: number, i: number): [P, number, number] => {
      const s = i / cols;
      const split = ss(-5, 7, z);
      const tipT = clamp((z - 9.2) / (end - 9.2));
      const round = ss(9.2, 11, z);
      const shrink = Math.sqrt(Math.max(0, 1 - tipT ** 2.4));
      const heel = ss(-9, -h.z, z);
      // Angle around, starting at the top centre going toward +x.
      const a = s * tau;
      const sa = Math.sin(a),
        ca = Math.cos(a);
      const isOuter = k !== 0 && Math.sign(sa) === k;
      // Boxy section.
      const by = clamp(ca * 1.9, -1, 1);
      // On top the samples crowd toward the edges, so the floor stays level nearly to the rim.
      const bx =
        by > 0.999
          ? Math.sign(sa) * Math.min(1, (Math.abs(sa) * 1.9) ** 0.6)
          : clamp(sa * 1.9, -1, 1);
      let px = mix(bx, sa, round),
        py = mix(by, ca, round);
      // Below the top the fingers part.
      const under = ss(0.95, 0.55, by);
      const gap = split * under;
      const widthK = 1 - 0.3 * gap * (isOuter ? 0.2 : 1);
      px = mix(px, sa * 0.98, gap * 0.8);
      py = mix(py, ca, gap * 0.8 * (ca < 0.5 ? 1 : 0));
      let x = px * R * widthK;
      let y = py * h.y;
      if (by > 0.999 && round === 0) y = top;
      // Roll off the outer edge of the hand.
      if (isOuter) {
        const edge = ss(0.8, 1, Math.abs(px));
        y -= edge * edge * 1.2 * (py > 0 ? 1 : 0);
        x -= Math.sign(px) * edge * (0.5 * ss(0.2, -1, py) + 1.3 * ss(1, 0.5, by));
      }
      // Knuckle bulges on the sides.
      const bulge = (bell(z - 8, 2) + bell(z - 12, 1.6) * 0.8) * 0.5 * under;
      const wr = folds(z * 1.1 + py, k * 3) * 0.22 * under * ss(0, 6, z);
      x *= 1 + (bulge + wr) / R;
      // Heel tucks under.
      const low = ss(0.6, -0.6, py);
      x *= 1 - heel * 0.25 * low;
      let X = cx * (1 - heel * 0.3 * low) + x;
      y += heel * low * 2.2;
      // Fingertip.
      const yc = -0.6;
      X = cx + (X - cx) * shrink + k * 0.3 * tipT;
      y = yc + (y - yc) * shrink - tipT * 0.8;
      if (z > 9.2) y = Math.min(y, top);
      return [[X, Math.min(top, y), z], a, gap];
    };
    f.grid(
      cols,
      rows,
      (_u, v, i) => {
        const z = v <= 0.6 ? mix(-h.z, 9.2, v / 0.6) : mix(9.2, end, ((v - 0.6) / 0.4) ** 0.8);
        const [p, a, gap] = section(z, i);
        const onTop = Math.cos(a) > 0.5 && z < 10;
        const q = painted(p[0], p[2]);
        let ao = 0.85;
        let l = 1;
        let wear = 0.1;
        if (onTop) {
          ao =
            0.8 +
            q.tendon * 0.25 -
            q.cleft * 0.65 +
            q.wrinkle * 0.5 +
            q.heel * 0.5 +
            q.knuckle * 0.2;
          l = 0.95 + q.tendon * 0.2 + q.knuckle * 0.25;
          wear = 0.15 + q.knuckle * 0.45 + q.tendon * 0.15;
        } else {
          const inner = !(k !== 0 && Math.sign(Math.sin(a)) === k);
          ao = 0.95 - (inner ? gap * 0.8 : 0) + folds(z * 1.1, k * 3) * 0.5 * ss(0, 6, z);
          if (Math.cos(a) < -0.4) ao -= 0.3;
        }
        return [
          p,
          {
            c: Math.cos(a) < -0.5 ? blend(HIDE, BELLY, 0.4) : HIDE,
            l,
            ao: clamp(ao, 0.2, 1.2),
            wear,
            wet: onTop ? 0.4 : 0.85,
            uv: onTop ? [p[0], p[2]] : [p[0] + p[1] * 0.7, p[2]],
          },
        ];
      },
      { wrap: true, inside: (p) => [cx, 0, p[2]] },
    );
    // Close the heel.
    f.grid(
      cols,
      1,
      (_u, v, i) => [v ? [cx * 0.8, 1.5, -h.z] : section(-h.z, i)[0], { c: HIDE, ao: 0.6 }],
      { inside: [cx, 1, 0] },
    );
    // The claw leaves the finger under a cuff of hide and hooks down into the sea.
    const X = cx + k * 0.3;
    const L = 1 + (rand() - 0.5) * 0.12 + (k === 0 ? 0.1 : 0);
    const sp = k * 1.1;
    claw(
      f,
      [
        [X, 0.4, end - 5, 2.4, 2.4],
        [X, 1.0, end - 2.2, 2.9, 3.0],
        [X + sp * 0.3, 0.9, end + 0.6 * L, 2.6, 2.9],
        [X + sp * 0.6, -0.4, end + 2.8 * L, 1.8, 2.2],
        [X + sp * 0.85, -2.4, end + 4.3 * L, 0.95, 1.2],
        [X + sp, -4.6, end + 5.0 * L, 0.06, 0.06],
      ],
      [0, 1, 0],
      k + 2,
      14,
    );
  }
  // Slabs along both flanks of the hand, all below the floor that hunters run on.
  for (const s of [-1, 1]) {
    const flank: Surf = (x, y, lift) => {
      const z = Math.max(y, -h.z + 0.3);
      const tuck = ss(-9, -h.z, z) * ss(3, -3, x) * 3 + ss(-1, -5, x) * 0.8;
      return [s * (h.x - 1.4 - tuck + lift), Math.min(top - 0.1, x), z];
    };
    for (let i = 0; i < 5; i++)
      shingle(f, flank, {
        x: (i % 2) * 0.6 - 0.2,
        y: 11 - i * 5.2,
        w: 4.7,
        len: 8,
        lift: 1.7,
        thick: 1.3,
        keel: 0.7,
        point: 0.55,
        dir: i % 2 ? 0.1 : -0.08,
        seed: i * 3.7 + s * 11 + side,
      });
  }
  return f;
}
