import { type Color, Vector3 } from "three";
import { random } from "../../sim/boxes";
import { SIZE } from "../../sim/keelpicker";
import { T } from "../../sim/tuning";
import type { Strand } from "./keelpicker-hang";
import {
  curve,
  type Dot,
  ease,
  Hide,
  mix,
  noise,
  rgb,
  SLATE,
  sq,
  tau,
  WOOD,
  withShadow,
} from "./keelpicker-mesh";
import { bedAt, layer, tones } from "./keelpicker-scute";
import { barnacles, type Timber, timber, woods } from "./keelpicker-timber";

const R = T.keelpicker.radius;
/** The boxes of the rim, as the rules have them. */
const MID = R - SIZE.rimInset;
const BOX = SIZE.half.rim;
const QUARTER = Math.PI / 2;
/** Metres along the rim from one plate to the next. */
const SPAN = QUARTER * MID;

/** A place on the wheel: across it, out from its middle, and along the rim in metres. */
const P = (x: number, r: number, s: number) => [x, r * Math.cos(s / MID), r * Math.sin(s / MID)];
const V = (x: number, r: number, s: number) => new Vector3().fromArray(P(x, r, s));
const radial = (s: number) => new Vector3(0, Math.cos(s / MID), Math.sin(s / MID));
const tangent = (s: number) => new Vector3(0, -Math.sin(s / MID), Math.cos(s / MID));
const X = new Vector3(1, 0, 0);

/** Signed distance from a point to the nearest box of the rim. */
function outside(x: number, y: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < SIZE.spokes; i++) {
    const a = (i / SIZE.spokes) * tau,
      c = Math.cos(a),
      s = Math.sin(a);
    const dy = Math.abs(y * c + z * s - MID) - BOX.y,
      dz = Math.abs(z * c - y * s) - BOX.z,
      dx = Math.abs(x) - BOX.x;
    const d =
      Math.hypot(Math.max(dx, 0), Math.max(dy, 0), Math.max(dz, 0)) +
      Math.min(Math.max(dx, dy, dz), 0);
    if (d < best) best = d;
  }
  return best;
}

/** How far out the wheel may reach at `x` across it: round, with rounded shoulders. */
const reach = (x: number) => R + 0.6 - 3 * ease(BOX.x - 5, BOX.x + 0.5, Math.abs(x)) ** 1.5;

/** Draw every corner that strays out of the boxes of the rim back toward the heart of the wheel. */
function contain(h: Hide, room: number) {
  for (let i = 0; i < h.pos.length; i += 3) {
    const x = h.pos[i];
    let y = h.pos[i + 1],
      z = h.pos[i + 2];
    const r = Math.hypot(y, z);
    const most = reach(x) + 1.2;
    if (r > most - 1.5) {
      const k = (most - 1.5 + 1.5 * (1 - Math.exp((most - 1.5 - r) / 1.5))) / r;
      y *= k;
      z *= k;
      h.pos[i + 1] = y;
      h.pos[i + 2] = z;
    }
    if (outside(x, y, z) <= room) continue;
    const r1 = Math.hypot(y, z);
    const cy = (y / r1) * MID,
      cz = (z / r1) * MID;
    let lo = 0,
      hi = 1;
    for (let k = 0; k < 14; k++) {
      const m = (lo + hi) / 2;
      if (outside(x * m, mix(cy, y, m), mix(cz, z, m)) <= room) lo = m;
      else hi = m;
    }
    h.pos[i] = x * lo;
    h.pos[i + 1] = mix(cy, y, lo);
    h.pos[i + 2] = mix(cz, z, lo);
  }
}

const pitch = rgb("#17120f");

type Rand = () => number;
interface Yard {
  h: Hide;
  rand: Rand;
  rr: (a: number, b: number) => number;
  pick: <E>(l: E[]) => E;
  /** A piece of timber through places [x, r, s] on the wheel. */
  beam: (pts: number[][], o: Partial<Timber> & { w: number; t: number }) => void;
  rope: (pts: number[][], g?: number) => void;
  hang: (at: number[], len: number, count: number, rope?: boolean) => void;
}

/**
 * The wheel of wreckage: a few whole pieces of ships and piers, packed around a dark heart and
 * held together by the animal's own horn.
 */
export function wreckage(strands: Strand[] = [], holder = 0) {
  const h = new Hide();
  const rand = random(2718);
  const rr = (a: number, b: number) => a + (b - a) * rand();
  const pick = <E>(l: E[]) => l[Math.floor(rand() * l.length)];
  let tuft = 0;

  const yard: Yard = {
    h,
    rand,
    rr,
    pick,
    beam(pts, o) {
      const mid = pts[pts.length >> 1][2];
      const len = Math.hypot(
        pts[0][0] - pts[pts.length - 1][0],
        pts[0][1] - pts[pts.length - 1][1],
        pts[0][2] - pts[pts.length - 1][2],
      );
      // Only some breaks are fresh enough to show pale wood.
      const fresh = () => (rand() < 0.2 ? rr(0.45, 0.7) : rr(0.03, 0.12));
      timber(h, {
        pts: pts.map(([x, r, s]) => P(x, r, s)),
        up: radial(mid),
        color: pick(woods.wet),
        rand,
        tar: rr(0, 0.3),
        steps: Math.max(1, Math.min(10, Math.round(len / 4))),
        ends: [rr(0.5, 2), rr(0.5, 2.5)],
        breaks: [fresh(), fresh()],
        ...o,
      });
    },
    rope(pts, g = 0.55) {
      let len = 0;
      for (let i = 1; i < pts.length; i++)
        len += Math.hypot(
          pts[i][0] - pts[i - 1][0],
          pts[i][1] - pts[i - 1][1],
          pts[i][2] - pts[i - 1][2],
        );
      h.tube(
        pts.map(([x, r, s]) => [...P(x, r, s), g]),
        5,
        Math.max(4, Math.round(len / 1.6)),
        (d, t, a) => {
          d.kind = WOOD;
          const tw = 0.5 + 0.5 * Math.sin(a * 2 + t * len * 2.2);
          d.c.copy(woods.rope).multiplyScalar(0.6 + 0.5 * tw);
          d.open = 0.7 + 0.3 * tw;
        },
      );
    },
    hang([x, r, s], len, count, rope = false) {
      for (let i = 0; i < count; i++) {
        tuft++;
        strands.push({
          on: holder,
          at: V(x, r + rr(-1, 1), s + rr(-1.5, 1.5)),
          out: new Vector3(Math.sign(x) || 1, 0, 0),
          len: len * rr(0.6, 1.2),
          wide: rope ? 0.5 : rr(0.5, 1),
          rope,
          seed: 100 + tuft,
        });
      }
    },
  };

  heart(h);
  lining(yard);

  // Each stretch between two plates holds its own wreck. `at` is the middle of a stretch.
  const at = (q: number) => (q + 0.5) * SPAN;
  // The stretch that faces the hunters first: the bare ribs of a hull, heeled over.
  hull(yard, {
    c: at(0) + 3,
    len: 42,
    beam: 11,
    deep: 14,
    r: MID + 0.3,
    roll: Math.PI + 0.6,
    yaw: -0.2,
    bow: -1,
    ribs: [0.06, 0.24, 0.37, 0.56],
    skin: [0.4, 0.3],
  });
  // A spar lies across its broken ribs.
  yard.beam(
    [
      [-10.5, R - 4, at(0) - 22],
      [-1, R - 2.4, at(0) - 6],
      [10.5, R - 4, at(0) + 12],
    ],
    {
      w: 2,
      t: 2,
      round: true,
      sides: 8,
      taper: 0.7,
      color: woods.oak[0],
      steps: 6,
      ends: [3, 3],
      breaks: [0.6, 0.2],
    },
  );
  // The bow of a larger boat, keel up.
  hull(yard, {
    c: at(1) + 1,
    len: 44,
    beam: 11.5,
    deep: 13,
    r: MID + 0.5,
    roll: Math.PI - 0.55,
    yaw: 0.16,
    bow: 1,
    ribs: [0.02, 0.14, 0.3, 0.5],
    skin: [0.85, 0.7],
    sprit: true,
  });
  pier(yard, at(2));
  // A smaller hull on its side, and the mast across it.
  hull(yard, {
    c: at(3) + 2,
    len: 40,
    beam: 8,
    deep: 14,
    r: MID - 1.5,
    x: -3.5,
    roll: 1.25,
    yaw: -0.2,
    bow: 1,
    ribs: [0.08, 0.24, 0.38, 0.55],
    skin: [0.6, 0.5],
  });
  mast(yard, at(3));
  for (let q = 0; q < 4; q++) flotsam(yard, at(q));
  growth(yard);

  // What lies deep between the pieces gets little light.
  for (let i = 0; i < h.count; i++) {
    const x = Math.abs(h.pos[i * 3]),
      y = h.pos[i * 3 + 1],
      z = h.pos[i * 3 + 2];
    const r = Math.hypot(y, z) - MID;
    const edge = Math.max(ease(6, 10.5, x), ease(-4, 4, r), 0.85 * ease(-3, -7, r));
    h.surf[i * 4 + 2] *= mix(0.45, 1, edge);
  }
  contain(h, 0.4);

  const shade = new Hide();
  shade.sheet(
    8,
    48,
    (u, v, d) => {
      const b = u * tau,
        s = v * 4 * SPAN;
      const [cx, cr, hx, hr] = heartAt(s);
      d.p.fromArray(P(cx + Math.sin(b) * (hx + 1), cr + Math.cos(b) * (hr + 1), s));
    },
    fromHeart,
    true,
  );
  return withShadow(h, shade);
}

/**
 * The packed heart of the wheel along each stretch: across, out, half width, half depth.
 * Under the plates it fills the rim. Between them it winds from side to side, and gaps open
 * beside it. Halfway along each stretch it swells across the wheel and binds both edges.
 */
const FULL = [0, 0, 0.5, BOX.x - 1, BOX.y - 0.7];
const hearts = [
  [
    FULL,
    [0.2, -1, 0.4, 11.5, 7],
    [0.28, -6, -4, 5.5, 3.5],
    [0.4, -4.0, -2.8, 7.2, 4.3],
    [0.5, 0, -2.4, 11, 4.2],
    [0.6, 4.0, -2.8, 7.2, 4.3],
    [0.71, 4.8, -2.8, 6.7, 4.3],
    [0.8, 1, 0.4, 11.5, 7],
  ],
  [
    FULL,
    [0.2, 1, 0.4, 11.5, 7],
    [0.34, 4.0, -0.8, 7.7, 5.8],
    [0.5, 0.5, -1.2, 11, 5.2],
    [0.67, -4.0, -0.8, 7.7, 5.8],
    [0.8, -1, 0.4, 11.5, 7],
  ],
  [
    FULL,
    [0.2, 0, 0.4, 11.5, 7],
    [0.35, -4.0, -1.3, 7.7, 5.6],
    [0.5, -0.5, -1.4, 11, 5],
    [0.66, 4.0, -1.3, 7.7, 5.6],
    [0.8, 1, 0.4, 11.5, 7],
  ],
  [
    FULL,
    [0.2, 1, 0.4, 11.5, 7],
    [0.33, 4.0, -1.3, 7.7, 5.4],
    [0.5, 0, -1.4, 11, 4.8],
    [0.67, -4.0, -1.3, 7.2, 5.4],
    [0.8, -1, 0.4, 11.5, 7],
  ],
];
const heartRows = curve([
  ...hearts.flatMap((rows, q) =>
    [rows[0], [0.14, ...FULL.slice(1)], ...rows.slice(1), [0.86, ...FULL.slice(1)]].map(
      ([f, ...v]) => [q + f, ...v],
    ),
  ),
  [4, ...FULL.slice(1)],
]);
const hr4 = [0, 0, 0, 0, 0];
function heartAt(s: number) {
  heartRows((((s / SPAN) % 4) + 4) % 4, hr4);
  return [hr4[1], MID + hr4[2], hr4[3], hr4[4]];
}
function fromHeart(p: Vector3, o: Vector3) {
  const r = Math.hypot(p.y, p.z);
  return o.set(p.x, (p.y / r) * (r - MID + 1), (p.z / r) * (r - MID + 1));
}
function heart(h: Hide) {
  h.sheet(
    14,
    120,
    (u, v, d) => {
      const s = v * 4 * SPAN,
        b = u * tau;
      const [cx, cr, hx, hr] = heartAt(s);
      const a = s / MID;
      const lump =
        1 + 0.12 * noise(Math.cos(a) * 7 + Math.cos(b), Math.sin(a) * 7, Math.sin(b) * 1.5);
      const k = (q: number) => Math.sign(q) * Math.abs(q) ** 0.75;
      d.p.fromArray(P(cx + k(Math.sin(b)) * hx * lump, cr + k(Math.cos(b)) * hr * lump, s));
      d.kind = WOOD;
      d.c.copy(pitch);
      d.wear = 0.7;
      d.open = 0.5;
      d.uv(u * 50, s);
    },
    fromHeart,
    true,
  );
}

type Place = [number, number, number];

/** Places on a wreck that lies along the rim, turned by `yaw` and shifted across by `off`. */
function lying(c: number, yaw = 0, off = 0) {
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  return (l: number, w: number, r: number): Place => [
    off + w * cs + l * sn,
    r,
    c + l * cs - w * sn,
  ];
}

/** Which way a direction given across, out and along the rim points at `s`. */
const way = (x: number, r: number, along: number, s: number) =>
  new Vector3(x, 0, 0).addScaledVector(radial(s), r).addScaledVector(tangent(s), along).normalize();

interface Hull {
  c: number;
  len: number;
  /** Half breadth and depth from keel to gunwale. */
  beam: number;
  deep: number;
  r: number;
  x?: number;
  /** 0 lies open to the sky, a quarter turn on its side, half a turn keel up. */
  roll: number;
  yaw: number;
  /** Which way the bow points. */
  bow: number;
  /** Where along the hull ribs are left. */
  ribs: number[];
  /** How much planking each side keeps. */
  skin: [number, number];
  sprit?: boolean;
}

/** The fore part of a hull, broken off amidships: keel, stem, ribs, gunwales and torn strakes. */
function hull(y: Yard, o: Hull) {
  const { rr, beam, pick, h, rand } = y;
  const at = lying(o.c, o.yaw, o.x ?? 0);
  const cr = Math.cos(o.roll),
    sr = Math.sin(o.roll);
  const oak = pick(woods.oak),
    skin = pick(woods.wet);
  const L0 = -o.len / 2,
    L1 = o.len / 2;
  // `f` runs from the break (0) to the stem (1).
  const breadth = (f: number) =>
    o.beam * Math.max(0, 1 - Math.max(0, (f - 0.35) / 0.65) ** 1.8) ** 0.75;
  const place = (l: number, w: number, d: number) => {
    const dd = d - o.deep / 2;
    return at(l * o.bow, w * cr - dd * sr, o.r + w * sr + dd * cr);
  };
  // k runs from the keel (0) around the bilge to the gunwale (1).
  const on = (f: number, side: number, k: number, lift = 0) => {
    const b = k * Math.PI * 0.5;
    const rise = ease(0.5, 1, f);
    const keel = o.deep * 0.45 * rise;
    const sheer = o.deep * (1 + 0.1 * rise);
    const w = breadth(f) * Math.sin(b) ** 0.8 + lift * Math.sin(b);
    const d = mix(keel, sheer, 1 - Math.cos(b)) - lift * Math.cos(b);
    // The stem rakes forward.
    return place(mix(L0, L1, f) + 5 * rise * k, side * w, d);
  };
  const along = way(Math.sin(o.yaw), 0, Math.cos(o.yaw), o.c);

  beam(
    [-0.05, 0.2, 0.45, 0.7, 0.88, 1].map((f) => on(f, 1, 0, 0.8)).concat([on(1, 1, 1.08, 0.5)]),
    { w: 1.2, t: 1.4, color: oak, steps: 12, ends: [3.5, 1.5], breaks: [0.6, 0.2] },
  );
  for (const side of [-1, 1]) {
    const keep = o.skin[side > 0 ? 1 : 0];
    const bare = keep < 0.5;
    // Gunwale.
    const g0 = bare ? rr(0, 0.2) : rr(-0.04, 0.05);
    beam(
      [0, 0.25, 0.5, 0.75, 0.98].map((q) => on(mix(g0, 1, q), side, 1, 0.3)),
      { w: 1.4, t: 1.5, color: oak, steps: 10, ends: [3, 0.5], breaks: [0.55, 0.1] },
    );
    // Ribs, unevenly kept.
    for (const f of o.ribs) {
      const snapped = rand() < (bare ? 0.35 : 0.15);
      const end = snapped ? rr(0.45, 0.8) : 1.04;
      const skew = rr(-0.08, 0.08);
      beam(
        [0, 0.2, 0.4, 0.6, 0.8, 1].map((k) => on(f + skew * k, side, k * end, -0.5)),
        {
          w: bare ? 1.6 : 1.2,
          t: bare ? 1.6 : 1.2,
          up: along,
          color: oak,
          steps: 7,
          ends: [0.2, snapped ? 2.5 : 0.6],
          breaks: [0, snapped ? 0.7 : 0.1],
        },
      );
    }
    // Strakes lap over one another, each torn off at its own length.
    const n = 5;
    for (let i = 0; i < n; i++) {
      if (bare && i === 4) continue;
      const k0 = 0.03 + (i / n) * 0.95,
        k1 = k0 + 0.95 / n;
      const from = (1 - keep) * rr(0.4, 0.85) + rr(-0.05, 0.1) + (i % 2) * 0.05;
      const to = rr(0.93, 0.98);
      if (to - from < 0.15) continue;
      const km = (k0 + k1) / 2,
        fm = (from + to) / 2;
      const out = V(...on(fm, side, km, 1))
        .sub(V(...on(fm, side, km, -1)))
        .normalize();
      const girth = V(...on(Math.min(fm, 0.4), side, k0)).distanceTo(
        V(...on(Math.min(fm, 0.4), side, k1)),
      );
      beam(
        [0, 0.25, 0.5, 0.75, 1].map((q) => on(mix(from, to, q), side, km, 0.8 + 0.35 * (i % 2))),
        {
          w: Math.max(1.2, girth * 0.58),
          t: 0.45,
          up: out,
          color: skin,
          tar: i < 2 ? 0.45 : 0.1,
          taper: 0.7,
          steps: 8,
          ends: [rr(1.5, 3.5), 0.5],
        },
      );
    }
    const [bx, br, bs] = on(0.45, side, 0.4, 1.6);
    if (!bare)
      barnacles(
        h,
        V(bx, br, bs),
        V(bx, br, bs)
          .sub(V(...place(0, 0, o.deep)))
          .normalize(),
        3,
        9,
        rand,
      );
    const edge = on(rr(0.2, 0.5), side, 0.8, 2);
    if (Math.abs(edge[0]) > 6) y.hang(edge, 9, 4);
  }
  if (o.sprit)
    beam(
      [place(L1 - 14, 0, o.deep), place(L1 + 2, 0, o.deep + 1), place(L1 + 10, 1, o.deep + 1.5)],
      {
        w: 1.4,
        t: 1.4,
        round: true,
        taper: 0.55,
        color: oak,
        steps: 3,
      },
    );
  // A hawser caught over the hull.
  const f0 = rr(0.25, 0.4);
  y.rope(
    [
      on(f0, -1, 1, 1.8),
      on(f0 + 0.05, -1, 0.5, 2.4),
      on(f0 + 0.1, 1, 0, 2.8),
      on(f0 + 0.15, 1, 0.5, 2.4),
      on(f0 + 0.2, 1, 1, 1.8),
    ],
    0.65,
  );
  const end = on(f0 + 0.2, 1, 1, 1.8);
  if (Math.abs(end[0]) > 6) y.hang(end, 13, 1, true);
}

/** A length of pier torn out whole: deck, stringers, posts and braces, lying askew. */
function pier(y: Yard, c: number) {
  const { rr, beam, pick, rand } = y;
  const at = lying(c, -0.25, 0);
  // The deck tilts across and along.
  const deck = (l: number, w: number) => R - 4.2 + w * 0.25 - l * 0.1;
  const on = (l: number, w: number, d = 0) => at(l, w, deck(l, w) + d);
  const oak = pick(woods.oak);
  for (const w of [-8, 0.5, 8])
    beam([on(-23 + rr(0, 4), w, -2.4), on(0, w, -2.4), on(22 - rr(0, 5), w, -2.4)], {
      w: 1.5,
      t: 1.8,
      color: oak,
      steps: 6,
      ends: [3, 3],
    });
  // Broad deck boards with gaps where some are missing.
  for (let l = -18; l < 18; l += rr(4.4, 5.4)) {
    if (rand() < 0.2) continue;
    const w0 = -10.5 + (rand() < 0.45 ? rr(2, 8) : 0),
      w1 = 10.5 - (rand() < 0.45 ? rr(2, 8) : 0);
    const sk = rr(-1.5, 1.5);
    beam([on(l, w0, rr(-0.4, 0.3)), on(l + sk, w1, rr(-0.3, 0.6))], {
      w: 2.1,
      t: 0.7,
      steps: 2,
      ends: [rr(0.3, 2.5), rr(0.3, 2.5)],
    });
  }
  // Posts, some standing proud of the deck and some snapped.
  for (const [l, w, up] of [
    [-13, -9, 5],
    [-11, 9, 2],
    [3, -9, 6],
    [6, 9, 1],
    [16, -8.5, 2.5],
    [14, 9, 3],
  ]) {
    const lean = rr(-3, 3);
    beam([on(l + lean, w * 1.1, -12), on(l, w, up)], {
      w: 2.3,
      t: 2.3,
      round: true,
      sides: 8,
      up: tangent(c),
      color: pick(woods.wet),
      tar: 0.3,
      steps: 2,
      ends: [1, up > 4 ? 1.2 : 3],
      breaks: [0.05, up > 4 ? 0.05 : 0.3],
    });
    if (up > 4) {
      const turns: number[][] = [];
      for (let i = 0; i <= 16; i++) {
        const b = (i / 16) * tau * 2.5;
        turns.push(on(l + Math.cos(b) * 2.8, w + Math.sin(b) * 2.8, 1.4 + i * 0.14));
      }
      y.rope(turns, 0.55);
    }
    if (rand() < 0.6) y.hang(on(l, w * 1.3, -6), 8, 3);
  }
  for (const w of [-11, 11]) {
    beam([on(-13, w, -10), on(4, w, -3)], { w: 1.5, t: 0.7, up: X, steps: 3 });
    beam([on(4, w, -10), on(16, w, -4)], { w: 1.5, t: 0.7, up: X, steps: 2 });
  }
  y.rope([on(3, -9, 3.5), on(8, -3, 1), on(11, 4, 0.8), on(14, 9, 2)], 0.65);
  y.hang(on(3, -12, 2), 13, 1, true);
}

/** A great broken mast across the rim, with its yard and the rigging still on it. */
function mast(y: Yard, c: number) {
  const { rr, beam, pick } = y;
  const oak = pick(woods.oak);
  const m = (k: number, lift = 0) => [
    mix(-9.5, 9.5, k),
    mix(R - 7, R - 3.4, Math.sin(Math.PI * k)) + lift,
    c + mix(-24, 22, k),
  ];
  beam(
    [0, 0.25, 0.5, 0.75, 1].map((k) => m(k)),
    {
      w: 3.3,
      t: 3.3,
      round: true,
      sides: 10,
      taper: 0.6,
      color: oak,
      steps: 10,
      ends: [4, 3],
      breaks: [0.6, 0.3],
    },
  );
  const [, mr, ms] = m(0.66);
  const yardAt = (k: number) => [
    mix(11.5, -11.5, k),
    mr - 0.5 - 10 * (k - 0.5) ** 2,
    ms + mix(-10, 12, k),
  ];
  beam([0, 0.5, 1].map(yardAt), {
    w: 1.9,
    t: 1.9,
    round: true,
    sides: 8,
    taper: 0.7,
    color: oak,
    steps: 6,
    ends: [2, 3],
  });
  // Shrouds from high on the mast down to its foot, with ratlines between them.
  for (const side of [-1, 1]) {
    const lines = [0, 1, 2].map((i) => {
      const a = m(0.7, 1.5);
      const b = [side * 12, MID - 4 + i * 3.5, c - 14 + i * 5];
      return (k: number) => [
        mix(a[0], b[0], k),
        mix(a[1], b[1], k) + 2.5 * Math.sin(Math.PI * k),
        mix(a[2], b[2], k),
      ];
    });
    for (const f of lines) y.rope([0, 0.33, 0.66, 1].map(f), 0.5);
    for (let k = 0.4; k < 0.95; k += 0.13)
      y.rope([lines[0](k), lines[1](k + 0.02), lines[2](k)], 0.32);
  }
  for (const k of [0.22, 0.45]) {
    const [x, r, s] = m(k);
    const g = mix(3.3, 2, k) + 0.35;
    const turns: number[][] = [];
    for (let i = 0; i <= 14; i++) {
      const b = (i / 14) * tau * 2;
      turns.push([x + Math.cos(b) * g, r + Math.sin(b) * g, s + i * 0.2 - Math.cos(b) * 1.2]);
    }
    y.rope(turns, 0.55);
  }
  y.hang(yardAt(0.95), 12, 1, true);
  y.hang(yardAt(0.05), 10 + rr(0, 3), 1, true);
}

/** Long torn strakes pressed into the heart, so that it reads as wood too. */
function lining({ rr, beam, pick, rand }: Yard) {
  const n = 48;
  for (let i = 0; i < n; i++) {
    const s = (i / n) * 4 * SPAN + rr(-3, 3),
      len = rr(12, 22),
      b = rr(0, tau),
      twist = rr(-0.8, 0.8);
    const at = (k: number): number[] => {
      const q = s + (k - 0.5) * len;
      const [cx, cr, wx, wr] = heartAt(q);
      const a = b + twist * k;
      return [cx + sq(Math.sin(a), 0.75) * wx * 1.04, cr + sq(Math.cos(a), 0.75) * wr * 1.04, q];
    };
    const mid = b + twist / 2;
    const out = radial(s)
      .multiplyScalar(Math.cos(mid))
      .add(new Vector3(Math.sin(mid), 0, 0));
    beam([at(0), at(0.25), at(0.5), at(0.75), at(1)], {
      w: rr(1.3, 2),
      t: 0.4,
      up: out,
      color: pick(woods.wet),
      tar: 0.3,
      open: 0.75,
      steps: 5,
      ends: [2, 2.5],
      breaks: [0.05, rand() < 0.15 ? 0.5 : 0.1],
    });
  }
}

/** Heavy timbers on the flanks that bind one wreck to the next. */
function flotsam(y: Yard, c: number) {
  const { rr, beam, pick, rand } = y;
  for (const side of [-1, 1]) {
    const out = new Vector3(side, 0, 0);
    // A long spar along the inner edge of the flank.
    const s0 = c - rr(16, 28),
      s1 = c + rr(12, 28),
      r0 = MID - rr(4, 6),
      r1 = MID - rr(1, 6);
    beam(
      [0, 0.33, 0.66, 1].map((k) => [
        side * (10.6 + 0.8 * Math.sin(Math.PI * k)),
        mix(r0, r1, k),
        mix(s0, s1, k),
      ]),
      { w: 2, t: 2, round: true, sides: 8, taper: 0.8, steps: 7, ends: [2.5, 3] },
    );
    // One great spar crosses the flank from edge to edge.
    const cs = c + rr(-10, 10),
      tilt = rr(9, 15) * (rand() < 0.5 ? 1 : -1);
    beam(
      [
        [side * 10.8, MID - 6.5, cs - tilt],
        [side * 11.5, MID - 0.5, cs],
        [side * 10.6, MID + 5.5, cs + tilt],
      ],
      {
        w: 2,
        t: 2,
        round: true,
        sides: 8,
        taper: 0.75,
        color: pick(woods.oak),
        steps: 5,
        ends: [2.5, 3],
        breaks: [0.1, 0.5],
      },
    );
    // A torn panel of planking, still in one piece, lies over part of the flank.
    const ps = c + (cs > c ? -1 : 1) * rr(6, 13),
      pr = MID + rr(-1.5, 1.5),
      dir = rr(-0.6, 0.6),
      px = rr(11.8, 12.3);
    const col = pick(woods.wet);
    const count = 4;
    for (let k = 0; k < count; k++) {
      const off = (k - (count - 1) / 2) * 3.1;
      const a = -rr(6, 12),
        b = rr(5, 12);
      const pt = (q: number, lift: number) => [
        side * (px + lift),
        Math.min(MID + 5.5, Math.max(MID - 6, pr + q * Math.sin(dir) + off * Math.cos(dir))),
        ps + q * Math.cos(dir) - off * Math.sin(dir),
      ];
      beam([pt(a, -0.6), pt((a + b) / 2, 0.3), pt(b, rr(-0.5, 0.6))], {
        w: 1.5,
        t: 0.5,
        up: out,
        color: col,
        steps: 3,
        ends: [rr(1, 3), rr(1, 3)],
      });
    }
    // A bent frame timber near each plate.
    for (const e of [-1, 0, 1]) {
      const s = c + e * rr(13, 19) + rr(-3, 3);
      const lean = rr(-8, 8);
      const x = rr(11, 11.6);
      const round = rand() < 0.5;
      const g = rr(1.6, 2.1);
      beam(
        [
          [side * (x - 0.8), MID - 6.5, s - lean],
          [side * x, MID - 1.5, s],
          [side * (x - rr(0.3, 1.2)), MID + rr(4.5, 6), s + lean],
        ],
        {
          w: g,
          t: round ? g : 1.1,
          round,
          up: out,
          steps: 4,
          ends: [rr(1, 2.5), rr(1, 3)],
          tar: rr(0.1, 0.5),
        },
      );
    }
  }
  // Two heavy timbers lie across the tread, one toward each end of the stretch.
  for (const e of [-1, 1]) {
    const s = c + e * rr(12, 16),
      ds = rr(5, 10) * (rand() < 0.5 ? 1 : -1),
      g = rr(1.7, 2.1);
    beam(
      [
        [-11.5, R - 3, s - ds],
        [rr(-3, 3), R - 2.1, s],
        [11.5, R - rr(2.8, 3.6), s + ds],
      ],
      { w: g, t: g, round: true, sides: 8, taper: 0.8, steps: 5, ends: [2, 2.5] },
    );
  }
  // A beam driven right through the wheel.
  const s = c + rr(-14, 14),
    r = MID + rr(-3, 0),
    dr = rr(-2, 2),
    ds = rr(-7, 7);
  beam(
    [
      [-11.5, r - dr, s - ds],
      [11.5, r + dr, s + ds],
    ],
    { w: 1.8, t: 1.8, steps: 2, ends: [0.8, 1], color: pick(woods.oak) },
  );
}

function hornPaint(d: Dot, t: number, a: number) {
  d.kind = SLATE;
  d.c.copy(tones.slate).multiplyScalar(0.75 + 0.15 * Math.sin(t * 7));
  d.c.lerp(tones.slateEdge, ease(0.7, 1, t) * 0.25);
  d.wear = ease(0.7, 1, t) * 0.5 + 0.2 * ease(0.8, 1, Math.cos(a));
  d.open = mix(0.45, 1, ease(0, 0.35, t)) * mix(0.6, 1, 0.5 + 0.5 * Math.cos(a));
}
/** Flat, keeled and notched, like a rib of horn. */
const blade = (t: number, b: number) =>
  (0.5 + 0.7 * Math.abs(Math.sin(b)) ** 1.2 + 0.3 * Math.max(0, Math.cos(b)) ** 10) *
  (1 + 0.08 * Math.sin(t * 40));

/** The animal grows through its wheel: a spine inside the rim and claws of horn over the wood. */
function growth({ h, rr }: Yard) {
  const slate: Color = tones.slate.clone().multiplyScalar(0.8);
  const knots = 22;
  for (let i = 0; i < knots; i++) {
    const s = ((i + rr(-0.2, 0.2)) / knots) * 4 * SPAN;
    const o = V(rr(-1.5, 1.5), MID - 5.6, s);
    const dir = tangent(s).addScaledVector(X, rr(-0.25, 0.25));
    layer(h, bedAt(o, dir, radial(s).negate(), 0.02), {
      len: rr(12, 15),
      wide: rr(6.5, 8.5),
      thick: 2,
      lift: 1,
      keel: 1,
      point: rr(0.2, 0.5),
      seed: 900 + i,
      wear: 0.45,
      color: slate,
      cols: 6,
    });
  }
  // Claws of horn grip the wood on either side of each plate.
  for (let q = 0; q < 4; q++)
    for (const side of [-1, 1])
      for (const way of [-1, 1]) {
        const s = q * SPAN + way * rr(11, 15);
        const sweep = way * rr(7, 14);
        const reach = MID + rr(0, 6);
        const g = rr(2.2, 2.9);
        const pts = [
          [...P(side * 4, MID - 6.5, s), g * 1.1],
          [...P(side * 10, MID - 6.8, s + sweep * 0.1), g * 1.1],
          [...P(side * 12, MID - 4, s + sweep * 0.3), g],
          [...P(side * 11.6, mix(MID - 4, reach, 0.55), s + sweep * 0.6), g * 0.8],
          [...P(side * 12, reach, s + sweep), g * 0.5],
          [...P(side * 10.5, reach + 1.5, s + sweep * 1.25), 0.1],
        ];
        h.tube(pts, 7, 14, hornPaint, blade, new Vector3(side, 0, 0));
      }
}
