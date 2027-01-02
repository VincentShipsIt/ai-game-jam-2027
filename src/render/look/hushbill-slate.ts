import { Color, Vector3 } from "three";
import { type Corner, ease, Kind, mix, type Rig, through } from "./hushbill-rig";

export const SLATE = new Color("#64676b"),
  SLATE_DARK = new Color("#33373e"),
  SLATE_PALE = new Color("#a8a9aa"),
  GAP = new Color("#171a20"),
  KELP = new Color("#3d3f22"),
  KELP_DARK = new Color("#22261a"),
  KELP_TIP = new Color("#5a5230");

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
  const len = s.len ?? 10,
    span = s.span ?? 8,
    point = s.point ?? 0.5,
    lean = s.lean ?? (rand() - 0.5) * 0.3,
    reach = s.reach ?? 0;
  const tone = new Color().copy(s.tone ?? SLATE).multiplyScalar(0.88 + rand() * 0.24);
  const seed = rand() * 60;
  const ridge = (rand() - 0.5) * 0.4;
  // A broad face with bevelled sides and a thick wall all round.
  const cols: [number, number][] = s.fine
    ? [
        [-1.04, 0],
        [-1, 0.7],
        [-0.8, 1],
        [ridge, 1.25],
        [0.8, 1],
        [1, 0.7],
        [1.04, 0],
      ]
    : [
        [-1.04, 0],
        [-0.9, 0.9],
        [ridge, 1.25],
        [0.9, 0.9],
        [1.04, 0],
      ];
  // along, share of the height
  const rows: [number, number][] = s.fine
    ? [
        [0, 0],
        [0.35, 0.6],
        [0.7, 0.9],
        [0.93, 1],
        [1, 0.8],
        [0.97, 0.25],
        [0.8, -1],
      ]
    : [
        [0, 0],
        [0.5, 0.75],
        [0.95, 1],
        [1, 0.75],
        [0.9, -1],
      ];
  const notch = Math.floor(rand() * cols.length),
    bite = 0.05 + rand() * 0.1,
    skew = (rand() - 0.5) * 0.2;
  const was = rig.kind;
  rig.kind = s.kind ?? Kind.slate;
  ground(s.to, s.at, Q, M);
  ground(mix(s.from, s.to, 0.8), s.at, P, N);
  const dir = D.subVectors(Q, P).normalize().clone();
  ground(mix(s.from, s.to, 0.5), s.at, P, N);
  const mid = P.clone().addScaledVector(N, -30);
  const wear = s.wear ?? 0.7;
  rig.grid(
    cols.length - 1,
    rows.length - 1,
    (o, _u, _v, i, j) => {
      const [x, hx] = cols[i];
      const [t, ht] = rows[j];
      const width = mix(0.75, 1, ease(0, 0.35, t)) * mix(1, 1 - 0.8 * point, ease(0.5, 1, t));
      const cut =
        (Math.abs(x - ridge) * 0.3 * point + skew * x + (i === notch ? bite : 0)) * ease(0.4, 1, t);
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
        o.c.lerp(GAP, 0.75);
        o.shade = 0.3;
      } else if (lip) {
        o.c.lerp(GAP, 0.5);
        o.shade = 0.5;
      } else {
        o.shade = mix(0.3, 1, ease(0.1, 0.8, t));
        o.wear = wear * Math.max(ease(0.85, 1, t), hx < 0.95 ? 0.6 * ease(0.4, 0.9, t) : 0);
        o.c.lerp(SLATE_PALE, 0.1 * ease(0.5, 1, t));
      }
      o.u = x * span * 0.5 + seed;
      o.v = tt * len + seed * 0.7;
      s.dress?.(o, along, across);
    },
    { inside: mid },
  );
  rig.kind = was;
}

/** A frond of kelp: a flat, ruffled ribbon that twists as it hangs. */
export function kelp(
  rig: Rig,
  points: [number, number, number][],
  wide: number,
  rand: () => number,
  face = new Vector3(0, 0, 1),
  dress?: (o: Corner, t: number) => void,
) {
  const path = through(points);
  const rings = Math.max(8, points.length * 3);
  const twist = (rand() - 0.5) * 2.4,
    phase = rand() * 6,
    waves = 3 + rand() * 2;
  const tone = new Color().copy(KELP).lerp(KELP_DARK, rand() * 0.6);
  const seed = rand() * 40;
  const T = new Vector3(),
    S = new Vector3(),
    F = new Vector3(),
    C = new Vector3();
  const was = rig.kind;
  rig.kind = Kind.kelp;
  let length = 0;
  for (let i = 1; i < points.length; i++)
    length += Math.hypot(...points[i].map((v, k) => v - points[i - 1][k]));
  rig.grid(
    2,
    rings,
    (o, u, t) => {
      path(t, C);
      path(Math.min(1, t + 0.02), T)
        .sub(path(Math.max(0, t - 0.02), S))
        .normalize();
      S.crossVectors(T, face);
      if (S.lengthSq() < 1e-3) S.set(1, 0, 0);
      S.normalize().applyAxisAngle(T, twist * t + 0.4 * Math.sin(t * 7 + phase));
      F.crossVectors(S, T);
      const x = u * 2 - 1;
      const w = wide * (0.35 + 0.65 * ease(0, 0.25, t)) * (1 - ease(0.6, 1, t) * 0.9);
      const ruffle = Math.sin(t * waves * 6.28 + phase + x * 1.5);
      o.p
        .copy(C)
        .addScaledVector(S, x * w * (1 + 0.18 * ruffle))
        .addScaledVector(F, Math.abs(x) * ruffle * w * 0.35 - (1 - Math.abs(x)) * w * 0.2);
      o.c.copy(tone).lerp(KELP_TIP, ease(0.4, 1, t) * 0.6 + Math.abs(x) * 0.15);
      o.shade = mix(0.45, 1, ease(0, 0.4, t)) * (x === 0 ? 0.8 : 1);
      o.u = x * wide + seed;
      o.v = t * length;
      dress?.(o, t);
    },
    { facing: face },
  );
  rig.kind = was;
}
