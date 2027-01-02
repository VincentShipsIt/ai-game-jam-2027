import { type Color, Vector3 } from "three";
import { random } from "../../sim/boxes";
import {
  clamp,
  type Dot,
  ease,
  type Hide,
  HORN,
  mix,
  noise,
  path,
  rgb,
  SLATE,
} from "./keelpicker-mesh";

/** A skin that armour can grow on. `s` runs along it and `a` around it. */
export type Skin = (s: number, a: number, out: Vector3) => Vector3;

export const tones = {
  hide: rgb("#454b56"),
  belly: rgb("#646b78"),
  shell: rgb("#353c48"),
  shellWarm: rgb("#454650"),
  slate: rgb("#464d59"),
  slateEdge: rgb("#a8956f"),
  worn: rgb("#b89a68"),
  horn: rgb("#3a404c"),
  hornTip: rgb("#b49c74"),
  tooth: rgb("#9c8e74"),
  dark: rgb("#0e1118"),
  gum: rgb("#3a1a1e"),
};

const p0 = new Vector3(),
  p1 = new Vector3(),
  p2 = new Vector3();

/** The outward direction of a skin. `flip` turns it over. */
export function normalOf(skin: Skin, s: number, a: number, out: Vector3, flip = 1, ds = 0.3) {
  skin(s, a, p0);
  skin(s + ds, a, p1).sub(p0);
  skin(s, a + 0.03, p2).sub(p0);
  return out.crossVectors(p2, p1).normalize().multiplyScalar(flip);
}

/** A skin together with the side that faces out. `inside` gives a point under any spot. */
export interface Coat {
  at: Skin;
  flip: number;
  ds: number;
}
export function coat(at: Skin, s: number, a: number, inside: Vector3, ds = 0.3): Coat {
  const p = at(s, a, new Vector3()).sub(inside);
  return { at, flip: normalOf(at, s, a, new Vector3(), 1, ds).dot(p) < 0 ? -1 : 1, ds };
}
export const outward = (c: Coat, s: number, a: number, out: Vector3) =>
  normalOf(c.at, s, a, out, c.flip, c.ds);

export interface Band {
  /** Where it is rooted and where its free edge lies. */
  from: number;
  to: number;
  /** The arc it covers. */
  a0: number;
  a1: number;
  /** How far the free edge stands off the skin. */
  lift: number;
  thick?: number;
  /** How far the middle of the free edge reaches past its ends. */
  bow?: number;
  /** Lobes along the free edge. */
  lobes?: number;
  lobe?: number;
  keel?: number;
  seed: number;
  cols?: number;
  rows?: number;
  color?: Color;
  edge?: Color;
  /** How much of the ends is rounded off. */
  round?: number;
  /** Pulls the free edge sideways, in radians. */
  lean?: number;
  wear?: number;
  /** Metres of texture per unit of `a`. */
  girth?: number;
  /** How far the root already stands out. */
  root?: number;
}

/** One band of armour that grows out of the skin and laps over the next. */
export function band(h: Hide, on: Coat, o: Band) {
  const skin = on.at;
  const rand = random(o.seed);
  const cols = o.cols ?? 20,
    rows = o.rows ?? 5;
  const thick = o.thick ?? 0.7,
    bow = o.bow ?? 0,
    lobes = o.lobes ?? 0,
    lobe = o.lobe ?? 0,
    round = o.round ?? 0.5,
    girth = o.girth ?? 10;
  const len = o.to - o.from;
  const color = o.color ?? tones.shell,
    edge = o.edge ?? tones.worn;
  const chips = Array.from({ length: 3 }, () => [rand(), 0.03 + rand() * 0.05, rand() * 0.16]);
  const phase = rand() * 50;
  const shade = 0.85 + rand() * 0.3;
  const n = new Vector3(),
    q = new Vector3();

  const reach = (u: number) => {
    const c = 2 * u - 1;
    let r = 1 + (bow * (1 - c * c)) / Math.abs(len);
    r -= round * 0.55 * Math.abs(c) ** 3;
    if (lobes)
      r += (lobe * (Math.abs(Math.cos(Math.PI * lobes * u + phase)) ** 0.7 - 0.6)) / Math.abs(len);
    r += 0.04 * noise(u * 7 + phase, phase);
    for (const [at, w, d] of chips) r -= d * Math.max(0, 1 - Math.abs(u - at) / w);
    return r;
  };
  const ends = Array.from({ length: cols + 1 }, (_, i) => reach(i / cols));
  const place = (u: number, v: number, off: number, i: number, out: Vector3) => {
    const c = 2 * u - 1;
    const s = o.from + len * v * ends[i];
    const a = mix(o.a0, o.a1, u) + (o.lean ?? 0) * v;
    const taper = 1 - ease(0.72, 1, Math.abs(c)) * 0.9;
    let rise =
      o.root === undefined
        ? mix(-1.1, o.lift, ease(0, 0.75, v) * 0.85 + v * 0.15)
        : mix(-0.8, o.root, ease(0, 0.2, v)) + (o.lift - o.root) * v;
    if (o.keel) {
      const k = lobes
        ? Math.abs(Math.cos(Math.PI * lobes * u + phase))
        : Math.max(0, 1 - Math.abs(c) * 3);
      rise += o.keel * k ** 3 * ease(0.1, 0.9, v);
    }
    rise = rise * taper - (1 - taper) * 1.2;
    skin(s, a, out);
    outward(on, s, a, n);
    return out.addScaledVector(n, rise + off);
  };
  const paint = (d: Dot, u: number, v: number, i: number) => {
    const s = o.from + len * v * ends[i];
    d.kind = HORN;
    d.uv(mix(o.a0, o.a1, u) * girth + phase, s);
    const grain = noise(u * 5 + phase, v * 2 + phase);
    d.c
      .copy(color)
      .lerp(tones.shellWarm, clamp(0.4 + grain * 0.6))
      .multiplyScalar(shade);
    d.open = mix(0.35, 1, ease(0.05, 0.6, v));
    d.wear = (o.wear ?? 0.5) * ease(0.7, 1, v) * clamp(0.6 + grain);
  };
  const mid = mix(o.a0, o.a1, 0.5);
  // The upper face.
  h.sheet(
    cols,
    rows,
    (u, v, d, i) => {
      const w = v < 1 ? v * 0.97 : 1;
      place(u, w, v < 1 ? 0 : -thick * 0.25, i, d.p);
      paint(d, u, w, i);
      if (v === 1) d.c.lerp(edge, 0.35 * (o.wear ?? 0.5) + 0.1);
    },
    (_p, out) => outward(on, mix(o.from, o.to, 0.5), mid, out),
  );
  // The worn edge, with its own hard corners.
  h.sheet(
    cols,
    1,
    (u, v, d, i) => {
      place(u, 1 - v * 0.02, -thick * (0.25 + v * 0.75), i, d.p);
      paint(d, u, 1, i);
      d.c.lerp(edge, 0.55 * (o.wear ?? 0.5) + 0.15).multiplyScalar(v ? 0.7 : 1);
      d.wear = (o.wear ?? 0.5) + 0.3;
      d.open = 1;
      d.v += v * thick;
    },
    (_p, out) => skin(o.to, mid, out).sub(skin(o.from, mid, q)),
  );
  // The underside, back into the skin.
  h.sheet(
    cols,
    1,
    (u, v, d, i) => {
      place(u, mix(0.98, 0.45, v), v ? -o.lift - 1.6 : -thick, i, d.p);
      paint(d, u, 0.2, i);
      d.c.multiplyScalar(0.5);
      d.open = 0.3;
      d.wear = 0;
    },
    (_p, out) =>
      outward(on, mix(o.from, o.to, 0.5), mid, out)
        .negate()
        .add(
          skin(o.to, mid, q)
            .sub(skin(o.from, mid, p2))
            .normalize(),
        ),
  );
}

/** Maps a spot on a slab to space: `l` metres along it, `w` across it and `up` off the skin. */
export type Bed = (l: number, w: number, up: number, out: Vector3) => Vector3;

/**
 * A bed on a skin. The slab is rooted at (s, a) and grows toward `to` (s, a).
 * `girth` is metres per unit of `a`.
 */
export function bedOn(
  on: Coat,
  s: number,
  a: number,
  s1: number,
  a1: number,
  girth: number,
  stiff = 0.5,
): Bed {
  const p = new Vector3(),
    q = new Vector3(),
    n = new Vector3();
  on.at(s, a, p);
  on.at(s1, a1, q);
  const ds = s1 - s,
    dw = (a1 - a) * girth;
  // Metres along the skin per unit of s.
  const perS = Math.max(0.05, on.at(s + on.ds, a, n).distanceTo(p) / on.ds);
  const dl = ds * perS;
  const len = Math.hypot(dl, dw) || 1;
  const ul = dl / len,
    uw = dw / len;
  const soft: Bed = (l, w, up, out) => {
    const ss = s + (l * ul - w * uw) / perS,
      aa = a + (l * uw + w * ul) / girth;
    on.at(ss, aa, out);
    return out.addScaledVector(outward(on, ss, aa, n), up);
  };
  // A slab keeps much of its own stiffness instead of draping over every bump.
  const o = soft(0, 0, 0, new Vector3());
  const L = soft(len, 0, 0, new Vector3()).sub(o);
  const U = soft(len * 0.5, 0, 1, new Vector3()).sub(soft(len * 0.5, 0, 0, new Vector3()));
  const Wd = soft(len * 0.5, 2, 0, new Vector3()).sub(soft(len * 0.5, -2, 0, new Vector3()));
  const hard = bedAt(o, L, U);
  // Keep the same handedness as the skin.
  const sg = hard(0, 1, 0, new Vector3()).sub(o).dot(Wd) < 0 ? -1 : 1;
  const m = new Vector3();
  return (l, w, up, out) => {
    soft(l, w, up, out);
    hard(l, w * sg, up, m);
    // Never sink a slab below the skin it grows on.
    const below = m.clone().sub(out).dot(U);
    if (below < 0) m.addScaledVector(U, -below);
    return out.lerp(m, stiff);
  };
}

/** A flat bed in space. */
export function bedAt(o: Vector3, along: Vector3, up: Vector3, bend = 0): Bed {
  const L = along.clone().normalize();
  const U = up.clone().addScaledVector(L, -up.dot(L)).normalize();
  const W = new Vector3().crossVectors(U, L);
  const O = o.clone();
  return (l, w, h, out) =>
    out
      .copy(O)
      .addScaledVector(L, l)
      .addScaledVector(W, w)
      .addScaledVector(U, h - bend * (l * l * 0.5 + w * w));
}

export interface Slab {
  len: number;
  /** Half width. */
  wide: number;
  thick: number;
  /** How high the free end stands off the bed. */
  lift: number;
  seed: number;
  /** 0 is a square chisel end, 1 a point. */
  point?: number;
  /** Height of the ridge. */
  keel?: number;
  /** Shifts the point sideways. */
  skew?: number;
  color?: Color;
  edge?: Color;
  wear?: number;
  /** How far the root is sunk. */
  sink?: number;
  /** Width of the root as a share of the full width. */
  root?: number;
  kind?: number;
}

/** One thick slab of split, slate-like armour with hard facets and a chipped, bevelled edge. */
export function slab(h: Hide, bed: Bed, o: Slab) {
  const rand = random(o.seed * 7 + 3);
  const rr = (a: number, b: number) => a + (b - a) * rand();
  const { len, wide, thick, lift } = o;
  const point = o.point ?? 0.6,
    keel = o.keel ?? thick * 0.8,
    skew = o.skew ?? rr(-0.2, 0.2),
    sink = o.sink ?? 1.2,
    root = o.root ?? 0.6,
    wear = o.wear ?? 0.7,
    kind = o.kind ?? SLATE;
  const color = (o.color ?? tones.slate).clone().multiplyScalar(rr(0.85, 1.15));
  const edge = o.edge ?? tones.slateEdge;
  const phase = rr(0, 50);
  const coarse = h.detail < 1;

  // Stations along the slab: share of length and share of width.
  const st: [number, number][] = [
    [0, root],
    [0.28, 0.95],
    [mix(0.7, 0.52, point), 1],
    [mix(0.92, 0.78, point), mix(0.88, 0.6, point)],
    [1, mix(0.6, 0.04, point)],
  ];
  const chip = [rr(0.75, 1.05), rr(0.8, 1.05)];
  const notch = [rr(-0.1, 0.04), rr(-0.06, 0.05)];
  const rise = (l: number) => mix(-sink, lift, 1 - (1 - clamp(l)) ** 1.6);
  const at = (l: number, w: number, up: number) =>
    bed(l * len, w * wide + skew * wide * l * l, rise(l) + up, new Vector3());
  const bev = Math.min(0.3, (thick * 0.5) / wide);
  const bevL = Math.min(0.12, (thick * 0.5) / len);
  const n = st.length;
  const kk = [0.3, 0.9, 1, 0.85, 0.3];

  type Row = {
    ridge: Vector3;
    inL: Vector3;
    inR: Vector3;
    outL: Vector3;
    outR: Vector3;
    unL: Vector3;
    unR: Vector3;
    l: number;
    w: number;
  };
  const rows: Row[] = st.map(([l, w], i) => {
    const wl = w * (i >= 3 ? chip[0] : 1),
      wr = w * (i >= 3 ? chip[1] : 1);
    const ll = l + (i === 3 ? notch[0] : 0),
      lr = l + (i === 3 ? notch[1] : 0);
    const li = i === n - 1 ? l - bevL : i === n - 2 ? l - bevL * 0.5 : l;
    const k = keel * kk[i];
    return {
      l,
      w,
      ridge: at(li, 0, k),
      inL: at(li + (ll - l), -Math.max(0.02, wl - bev), 0),
      inR: at(li + (lr - l), Math.max(0.02, wr - bev), 0),
      outL: at(ll, -wl, -thick * 0.35),
      outR: at(lr, wr, -thick * 0.35),
      unL: at(ll - bevL * 0.3 * l, -wl * 0.92, -thick),
      unR: at(lr - bevL * 0.3 * l, wr * 0.92, -thick),
    };
  });
  const up = at(0.5, 0, 5)
    .sub(at(0.5, 0, 0))
    .normalize();
  const side = at(0.5, 1, 0)
    .sub(at(0.5, -1, 0))
    .normalize();
  const fwd = at(1, 0, 0)
    .sub(at(0, 0, 0))
    .normalize();
  const paint = (d: Dot, l: number, w: number, light: number, worn: number, open: number) => {
    d.kind = kind;
    d.c.copy(color).multiplyScalar(light);
    d.c.lerp(edge, worn * 0.4 * wear);
    d.wear = worn * wear;
    d.open = open;
    d.uv(w * wide + phase, l * len + phase);
  };
  const shade = (l: number) => mix(0.2, 1, ease(0.05, 0.6, l));
  const idx = (u: number) => rows[Math.round(u * (n - 1))];
  for (const sg of [-1, 1]) {
    const I = rows.map((q) => (sg < 0 ? q.inL : q.inR)),
      O = rows.map((q) => (sg < 0 ? q.outL : q.outR)),
      U = rows.map((q) => (sg < 0 ? q.unL : q.unR));
    const out = side.clone().multiplyScalar(sg);
    h.facet([rows.map((q) => q.ridge), I], up, (d, u, v) => {
      const q = idx(u);
      paint(
        d,
        q.l,
        sg * q.w * v,
        mix(1.25, 0.8, v) * mix(0.6, 1.3, q.l),
        (1 - v) * 0.35 * ease(0.3, 0.9, q.l) + v * 0.15 * ease(0.5, 1, q.l),
        shade(q.l),
      );
    });
    if (coarse) continue;
    h.facet([I, O], out.clone().add(up).addScaledVector(fwd, 0.5), (d, u, v) => {
      const q = idx(u);
      paint(
        d,
        q.l,
        sg * (q.w + (v * thick) / wide),
        1.15,
        0.15 + 0.85 * ease(0.55, 1, q.l),
        shade(q.l),
      );
    });
    h.facet([O, U], out.clone().addScaledVector(fwd, 0.5), (d, u, v) => {
      const q = idx(u);
      paint(
        d,
        q.l,
        sg * (q.w + ((1 + v) * thick) / wide),
        mix(0.8, 0.5, v),
        0.25 * (1 - v) * ease(0.4, 1, q.l),
        shade(q.l) * mix(0.85, 0.55, v),
      );
    });
  }
  if (coarse) return;
  const e = rows[n - 1];
  const tipO = at(1 + bevL * 0.3, 0, -thick * 0.35),
    tipU = at(1 - bevL * 0.3, 0, -thick);
  h.facet(
    [
      [e.inL, e.ridge, e.inR],
      [e.outL, tipO, e.outR],
    ],
    fwd.clone().add(up),
    (d, u, v) => paint(d, 1 + v * 0.04, u - 0.5, 1.1, 1, 1),
  );
  h.facet(
    [
      [e.outL, tipO, e.outR],
      [e.unL, tipU, e.unR],
    ],
    fwd,
    (d, u, v) =>
      paint(d, 1 + v * 0.1, u - 0.5, mix(0.8, 0.5, v), 0.25 * (1 - v), mix(0.85, 0.55, v)),
  );
  // Underside, sunk back into the skin at the root.
  const floor = rows.map((q) => at(q.l * 0.9, 0, -thick - (lift + 1.5) * (1 - q.l) - 0.5));
  h.facet([rows.map((q) => q.unL), floor, rows.map((q) => q.unR)], up.clone().negate(), (d, u) =>
    paint(d, idx(u).l, 0, 0.4, 0, 0.25),
  );
}

/**
 * A long faceted ridge of armour along a path of [x, y, z, width, height].
 * `out` is the side its sharp edge faces and `up` the side of its crest.
 */
export function ridge(
  h: Hide,
  pts: number[][],
  out: Vector3,
  up: Vector3,
  o: {
    steps?: number;
    color?: Color;
    edge?: Color;
    wear?: number;
    seed?: number;
    prof?: number[][];
  } = {},
) {
  const along = path(pts);
  const steps = o.steps ?? pts.length * 3;
  const prof = o.prof ?? [
    [-1, -0.8],
    [-0.85, 0.2],
    [-0.2, 1],
    [0.75, 0.45],
    [1, 0],
    [0.7, -0.5],
    [0, -1],
  ];
  const color = o.color ?? tones.slate,
    edge = o.edge ?? tones.slateEdge,
    wear = o.wear ?? 0.8,
    seed = o.seed ?? 1;
  const grid: Vector3[][] = [];
  const frames: { c: Vector3; x: Vector3; y: Vector3 }[] = [];
  let run = 0;
  const runs: number[] = [];
  for (let j = 0; j <= steps; j++) {
    const t = j / steps,
      q = along(t);
    const c = new Vector3(q[0], q[1], q[2]);
    const a = along(Math.max(0, t - 0.03)),
      b = along(Math.min(1, t + 0.03));
    const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const y = up.clone().addScaledVector(dir, -up.dot(dir)).normalize();
    const x = new Vector3().crossVectors(dir, y);
    if (x.dot(out) < 0) x.negate();
    if (j) run += c.distanceTo(frames[j - 1].c);
    runs.push(run);
    frames.push({ c, x, y });
    grid.push(
      prof.map(([px, py], k) => {
        const j2 = 1 + 0.07 * noise(j * 0.7 + seed, k * 1.3);
        return c
          .clone()
          .addScaledVector(x, px * q[3] * j2)
          .addScaledVector(y, py * q[4] * j2);
      }),
    );
  }
  const f = frames[steps >> 1];
  for (let k = 0; k < prof.length; k++) {
    const k1 = (k + 1) % prof.length;
    const mx = (prof[k][0] + prof[k1][0]) / 2,
      my = (prof[k][1] + prof[k1][1]) / 2;
    const face = f.x.clone().multiplyScalar(mx).addScaledVector(f.y, my);
    const wornAt = (i: number) => (prof[i][0] > 0.9 ? 0.9 : prof[i][1] > 0.9 ? 0.45 : 0);
    h.facet([grid.map((g) => g[k]), grid.map((g) => g[k1])], face, (d, u, v) => {
      const j = Math.round(u * steps);
      const w = mix(wornAt(k), wornAt(k1), v) * wear * ease(0.3, 0.9, u);
      d.kind = SLATE;
      d.c
        .copy(color)
        .multiplyScalar(my < -0.2 ? 0.8 : 1)
        .lerp(edge, w * 0.4);
      d.wear = w;
      d.open = (my < -0.2 ? 0.8 : 1) * mix(0.5, 1, ease(0, 0.25, u));
      d.uv((k + v) * 2.5 + seed * 3, runs[j]);
    });
  }
}
