import { type Color, Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import { SIZE } from "../../sim/keelpicker";
import type { Strand } from "./keelpicker-hang";
import {
  bump,
  clamp,
  curve,
  type Dot,
  EYE,
  ease,
  HIDE,
  type Hide,
  HORN,
  mix,
  noise,
  outline,
  path,
  rgb,
  SLATE,
  softly,
  tau,
  WET,
} from "./keelpicker-mesh";
import { B, JAW, rest, stretch } from "./keelpicker-rig";
import { bedOn, coat, type Layer, layer, outward, tones } from "./keelpicker-scute";

const mask = rgb("#101416"),
  beak = rgb("#414c53"),
  beakTip = rgb("#a8885a"),
  maw = rgb("#3e1514"),
  flesh = rgb("#5e2823"),
  throat = rgb("#160808");

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const tmp = new Vector3();

/**
 * Stations along the skull, each a slice from the crown to the cutting edge:
 * crown z, crown y, edge z, edge y, half width, share of beak.
 * Toward the tip the slices lean over, so that the hook can curl down and back.
 */
const skullSt = [
  [-18, 8, -18, -3, 11, 0],
  [-11, 9.4, -11, -3, 12.2, 0],
  [-6, 10.2, -6, -3, 12.8, 0],
  [-1.5, 10.5, -1.5, -2.9, 12.9, 0],
  [2.5, 10.4, 2.5, -2.8, 12.9, 0],
  [5.5, 10.2, 5.5, -2.7, 12.2, 0.25],
  [8, 10, 8, -2.7, 10.2, 0.85],
  [10.5, 9.7, 10.5, -2.8, 9.2, 1],
  [13.5, 9.3, 13.5, -3, 8.4, 1],
  [16.5, 8.8, 16.5, -3.2, 7.6, 1],
  [19.5, 8.3, 18.8, -3.6, 6.8, 1],
  [22.6, 7.3, 20.6, -4, 5.9, 1],
  [25.2, 5.5, 21.9, -4.8, 5, 1],
  [27, 2.8, 22.8, -6, 4, 1],
  [27.9, -0.6, 23.4, -7.4, 3.1, 1],
  [27.9, -4.4, 23.9, -9, 2.1, 1],
  [27, -8.4, 24.3, -10.6, 1.1, 1],
  [25.2, -12.4, 25.1, -12.3, 0.02, 1],
];
const skullRows = curve(skullSt.map((r, i) => [i, ...r]));
const S_END = skullSt.length - 1;
/** Stations along the jaw: chin z, chin y, edge z, edge y, half width, share of beak. */
const jawSt = [
  [-17, -7.5, -17, -2.2, 10.5, 0],
  [-10, -10.2, -10, -2.2, 11.6, 0],
  [-5, -11.8, -5, -2.2, 12.4, 0],
  [0, -12, 0, -2, 12.4, 0],
  [4, -12, 4, -1.6, 11.9, 0.2],
  [7, -11.9, 7, -1.5, 10.2, 0.8],
  [10, -11.8, 10, -1.6, 8.5, 1],
  [13.5, -11.6, 13.5, -1.8, 7.6, 1],
  [16.5, -11.3, 16.5, -2, 6.8, 1],
  [18.8, -10.8, 18.6, -2, 5.9, 1],
  [20.6, -9.8, 19.9, -1.6, 4.9, 1],
  [21.8, -8, 20.7, -1, 3.6, 1],
  [22.4, -5.4, 21.3, -0.6, 2, 1],
  [22.5, -0.6, 22.2, -0.4, 0.03, 1],
];
const jawRows = curve(jawSt.map((r, i) => [i, ...r]));
const J_END = jawSt.length - 1;

const most = (rows: number[][], c: number) => Math.max(...rows.map((r) => r[c]));
const least = (rows: number[][], c: number) => Math.min(...rows.map((r) => r[c]));
/** Half the size of skull and beak together. */
const whole = new Vector3(
  SIZE.half.head.x,
  SIZE.half.head.y,
  (SIZE.beakAt.z + SIZE.half.beak.z - (SIZE.skullAt.z - SIZE.half.head.z)) / 2,
);
export const headFit = stretch(
  whole,
  V(
    most(skullSt, 4),
    (most(skullSt, 1) - least(jawSt, 1)) / 2,
    (most(skullSt, 0) - least(skullSt, 0)) / 2,
  ),
  0.99,
  0.94,
  1.08,
);
const fitted = new Matrix4().makeScale(headFit.x, headFit.y, headFit.z);

/** Straight runs between corners, for edges that are cut rather than moulded. */
function cut(pts: number[][]) {
  return (x: number) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++)
      if (x <= pts[i][0]) {
        const [x0, y0] = pts[i - 1],
          [x1, y1] = pts[i];
        return mix(y0, y1, (x - x0) / (x1 - x0));
      }
    return pts[pts.length - 1][1];
  };
}
/** How the cutting edge of the beak rises and falls along the head: serrations, a cusp, the notch. */
const bite = cut([
  [5, 0],
  [8, -0.4],
  [8.8, -1.3],
  [9.5, -0.6],
  [11.5, -1.2],
  [14.4, -3.6],
  [15.4, -2.2],
  [17.2, 2.2],
  [18.4, 1.6],
  [20.2, -0.6],
  [22, 0],
]);
/** The edge of the jaw follows it, with a cusp that fills the notch. */
const underbite = cut([
  [5, 0],
  [11, 0],
  [14.4, -1.2],
  [15.6, 1.2],
  [17.1, 4.6],
  [18.6, 3.8],
  [20.4, 1],
  [22, 0],
]);

const r = new Array(8).fill(0),
  sec = new Array(14).fill(0),
  low = new Array(12).fill(0),
  xy = [0, 0];

/** Where the right eye sits and the way it looks. */
const EYE_AT = V(10.2, 3.9, 6.6);
const LOOK = V(0.62, -0.04, 0.78).normalize();
const EYE_X = new Vector3().crossVectors(V(0, 1, 0), LOOK).normalize();
const EYE_Y = new Vector3().crossVectors(LOOK, EYE_X);
const rel = new Vector3();

/** How deep inside the socket of the eye a point of the skull lies. */
function socket(x: number, y: number, z: number) {
  rel.set(x - EYE_AT.x, y - EYE_AT.y, z - EYE_AT.z);
  const a = rel.dot(EYE_X) / 3,
    b = rel.dot(EYE_Y) / 1.9;
  return Math.exp(-(a * a + b * b)) * (1 - ease(4, 7, Math.abs(rel.dot(LOOK))));
}

/** `t` runs from the crown (0) to the cutting edge (1). */
function skull(s: number, a: number, out: Vector3, bare = false) {
  skullRows(clamp(s, 0, S_END), r);
  const [, tz, ty, bz, by, w, hard] = r;
  const t = Math.abs(a);
  const muscle = bump(tz + 3.5, 5.5);
  // x as a share of the width, f as the share of the way from crown to edge.
  const put = (i: number, x0: number, f0: number, x1: number, f1: number) => {
    sec[i * 2] = mix(x0, x1, hard) * w;
    sec[i * 2 + 1] = mix(f0, f1, hard);
  };
  put(0, 0, 0, 0, -0.06);
  put(1, 0.42, 0.04, 0.2, 0.06);
  put(2, 0.8, 0.17, 0.6, 0.24);
  // Before the eye the beak is drawn in, so that the eye can look ahead past it.
  const pinch = 0.12 * bump(tz - 9.5, 3.5);
  put(3, 0.98 + 0.04 * muscle, 0.4, 0.86 - pinch, 0.44);
  put(4, 1 + 0.1 * muscle, 0.62, 0.9 - pinch, 0.62);
  put(5, 0.99 + 0.08 * muscle, 0.83, 0.98, 0.82);
  put(6, 0.95, 1, 1.03, 1);
  outline(sec, t, xy, mix(0.5, 0, hard));
  let [x, f] = xy;
  f = Math.min(1.05, f);
  if (!bare) {
    // The nostril, a slit high on the beak.
    x -= 0.9 * nostril(s, t);
    // Fibres of the jaw muscle fan down toward the hinge.
    x += 0.45 * muscle * Math.sin(tz * 1.5 + t * 9) * ease(0.35, 0.6, t);
  }
  const dy = bite(bz) * ease(0.62, 1, f);
  let y = mix(ty, by, f) + dy,
    z = mix(tz, bz, f);
  if (!bare && tz > -2 && tz < 14) {
    const k = socket(x, y, z);
    if (k > 0.01) {
      // Sink the skin behind the eye, so that the eye lies in a hollow of the skull.
      const ahead = rel.dot(LOOK);
      const push = Math.max(0, ahead + 1.2) * ease(0.05, 0.6, k) + 0.6 * k;
      x -= LOOK.x * push;
      y -= LOOK.y * push;
      z -= LOOK.z * push;
    }
  }
  return out.set(Math.sign(a || 1) * Math.max(0, x), y, z);
}
const nostril = (s: number, t: number) =>
  bump(s - 9.6, 0.55) * bump(t - 0.36 - (s - 9.6) * 0.06, 0.04);

/** `t` runs from the chin (0) to the cutting edge (1). */
function jaw(s: number, a: number, out: Vector3) {
  jawRows(clamp(s, 0, J_END), r);
  const [, cz, cy, ez, ey, w, hard] = r;
  const t = Math.abs(a);
  const muscle = bump(cz + 3, 5.5);
  const put = (i: number, x0: number, f0: number, x1: number, f1: number) => {
    low[i * 2] = mix(x0, x1, hard) * w;
    low[i * 2 + 1] = mix(f0, f1, hard);
  };
  put(0, 0, 0, 0, -0.04);
  put(1, 0.45, 0.03, 0.4, 0.02);
  put(2, 0.86 + 0.05 * muscle, 0.18, 0.86, 0.16);
  put(3, 1 + 0.1 * muscle, 0.45, 1.1, 0.36);
  put(4, 1 + 0.06 * muscle, 0.75, 1.0, 0.66);
  put(5, 0.93, 1, 0.97, 1);
  outline(low, t, xy, mix(0.5, 0, hard));
  const [x, f] = xy;
  return out.set(
    Math.sign(a || 1) * Math.max(0, x),
    mix(cy, ey, f) + underbite(ez) * ease(0.4, 0.95, f),
    mix(cz, ez, f),
  );
}

/** The same skin measured in metres along the head, carried on straight behind its end. */
function along(
  skin: (s: number, a: number, o: Vector3) => Vector3,
  st: number[][],
  z: number,
  a: number,
  out: Vector3,
) {
  if (z < st[0][0]) {
    skin(0, a, out);
    out.z = z;
    return out;
  }
  let i = 0;
  while (i < 9 && z > st[i + 1][0]) i++;
  return skin(i + (z - st[i][0]) / (st[i + 1][0] - st[i][0]), a, out);
}

/** One tooth, some whole and some snapped off, with a collar of gum around its root. */
function tooth(
  h: Hide,
  at: Vector3,
  dir: Vector3,
  back: Vector3,
  len: number,
  rad: number,
  broken: number,
  rand: () => number,
) {
  const L = len * (1 - broken * 0.5);
  const bend = 0.12 + rand() * 0.3;
  const p = (k: number, g: number) => {
    const q = at
      .clone()
      .addScaledVector(dir, L * k)
      .addScaledVector(back, L * bend * Math.max(0, k) ** 2);
    return [q.x, q.y, q.z, g * rad];
  };
  const pts = broken
    ? [p(-0.25, 1), p(0.3, 0.92), p(0.8, 0.74), p(1, 0.62), p(0.9, 0.05)]
    : [p(-0.25, 1.1), p(0.2, 1), p(0.55, 0.72), p(0.82, 0.38), p(1, 0.03)];
  const ph = rand() * 6;
  const shade = 0.75 + rand() * 0.35;
  h.tube(
    pts,
    8,
    6,
    (d, t) => {
      d.kind = HORN;
      d.c
        .copy(tones.gum)
        .lerp(tones.tooth, ease(0.25, 0.6, t))
        .multiplyScalar(shade * mix(0.8, 1.15, t));
      if (broken && t > 0.8) d.c.multiplyScalar(1.2);
      d.wear = 0.3 * t;
      d.open = mix(0.55, 1, ease(0.2, 0.5, t));
    },
    (t, a) =>
      (1 + 0.18 * Math.cos(2 * a + ph) + 0.06 * Math.cos(4 * a)) *
      (broken && t > 0.7 ? 1 + 0.3 * Math.sin(a * 3 + ph) : 1),
    back,
  );
  if (h.detail < 1) return;
  const g = (k: number, s: number) => {
    const q = at.clone().addScaledVector(dir, k * rad);
    return [q.x, q.y, q.z, s * rad];
  };
  h.tube(
    [g(-1, 1.35), g(-0.2, 1.4), g(0.45, 1.2), g(0.6, 0.85)],
    8,
    3,
    (d, t) => {
      d.kind = WET;
      d.c.copy(flesh).lerp(tones.gum, t * 0.5);
      d.open = mix(0.7, 1, t);
    },
    (_t, a) => 1 + 0.12 * Math.sin(a * 3 + ph),
    back,
  );
}

/**
 * A heavy ridge swept along a path of [x, y, z, width, height], with hard planes and
 * breaks chipped out of its edge. `out` is the side its edge faces.
 */
function beam(
  h: Hide,
  pts: number[][],
  out: Vector3,
  up: Vector3,
  prof: number[][],
  o: { seed: number; wear?: number; chips?: number[][]; steps?: number; color?: Color },
) {
  const along = path(pts);
  const steps = o.steps ?? pts.length * 4;
  const chips = o.chips ?? [];
  const color = o.color ?? tones.slate;
  const wear = o.wear ?? 0.8;
  const grid: Vector3[][] = [];
  const frames: { x: Vector3; y: Vector3 }[] = [];
  const runs: number[] = [];
  const worn: number[] = [];
  let run = 0,
    prev: Vector3 | null = null;
  for (let j = 0; j <= steps; j++) {
    const t = j / steps,
      q = along(t);
    const c = V(q[0], q[1], q[2]);
    const a = along(Math.max(0, t - 0.03)),
      b = along(Math.min(1, t + 0.03));
    const dir = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const y = up.clone().addScaledVector(dir, -up.dot(dir)).normalize();
    const x = new Vector3().crossVectors(dir, y);
    if (x.dot(out) < 0) x.negate();
    if (prev) run += c.distanceTo(prev);
    prev = c;
    runs.push(run);
    frames.push({ x, y });
    let bite = 0;
    for (const [at, w, d] of chips)
      bite = Math.max(bite, d * Math.max(0, 1 - Math.abs(t - at) / w));
    worn.push(1 - clamp(bite * 2.5) * 0.8);
    grid.push(
      prof.map(([px, py]) => {
        const k = clamp(px + 0.1);
        return c
          .clone()
          .addScaledVector(x, (px - bite * k) * q[3])
          .addScaledVector(y, py * q[4] * (1 - bite * 0.6 * k));
      }),
    );
  }
  const f = frames[steps >> 1];
  for (let k = 0; k < prof.length; k++) {
    const k1 = (k + 1) % prof.length;
    const mx = (prof[k][0] + prof[k1][0]) / 2,
      my = (prof[k][1] + prof[k1][1]) / 2;
    const face = f.x
      .clone()
      .multiplyScalar(mx + 0.5)
      .addScaledVector(f.y, my);
    const wornAt = (i: number) => prof[i][2] ?? 0;
    const under = my < -0.3;
    const tone = prof[k][3] ?? 1;
    h.facet([grid.map((g) => g[k]), grid.map((g) => g[k1])], face, (d, u, v) => {
      const j = Math.round(u * steps);
      const w = mix(wornAt(k), wornAt(k1), v) * wear * worn[j] * ease(0.05, 0.25, u);
      d.kind = SLATE;
      d.c
        .copy(color)
        .multiplyScalar(under ? 0.55 : tone)
        .lerp(tones.slateEdge, w * 0.3);
      d.wear = w;
      d.open = (under ? 0.4 : 1) * mix(0.6, 1, ease(0, 0.12, u));
      d.uv((k + v) * 2.5 + o.seed * 3, runs[j]);
    });
  }
}

// Across, up, wear, tone of the face that follows.
const browProf = [
  [-3.4, -1.2, 0, 0.8],
  [-3, 0.3, 0, 1],
  [-0.6, 1, 0.6, 1.3],
  [0.6, 0.35, 0.15, 1.25],
  [1, -0.15, 1.1, 0.9],
  [0.9, -0.5, 0.3, 0.6],
  [-0.6, -1, 0, 0.6],
];

/** A sheet over part of the skull or jaw, with hard creases at the given values of `t`. */
function sheath(
  h: Hide,
  s0: number,
  s1: number,
  rows: number,
  cuts: number[],
  cols: number[],
  paint: (s: number, a: number, d: Dot) => void,
  out: (p: Vector3, o: Vector3) => Vector3,
) {
  const all = [
    ...cuts
      .slice(1)
      .reverse()
      .map((c) => -c),
    ...cuts,
  ];
  const n = [...cols.slice().reverse(), ...cols];
  h.strips(all, n, rows, (a, v, d) => paint(mix(s0, s1, v), a, d), out);
}

/**
 * A plate of horn laid over the beak between two values of `t`. It is rooted in front at `s0`
 * and its free, chipped edge lies behind at `s1`.
 */
function scale(
  h: Hide,
  on: ReturnType<typeof coat>,
  s0: number,
  s1: number,
  t0: number,
  t1: number,
  o: { lift: number; seed: number; point?: number; skew?: number; wear?: number; crease?: number },
) {
  if (h.detail < 1) return;
  const rand = random(o.seed);
  const cols = 8,
    rows = 5;
  const point = o.point ?? 0.35,
    skew = o.skew ?? 0.5,
    wear = o.wear ?? 0.8;
  const chipAt = 1 + Math.floor(rand() * (cols - 1));
  const reach = Array.from({ length: cols + 1 }, (_, i) => {
    const u = i / cols;
    const d = u < skew ? (skew - u) / skew : (u - skew) / (1 - skew);
    return 1 - point * d - (i === chipAt ? 0.12 : 0) + (rand() - 0.5) * 0.04;
  });
  const tone = 0.9 + rand() * 0.25,
    ph = rand() * 40;
  const n = new Vector3();
  const at = (i: number, v: number, off: number) => {
    const u = i / cols;
    const s = mix(s0, s1, v * reach[i]);
    const a = mix(t0, t1, u);
    const rise =
      mix(-0.5, o.lift, 1 - Math.max(0, 1 - v) ** 1.6) *
      (0.35 + 0.65 * Math.max(0, Math.sin(Math.PI * u)) ** 0.5);
    return on.at(s, a, new Vector3()).addScaledVector(outward(on, s, a, n), rise + off);
  };
  const grid = Array.from({ length: rows + 1 }, (_, j) => reach.map((_, i) => at(i, j / rows, 0)));
  const up = outward(on, mix(s0, s1, 0.5), mix(t0, t1, 0.5), new Vector3());
  const back = on
    .at(s1, mix(t0, t1, 0.5), new Vector3())
    .sub(on.at(s0, mix(t0, t1, 0.5), new Vector3()))
    .normalize();
  const span = Math.abs(t1 - t0) * 16,
    len = Math.abs(s1 - s0) * 3;
  const paint = (d: Dot, u: number, v: number, w: number, light: number, open: number) => {
    d.kind = SLATE;
    d.c
      .copy(beak)
      .multiplyScalar(tone * light)
      .lerp(beakTip, w * wear * 0.3);
    d.wear = w * wear;
    d.open = open;
    d.uv(u * span + ph, v * len + ph);
  };
  const mid = Math.round((o.crease ?? skew) * cols);
  for (const [a, b] of [
    [0, mid],
    [mid, cols],
  ])
    h.facet(
      grid.map((g) => g.slice(a, b + 1)),
      up,
      (d, u, v) => {
        const U = mix(a, b, u) / cols;
        paint(
          d,
          U,
          v,
          v === 1 ? 0.6 : 0,
          mix(0.7, 1.3, v) * (a ? 0.92 : 1.08),
          mix(0.35, 1, ease(0.1, 0.6, v)),
        );
      },
    );
  const lip = reach.map((_, i) => at(i, 1.03, -0.35));
  const under = reach.map((_, i) => at(i, 0.9, -o.lift - 0.8));
  h.facet([grid[rows], lip], back.clone().add(up), (d, u, v) =>
    paint(d, u, 1 + v * 0.05, 1.1, 1.2, 1),
  );
  h.facet([lip, under], back, (d, u, v) =>
    paint(d, u, 1.05 + v * 0.2, 0.3 * (1 - v), 0.7, mix(0.8, 0.3, v)),
  );
  for (const i of [0, cols]) {
    const side = grid[3][i].clone().sub(grid[3][cols - i]);
    h.facet(
      [grid.map((g) => g[i]), grid.map((_, j) => at(i, j / rows, -o.lift - 0.8))],
      side,
      (d, u, v) => paint(d, i / cols + v * 0.1, u, 0.2, 0.7, 0.6),
    );
  }
}

export function head(h: Hide, strands: Strand[]) {
  const first = h.count;
  const rand = random(77);
  const rr = (a: number, b: number) => a + (b - a) * rand();
  const bare = (s: number, a: number, o: Vector3) => skull(s, a, o, true);
  const skullCoat = coat((z, a, o) => along(bare, skullSt, z, a, o), -6, 0.4, V(0, 3, -6));
  const jawCoat = coat((z, a, o) => along(jaw, jawSt, z, a, o), -5, 0.5, V(0, -5, -5));
  h.on(B.head);

  let split = 99;
  const skullPaint = (s: number, a: number, d: Dot) => {
    const t = Math.abs(a);
    skull(s, a, d.p);
    const n = noise(Math.abs(d.p.x) * 0.25, d.p.y * 0.25, d.p.z * 0.2);
    const hard = ease(5, 6.3, s + 0.4 * n + (t - 0.5) * 1.2);
    d.kind = s >= split ? SLATE : mix(HIDE, HORN, hard);
    d.c.copy(tones.hide).lerp(tones.wet, 0.3 + 0.3 * n);
    const sock = s > 3 && s < 8 ? socket(Math.abs(d.p.x), d.p.y, d.p.z) : 0;
    d.c.lerp(beak, hard).multiplyScalar(1 + 0.1 * n);
    d.c.lerp(mask, clamp(sock * 1.3) * 0.85);
    // Each plane of the beak takes its own tone, and the tip and edge are worn to horn.
    if (s >= split)
      d.c.multiplyScalar(
        t < 0.17 ? 1.35 : t < 0.5 ? 1.15 : t < 0.67 ? 0.75 : mix(0.85, 1.3, (t - 0.67) * 3),
      );
    const worn = clamp(
      ease(12.5, 17, s) * 0.9 +
        ease(0.86, 1, t) * hard * 0.85 +
        (1 - ease(0, 0.12, t)) * hard * 0.45 +
        bump(t - 0.5, 0.04) * hard * 0.35,
    );
    d.c.lerp(beakTip, worn * 0.3);
    d.wear = worn;
    const fibre = bump(d.p.z + 3.5, 5.5) * Math.sin(d.p.z * 1.5 + t * 9) * ease(0.35, 0.6, t);
    d.open = (1 - 0.6 * clamp(sock * 1.3)) * (1 - 0.95 * clamp(nostril(s, t) * 1.4));
    d.open *= 1 - 0.45 * clamp(-fibre);
    d.open *= 1 - 0.3 * bump(t - 0.6, 0.08) * hard;
    d.open *= mix(0.5, 1, ease(0, 1.5, s));
    d.uv(t * 16 + (a < 0 ? 30 : 0), s * 3.5);
  };
  const outS = (p: Vector3, o: Vector3) => o.set(p.x, p.y - 2, (p.z - 10) * 0.4);
  sheath(h, 0, 4, 12, [0, 1], [18], skullPaint, outS);
  sheath(h, 4, 6, 14, [0, 1], [18], skullPaint, outS);
  split = 0;
  sheath(h, 6, S_END, 84, [0, 1 / 6, 0.5, 4 / 6, 1], [2, 5, 3, 5], skullPaint, outS);

  // Roof of the mouth: a vault crossed by ridges, with a wall of horn inside the cutting edge.
  const ridgeAt = (s: number, k: number) =>
    (0.5 + 0.5 * Math.cos((s * 3 - Math.abs(k) * 2) * Math.PI)) ** 2;
  const roof = (s: number, k: number, out: Vector3) => {
    skull(s, 1, tmp);
    const deep = 1 - ease(9.5, 11, s);
    const ak = Math.abs(k);
    const vault = Math.max(0, 1 - (ak / 0.82) ** 2) ** 0.7;
    const wall = ease(1, 0.88, ak);
    const lift =
      (2.2 * wall + 2 * vault - 1.4 * ridgeAt(s, k) * vault + 0.7 * bump(k, 0.08) * vault) * deep;
    // Inside the hook the roof follows the slices.
    skullRows(s, r);
    const f = lift / Math.max(1, Math.hypot(r[1] - r[3], r[2] - r[4]));
    // The notch and cusp fade out toward the middle.
    const level = (r[4] - tmp.y) * ease(0.85, 0.6, ak);
    return out.set(tmp.x * k, tmp.y + level + (r[2] - r[4]) * f, tmp.z + (r[1] - r[3]) * f);
  };
  const lining = (
    s0: number,
    s1: number,
    k0: number,
    k1: number,
    cols: number,
    rows: number,
    hard: boolean,
  ) =>
    h.sheet(
      cols,
      rows,
      (u, v, d) => {
        const s = mix(s0, s1, v);
        const k = mix(k0, k1, u);
        roof(s, k, d.p);
        const ridge = ridgeAt(s, k);
        if (hard) {
          d.kind = HORN;
          d.c.copy(beak).multiplyScalar(0.8);
          d.open = 0.6;
        } else {
          d.kind = WET;
          d.c
            .copy(maw)
            .lerp(flesh, ridge * 0.8)
            .lerp(throat, ease(5, 1.5, s) * 0.7);
          d.open = mix(1, 0.7, ease(7, 2, s)) * (0.55 + 0.45 * ridge);
        }
        d.uv(k * 10, s * 3.5);
      },
      (p, o) => o.set(-p.x * 0.3, -1, p.z > 20 ? -1 : -0.2),
    );
  lining(1, 11, -0.8, 0.8, 20, 64, false);
  lining(1, 11, -1, -0.8, 3, 64, true);
  lining(1, 11, 0.8, 1, 3, 64, true);
  lining(11, S_END - 0.3, -1, 1, 6, 12, true);

  // Gums and teeth follow the level line of each jaw.
  const level = (
    rows: typeof skullRows,
    s: number,
    side: number,
    inset: number,
    dy: number,
    out: Vector3,
  ) => {
    rows(s, r);
    const w = r[5];
    return out.set(side * (w - Math.min(inset, w * 0.4)), r[4] + dy, r[3]);
  };
  const gums = (
    rows: typeof skullRows,
    s0: number,
    s1: number,
    inset: number,
    dy: number,
    g: number,
  ) => {
    for (const side of [-1, 1]) {
      const pts: number[][] = [];
      for (let i = 0; i <= 10; i++) {
        level(rows, mix(s0, s1, i / 10), side, inset, dy, tmp);
        pts.push([
          tmp.x,
          tmp.y,
          tmp.z,
          g * (i === 0 || i === 10 ? 0.4 : 1 + 0.1 * Math.sin(i * 2)),
        ]);
      }
      h.tube(
        pts,
        8,
        24,
        (d, t) => {
          d.kind = WET;
          d.c.copy(flesh).lerp(maw, 1 - t);
          d.open = mix(0.6, 1, t);
        },
        (t) => 1 + 0.1 * Math.sin(t * 44),
      );
    }
  };
  const teeth = (
    rows: typeof skullRows,
    list: number[][],
    inset: number,
    dy: number,
    way: number,
  ) => {
    for (const side of [-1, 1])
      for (const [s, len, g] of list)
        tooth(
          h,
          level(rows, s + rr(-0.15, 0.15), side, inset, dy, new Vector3()),
          V(side * rr(-0.3, 0.08), way, rr(-0.3, 0.35)).normalize(),
          V(rr(-0.3, 0.3), 0, -1).normalize(),
          len * rr(0.85, 1.2),
          g * rr(0.85, 1.15),
          rand() < 0.22 ? 1 : 0,
          rand,
        );
  };
  gums(skullRows, 3, 10.4, 3.4, 2.2, 1.2);
  // station, length, girth
  teeth(
    skullRows,
    [
      [4.4, 2.8, 1],
      [5.3, 4.2, 1.3],
      [6.1, 2.6, 1],
      [7, 5, 1.45],
      [7.8, 3.2, 1.1],
      [8.7, 6.4, 1.7],
      [9.7, 4.4, 1.35],
      [10.4, 3.2, 1.1],
    ],
    3.4,
    1.4,
    -1,
  );

  for (const s of [-1, 1]) {
    const P = (l: number[][]) => l.map(([x, ...q]) => [s * x, ...q]);
    // The brow: one heavy broken ridge that scowls down onto the beak and hoods the eye.
    beam(
      h,
      P([
        [4.8, 5.2, 15.5, 0.8, 0.8],
        [6.8, 5.9, 12, 2.4, 2.3],
        [9.8, 6.9, 9, 3.4, 3.1],
        [11.8, 8.1, 5.5, 3.5, 3.4],
        [12.5, 9.2, 0.5, 3.2, 3.2],
        [12.7, 10.1, -6, 2.6, 2.6],
        [13, 11, -15, 0.1, 0.1],
      ]),
      V(s, 0, 0.5),
      V(s * 0.45, 1, 0.1),
      browProf,
      {
        seed: 3 + s,
        wear: 0.9,
        steps: 48,
        chips:
          s > 0
            ? [
                [0.27, 0.035, 0.7],
                [0.5, 0.05, 0.9],
                [0.56, 0.025, 0.4],
                [0.72, 0.04, 0.6],
              ]
            : [
                [0.36, 0.05, 0.9],
                [0.2, 0.03, 0.5],
                [0.63, 0.04, 0.7],
              ],
      },
    );
    // The eye, small and dark under the brow, looking ahead.
    const fwd = V(s * LOOK.x, LOOK.y, LOOK.z);
    const ctr = V(s * EYE_AT.x, EYE_AT.y, EYE_AT.z);
    const ax = new Vector3().crossVectors(V(0, 1, 0), fwd).normalize();
    const ay = new Vector3().crossVectors(fwd, ax);
    ax.applyAxisAngle(fwd, s * 0.35);
    ay.applyAxisAngle(fwd, s * 0.35);
    const at = (d: Dot, x: number, y: number, o: number) =>
      d.p.copy(ctr).addScaledVector(ax, x).addScaledVector(ay, y).addScaledVector(fwd, o);
    const lid = (a: number) => {
      const l = Math.sin(a);
      return l * (0.35 + 0.65 * Math.abs(l)) * (l > 0 ? 0.6 : 0.9);
    };
    const W = 2.1,
      H = 0.95;
    h.sheet(
      20,
      5,
      (u, v, d) => {
        const a = u * tau;
        const x = W * v * Math.cos(a),
          y = H * v * lid(a);
        at(d, x, y, 0.35 * (1 - v * v));
        d.kind = EYE;
        d.uv(x * 0.8, y * 0.8 + 0.05);
        d.tint("#7c5232");
      },
      (_p, o) => o.copy(fwd),
      true,
    );
    h.sheet(
      20,
      4,
      (u, v, d, _i, j) => {
        const a = u * tau;
        const k = [0.97, 1.1, 1.3, 1.6, 2.1][j];
        at(
          d,
          W * k * Math.cos(a),
          H * (lid(a) * k + Math.sin(a) * v * 1.6),
          [0.1, 0.4, 0.35, -0.1, -2][j],
        );
        d.c.copy(tones.dark).lerp(tones.hide, v * 0.6);
        d.open = 0.35 + v * 0.35;
        d.uv(u * 8, v * 2);
      },
      (_p, o) => o.copy(fwd),
      true,
    );
  }

  // The sheath of the beak is laid in overlapping plates of horn.
  const beakCoat = coat(bare, 9, 0.4, V(0, 2, 16), 0.1);
  scale(h, beakCoat, 13.5, 10.2, -0.3, 0.3, { lift: 0.8, seed: 201, point: 0.4 });
  scale(h, beakCoat, 11.4, 7.6, -0.36, 0.36, { lift: 1, seed: 202, point: 0.4 });
  for (const s of [-1, 1]) {
    scale(h, beakCoat, 12.8, 9.6, s * 0.45, s * 0.8, {
      lift: 0.6,
      seed: 210 + s,
      point: 0.4,
      skew: 0.6,
    });
    scale(h, beakCoat, 9.2, 6.6, s * 0.1, s * 0.4, { lift: 0.8, seed: 230 + s, point: 0.4 });
  }

  // Layers of armour grow back from the brow toward the neck.
  const grow = (on: typeof skullCoat, z: number, a: number, o: Layer, drift = 0.03) =>
    layer(h, bedOn(on, z, a, z - 10, a + Math.sign(a) * drift, 16, 0.2), { rag: 0.8, ...o });
  const crown: [number, number, number, number, number][] = [
    // z, arc, length, half width, lift
    [14, 0, 13, 4.6, 1.2],
    [6, 0.03, 14, 6, 1.4],
    [-3, -0.03, 14, 7, 1.5],
  ];
  for (const [i, [z, a, len, wide, lift]] of crown.entries())
    grow(
      skullCoat,
      z,
      a,
      {
        len,
        wide,
        lift,
        thick: 1.8,
        seed: 31 + i,
        keel: 1.3,
        point: 0.35,
        skew: 0.15 * (i - 1),
        slant: 0,
      },
      0,
    );
  for (const s of [-1, 1]) {
    const sd = s > 0 ? 50 : 80;
    const g = (
      z: number,
      a: number,
      o: Omit<Layer, "seed" | "thick"> & { thick?: number },
      k: number,
    ) => grow(skullCoat, z, s * a, { thick: 1.7, seed: sd + k, ...o });
    g(9, 0.22, { len: 12, wide: 4, lift: 1.2 }, 0);
    g(1, 0.24, { len: 13, wide: 5, lift: 1.4 }, 1);
    g(-8, 0.22, { len: 13, wide: 5.6, lift: 1.5 }, 2);
    g(-3, 0.42, { len: 12, wide: 3.6, lift: 1.3 }, 3);
    g(-10, 0.5, { len: 12, wide: 4.2, lift: 1.4 }, 4);
    g(-9, 0.74, { len: 11, wide: 3.4, lift: 1.3 }, 5);
  }

  // The throat: wet folds stretched between the jaws around the back of the mouth.
  let hold = 0;
  h.bind = (_p, o) => {
    o[0] = B.jaw;
    o[1] = B.head;
    o[2] = hold;
  };
  h.sheet(
    48,
    12,
    (u, v, d) => {
      hold = 1 - v;
      const a = (u - 0.5) * Math.PI;
      const c = Math.cos(a),
        sn = Math.sin(a);
      const deep = Math.sin(Math.PI * v);
      const fold = Math.sin(u * 40 + v * 3) * 0.9 + 0.6 * Math.sin(v * 12 + u * 9);
      const z = 5 - 4.5 * Math.max(0, c) ** 0.8 - 2.5 * deep + fold * deep;
      const x = sn * (10 - 2.5 * deep - fold * 0.6 * deep);
      const y = mix(-7, 3, v) - 1.2 * (1 - c);
      d.set(x, y, z);
      d.kind = WET;
      d.c
        .copy(maw)
        .lerp(flesh, clamp(fold) * 0.5)
        .lerp(throat, ease(0.6, 1, c) * (0.2 + 0.6 * deep));
      d.open = mix(1, 0.6, c * deep) * (0.75 + 0.25 * fold);
      d.uv(u * 30, v * 14);
    },
    (p, o) => o.set(-p.x, 0, 12 - p.z),
  );
  // Skin at the corners of the mouth, folded and torn along its front edge.
  for (const s of [-1, 1]) {
    for (let l = 0; l < 2; l++) {
      const ph = s * 3 + l * 7;
      h.sheet(
        12,
        18,
        (u, v, d) => {
          hold = 1 - v;
          const mid = Math.sin(Math.PI * v);
          // The front edge sags back between the jaws and is notched by tears.
          const tear =
            Math.max(0, noise(v * 6 + ph, 1.3)) * 3 +
            3 * Math.max(0, 1 - Math.abs(v - 0.4 - l * 0.2) / 0.08) +
            2 * Math.max(0, 1 - Math.abs(v - 0.68 + l * 0.4) / 0.06);
          const front = mix(8, 10, l) - 3.5 * mid - tear * mid;
          const z = mix(-3, front, u);
          const fold = Math.sin(u * 11 + v * 2.5 + ph) * 0.9 * mid;
          const x = 10.4 - l * 1.4 - Math.max(0, z - 3) * 0.45 + fold - 0.6 * mid;
          d.set(s * x, mix(-4.6, -0.6, v), z);
          d.kind = WET;
          d.c.copy(l ? maw : flesh).lerp(throat, 0.5 * (1 - u));
          d.open = (0.75 + 0.25 * u) * (0.75 + 0.25 * fold);
          d.uv(u * 10, v * 14);
        },
        (_p, o) => o.set(s, 0, 0.3),
      );
    }
    // Sinews stretched across the corner.
    for (let l = 0; l < 3; l++) {
      const z0 = 4.5 + l * 2,
        x0 = 10.2 - (z0 - 3) * 0.45 - 0.2;
      h.tube(
        [
          [s * x0, -4.8, z0 + 1, 0.9],
          [s * (x0 - 0.3), -3.6, z0, 0.5 - l * 0.1],
          [s * (x0 - 0.3), -1.8, z0 - 0.3, 0.5 - l * 0.1],
          [s * x0, -0.4, z0 + 0.5, 0.9],
        ],
        6,
        8,
        (d, t) => {
          hold = 1 - t;
          d.kind = WET;
          d.c.copy(flesh).lerp(maw, 0.4 * Math.sin(Math.PI * t));
          d.open = 1;
        },
      );
    }
  }

  h.on(B.jaw);
  const jawPaint = (s: number, a: number, d: Dot) => {
    const t = Math.abs(a);
    jaw(s, a, d.p);
    const n = noise(Math.abs(d.p.x) * 0.25 + 4, d.p.y * 0.25, d.p.z * 0.2);
    const hard = ease(3.8, 5.2, s + 0.4 * n + (0.5 - t) * 1.2);
    d.kind = s >= split ? SLATE : mix(HIDE, HORN, hard);
    d.c
      .copy(tones.hide)
      .lerp(tones.belly, 0.5 * (1 - ease(0.2, 0.6, t)))
      .lerp(beak, hard)
      .multiplyScalar(1 + 0.1 * n);
    if (s >= split) d.c.multiplyScalar(t > 0.8 ? 1.3 : t > 0.6 ? 1.4 : t > 0.4 ? 1.05 : 0.85);
    const worn = clamp(
      ease(10, 13, s) * 0.85 + bump(t - 0.6, 0.06) * hard * 0.6 + ease(0.92, 1, t) * hard * 0.5,
    );
    d.c.lerp(beakTip, worn * 0.3);
    d.wear = worn;
    d.open = mix(0.5, 1, ease(0, 1.5, s)) * (1 - 0.5 * ease(0.7, 0.95, t));
    d.uv(t * 14 + (a < 0 ? 30 : 0), s * 3.5);
  };
  const outJ = (p: Vector3, o: Vector3) => o.set(p.x, p.y + 3, (p.z - 8) * 0.4);
  split = 99;
  sheath(h, 0, 5, 16, [0, 1], [15], jawPaint, outJ);
  split = 0;
  sheath(h, 5, J_END, 40, [0, 0.4, 0.6, 0.8, 1], [4, 2, 2, 2], jawPaint, outJ);

  // Floor of the mouth, inside a thick rim of horn.
  const floor = (
    s0: number,
    s1: number,
    k0: number,
    k1: number,
    cols: number,
    rows: number,
    hard: boolean,
  ) =>
    h.sheet(
      cols,
      rows,
      (u, v, d) => {
        const s = mix(s0, s1, v);
        jaw(s, 1, tmp);
        jawRows(s, r);
        const k = mix(k0, k1, u);
        const ak = Math.abs(k);
        const deep = 1 - ease(9, 10.3, s);
        const f =
          ((1.6 * ease(0.9, 0.82, ak) + 3 * Math.max(0, 1 - (k / 0.8) ** 2) ** 0.6) * deep) /
          Math.max(1, Math.hypot(r[1] - r[3], r[2] - r[4]));
        const fold = hard ? 0 : 0.35 * Math.sin(s * 9 + k * 4) * deep * (1 - ease(0.7, 0.82, ak));
        const lv = (r[4] - tmp.y) * ease(0.9, 0.6, ak);
        d.set(tmp.x * k, tmp.y + lv + (r[2] - r[4]) * f + fold, tmp.z + (r[1] - r[3]) * f);
        if (hard) {
          d.kind = HORN;
          d.c.copy(beak).multiplyScalar(1.1);
          d.wear = 0.4;
          d.open = 0.8;
        } else {
          d.kind = WET;
          d.c.copy(maw).lerp(throat, ease(6, 1.5, s) * 0.8);
          d.open = mix(1, 0.45, ease(7, 2, s)) * (0.8 + fold * 0.5);
        }
        d.uv(k * 10, s * 3.5);
      },
      (_p, o) => o.set(0, 1, 0.2),
    );
  floor(1, 10.3, -0.82, 0.82, 14, 36, false);
  floor(1, 10.3, -1, -0.82, 3, 36, true);
  floor(1, 10.3, 0.82, 1, 3, 36, true);
  floor(10.3, J_END - 0.3, -1, 1, 6, 8, true);
  // A thick tongue with a groove down its middle.
  h.tube(
    [
      [0, -6, -8, 4.5],
      [0, -4.8, -2, 5.4],
      [0, -4.1, 4, 5],
      [0.3, -3.8, 9.5, 4],
      [0.6, -3.8, 13.5, 2.9],
      [0.8, -4.1, 16.2, 1.6],
      [0.9, -4.5, 17.2, 0.2],
    ],
    16,
    20,
    (d, t, a) => {
      d.kind = WET;
      const groove = bump(Math.atan2(Math.sin(a), Math.cos(a)), 0.2);
      d.c
        .copy(flesh)
        .lerp(maw, 0.3 + groove * 0.5)
        .lerp(throat, 1 - ease(0.05, 0.4, t));
      d.open = mix(0.5, 1, ease(0.1, 0.5, t)) * (1 - 0.3 * groove);
    },
    (t, a) => {
      const w = Math.atan2(Math.sin(a), Math.cos(a));
      return 0.62 + 0.5 * Math.abs(Math.sin(a)) - 0.1 * bump(w, 0.25) + 0.03 * Math.sin(t * 34);
    },
  );
  gums(jawRows, 3, 10, 2.5, -1.6, 1.15);
  teeth(
    jawRows,
    [
      [4.6, 2.8, 1],
      [5.5, 4, 1.3],
      [6.3, 2.6, 1],
      [7.2, 4.4, 1.35],
      [8.1, 3, 1.1],
      [9.2, 5.6, 1.6],
    ],
    2.5,
    -1,
    1,
  );
  const chinCoat = coat(jaw, 7, 0.5, V(0, -5, 13), 0.1);
  for (const side of [-1, 1]) {
    const sd = side > 0 ? 120 : 150;
    scale(h, chinCoat, 11, 7.6, side * 0.25, side * 0.7, { lift: 0.7, seed: sd + 10, point: 0.4 });
    scale(h, chinCoat, 8.6, 5.2, side * 0.2, side * 0.68, {
      lift: 0.9,
      seed: sd + 11,
      point: 0.35,
      skew: 0.6,
    });
    grow(jawCoat, 6, side * 0.55, { len: 12, wide: 3.6, lift: 1.1, thick: 1.6, seed: sd + 1 });
    grow(jawCoat, -3, side * 0.5, { len: 12, wide: 4, lift: 1.3, thick: 1.6, seed: sd + 2 });
  }

  // Kelp hangs from under the back of the jaw.
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1;
    jaw(rr(1.5, 3.5), s * 0.45, tmp);
    strands.push({
      on: B.jaw,
      at: tmp.clone().applyMatrix4(fitted).sub(JAW),
      out: V(s, 0, 0),
      len: rr(6, 10),
      wide: rr(0.6, 0.9),
      seed: 10 + i,
    });
  }
  h.move(first, fitted);
  // Keep spurs and slabs near the box of the head.
  const { x: wide, y: high } = whole;
  for (let k = first; k < h.count; k++) {
    const x = h.pos[k * 3],
      y = h.pos[k * 3 + 1];
    h.pos[k * 3] = Math.sign(x) * softly(Math.abs(x), wide + 1);
    h.pos[k * 3 + 1] = Math.sign(y) * softly(Math.abs(y), high - 0.5);
  }
  h.move(first, rest[B.head]);
}
