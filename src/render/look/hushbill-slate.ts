import { Color, Vector3 } from "three";
import { type Corner, clamp, ease, Kind, mix, type Rig, through } from "./hushbill-rig";

export const SLATE = new Color("#5a5e66"),
  SLATE_DARK = new Color("#2c2d31"),
  SLATE_PALE = new Color("#b8b3a8"),
  GAP = new Color("#101114"),
  STAIN = new Color("#4a5c34"),
  KELP = new Color("#3a3a18"),
  KELP_DARK = new Color("#222616"),
  KELP_TIP = new Color("#5a4a22");

/** A place on some body: `along` and `across` in that body's own measure. */
export type Ground = (along: number, across: number, out: Vector3, normal: Vector3) => void;

export interface Slab {
  /** Where the buried root lies and where the free edge ends. */
  from: number;
  to: number;
  /** Middle and half width across. */
  at: number;
  wide: number;
  /** How high the free edge stands off the ground, in metres. */
  thick: number;
  /** Size in metres, for the grain. */
  len?: number;
  span?: number;
  /** 0 is a blunt broken end, 1 a point. */
  point?: number;
  /** How far the free edge leans to one side. */
  lean?: number;
  /** How far the tip reaches on past the ground, in metres. */
  reach?: number;
  tone?: Color;
  kind?: number;
  /** How worn the free edge is. */
  wear?: number;
  fine?: boolean;
  /** A blade: narrow at the root, keeled, sweeping to a long point. */
  blade?: boolean;
  /** Snapped off short, with a ragged end. */
  broken?: boolean;
  /** How much pale salt has dried on its keel. */
  salt?: number;
  /** How much bronze-green has run onto it. */
  stain?: number;
  /** Old scars across it. */
  scarred?: boolean;
  /** Lifts the whole plate, so that one row lies over the next. */
  lift?: number;
  /** Which side of the plate lies over its neighbour: -1 or 1. */
  over?: number;
  dress?: (o: Corner, along: number, across: number) => void;
}

const P = new Vector3(),
  N = new Vector3(),
  Q = new Vector3(),
  M = new Vector3(),
  D = new Vector3();

/**
 * One thick plate of hide, split like slate: buried at its root, rising to a chipped free edge
 * with a dark underside. Laid in rows from back to front they overlap like roof tiles.
 */
export function slab(rig: Rig, ground: Ground, s: Slab, rand: () => number) {
  if (s.blade) return blade(rig, ground, s, rand);
  const len = s.len ?? 10,
    span = s.span ?? 8,
    point = s.point ?? 0.5,
    lean = s.lean ?? (rand() - 0.5) * 0.3,
    reach = s.reach ?? 0;
  const tone = new Color().copy(s.tone ?? SLATE).multiplyScalar(0.85 + rand() * 0.3);
  if (s.stain) tone.lerp(STAIN, s.stain);
  const seed = rand() * 60;
  const ridge = (rand() - 0.5) * 0.4;
  const keel = 1.25;
  // A broad face with bevelled sides and a thick wall all round.
  const cols: [number, number][] = s.fine
    ? [
        [-1.04, 0],
        [-1, 0.7],
        [-0.8, 1],
        [ridge, keel],
        [0.8, 1],
        [1, 0.7],
        [1.04, 0],
      ]
    : [
        [-1.04, 0],
        [-0.9, 0.9],
        [ridge, keel],
        [0.9, 0.9],
        [1.04, 0],
      ];
  // along, share of the height
  const rows: [number, number][] = s.fine
    ? [
        [0, 0],
        [0.3, 0.55],
        [0.62, 0.85],
        [0.9, 1],
        [1, 0.8],
        [0.97, 0.25],
        [0.75, -1],
      ]
    : [
        [0, 0],
        [0.5, 0.75],
        [0.93, 1],
        [1, 0.75],
        [0.88, -1],
      ];
  const notch = Math.floor(rand() * cols.length),
    bite = 0.05 + rand() * 0.1,
    skew = (rand() - 0.5) * 0.2;
  // A broken end is a row of splinters.
  const snap = cols.map((_, i) => (s.broken ? 0.12 + (i % 2) * 0.1 + rand() * 0.16 : 0));
  const was = rig.kind;
  rig.kind = s.kind ?? Kind.slate;
  ground(s.to, s.at, Q, M);
  ground(mix(s.from, s.to, 0.8), s.at, P, N);
  const dir = D.subVectors(Q, P).normalize().clone();
  ground(mix(s.from, s.to, 0.5), s.at, P, N);
  const mid = P.clone().addScaledVector(N, -30);
  const wear = s.wear ?? 0.7;
  const salt = s.salt ?? 0;
  rig.grid(
    cols.length - 1,
    rows.length - 1,
    (o, _u, _v, i, j) => {
      const [x, hx] = cols[i];
      const [t, ht] = rows[j];
      const width = mix(0.75, 1, ease(0, 0.35, t)) * mix(1, 1 - 0.8 * point, ease(0.5, 1, t));
      const cut = s.broken
        ? snap[i] * ease(0.5, 1, t)
        : (Math.abs(x - ridge) * 0.3 * point + skew * x + (i === notch ? bite : 0)) *
          ease(0.4, 1, t);
      const tt = t - cut;
      const along = mix(s.from, s.to, tt);
      const across = s.at + (x * width + lean * t) * s.wide;
      ground(along, across, o.p, N);
      if (reach) o.p.addScaledVector(dir, reach * t * t);
      const rise = s.thick * ht;
      let h = ht < 0 ? -0.8 : rise * hx - 0.6 * (1 - ease(0, 0.3, t));
      if (hx === 0) h = Math.min(-0.6, h);
      if (ht >= 0 && ht < 0.5 && t > 0.9) h = rise * Math.max(hx, 0.5);
      o.p.addScaledVector(N, h);
      o.c.copy(tone);
      const lip = t > 0.9 && ht < 0.5;
      if (ht < 0 || hx === 0) {
        o.c.lerp(GAP, 0.85);
        o.shade = 0.2;
      } else if (lip) {
        o.c.lerp(GAP, s.broken ? 0.1 : 0.55);
        o.shade = s.broken ? 0.8 : 0.45;
      } else {
        o.shade = mix(0.3, 1, ease(0.1, 0.75, t));
        o.wear = wear * Math.max(ease(0.85, 1, t), hx < 0.95 ? 0.6 * ease(0.4, 0.9, t) : 0);
        const onKeel = hx > 1.1 ? 1 : hx > 0.95 ? 0.45 : 0.2;
        o.c.lerp(SLATE_PALE, clamp(0.08 * ease(0.5, 1, t) + salt * onKeel * ease(0.3, 0.95, t)));
      }
      o.u = x * span * 0.5 + seed;
      o.v = tt * len + seed * 0.7;
      s.dress?.(o, along, across);
    },
    { inside: mid },
  );
  rig.kind = was;
}

/**
 * A long plate that lies in the flow of the hide: narrow and buried at the root, keeled along
 * its length, rising steadily to a worn, chipped end that rests on the plate behind it.
 */
function blade(rig: Rig, ground: Ground, s: Slab, rand: () => number) {
  const len = s.len ?? 16,
    span = s.span ?? 8,
    point = s.point ?? 0.6,
    lean = s.lean ?? (rand() - 0.5) * 0.3,
    reach = s.reach ?? 0,
    lift = s.lift ?? 0,
    over = s.over ?? 0,
    wear = s.wear ?? 0.7,
    salt = s.salt ?? 0,
    stain = s.stain ?? 0;
  const tone = new Color().copy(s.tone ?? SLATE).multiplyScalar(0.82 + rand() * 0.32);
  const seed = rand() * 60;
  const keel = (rand() - 0.5) * 0.5;
  // across, height. The outer columns close the plate underneath.
  const cols: [number, number][] = s.fine
    ? [
        [-0.85, -1],
        [-1, 0.62],
        [-0.86, 0.92],
        [keel, 1.3],
        [0.86, 0.92],
        [1, 0.62],
        [0.85, -1],
      ]
    : [
        [-0.85, -1],
        [-1, 0.8],
        [keel, 1.3],
        [1, 0.8],
        [0.85, -1],
      ];
  // along, share of the height
  const rows: [number, number][] = s.fine
    ? [
        [0, 0],
        [0.3, 0.38],
        [0.58, 0.66],
        [0.8, 0.86],
        [0.94, 1],
        [1, 0.84],
        [0.97, 0.45],
        [0.7, -1],
      ]
    : [
        [0, 0],
        [0.45, 0.55],
        [0.9, 1],
        [1, 0.8],
        [0.85, -1],
      ];
  const skew = (rand() - 0.3) * 0.16 * (over || 1);
  const chips = cols.map(() => (rand() < 0.35 ? 0.03 + rand() * 0.08 : 0));
  const snap = cols.map((_, i) => 0.12 + (i % 2) * 0.14 + rand() * 0.2 + 0.14 * cols[i][0]);
  const was = rig.kind;
  rig.kind = s.kind ?? Kind.slate;
  ground(s.to, s.at, Q, M);
  ground(mix(s.from, s.to, 0.8), s.at, P, N);
  const dir = D.subVectors(Q, P).normalize().clone();
  ground(mix(s.from, s.to, 0.5), s.at, P, N);
  const mid = P.clone().addScaledVector(N, -30);
  const scar = s.scarred ? 0.2 + rand() * 0.8 : 0;
  const wall = Math.min(1.4, 0.35 + s.thick * 0.4);
  rig.grid(
    cols.length - 1,
    rows.length - 1,
    (o, _u, _v, i, j) => {
      const [x, hx] = cols[i];
      const [t, ht] = rows[j];
      const taper = ease(0.45, 1.05, t);
      const width =
        mix(0.6, 1, ease(0, 0.3, t)) * mix(1, s.broken ? 0.85 : 1 - 0.55 * point, taper);
      const off = Math.abs(x - keel);
      const cut = s.broken
        ? Math.max(0, snap[i]) * ease(0.55, 1, t)
        : (off ** 1.4 * 0.32 * point + skew * x + chips[i]) * ease(0.5, 1, t);
      const tt = t - cut;
      const along = mix(s.from, s.to, tt);
      const across = s.at + (x * width + lean * t * t * 0.6 + lean * t * 0.4) * s.wide;
      ground(along, across, o.p, N);
      if (reach) o.p.addScaledVector(dir, reach * t * t);
      const tilt = 1 + 0.25 * over * x;
      const top = s.thick * Math.max(0, ht) * tilt + lift * ease(0, 0.4, t);
      const sunk = 0.8 * (1 - ease(0, 0.3, t));
      const under = ht < 0 || hx < 0;
      let h: number;
      if (under) h = Math.min(top - wall, mix(-0.8, top - wall * 1.5 - lift, ease(0.3, 0.7, t)));
      else if (ht < 0.5 && t > 0.9) h = top * Math.max(hx, 0.8) - sunk - wall * 0.3;
      else h = top * hx - sunk + (1 - hx) * top * 0.3;
      o.p.addScaledVector(N, h);
      o.c.copy(tone);
      const lip = t > 0.9 && ht < 0.5 && ht >= 0;
      if (under) {
        o.c.lerp(GAP, 0.85);
        o.shade = 0.15;
      } else if (lip) {
        if (s.broken) {
          o.c.lerp(SLATE_PALE, 0.4);
          o.shade = 0.9;
        } else {
          o.c.lerp(GAP, 0.6);
          o.shade = 0.4;
        }
      } else {
        o.shade = mix(0.08, 1, ease(0.35, 0.85, t)) * (hx < 0.7 ? 0.7 : 1);
        const edge = Math.max(ease(0.9, 1, t), hx < 0.95 ? 0.5 * ease(0.55, 0.95, t) : 0);
        o.wear = wear * edge;
        o.glow = rig.kind === Kind.slate ? scar : 0;
      }
      o.extra[0] = x;
      o.extra[1] = t;
      o.extra[2] = under ? 0 : salt * (hx > 1.1 ? 1 : 0.4) * ease(0.4, 0.9, t);
      o.extra[3] = stain;
      if (rig.kind === Kind.shell) o.wear = Math.min(1, o.wear) * (t > 0.95 ? 0.85 : 0.5);
      o.u = x * span * 0.5 + seed;
      o.v = tt * len + seed * 0.7;
      s.dress?.(o, along, across);
    },
    { inside: mid },
  );
  rig.kind = was;
}

/**
 * A frond of kelp: a flat, ruffled ribbon that twists as it hangs. The points up to `held` lie
 * on the body. From there on it hangs free and follows gravity, however the body turns.
 */
export function kelp(
  rig: Rig,
  points: [number, number, number][],
  wide: number,
  rand: () => number,
  face = new Vector3(0, 0, 1),
  dress?: (o: Corner, t: number) => void,
  held = 1,
) {
  const path = through(points);
  const rings = Math.max(10, points.length * 3);
  const twist = (rand() - 0.5) * 1.8,
    phase = rand() * 6,
    waves = 2.5 + rand() * 2;
  const tone = new Color().copy(KELP).lerp(KELP_DARK, rand() * 0.7);
  const seed = rand() * 40;
  const T = new Vector3(),
    S = new Vector3(),
    F = new Vector3(),
    C = new Vector3();
  const was = rig.kind;
  rig.kind = Kind.kelp;
  rig.soft = true;
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(...points[i].map((v, k) => v - points[i - 1][k]));
  const grip = held / (points.length - 1);
  const anchor = new Vector3(...points[held]);
  const fall = new Vector3(...points[points.length - 1]).sub(anchor);
  const drop = fall.length();
  fall.normalize();
  // The frame of the free part: along the fall, out from the body, and across.
  const out = face.clone().addScaledVector(fall, -face.dot(fall));
  if (out.lengthSq() < 1e-3) out.set(1, 0, 0).addScaledVector(fall, -fall.x);
  out.normalize();
  const side = new Vector3().crossVectors(fall, out);
  const rel = new Vector3();
  const sway = (rand() - 0.5) * 0.25;
  // Rows are spaced so that one lies exactly on the anchor.
  const before = 3;
  rig.grid(
    2,
    rings,
    (o, u, _v, _i, j) => {
      const t = j <= before ? (grip * j) / before : mix(grip, 1, (j - before) / (rings - before));
      const k = j <= before ? 0 : (j - before) / (rings - before);
      path(t, C);
      path(Math.min(1, t + 0.02), T)
        .sub(path(Math.max(0, t - 0.02), S))
        .normalize();
      S.crossVectors(T, face);
      if (S.lengthSq() < 1e-3) S.set(1, 0, 0);
      S.normalize().applyAxisAngle(T, twist * k + 0.35 * Math.sin(t * 6 + phase) * k);
      F.crossVectors(S, T);
      const x = u * 2 - 1;
      const w = wide * (0.4 + 0.6 * ease(0, 0.3, t)) * (1 - ease(0.55, 1, t) * 0.92);
      const ruffle = Math.sin(t * waves * 6.28 + phase + x * 1.5);
      o.p
        .copy(C)
        .addScaledVector(side, sway * drop * Math.sin(k * 4 + phase) * k * 0.5)
        .addScaledVector(S, x * w * (1 + 0.2 * ruffle))
        .addScaledVector(F, Math.abs(x) * ruffle * w * 0.25 - (1 - Math.abs(x)) * w * 0.12);
      o.c.copy(tone).lerp(KELP_TIP, ease(0.4, 1, t) * 0.6 + Math.abs(x) * 0.15);
      o.shade = mix(0.4, 1, ease(0, 0.4, t)) * (x === 0 ? 0.75 : 1);
      o.u = x * wide + seed;
      o.v = t * length;
      dress?.(o, Math.min(t, grip));
      o.anchor.copy(anchor);
      o.away.copy(out);
      rel.subVectors(o.p, anchor);
      // The skin shader hangs it again from these three measures.
      o.wear = rel.dot(side);
      o.glow = rel.dot(out);
      o.more = rel.dot(fall);
      o.free = k > 0 ? Math.max(0.01, k) : 0;
    },
    { facing: face },
  );
  rig.soft = false;
  rig.kind = was;
}
