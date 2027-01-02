import { Color, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { bump, type Corner, clamp, ease, Kind, mix, type Rig, table } from "./hushbill-rig";
import { GAP, type Ground, kelp, SLATE, slab } from "./hushbill-slate";

export const HIDE = new Color("#50535a"),
  BELLY = new Color("#6e6a64"),
  DARK = new Color("#2b2f36"),
  RAW = new Color("#6e4c45"),
  SHELL = new Color("#3d4a36"),
  HORN = new Color("#9a8a70");

// z, top of the back, half width of the back, height of the shoulder, half width, waist, belly
const trunk = table([
  [-64, 13, 1.5, 12.5, 2.5, 12, 11],
  [-60, 15.5, 4, 14, 7, 12.5, 8.5],
  [-55, 17.8, 6, 15.5, 12, 11, 2.5],
  [-50, 20.5, 7, 16.5, 15, 9, -3.5],
  [-45, 23.3, 7.5, 17.5, 16.3, 7, -7.5],
  [-40, 25.4, 8, 18.5, 16.8, 6, -9.5],
  [-32, 26, 8, 19, 17, 5, -10.5],
  [-24, 26.2, 8, 19, 17.5, 3, -12.5],
  [-16, 26.5, 8, 19, 19, 1, -16.5],
  [-6, 27, 8, 19.5, 20, 0, -19.3],
  [6, 27.6, 8, 20.5, 20.2, 0, -20.8],
  [16, 28.2, 8, 22, 20.3, 0, -21.3],
  [25, 28.4, 8, 22.5, 20.2, 0, -21.3],
  [31, 27.8, 7.5, 22, 19.7, 0, -20],
  [35, 26, 7, 20.5, 18.8, 0, -18.8],
  [37.6, 22.5, 6, 18, 17, -1, -16.5],
  [39.2, 16.5, 4.5, 13, 13, -2, -12.5],
  [40, 8, 2, 7, 6, -4, -9.5],
]);
const row: number[] = [];

/** Where the gill covers sit, in the frame of the body. */
export interface Seat {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

export function seats(g: Hushbill): Seat[] {
  return g.plates.map((p) => ({
    x: p.local.x,
    y: p.local.y,
    z: p.local.z + 10,
    w: p === g.reed ? p.box.half.x : p.box.half.z,
    h: p.box.half.y,
  }));
}

const X = new Array(10).fill(0),
  Y = new Array(10).fill(0);
/** A point on the trunk. `s` runs from the spine (0) round to the keel (1). */
export function hide(z: number, s: number, side: number, out: Vector3) {
  const [, top, back, sh, w, waist, belly] = trunk(z, row);
  const d = waist - belly;
  X[0] = 0;
  X[1] = back * 0.6;
  X[2] = back;
  X[3] = mix(back, w, 0.55);
  X[4] = w * 0.94;
  X[5] = w;
  X[6] = w * 0.99;
  X[7] = w * 0.88;
  X[8] = w * 0.52;
  X[9] = 0;
  Y[0] = top;
  Y[1] = top - 0.3;
  Y[2] = top - 1.4;
  Y[3] = mix(top, sh, 0.7);
  Y[4] = mix(sh, waist, 0.35);
  Y[5] = waist + Math.min(3, (sh - waist) * 0.3);
  Y[6] = waist - d * 0.45;
  Y[7] = waist - d * 0.82;
  Y[8] = waist - d * 0.95;
  Y[9] = belly - Math.min(1, d * 0.1);
  const n = 9,
    f = clamp(s) * n,
    i = Math.min(n - 1, Math.floor(f)),
    t = f - i;
  const k = (L: number[]) => {
    const a = L[Math.max(0, i - 1)],
      b = L[i],
      c = L[i + 1],
      e = L[Math.min(n, i + 2)];
    return (
      0.5 *
      (2 * b +
        (c - a) * t +
        (2 * a - 5 * b + 4 * c - e) * t * t +
        (3 * b - a - 3 * c + e) * t * t * t)
    );
  };
  return out.set(side * Math.max(0, k(X)), k(Y), z);
}

const N = new Vector3(),
  P = new Vector3(),
  Q = new Vector3();
export function outward(z: number, s: number, side: number, out: Vector3) {
  hide(z, s - 0.01, side, P);
  hide(z, s + 0.01, side, Q);
  const dx = Q.x - P.x,
    dy = Q.y - P.y;
  hide(z - 0.5, s, side, P);
  hide(z + 0.5, s, side, Q);
  Q.sub(P);
  out.set(dx, dy, 0).cross(Q).normalize();
  if (side > 0) out.negate();
  return out;
}

/** How far out the flank is at a height and length. */
export function flank(z: number, y: number) {
  let lo = 0.3,
    hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (hide(z, mid, 1, P).y > y) lo = mid;
    else hi = mid;
  }
  return hide(z, lo, 1, P).x;
}

function hollow(list: Seat[], p: Vector3) {
  let d = 0;
  for (let i = 0; i < 4; i++) {
    const c = list[i];
    if (Math.sign(c.x) !== Math.sign(p.x)) continue;
    const r = Math.hypot((p.z - c.z) / c.w, (p.y - c.y) / c.h);
    d = Math.max(d, 1 - ease(0.7, 1.05, r));
  }
  const c = list[4];
  if (p.z > 30) d = Math.max(d, 1 - ease(0.7, 1.1, Math.hypot(p.x / c.w, (p.y - c.y) / c.h)));
  return d;
}

/** Ribs curve back and down from the spine. */
function rib(z: number, s: number) {
  const phase = (z + 18 * (s - 0.3) + 14 * (s - 0.5) ** 2 + 1.2 * Math.sin(z * 0.21)) / 7;
  const f = phase - Math.floor(phase);
  return Math.exp(-(((f - 0.45) / 0.22) ** 2)) * (0.75 + 0.25 * Math.sin(Math.floor(phase) * 2.4));
}

export function body(rig: Rig, g: Hushbill, bone: number) {
  const list = seats(g);
  const rand = random(4127);
  rig.on(bone, Kind.hide);
  const z0 = -64,
    z1 = 40;
  rig.grid(
    52,
    84,
    (o, u, v) => {
      const side = u < 0.5 ? 1 : -1,
        s = u < 0.5 ? u * 2 : 2 - u * 2;
      const z = mix(z0, z1, v);
      hide(z, s, side, o.p);
      outward(z, clamp(s, 0.01, 0.99), side, N);
      const chest = ease(-22, -10, z) * (1 - ease(30, 37, z));
      const flank = ease(0.3, 0.45, s) * (1 - ease(0.88, 0.98, s));
      const r = rib(z, s);
      const cage = chest * flank;
      const pit = hollow(list, o.p);
      const hip = bump(z, -22, 10) * bump(s, 0.6, 0.14);
      const tuck = bump(z, -30, 8) * bump(s, 0.85, 0.15);
      const hunch = bump(z, 24, 11) * bump(s, 0.36, 0.09);
      const blade = bump(z, 8, 14) * bump(s, 0.4 + (8 - z) * 0.002, 0.03);
      const out =
        (r - 0.5) * 2.8 * cage * (1 - hunch) +
        hip * 3 -
        tuck * 1.5 +
        hunch * 3 +
        blade * 1.2 -
        pit * 4.5;
      o.p.addScaledVector(N, out);
      const fill = chest * ease(0.25, 0.45, s) * (1 - pit * 0.85);
      const low = ease(0.5, 1, s) * chest;
      o.swell.copy(N).multiplyScalar(fill * (1.4 + 1.6 * (1 - r)) + low * 2.5);
      o.swell.y -= low * 1.5;
      o.c
        .copy(HIDE)
        .lerp(BELLY, ease(0.6, 0.95, s))
        .lerp(GAP, 1 - ease(0.2, 0.45, s));
      o.c.lerp(GAP, 0.7 * (1 - ease(-24, -12, z)) * (1 - ease(0.7, 0.85, s)));
      o.c.lerp(RAW, pit * 0.7);
      o.shade = 1 - 0.55 * cage * (1 - r) - 0.4 * pit;
      o.u = s * 60 * side;
      o.v = z;
    },
    { wrap: true, inside: (p, out) => out.set(0, trunk(p.z, row)[5], clamp(p.z, -58, 34)) },
  );

  // Thick layers of slate-like hide, each overlapping the one behind it.
  const ground =
    (side: number): Ground =>
    (z, s, out, n) => {
      const sd = s < 0 ? -side : side,
        a = clamp(Math.abs(s), 0.005, 0.995);
      hide(z, a, sd, out);
      outward(z, clamp(a, 0.01, 0.99), sd, n);
      const hunch = bump(z, 24, 11) * bump(a, 0.36, 0.09);
      const hip = bump(z, -22, 10) * bump(a, 0.6, 0.14);
      out.addScaledVector(n, hunch * 3 + hip * 3);
    };
  const breathe = (o: Corner, z: number, s: number) => {
    const a = Math.abs(s);
    const chest = ease(-22, -10, z) * (1 - ease(30, 37, z));
    const fill = chest * ease(0.25, 0.45, a);
    const low = ease(0.5, 1, a) * chest;
    N.set(o.p.x, o.p.y, 0).normalize();
    o.swell.copy(N).multiplyScalar(fill * 2.2 + low * 2.5);
    o.swell.y -= low * 1.5;
  };
  const clear = (z: number, s: number, side: number) => {
    hide(z, s, side, Q);
    for (let i = 0; i < 4; i++) {
      const c = list[i];
      if (Math.hypot((Q.z - c.z) / (c.w + 5), (Q.y - c.y) / (c.h + 4)) < 1) return false;
    }
    return true;
  };

  // The ridge of the back: low shell that feet can stand on.
  const G0 = ground(1);
  for (let i = 8; i >= 0; i--) {
    const z = 36 - i * 10.5;
    slab(
      rig,
      G0,
      {
        from: z,
        to: z - 19,
        at: 0,
        wide: 0.17,
        thick: 1.4,
        point: 0.45,
        len: 19,
        span: 16,
        kind: Kind.shell,
        tone: SHELL,
        fine: true,
        lean: 0,
      },
      rand,
    );
  }
  for (const side of [1, -1]) {
    const G = ground(side);
    // Rows from the tail forward, so that each lies over the next.
    for (let i = 7; i >= 0; i--) {
      const z = 32 - i * 11;
      const off = (i % 2) * 0.06;
      const rows: [number, number, number][] = [
        [0.25, 0.12, 1.6],
        [0.42, 0.11, 2.6],
        [0.58, 0.11, 2.4],
        [0.74, 0.1, 2],
      ];
      for (const [s0, w, th] of rows) {
        const s = s0 + off;
        const len = 21 + rand() * 4;
        const z0 = z + (rand() - 0.5) * 2;
        if (z0 - len < -64) continue;
        if (!clear(z0 - len * 0.5, s, side) || !clear(z0 - len, s, side) || !clear(z0, s, side))
          continue;
        // Over the ribs the hide stays bare, so the breath shows.
        if (s > 0.4 && z0 > -12) continue;
        if (s > 0.3 && z0 > 8) continue;
        slab(
          rig,
          G,
          {
            from: z0,
            to: z0 - len,
            at: s,
            wide: w,
            thick: th * (0.85 + rand() * 0.3),
            point: 0.35 + rand() * 0.3,
            len,
            span: 16,
            dress: breathe,
            fine: true,
          },
          rand,
        );
      }
    }
    // Hunched shoulders over the root of the neck, armoured where prey strikes back.
    for (let i = 3; i >= 0; i--) {
      const z = 37 - i * 8;
      slab(
        rig,
        G,
        {
          from: z,
          to: z - 22,
          at: 0.36 + (i % 2) * 0.04,
          wide: 0.13 - i * 0.012,
          thick: 4.2 - i * 0.5,
          point: 0.6,
          reach: 3,
          len: 22,
          span: 18,
          kind: i % 2 ? Kind.slate : Kind.shell,
          tone: i % 2 ? SLATE : SHELL,
          fine: true,
          lean: 0.2,
        },
        rand,
      );
    }
    // Plates hang over the root of each gill cover, so the shell grows out from under them.
    for (const c of list.slice(0, 4)) {
      if (Math.sign(c.x) !== side) continue;
      let s = 0.3;
      while (s < 0.9 && hide(c.z, s, side, Q).y > c.y + c.h + 1) s += 0.005;
      for (let i = 0; i < 2; i++) {
        const z = c.z + 4 + i * 11;
        slab(
          rig,
          G,
          {
            from: z,
            to: z - 20,
            at: s - 0.01 - i * 0.02,
            wide: 0.07,
            thick: 2.6 + i * 0.5,
            point: 0.6,
            lean: 0.5,
            len: 20,
            span: 10,
            fine: true,
            dress: breathe,
          },
          rand,
        );
      }
    }
    // Great plates over the hips.
    for (let i = 2; i >= 0; i--)
      slab(
        rig,
        G,
        {
          from: -13 - i * 9,
          to: -36 - i * 8,
          at: 0.6 + i * 0.05,
          wide: 0.13,
          thick: 3.2,
          point: 0.55,
          reach: 2,
          len: 22,
          span: 18,
          fine: true,
        },
        rand,
      );
  }

  // The tail: a short fan of heavy plates that balances the head.
  const tail: Ground = (t, x, out, n) => {
    const spread = mix(9, 17, t);
    out.set(x * spread, 21 - t * 9 - Math.abs(x) * 3 * t + 2 * Math.sin(Math.PI * t), -36 - t * 30);
    n.set(x * 0.4, 1, -0.3).normalize();
  };
  for (let layer = 0; layer < 3; layer++) {
    const count = 5 - layer;
    for (let i = 0; i < count; i++) {
      const f = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      slab(
        rig,
        tail,
        {
          from: 0.35 - layer * 0.17,
          to: 1.05 - layer * 0.22 - Math.abs(f) * 0.15 + rand() * 0.1,
          at: f * 0.8,
          wide: 0.3,
          thick: 2.5 + layer * 1.5,
          point: 0.8,
          len: 22,
          span: 10,
          fine: true,
          lean: f * 0.3,
        },
        rand,
      );
    }
  }

  // Kelp hangs from the shoulders, the flanks and under the tail.
  const hang = (z: number, s: number, side: number, len: number, wide: number) => {
    const a = hide(z, s, side, new Vector3());
    const n = outward(z, s, side, new Vector3());
    const b = a.clone().addScaledVector(n, 3.5);
    const drift = (rand() - 0.5) * 8;
    const c = b.clone().add(new Vector3(side * 2, -len * 0.5, drift - 3));
    c.x = side * Math.max(Math.abs(c.x), flank(c.z, c.y) + 3);
    const d = c.clone().add(new Vector3(side * (rand() * 2 - 1), -len * 0.5, drift * 0.5 - 3));
    a.addScaledVector(n, -1);
    kelp(
      rig,
      [a.toArray(), b.toArray(), c.toArray(), d.toArray()],
      wide,
      rand,
      new Vector3(side, 0.2, 0.3),
    );
  };
  for (const side of [1, -1]) {
    for (let i = 0; i < 7; i++)
      hang(37 - rand() * 5, 0.28 + rand() * 0.12, side, 8 + rand() * 6, 1.2 + rand());
    for (let i = 0; i < 6; i++)
      hang(-30 - rand() * 14, 0.45 + rand() * 0.2, side, 14 + rand() * 14, 1.3 + rand() * 1.2);
  }
  for (let i = 0; i < 8; i++) {
    const x = (rand() - 0.5) * 22,
      len = 12 + rand() * 14;
    kelp(
      rig,
      [
        [x * 0.7, 12, -44],
        [x, 8, -54],
        [x * 1.1, 8 - len * 0.6, -60],
        [x * 1.15, 6 - len, -62 - rand() * 4],
      ],
      1.2 + rand(),
      rand,
    );
  }
}
