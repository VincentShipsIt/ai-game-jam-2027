import type { Color } from "three";
import {
  blend,
  clamp,
  crease,
  type Form,
  mix,
  noise,
  type P,
  path,
  type Stuff,
  ss,
} from "./breakpalm-form";
import {
  BONE,
  GAP,
  GUM,
  KELP,
  KELP2,
  OLD_BONE,
  SCAR,
  SLATE,
  SLATE2,
  TOOTH,
} from "./breakpalm-hide";

export const add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: P, b: P): P => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: P): P => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** A surface: the point at (x, y) in metres, lifted `lift` off it. */
export type Surf = (x: number, y: number, lift: number) => P;

export interface Shingle {
  /** Middle of the root. */
  x: number;
  y: number;
  /** Half width and length. */
  w: number;
  len: number;
  /** Which way it grows, in radians from -y toward +x. */
  dir?: number;
  /** Height of the free edge over the surface. */
  lift: number;
  thick?: number;
  /** 0 square, 1 pointed. */
  point?: number;
  /** Height of the ridge down its middle. */
  keel?: number;
  seed: number;
  c?: string | Color;
  /** 1 for bone, 0 for slate. */
  bone?: number;
  wear?: number;
  /** Sinks the root this far. */
  sink?: number;
}

/**
 * One thick slab of slate-hard hide, cut in a few clear planes. Its root is buried, its free edge
 * stands off and ends in a chipped, bevelled wall, with darkness under it.
 */
export function shingle(f: Form, at: Surf, o: Shingle) {
  const dir = o.dir ?? 0;
  const dx = Math.sin(dir),
    dy = -Math.cos(dir);
  const thick = o.thick ?? o.lift * 0.7;
  const point = o.point ?? 0.5;
  const keel = o.keel ?? thick * 0.6;
  const seed = o.seed;
  const bone = o.bone ?? 0;
  const tone = o.c ?? blend(SLATE, SLATE2, noise(seed * 3.1, 0.5) * 0.6 + 0.5);
  const light = 0.85 + 0.3 * (noise(seed * 1.7, 7.5) * 0.5 + 0.5);
  const rnd = (k: number) => noise(seed * 5.3 + k * 1.37, k * 0.71 + 0.3);
  const skew = rnd(1) * 0.5;
  const sink = o.sink ?? 0.6;
  const P3 = (u: number, v: number, d: number): P => {
    const a = u * o.w,
      b = v * o.len;
    return at(o.x - dy * a + dx * b, o.y + dx * a + dy * b, d);
  };
  // Outline of the top, clockwise from the left of the root.
  const sh = 0.62 - point * 0.15;
  const tipW = mix(0.75, 0.12, point);
  const ring: [number, number][] = [
    [-0.7, 0],
    [-1, sh * (0.8 + rnd(2) * 0.3)],
    [-mix(0.9, 0.55, point) + skew * 0.3, mix(0.92, 0.8, point) + rnd(3) * 0.12],
    [-tipW * 0.5 + skew * 0.5, 1 + rnd(4) * 0.1],
    [tipW * 0.6 + skew * 0.5, 0.97 + rnd(5) * 0.14],
    [mix(0.9, 0.55, point) + skew * 0.3, mix(0.9, 0.78, point) + rnd(6) * 0.12],
    [1, sh * (0.8 + rnd(7) * 0.3)],
    [0.7, 0],
  ];
  const h = (v: number) => mix(-sink, o.lift, clamp(v, 0, 1.2) ** 0.9);
  const bev = Math.min(0.16, (thick * 0.5) / o.w);
  const bevV = Math.min(0.12, (thick * 0.5) / o.len);
  // One battered corner folds down into the shadow of the leaf below.
  const bent = skew < 0 ? 3 : 4;
  const inner = ring.map(([u, v], i) =>
    P3(u * (1 - bev), v - bevV * v, h(v) - (i === bent ? 0.68 * thick : 0)),
  );
  const outer = ring.map(([u, v], i) =>
    P3(u, v, h(v) - thick * (i === bent ? 0.96 : 0.43 + 0.32 * rnd(20 + i))),
  );
  const foot = ring.map(([u, v]) => P3(u * 0.96, v * 0.98, h(v) - thick * 1.22));
  const k0 = P3(skew * 0.3, 0.15, h(0.15) + keel * 0.4);
  const k1 = P3(skew * 0.5, 0.62, h(0.62) + keel);
  const inside = P3(0, 0.5, h(0.5) - thick - 3);
  const core = P3(0, 0.5, h(0.5) - thick * 0.6);
  const wear = o.wear ?? 0.2;
  const S = (c: string | Color, l: number, ao: number, w: number, v: number): Stuff => ({
    c,
    l: l * light,
    shell: bone ? 0 : -1,
    bone,
    ao,
    wear: w,
    wet: 0.8,
    ring: v * o.len * 0.8 + seed,
  });
  const topS = (v: number, k = 1) =>
    S(tone, mix(0.55, 1.05, clamp(v)) * k, mix(0.3, 1.1, ss(0.1, 0.8, v)), wear * v, v);
  const uvOf = (u: number, v: number): [number, number] => [u * o.w + seed * 3, v * o.len + seed];
  const rim = blend(tone, bone ? BONE : "#a4a599", 0.23);
  const dark = blend(tone, GAP, 0.7);
  // Top: two long planes either side of the keel and a few at the tip.
  const face = (ids: number[], from: 0 | 1 | 2, k: number) => {
    const pts = ids.map((i) => inner[i]);
    const st = ids.map((i) => topS(ring[i][1], k));
    const uv = ids.map((i) => uvOf(...ring[i]));
    const K = [k0, k1];
    const KS = [topS(0.15, k * 1.05), topS(0.62, k * 1.1)];
    const KU = [uvOf(0, 0.15), uvOf(0, 0.62)];
    if (from === 2)
      f.facet([K[0], ...pts, K[1]], [KS[0], ...st, KS[1]], inside, [KU[0], ...uv, KU[1]]);
    else f.facet([K[from], ...pts], [KS[from], ...st], inside, [KU[from], ...uv]);
  };
  face([0, 1], 2, 1.12);
  face([1, 2], 1, 1.12);
  face([2, 3], 1, 1.08);
  face([3, 4], 1, 1.12);
  face([4, 5], 1, 1.05);
  face([5, 6], 1, 0.82);
  face([6, 7], 2, 0.82);
  face([7, 0], 0, 0.8);
  for (let i = 0; i < 7; i++) {
    const j = i + 1;
    const v = (ring[i][1] + ring[j][1]) / 2;
    const chip = rnd(10 + i) * 0.5 + 0.5;
    const e = S(blend(tone, rim, 0.4 + chip * 0.6), 1.1, mix(0.6, 1.2, v), wear * chip, v);
    f.facet([inner[i], inner[j], outer[j], outer[i]], [e], inside);
    f.facet(
      [outer[i], outer[j], foot[j], foot[i]],
      [
        S(tone, 0.62, 0.58, 0, v),
        S(tone, 0.62, 0.58, 0, v),
        S(dark, 0.6, 0.15, 0, v),
        S(dark, 0.6, 0.15, 0, v),
      ],
      core,
    );
  }
  const under = S(dark, 0.7, 0.2, 0, 0);
  const above = P3(0, 0.5, h(0.5) + 5);
  f.facet([foot[0], foot[1], foot[6], foot[7]], [under], above);
  f.facet([foot[1], foot[2], foot[5], foot[6]], [under], above);
  f.facet([foot[2], foot[3], foot[4], foot[5]], [under], above);
}

/** Rows of overlapping slabs over a patch. `keep` may refuse a slab. */
export function shingles(
  f: Form,
  at: Surf,
  rand: () => number,
  o: {
    x0: number;
    x1: number;
    y0: number;
    y1: number;
    w: number;
    len: number;
    lift: number;
    dir?: number | ((x: number, y: number) => number);
    point?: number;
    c?: string | Color;
    wear?: number;
    thick?: number;
    keep?: (x: number, y: number) => boolean | number;
  },
) {
  const stepX = o.w * 1.75,
    stepY = o.len * 0.62;
  const nx = Math.max(1, Math.round((o.x1 - o.x0) / stepX)),
    ny = Math.max(1, Math.round((o.y1 - o.y0) / stepY));
  let seed = rand() * 100;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = mix(o.x0, o.x1, (i + 0.5 + (j % 2 ? 0.25 : -0.25) + (rand() - 0.5) * 0.3) / nx);
      const y = mix(o.y0, o.y1, (j + 0.5 + (rand() - 0.5) * 0.35) / ny);
      const k = o.keep ? o.keep(x, y) : 1;
      const size = (0.85 + rand() * 0.35) * Number(k);
      const turn = (rand() - 0.5) * 0.35;
      const lift = o.lift * (0.75 + rand() * 0.5);
      const pt = (o.point ?? 0.5) * (0.6 + rand() * 0.8);
      seed += 1.618;
      if (size < 0.2) continue;
      shingle(f, at, {
        x,
        y,
        w: o.w * size,
        len: o.len * size,
        dir: (typeof o.dir === "function" ? o.dir(x, y) : (o.dir ?? 0)) + turn,
        lift: lift * Math.min(1, size),
        thick: o.thick,
        point: Math.min(1, pt),
        seed,
        sink: o.lift * 0.7,
        c: o.c,
        wear: o.wear,
      });
    }
}

/** A blade of kelp hanging along a path: narrow stalk, broad ruffled leaf, torn tip. */
export function kelp(f: Form, pts: P[], width: number, face: P, rand: () => number, steps = 10) {
  const walk = path(pts);
  const seed = rand() * 50;
  const tone = blend(KELP, KELP2, rand());
  const twist = (rand() - 0.5) * 2.2;
  const torn = rand() < 0.3;
  f.grid(
    2,
    steps,
    (u, t) => {
      const c = walk(t) as P;
      const T = unit(sub(walk(Math.min(1, t + 0.03)) as P, walk(Math.max(0, t - 0.03)) as P));
      let S = unit(cross(T, face));
      const N = cross(S, T);
      const a = twist * t + 0.4 * Math.sin(t * 5 + seed);
      S = add([S[0] * Math.cos(a), S[1] * Math.cos(a), S[2] * Math.cos(a)], N, Math.sin(a));
      const M = cross(S, T);
      const w = width * (0.25 + 0.75 * ss(0, 0.25, t)) * (torn ? 1 - 0.4 * t : 1 - t ** 3 * 0.95);
      const e = u * 2 - 1;
      const ruffle = Math.sin(t * 22 + seed + e * 2) * width * 0.22 * Math.abs(e);
      const p = add(add(c, S, e * w), M, ruffle + (1 - Math.abs(e)) * width * 0.25);
      return [
        p,
        {
          c: blend(tone, "#2a3018", (1 - t) * 0.5),
          bone: -1,
          soft: true,
          l: 0.8 + t * 0.5 + (e ? 0.1 : -0.1),
          ao: mix(0.4, 1.05, ss(0, 0.5, t)),
          wet: 1,
        },
      ];
    },
    { inside: add(pts[0], face, -50) },
  );
}

/** A hanging strand from `root`, pushed out along `out` before it falls. */
export function hang(root: P, out: P, len: number, rand: () => number, fall: P = [0, -1, 0]): P[] {
  const sway: P = [(rand() - 0.5) * len * 0.25, 0, (rand() - 0.5) * len * 0.25];
  const ph = rand() * 6;
  return [0, 0.2, 0.45, 0.7, 1].map((t) => {
    const k = 1 - (1 - t) ** 3;
    const p = add(add(root, out, k), fall, len * t ** 1.1);
    return add(p, sway, Math.sin(t * 4 + ph) * t);
  });
}

/** One tooth. `dir` is where it points, `back` the way its tip hooks. */
export function tooth(
  f: Form,
  root: P,
  dir: P,
  back: P,
  len: number,
  r: number,
  rand: () => number,
  broken = false,
) {
  const D = unit(dir),
    B = unit(back);
  const hook = len * (0.12 + rand() * 0.2);
  const tone = 0.65 + rand() * 0.4;
  const L = broken ? len * 0.45 : len;
  const at = (t: number, k: number) => [
    ...add(add(root, D, L * t), B, hook * Math.max(0, t) ** 2),
    r * k,
    r * k * 0.8,
  ];
  f.tube(
    broken
      ? [at(-0.3, 1.05), at(0.3, 0.95), at(0.9, 0.7), at(1, 0.3)]
      : [at(-0.25, 1.1), at(0.15, 1), at(0.5, 0.72), at(0.8, 0.38), at(1, 0.03)],
    7,
    5,
    (t) => ({
      c: blend(blend(GUM, "#5e4a38", ss(0.1, 0.35, t)), TOOTH, ss(0.35, 0.85, t)),
      l: tone,
      bone: 1,
      ao: mix(0.35, 1.1, ss(0.15, 0.7, t)),
      wet: 0.8,
    }),
    { up: B },
  );
}

/** A row of uneven teeth along a gum line. `at(t)` gives root, direction and hook. */
export function teeth(
  f: Form,
  n: number,
  at: (t: number) => { root: P; dir: P; back: P; size: number },
  rand: () => number,
  r = 0.27,
) {
  for (let i = 0; i < n; i++) {
    const t = clamp((i + 0.5 + (rand() - 0.5) * 0.5) / n);
    const q = at(t);
    const roll = rand();
    const len = q.size * (0.6 + rand() ** 1.3 * 0.9);
    const lean: P = [(rand() - 0.5) * 0.5, (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.5];
    tooth(
      f,
      q.root,
      add(unit(q.dir), lean),
      q.back,
      len,
      len * r * (0.85 + rand() * 0.3),
      rand,
      roll < 0.2,
    );
  }
}

/** A heavy ridge of bone along a path, with a sharp crest. */
export function ridge(
  f: Form,
  pts: number[][],
  up: P,
  o: { sides?: number; steps?: number; seed?: number; dark?: number; box?: number } = {},
) {
  const seed = o.seed ?? 1;
  f.tube(
    pts,
    o.sides ?? 10,
    o.steps ?? 14,
    (t, a) => {
      const top = Math.cos(a);
      const n = noise(t * 6 + seed, a, seed);
      return {
        c: blend(
          blend(OLD_BONE, "#3c3d3f", (o.dark ?? 0.4) + 0.2 + n * 0.3),
          BONE,
          ss(0.5, 1, top) * 0.55 + t * 0.15,
        ),
        bone: 1,
        ao: mix(0.35, 1.15, ss(-0.6, 0.9, top)),
        wear: 0.1 + 0.3 * Math.max(0, top),
        wet: 0.4,
      };
    },
    {
      up,
      box: o.box ?? 3.2,
      shape: (t, a) =>
        1 +
        0.3 * crease(Math.sin(a / 2) * 2, 0.8) +
        0.08 * noise(t * 9 + seed, Math.cos(a) * 2, seed) +
        0.06 * ((t * 7 + seed) % 1),
    },
  );
}

/** A raised, pale scar across skin. */
export function scar(f: Form, pts: P[], w: number, face: P) {
  const n = pts.length - 1;
  f.tube(
    pts.map((p, i) => [
      ...p,
      w * (0.15 + Math.sin((Math.PI * i) / n)),
      w * 0.5 * (0.2 + Math.sin((Math.PI * i) / n)),
    ]),
    5,
    n * 3,
    () => ({ c: blend(SCAR, "#6e5a5a", 0.35), raw: -1, ao: 0.95 }),
    { up: face },
  );
}

/**
 * A thick blade of slate or bone swept along a spine: [x, y, z, half width, half thickness].
 * `up` is the side that faces out. The top carries a keel and the edges are cut sharp.
 */
export function blade(
  f: Form,
  pts: number[][],
  up: P,
  o: {
    c?: string | Color;
    bone?: number;
    seed?: number;
    steps?: number;
    wear?: number;
    keel?: number;
    jag?: number;
    l?: number;
  } = {},
) {
  const walk = path(pts);
  const seed = o.seed ?? 1;
  const steps = o.steps ?? 8;
  const bone = o.bone ?? 0;
  const tone = o.c ?? (bone ? OLD_BONE : blend(SLATE, SLATE2, noise(seed * 3.1, 0.5) * 0.6 + 0.5));
  const keel = o.keel ?? 0.5;
  const jag = o.jag ?? 0.15;
  // Section: across, up, kind (0 top, 1 edge, 2 under).
  const S: [number, number, number][] = [
    [0, -0.8, 2],
    [-0.7, -0.7, 2],
    [-1, -0.25, 1],
    [-0.93, 0.25, 1],
    [-0.55, 0.7, 0],
    [0, 1 + keel, 0],
    [0.55, 0.7, 0],
    [0.93, 0.25, 1],
    [1, -0.25, 1],
    [0.7, -0.7, 2],
    [0, -0.8, 2],
  ];
  const frames: { c: P; s: P; n: P; w: number; h: number }[] = [];
  let N = unit(up);
  for (let j = 0; j <= steps; j++) {
    const t = j / steps;
    const q = walk(t);
    const T = unit(
      sub(
        walk(Math.min(1, t + 0.02)).slice(0, 3) as P,
        walk(Math.max(0, t - 0.02)).slice(0, 3) as P,
      ),
    );
    const s = unit(cross(N, T));
    N = cross(T, s);
    const bite = 1 - jag * Math.max(0, noise(seed * 7 + j * 1.7, 0.3) + 0.3);
    frames.push({
      c: [q[0], q[1], q[2]],
      s,
      n: N,
      w: Math.max(0.02, q[3]) * bite,
      h: Math.max(0.02, q[4]),
    });
  }
  // Built along the spine in rows across, so that the keel and edges stay sharp.
  const order = S.length - 1;
  f.grid(
    steps,
    order,
    (t, _v, j, i) => {
      const fr = frames[j];
      const [a, b, k] = S[i];
      const p = add(add(fr.c, fr.s, a * fr.w), fr.n, b * fr.h);
      const chip = noise(seed + t * 5, i) * 0.5 + 0.5;
      const c =
        k === 2
          ? blend(tone, GAP, 0.6)
          : k === 1 || i === 5
            ? blend(tone, bone ? BONE : "#aaa99a", 0.3 + 0.3 * chip)
            : tone;
      return [
        p,
        {
          c,
          l: (o.l ?? 1) * mix(0.7, 1.1, t),
          shell: bone ? 0 : -1,
          bone,
          ao: (k === 2 ? 0.35 : k === 1 ? 0.95 : 1.05) * mix(0.6, 1.1, ss(0, 0.5, t)),
          wear:
            k === 2
              ? 0
              : i === 3 || i === 7
                ? bone
                  ? 0.3 * chip
                  : -chip * 0.8
                : (o.wear ?? 0.25) * (0.5 + chip),
          wet: 0.8,
          ring: t * 8 + a + seed,
        },
      ];
    },
    {
      hard: [2, 3, 5, 7, 8],
      inside: (p) => {
        let best = frames[0].c,
          d = 1e9;
        for (const fr of frames) {
          const e = Math.hypot(fr.c[0] - p[0], fr.c[1] - p[1], fr.c[2] - p[2]);
          if (e < d) {
            d = e;
            best = fr.c;
          }
        }
        return best;
      },
    },
  );
}
