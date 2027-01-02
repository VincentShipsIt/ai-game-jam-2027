import { Color, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { bump, type Corner, clamp, ease, Kind, mix, type Rig, table } from "./hushbill-rig";
import {
  GAP,
  type Ground,
  kelp,
  SLATE,
  SLATE_DARK,
  type Slab,
  STAIN,
  slab,
} from "./hushbill-slate";

export const HIDE = new Color("#50535a"),
  BELLY = new Color("#2e2c2c"),
  DARK = new Color("#2b2f36"),
  RAW = new Color("#6e4c45"),
  SHELL = new Color("#3d4a36"),
  HORN = new Color("#9a8a70");

// z, top of the back, half width of the back, height of the shoulder, half width, waist, belly
const trunk = table([
  [-68, 10, 0.8, 9.6, 1.4, 9, 8.4],
  [-63, 12, 2, 11.2, 3.4, 9.8, 8],
  [-57, 14.6, 3.2, 13, 6.2, 10, 6],
  [-51, 18, 4.6, 15, 9.4, 9.6, 3],
  [-45, 21.4, 5.8, 16.4, 12.4, 8.4, -1],
  [-40, 23.8, 7, 17.6, 14.4, 7.2, -4.5],
  [-32, 25.2, 8, 18.4, 16, 5.5, -8],
  [-24, 25.6, 8, 18.8, 17.4, 3.5, -12],
  [-16, 26, 8, 19, 19, 1, -16.5],
  [-6, 26.5, 8, 19.5, 20, 0, -19.3],
  [6, 27, 8, 20.5, 20.2, 0, -20.8],
  [16, 27.4, 8, 22, 20.3, 0, -21.3],
  [25, 27.6, 8, 23, 20.2, 0, -21.3],
  [31, 27.2, 7.5, 22.5, 19.7, 0, -20],
  [35, 25.5, 7, 21, 18.8, 0, -18.8],
  [37.6, 22.5, 6, 18.5, 17, -1, -16.5],
  [39.2, 18, 5, 14.5, 13, -2, -12.5],
  [40.4, 14, 3.5, 11, 9, 0, -9.5],
  [41, 9, 2, 8, 5, 2, -6],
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

/** How strongly the metal of the covers has stained the hide around and below them. */
function stained(list: Seat[], p: Vector3) {
  let d = 0;
  for (let i = 0; i < 4; i++) {
    const c = list[i];
    if (Math.sign(c.x) !== Math.sign(p.x)) continue;
    // It runs down and back with the water.
    const dz = (p.z - c.z + 5) / (c.w + 10),
      dy = (p.y - c.y + 1) / (c.h + 11);
    d = Math.max(d, 1 - ease(0.55, 1.2, Math.hypot(dz, dy)));
  }
  return d;
}

const hunchAt = (z: number, s: number) => bump(z, 24, 12) * bump(s, 0.32, 0.12);
/** How high the ridge stands along the back: it climbs slowly from the hips to the shoulders. */
const ridgeAt = (z: number) => ease(-24, 24, z) ** 1.3 * (1 - 0.6 * ease(30, 44, z));
/** The ridge over the shoulders, highest along the spine. */
const crestAt = (z: number, s: number) => ridgeAt(z) * (1 - ease(0, 0.4, s)) ** 1.2;
const hipAt = (z: number, s: number) => bump(z, -22, 10) * bump(s, 0.6, 0.14);

/** The share of the way round the trunk that lies `metres` from the spine. */
function girthAt(z: number) {
  const run = [0];
  const a = new Vector3(),
    b = new Vector3();
  hide(z, 0, 1, a);
  for (let i = 1; i <= 40; i++) {
    hide(z, i / 40, 1, b);
    run.push(run[i - 1] + a.distanceTo(b));
    a.copy(b);
  }
  return {
    total: run[40],
    s(m: number) {
      const k = Math.abs(m);
      let i = 0;
      while (i < 39 && run[i + 1] < k) i++;
      const f = clamp((k - run[i]) / Math.max(1e-3, run[i + 1] - run[i]));
      return (Math.sign(m) * (i + f)) / 40;
    },
    m(s: number) {
      const f = clamp(s) * 40,
        i = Math.min(39, Math.floor(f));
      return mix(run[i], run[i + 1], f - i);
    },
  };
}

export function body(rig: Rig, g: Hushbill, bone: number) {
  const list = seats(g);
  const rand = random(4127);
  rig.on(bone, Kind.hide);
  const z0 = -68,
    z1 = 41;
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
      const hip = hipAt(z, s);
      const tuck = bump(z, -30, 8) * bump(s, 0.85, 0.15);
      const hunch = hunchAt(z, s);
      const blade = bump(z, 8, 14) * bump(s, 0.4 + (8 - z) * 0.002, 0.03);
      const out =
        (r - 0.5) * 3.4 * cage * (1 - hunch) +
        hip * 3 -
        tuck * 1.5 +
        hunch * 4 +
        crestAt(z, s) * 4 +
        blade * 1.2 -
        pit * 4.5;
      o.p.addScaledVector(N, out);
      const fill = chest * ease(0.25, 0.45, s) * (1 - pit * 0.85);
      const low = ease(0.5, 1, s) * chest;
      o.swell.copy(N).multiplyScalar(fill * (1.4 + 1.6 * (1 - r)) + low * 2.5);
      o.swell.y -= low * 1.5;
      o.c
        .copy(HIDE)
        .lerp(BELLY, ease(0.5, 0.85, s))
        .lerp(GAP, 1 - ease(0.3, 0.5, s));
      o.c.lerp(GAP, 0.8 * (1 - ease(-24, -12, z)));
      o.c.lerp(STAIN, 0.45 * stained(list, o.p));
      o.c.lerp(RAW, pit * 0.7);
      o.shade = 1 - 0.65 * cage * (1 - r) - 0.4 * pit;
      o.extra[0] = pit > 0.05 ? 1 : 0;
      o.u = s * 60 * side;
      o.v = z;
    },
    { wrap: true, inside: (p, out) => out.set(0, trunk(p.z, row)[5], clamp(p.z, -60, 34)) },
  );

  // Plates are laid out in metres: along the body and round it from the spine.
  const girths = Array.from({ length: z1 - z0 + 1 }, (_, i) => girthAt(z0 + i));
  const girth = (z: number) => girths[Math.round(clamp(z, z0, z1)) - z0];
  // Measured as a share of the girth at the chest, so that rows converge toward the tail.
  const REF = 70;
  const share = (z: number, m: number) => girth(z).s((m / REF) * girth(z).total);
  const ground =
    (side: number): Ground =>
    (z, m, out, n) => {
      const zz = clamp(z, z0, 40);
      const s = share(zz, m);
      const sd = s < 0 ? -side : side,
        a = clamp(Math.abs(s), 0.005, 0.995);
      hide(zz, a, sd, out);
      outward(zz, clamp(a, 0.01, 0.99), sd, n);
      out.addScaledVector(n, hunchAt(zz, a) * 4 + crestAt(zz, a) * 4 + hipAt(zz, a) * 3);
      out.z += z - zz;
      // Past the chest the rows run on into the root of the neck.
      if (z > 40) {
        const k = Math.max(0.5, 1 - (z - 40) * 0.05);
        out.x *= k;
        out.y = 12 + (out.y - 12) * k;
      }
    };
  const breathe = (o: Corner, z: number, m: number) => {
    const a = Math.abs(share(z, m));
    const chest = ease(-22, -10, z) * (1 - ease(30, 37, z));
    const fill = chest * ease(0.25, 0.45, a);
    const low = ease(0.5, 1, a) * chest;
    N.set(o.p.x, o.p.y, 0).normalize();
    o.swell.copy(N).multiplyScalar(fill * 2.2 + low * 2.5);
    o.swell.y -= low * 1.5;
  };
  const at = new Vector3();
  const spot = (z: number, m: number, side: number) =>
    hide(clamp(z, z0, z1), clamp(Math.abs(share(z, m))), side, at);
  const covered = (z: number, m: number, side: number, pad: number) => {
    const q = spot(z, m, side);
    for (let i = 0; i < 4; i++) {
      const c = list[i];
      if (Math.sign(c.x) !== side) continue;
      if (Math.hypot((q.z - c.z) / (c.w + pad), (q.y - c.y) / (c.h + pad)) < 1) return true;
    }
    return false;
  };
  const tone = new Color();
  type Plate = Slab & { len: number; span: number };
  const plate = (side: number, s: Plate) => {
    const q = spot(mix(s.from, s.to, 0.7), s.at, side);
    const low = ease(16, -12, q.y);
    tone.copy(s.tone ?? SLATE);
    if (s.kind !== Kind.shell) tone.lerp(SLATE_DARK, low * 0.9);
    slab(
      rig,
      ground(side),
      {
        blade: true,
        fine: true,
        dress: breathe,
        over: 1,
        stain: s.kind === Kind.shell ? 0 : stained(list, q),
        salt: (1 - ease(6, 32, s.at)) * 0.9,
        ...s,
        tone,
      },
      rand,
    );
  };

  // The ridge of the back: low shell that feet can stand on, rising into a crest over the
  // shoulders.
  for (let i = 13; i >= 0; i--) {
    const z = 46 - i * 8;
    const crest = ridgeAt(z - 14);
    const tail = 1 - ease(-60, -36, z);
    const len = 24 - tail * 6;
    plate(1, {
      from: z,
      to: z - len,
      at: 0,
      wide: mix(6.5, 5, tail) - crest * 1.5,
      thick: 1.2 + crest * 5.5,
      lift: 0.6,
      over: 0,
      point: 0.55 + crest * 0.35,
      reach: crest * 3,
      len,
      span: 12,
      kind: i % 3 === 2 ? Kind.slate : Kind.shell,
      tone: i % 3 === 2 ? SLATE : SHELL,
      lean: 0,
      wear: 0.7,
      broken: i === 4,
    });
  }

  // Where round the body a plate of this row runs, at a given length. Rows leave the root of
  // the neck close together, spread over the shoulders and sweep down toward the tail.
  const flow = (m: number, z: number) =>
    m * mix(0.8, 1, ease(44, 10, z)) + (30 - z) * 0.16 * ease(0, 30, m);

  for (const side of [1, -1]) {
    // Each row: where it lies round the body, how long and wide its plates are, how thick.
    const rows: [number, number, number, number][] = [
      [9, 34, 6.6, 1.8],
      [18, 36, 7, 3],
      [27, 32, 6.6, 3.2],
      [35, 25, 5.6, 2.8],
      [42, 19, 4.8, 2.3],
      [48.5, 15, 4.2, 1.9],
      [54.5, 12, 3.9, 1.5],
      [60.5, 10, 3.8, 1.2],
      [66, 9, 3.8, 1],
    ];
    rows.forEach(([m0, len0, wide0, thick0], r) => {
      const laid: Plate[] = [];
      let z = (r < 4 ? 44 : 39) - ((r * 0.37) % 1) * len0 * 0.4;
      while (z > -56) {
        const joint = bump(z - len0 * 0.6, -22, 8) * ease(32, 42, m0);
        const back = 1 - ease(-56, -28, z);
        const shoulder = ridgeAt(z - 12) * (1 - ease(26, 36, m0));
        let len = len0 * (0.88 + rand() * 0.24) * (1 - 0.4 * joint) * (1 - 0.3 * back);
        const wide = wide0 * (0.92 + rand() * 0.16) * (1 - 0.2 * joint);
        const m = flow(m0, z) + (rand() - 0.5) * 2;
        const sweep = (flow(m0, z - len) - flow(m0, z)) / wide + 0.15;
        const end = m + sweep * wide;
        // A plate stops short of a gill cover.
        const hits = (t: number) =>
          covered(z - len * t, mix(m, end, t), side, 1.5) ||
          covered(z - len * t, mix(m, end, t) + wide * 0.7, side, 0.5);
        let free = 1;
        for (let t = 0; t <= 1; t += 0.1)
          if (hits(t)) {
            free = t - 0.1;
            break;
          }
        // Low on the chest the ribs stay bare, so that the breath shows.
        const bare = r > 5 && z > -14;
        if (free > 0.45 && !bare) {
          len *= free;
          const k = laid.length;
          const hero = (r === 1 && k === (side > 0 ? 2 : 3)) || (r === 2 && k === 2);
          const snapped = (r === 1 && k === 4) || (r === 2 && k === 3);
          laid.push({
            from: z,
            to: z - len * (hero ? 1.15 : 1),
            at: m,
            wide: wide * (hero || snapped ? 1.1 : 1),
            thick: thick0 * (0.9 + rand() * 0.2) * (hero ? 1.15 : 1) + shoulder * 1.4,
            lift: (1 - r / rows.length) * 1.2 + (hero || snapped ? 0.8 : 0),
            point: 0.4 + rand() * 0.45,
            lean: sweep * free,
            reach: shoulder * 2,
            len,
            span: wide * 2,
            fine: r < 6,
            scarred: hero,
            broken: snapped,
            wear: r < 5 ? (rand() < 0.4 || hero ? 1.05 : 0.8) : 0.5,
          });
          z -= len * (0.45 + rand() * 0.1);
        } else z -= 5;
      }
      for (let i = laid.length - 1; i >= 0; i--) plate(side, laid[i]);
    });

    // Hunched shoulders over the root of the neck, armoured where prey strikes back.
    for (let i = 4; i >= 0; i--) {
      const z = 44 - i * 7;
      plate(side, {
        from: z,
        to: z - 38 + i * 3,
        at: 8 + i * 4.2,
        wide: 5.4 - i * 0.2,
        thick: 4.6 - i * 0.5,
        lift: 1.6 - i * 0.2,
        point: 0.8,
        reach: 2.5 - i * 0.4,
        len: 36,
        span: 11,
        kind: i % 2 ? Kind.slate : Kind.shell,
        tone: i % 2 ? SLATE : SHELL,
        lean: 0.8,
        wear: 1,
        salt: 0.7,
        scarred: i === 1,
        broken: i === 3 && side < 0,
      });
    }
    // Plates hang over the root of each gill cover, so the shell grows out from under them.
    for (const c of list.slice(0, 4)) {
      if (Math.sign(c.x) !== side) continue;
      let m = 10;
      while (m < 60 && spot(c.z, m, side).y > c.y + c.h + 1) m += 0.5;
      for (let i = 2; i >= 0; i--) {
        const z = c.z - 4 + i * 9;
        plate(side, {
          from: z,
          to: z - 22,
          at: m - 4 - i * 1.2,
          wide: 4.2,
          thick: 2.6,
          lift: 1 + i * 0.4,
          point: 0.75,
          lean: 0.5,
          len: 22,
          span: 8,
          stain: 0.8,
          wear: 0.9,
        });
      }
    }
    // Great scarred plates over the hips.
    for (let i = 2; i >= 0; i--)
      plate(side, {
        from: -8 - i * 11,
        to: -38 - i * 9,
        at: 33 + i * 4,
        wide: 6,
        thick: 3.6,
        lift: 1.6 - i * 0.3,
        point: 0.7,
        reach: 2,
        len: 30,
        span: 12,
        lean: 0.5,
        scarred: i === 0,
        broken: i === 1,
        wear: 1.05,
        salt: 0.3,
      });
  }

  // The tail: a narrow sheaf of long plates that balances the head.
  const tail: Ground = (t, x, out, n) => {
    const spread = mix(11, 6, t);
    out.set(x * spread, 20 - t * 11 - Math.abs(x) * 3 + 2 * Math.sin(Math.PI * t), -37 - t * 33);
    n.set(x * 0.6, 1, -0.3).normalize();
  };
  for (let layer = 0; layer < 3; layer++) {
    const count = 5 - layer;
    for (let i = 0; i < count; i++) {
      const f = (i / (count - 1)) * 2 - 1;
      slab(
        rig,
        tail,
        {
          from: 0.4 - layer * 0.18,
          to: 1.08 - layer * 0.2 - Math.abs(f) * 0.2 + rand() * 0.08,
          at: f * 0.85,
          wide: 0.36,
          thick: 2 + layer * 0.8,
          lift: layer * 1.2,
          point: 0.8,
          len: 24,
          span: 8,
          fine: true,
          blade: true,
          lean: f * 0.2,
          salt: 0.5,
          wear: 0.9,
          tone: layer ? SLATE : SLATE_DARK,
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
    const drift = (rand() - 0.5) * 5;
    const c = b.clone().add(new Vector3(side * 1.5, -len * 0.5, drift - 1.5));
    c.x = side * Math.max(Math.abs(c.x), flank(c.z, c.y) + 3);
    const d = c.clone().add(new Vector3(side * (rand() * 2 - 1), -len * 0.5, drift * 0.5 - 1.5));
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
    for (let i = 0; i < 5; i++)
      hang(37 - rand() * 5, 0.3 + rand() * 0.1, side, 8 + rand() * 6, 1.4 + rand());
    for (let i = 0; i < 5; i++)
      hang(-32 - rand() * 12, 0.5 + rand() * 0.2, side, 14 + rand() * 12, 1.6 + rand() * 1.2);
  }
  for (let i = 0; i < 7; i++) {
    const x = (rand() - 0.5) * 14,
      len = 12 + rand() * 14;
    kelp(
      rig,
      [
        [x * 0.7, 12, -44],
        [x, 8, -54],
        [x * 1.1, 8 - len * 0.6, -58],
        [x * 1.15, 6 - len, -59 - rand() * 3],
      ],
      1.5 + rand(),
      rand,
      new Vector3(0, 0, -1),
    );
  }
}
