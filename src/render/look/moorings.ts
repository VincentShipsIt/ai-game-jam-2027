import { type Color, Vector3 } from "three";
import { random } from "../../sim/boxes";
import {
  clamp,
  type Dot,
  ease,
  GLOW,
  HIDE,
  Hide,
  HORN,
  mix,
  noise,
  rgb,
  SHELL,
  tau,
} from "./keelpicker-mesh";
import { tones } from "./keelpicker-scute";
import { timber, woods } from "./keelpicker-timber";

const bronze = rgb("#6c5636"),
  deep = rgb("#2a251c"),
  young = rgb("#7c6a4a");

/** How far a plate may reach out of its box. */
const ROOM = 0.25;

/**
 * Presses whatever was grown into the box of its plate. Along each axis the outer part is drawn
 * in evenly, so that relief keeps its order and nothing is cut flat.
 */
function fit(h: Hide, half: Vector3, below = 0, round = 0) {
  const lim = [half.x + ROOM, half.y + ROOM, half.z + ROOM];
  const most = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < h.pos.length; i++) {
    const v = h.pos[i],
      k = (i % 3) * 2 + (v < 0 ? 1 : 0);
    most[k] = Math.max(most[k], Math.abs(v));
  }
  for (let i = 0; i < h.pos.length; i++) {
    const a = i % 3,
      v = h.pos[i],
      neg = v < 0;
    const top = lim[a] + (a === 1 && neg ? below : 0),
      m = most[a * 2 + (neg ? 1 : 0)];
    if (m <= top) continue;
    const knee = top - Math.max(3, (m - top) * 1.5);
    const d = Math.abs(v);
    if (d > knee) h.pos[i] = Math.sign(v) * (knee + ((d - knee) * (top - knee)) / (m - knee));
  }
  // At an edge or a corner the overhang of two axes adds up.
  const lims = [half.x, half.y, half.z];
  for (let i = 0; i < h.pos.length; i += 3) {
    let sum = 0;
    for (let a = 0; a < 3; a++) {
      const l = lims[a] + (a === 1 && h.pos[i + a] < 0 ? below : 0);
      sum += Math.max(0, Math.abs(h.pos[i + a]) - l) ** 2;
    }
    if (sum <= ROOM * ROOM) continue;
    const f = ROOM / Math.sqrt(sum);
    for (let a = 0; a < 3; a++) {
      const v = h.pos[i + a],
        l = lims[a] + (a === 1 && v < 0 ? below : 0);
      if (Math.abs(v) > l) h.pos[i + a] = Math.sign(v) * (l + (Math.abs(v) - l) * f);
    }
  }
  // Round off the shoulders, so that the wheel has an arched crown seen from ahead.
  if (round)
    for (let i = 0; i < h.pos.length; i += 3) {
      const u = Math.abs(h.pos[i]) / half.x,
        v = h.pos[i + 1] / half.y;
      if (v <= 0) continue;
      const k = (u ** 3 + v ** 3) ** (1 / 3);
      if (k > 1) {
        const f = mix(1, 1 / k, round);
        h.pos[i] *= f;
        h.pos[i + 1] *= f;
      }
    }
  return h.geometry();
}

type Bend = (z: number) => number;

interface Lobe {
  /** Where growth began and the way it spread, in (z, y). */
  z: number;
  y: number;
  dir: number;
  len: number;
  /** Half the angle of the fan. */
  fan: number;
  base: number;
  dome: number;
  lip: number;
  seed: number;
  color: Color;
  wear?: number;
  ribs?: number;
  cols?: number;
  /** Squashes the fan across its direction. */
  wide?: number;
}

/** One fan of shell, grown outward from its hinge like an oyster. */
function lobe(h: Hide, side: number, o: Lobe, bend: Bend) {
  const cols = o.cols ?? 28,
    rows = 7,
    ribs = o.ribs ?? 7,
    wear = o.wear ?? 1;
  const cd = Math.cos(o.dir),
    sd = Math.sin(o.dir),
    wide = o.wide ?? 1;
  const spot = (u: number, r: number, lift: number, out: Vector3) => {
    const c = u * 2 - 1;
    const b = c * o.fan;
    const k =
      (1 - 0.3 * c * c) *
      (1 +
        0.14 * noise(c * 1.6 + o.seed, o.seed * 1.3) +
        0.06 * (Math.abs(Math.cos(c * ribs * 1.5708)) - 0.6) +
        0.03 * noise(c * 8, o.seed));
    const al = Math.cos(b) * o.len * k * r,
      ac = Math.sin(b) * o.len * k * r * wide;
    const z = o.z + al * cd - ac * sd,
      y = o.y + al * sd + ac * cd;
    return out.set(side * (o.base + lift), y + bend(z), z);
  };
  const height = (u: number, r: number) => {
    const c = u * 2 - 1;
    const rib = (Math.abs(Math.cos(c * ribs * 1.5708)) - 0.6) * 1.2 * ease(0.2, 1, r);
    const across = Math.sqrt(Math.max(0, 1 - c * c * 0.85));
    return (
      o.lip * (0.5 + 0.5 * across) * (0.6 + 0.4 * r) +
      o.dome * Math.sin(Math.PI * Math.min(1, r * 0.8 + 0.1)) * across +
      rib
    );
  };
  const paint = (d: Dot, u: number, r: number, w: number, open: number) => {
    d.kind = SHELL;
    d.c.copy(o.color).lerp(deep, clamp(0.7 * (1 - r) + 0.3 * noise(u * 3, r * 2, o.seed)));
    d.wear = w;
    d.open = open;
    d.uv(u * o.len * o.fan * 1.6 + o.seed * 7, r * o.len);
  };
  h.sheet(
    cols,
    rows,
    (u, v, d) => {
      const r = v < 1 ? mix(0.04, 0.9, v / (1 - 1 / rows)) : 1;
      spot(u, r, height(u, r) - (1 - ease(0, 0.25, r)) * 0.8, d.p);
      const side2 = Math.abs(u * 2 - 1);
      paint(
        d,
        u,
        r,
        wear * Math.max(ease(0.9, 1, r), 0.5 * ease(0.92, 1, side2) * ease(0.4, 0.8, r)),
        mix(0.35, 1, ease(0, 0.6, r)) *
          mix(1, 0.75 + 0.25 * Math.abs(Math.cos((u * 2 - 1) * ribs * 1.5708)), ease(0.2, 0.8, r)),
      );
    },
    (_p, out) => out.set(side, 0, 0),
  );
  // The lip runs around the whole free edge.
  const rim: [number, number][] = [];
  for (let j = 2; j < rows; j++) rim.push([0, j / rows]);
  for (let i = 0; i <= cols; i++) rim.push([i / cols, 1]);
  for (let j = rows - 1; j >= 2; j--) rim.push([1, j / rows]);
  const mid = spot(0.5, 0.5, 0, new Vector3());
  h.sheet(
    rim.length - 1,
    2,
    (_u, v, d, i, j) => {
      const [u, r] = rim[i];
      const top = height(u, r);
      spot(u, r, [top, top - 0.45, -1][j], d.p);
      if (j === 1) {
        d.p.y += (d.p.y - mid.y) * 0.025;
        d.p.z += (d.p.z - mid.z) * 0.025;
      }
      paint(
        d,
        u + r,
        r + v * 0.08,
        j === 2 ? wear * 0.2 : wear * (r === 1 ? 1 : 0.6),
        j === 2 ? 0.35 : 1,
      );
    },
    (p, out) => out.set(side * 3, p.y - mid.y, p.z - mid.z),
  );
}

/** The hold for a cable: a thick ridge that swells out of the plate and curls over into a hook. */
function hold(
  h: Hide,
  side: number,
  x: number,
  scale: number,
  color: Color,
  turn: number,
  flip = 1,
) {
  // z, y, lift, girth. It runs up the plate as a ridge, arches out and hooks back.
  const line = [
    [-10, -5.5, -2.4, 3.4],
    [-7.5, -3.6, -1.2, 3.6],
    [-4.5, -1.2, -0.3, 3.3],
    [-1.5, 1.4, 0.5, 3],
    [1.8, 3.4, 1.1, 2.7],
    [4.8, 3.6, 1.4, 2.3],
    [6.6, 2, 1.4, 1.9],
    [6.6, -0.4, 1.2, 1.4],
    [5.2, -2, 0.9, 0.8],
    [3.6, -2.4, 0.6, 0.12],
  ];
  const cs = Math.cos(turn),
    sn = Math.sin(turn);
  const pts = line.map(([z, y, l, g]) => {
    const zz = z * flip * scale,
      yy = y * scale;
    return [side * (x + l), zz * sn + yy * cs, zz * cs - yy * sn, g * scale];
  });
  h.tube(
    pts,
    14,
    44,
    (d, t, a) => {
      d.kind = SHELL;
      const crest = Math.cos(a);
      d.c
        .copy(color)
        .multiplyScalar(1.45)
        .lerp(deep, 0.8 * clamp(0.5 - crest));
      d.wear = clamp(ease(0.8, 1, crest) * ease(0.2, 0.45, t) + ease(0.88, 1, t) * 0.7);
      d.open = mix(0.25, 1, ease(-0.4, 0.6, crest));
      d.v *= 1.5;
    },
    (t, a) => {
      const c = Math.cos(a);
      // Pressed to the plate, keeled on top and ringed like horn.
      const body = c > 0 ? 0.55 + 0.25 * c ** 8 : 1.1;
      const flare = 1 + (0.05 + 0.8 * (1 - ease(0, 0.55, t))) * Math.abs(Math.sin(a));
      const ring = (t * 11) % 1;
      return body * flare * (0.95 + 0.08 * Math.sin(Math.PI * ring));
    },
    new Vector3(side, 0, 0),
  );
}

/** Overlapping scales across the tread, joining the two faces. */
function saddle(
  h: Hide,
  w: number,
  top: number,
  half: number,
  color: Color,
  bend: (z: number) => number,
  seed: number,
  under = false,
  crown = 0.8,
) {
  const n = under ? 2 : 3;
  const sg = under ? -1 : 1;
  const rand = random(seed * 17 + 5);
  for (let i = 0; i < n; i++) {
    const z0 = mix(-half, half, i / n) - (i ? 2 : 0),
      z1 = mix(-half, half, (i + 1) / n) - (i === n - 1 ? 1.5 : -1);
    const skew = (rand() - 0.5) * 5,
      off = (rand() - 0.5) * 0.6,
      ph = rand() * 20;
    const prof = (u: number, v: number, extra: number, out: Vector3) => {
      // Across: up one flank, over the top, down the other.
      const c = u * 2 - 1;
      const ac = Math.abs(c);
      const over = clamp((ac - 0.7) / 0.3);
      const x =
        Math.sign(c) *
        (ac < 0.7 ? (ac / 0.7) * (w - 3.5) : w - 3.5 + 3.5 * Math.sin(over * 1.57) + extra * over);
      const point =
        2.4 * Math.max(0, 1 - Math.abs(c - off) * 1.3) + 0.8 * noise(c * 3, ph) + skew * c * 0.3;
      const z = mix(z0, z1 + point, v);
      const keel = 0.6 * Math.exp(-(((c - off) * 4) ** 2)) * v;
      const lift = mix(-0.9, 0.4, ease(0, 0.8, v)) + keel + extra * (1 - over);
      // The crown arches over the tread, so that the wheel looks round from ahead.
      const y = top + lift - (1 - Math.cos(over * 1.57)) * (4.5 + noise(i, ph)) - crown * ac ** 2.2;
      return out.set(x, sg * y + bend(z), z);
    };
    h.sheet(
      18,
      6,
      (u, v, d) => {
        prof(u, v < 1 ? v * 0.96 : 1, 0, d.p);
        d.kind = SHELL;
        d.c
          .copy(color)
          .multiplyScalar(0.8)
          .lerp(deep, 0.7 * (1 - v));
        d.wear = v === 1 ? 0.9 : 0;
        d.open = mix(0.35, 1, ease(0, 0.6, v)) * mix(1, 0.7, ease(0.3, 0.5, Math.abs(u - 0.5)));
        d.uv(u * 30 + i * 5, v * 8 - Math.abs(u - 0.5) * 6);
      },
      (p, out) => out.set(p.x, p.y * 2, 0),
    );
    h.sheet(
      18,
      1,
      (u, v, d) => {
        prof(u, 1 - v * 0.08, -v * 1.6, d.p);
        d.kind = SHELL;
        d.c.copy(color);
        d.wear = 1 - v * 0.5;
        d.open = 1 - v * 0.5;
        d.uv(u * 30, 6 + v);
      },
      (_p, out) => out.set(0, 0, 1),
    );
  }
}

/** Roots of shell that creep out over the timber. */
function roots(
  h: Hide,
  side: number,
  x: number,
  rz: number,
  ry: number,
  color: Color,
  rand: () => number,
  bend: (z: number) => number,
) {
  for (let i = 0; i < 6; i++) {
    const dir = i % 2 ? 1 : -1;
    const y = mix(-ry * 0.6, ry * 0.6, (i + rand()) / 6);
    const z0 = dir * rz * 0.7,
      z1 = dir * (rz + 1 + rand() * 0.8);
    const dy = (rand() - 0.5) * 2;
    const g = 1 + rand() * 0.8;
    h.tube(
      [
        [side * (x + 0.6), y + bend(z0), z0, g * 1.3],
        [side * (x + 0.5), y + dy * 0.4 + bend(dir * rz), dir * rz, g],
        [side * (x - 0.2), y + dy + bend(z1), z1, 0.1],
      ],
      5,
      4,
      (d, t) => {
        d.kind = SHELL;
        d.c.copy(color).lerp(deep, 0.4);
        d.wear = 0.25 * t;
        d.open = 0.8;
      },
      (_t, a) => 0.6 + 0.6 * Math.abs(Math.sin(a)),
      new Vector3(side, 0, 0),
    );
  }
}

/** A bed of overlapping fans that fills one face. */
function fans(
  h: Hide,
  side: number,
  w: number,
  half: Vector3,
  color: Color,
  bend: Bend,
  seed: number,
  f: number,
  count = 4,
) {
  const kz = half.z / 11,
    ky = half.y / 8.8;
  // z, y, direction, length, fan, width, rise, dome, lip, wear
  const spec = [
    [-9.5, -2.5, 0.22, 20, 1.25, 0.55, -0.6, 1.0, 1.1, 1],
    [5, -6.5, 2.2, 14.5, 1.2, 0.95, -0.9, 0.8, 1.0, 0.9],
    [-9, -3.5, 0.42, 15.5, 1.2, 0.6, 0.2, 0.9, 1.0, 0.9],
    [-9, -4, 0.3, 11, 1.25, 0.66, 0.8, 0.7, 0.9, 0.8],
  ];
  for (let i = 0; i < count; i++) {
    const [z, y, dir, len, fan, wide, up, dome, lip, wear] = spec[i];
    lobe(
      h,
      side,
      {
        z: z * f * kz,
        y: y * ky,
        dir: f > 0 ? dir : Math.PI - dir,
        len: len * kz,
        fan,
        wide,
        base: w + up,
        dome: dome * 1.3,
        lip,
        seed: seed + i * 1.7,
        color: i === 1 ? deep : color,
        wear,
        ribs: 6 - (i >> 1),
      },
      bend,
    );
  }
}

/** A plate of grown shell around the rim. `half` is the half size of its box. */
export function shield(half: Vector3, variant = 0) {
  const h = new Hide();
  const rand = random(122 + variant * 31);
  const bend = (z: number) => -(z * z) / 110;
  const w = half.x - 2.1;
  const f = variant % 2 ? -1 : 1;
  saddle(h, w + 1.9, half.y - 0.3, half.z - 0.3, bronze, bend, variant, false, 2.5);
  saddle(h, w + 1.6, half.y - 1, half.z - 1, deep, bend, variant + 3, true);
  for (const side of [-1, 1]) {
    roots(h, side, w, half.z - 1.8, half.y, bronze, rand, bend);
    fans(h, side, w, half, bronze, bend, variant * 5 + side * 1.3, f);
    hold(h, side, w - 0.1, 1.08, bronze, variant ? -0.2 : 0.12, f);
  }
  return fit(h, half, 0, 1);
}

/** A plate made again from freshly eaten pier: pale split timber in young shell. */
export function patch(half: Vector3) {
  const h = new Hide();
  const rand = random(907);
  const rr = (a: number, b: number) => a + (b - a) * rand();
  const bend = (z: number) => -(z * z) / 110;
  const w = half.x - 3;
  const pick = () => woods.fresh[Math.floor(rand() * 4)];
  for (let i = 0; i < 11; i++) {
    const z = mix(-half.z + 2, half.z - 2, (i * 0.618) % 1);
    const y = half.y - 2.2 + bend(z) + rr(-0.4, 0.4);
    const sk = rr(-6, 6),
      x0 = -w + rr(-0.5, 8),
      x1 = w - rr(-0.5, 8);
    const z0 = clamp(z - sk, -half.z + 2.5, half.z - 2.5),
      z1 = clamp(z + sk, -half.z + 2.5, half.z - 2.5);
    timber(h, {
      pts: [
        [x0, y + bend(z0) - bend(z), z0],
        [x1, y + bend(z1) - bend(z) + rr(-0.3, 0.3), z1],
      ],
      w: rr(1.4, 2.2),
      t: rr(0.7, 1.1),
      up: new Vector3(0, 1, 0),
      color: pick(),
      rand,
      tar: 0,
      round: i % 4 === 0,
      steps: 1,
      ends: [1, 1],
    });
  }
  for (const side of [-1, 1]) {
    const out = new Vector3(side, 0, 0);
    fans(h, side, w - 0.4, half, young, bend, 40 + side, 1, 2);
    // Split planks and posts jammed in every which way.
    for (let i = 0; i < 14; i++) {
      const ang = rr(-1.4, 1.4);
      const cz = rr(-5, 5),
        cy = rr(-3.5, 3.5);
      const L = rr(5, 9);
      const ca = Math.cos(ang),
        sa = Math.sin(ang);
      const x = side * (w + 1.2 + (i / 14) * 1.1);
      const tilt = rr(-0.5, 0.5);
      const pt = (s: number) => {
        const z = clamp(cz + ca * s, -half.z + 2, half.z - 2),
          y = clamp(cy + sa * s, -half.y + 3, half.y - 2.5);
        return [x + side * tilt * (s / L), y + bend(z), z];
      };
      const round = i % 4 === 1;
      const g = rr(1.1, 1.5);
      timber(h, {
        pts: [pt(-L), pt(0), pt(L)],
        w: round ? g : rr(1.1, 2),
        t: round ? g * 0.8 : rr(0.4, 0.7),
        up: out,
        color: pick(),
        rand,
        tar: rand() < 0.2 ? 0.4 : 0,
        round,
        steps: 2,
        ends: [rr(0.5, 1.2), rr(0.5, 1.2)],
      });
    }
    // Young shell creeps in from the rim and binds the wood.
    for (let i = 0; i < 6; i++) {
      const b = (i / 6) * tau + rr(0, 0.7);
      const tw = rr(-0.5, 0.5),
        reachK = rr(0.45, 0.7);
      const at = (k: number, lift: number, g: number, q = 0) => {
        const z = Math.cos(b + tw * q) * half.z * k;
        return [side * (w + lift), Math.sin(b + tw * q) * half.y * k + bend(z), z, g];
      };
      h.tube(
        [
          at(0.9, -0.6, 2),
          at(0.82, 2, 1.7, 0.3),
          at(mix(0.82, reachK, 0.5), 2.6, 1.2, 0.7),
          at(reachK, 2.6, 0.1, 1),
        ],
        7,
        8,
        (d, t, a) => {
          d.kind = SHELL;
          d.c.copy(young);
          d.wear = ease(0.75, 1, Math.cos(a)) * 0.8 * ease(0.2, 0.6, t);
        },
        (_t, a) => 0.4 + 1.1 * Math.abs(Math.sin(a)) ** 1.5,
        out,
      );
    }
    hold(h, side, w + 1.6, 0.85, young, 0.1);
  }
  return fit(h, half, 0, 0.8);
}

/** The plate over the hub. Gold shows through the cleft between its two lids. */
export function seal(half: Vector3) {
  const h = new Hide();
  const flat = () => 0;
  const w = half.x - 2.2;
  saddle(h, w + 1.9, half.y - 0.4, half.z - 0.4, bronze, flat, 7);
  saddle(h, w + 1.9, half.y - 0.4, half.z - 0.4, bronze, flat, 8, true);
  // Shell closes both ends between the two faces.
  for (const end of [-1, 1])
    h.sheet(
      12,
      8,
      (u, v, d) => {
        const a = u * 2 - 1,
          b = v * 2 - 1;
        const bulge = (1 - a ** 4) * (1 - b ** 4);
        const ridge = 0.5 * Math.abs(Math.sin(v * 9 + a * 1.5 + end));
        d.set(
          a * (w + 1.5),
          b * (half.y - 0.8),
          end * (half.z - 2.6 + 2.4 * bulge + ridge * bulge),
        );
        d.kind = SHELL;
        d.c.copy(bronze).lerp(deep, 0.5 + 0.3 * (1 - bulge));
        d.wear = 0.5 * ridge * bulge;
        d.open = 0.6 + 0.4 * bulge;
        d.uv(u * 24, v * 16);
      },
      (_p, o) => o.set(0, 0, end),
    );
  const tilt = 0.45,
    ct = Math.cos(tilt),
    st = Math.sin(tilt);
  for (const side of [-1, 1]) {
    // Cleft space: `a` along the cleft, `b` across it, both about -1..1.
    const put = (a: number, b: number, lift: number, out: Vector3) => {
      const z = a * ct - b * st,
        y = a * st + b * ct;
      return out.set(side * (w + lift), y * half.y, z * half.z);
    };
    const seam = (a: number) => 0.07 * noise(a * 4 + side, 3.3) + 0.05 * Math.sin(a * 3);
    const gap = (a: number) => 0.13 * Math.max(0, 1 - (a / 0.72) ** 2) ** 0.8;
    // The light behind the cleft.
    h.sheet(
      24,
      4,
      (u, v, d) => {
        const a = mix(-0.85, 0.85, u),
          c = v * 2 - 1;
        put(a, seam(a) + c * (gap(a) + 0.12), -0.4, d.p);
        d.kind = GLOW;
        const core = (1 - Math.abs(c)) * (1 - ease(0.3, 0.8, Math.abs(a)));
        d.c.set("#ff8a1e").lerp(rgb("#fff0c0"), ease(0.3, 1, core));
        d.glow = mix(0.6, 1.5, core);
      },
      (_p, o) => o.set(side, 0, 0),
    );
    for (const lid of [-1, 1]) {
      // Layers of each lid, the innermost on top.
      for (let l = 2; l >= 0; l--) {
        const ph = l * 3.1 + lid + side * 5;
        const inner = [0, 0.3, 0.58][l],
          span = [0.98, 1.0, 1.02][l];
        const at = (u: number, v: number, extra: number, out: Vector3) => {
          const c = u * 2 - 1;
          // Outer boundary on the ellipse.
          const ang = Math.PI * (0.5 - c * 0.5);
          const oa = Math.cos(ang) * span,
            ob = Math.sin(ang) * span * (1 + 0.06 * noise(c * 3, ph));
          const ia = c * mix(1, 0.85, l / 2);
          const rag = l ? 0.08 * noise(c * 3.5, ph) + 0.1 * c * c : 0;
          const ib = seam(ia) * lid + gap(ia) + inner + rag;
          const a = mix(ia, oa, v),
            b = mix(
              Math.min(ib, Math.max(0, ob) * 0.9 + (l ? 0 : 1)),
              Math.max(ob, l ? 0 : ib + 0.02),
              v,
            );
          const dome = 1.6 * Math.sin(Math.PI * clamp(v * 0.8 + 0.2)) * (1 - 0.6 * c * c);
          const rib = 0.35 * Math.sin(c * 14 + ph) * v;
          return put(a, b * lid, (2 - l) * 0.7 + dome + rib + extra - 1.2 * ease(0.7, 1, v), out);
        };
        const paint = (d: Dot, u: number, v: number) => {
          d.kind = SHELL;
          d.c.copy(bronze).lerp(deep, clamp(0.6 * v + 0.2 * noise(u * 4, v * 2, ph)));
          d.uv(u * 26 + ph * 3, v * 9);
          d.open = mix(1, 0.5, ease(0.3, 1, v));
        };
        h.sheet(
          24,
          6,
          (u, v, d) => {
            const q = v === 0 ? 0 : mix(0.07, 1, (v - 1 / 6) / (5 / 6));
            at(u, q, 0, d.p);
            paint(d, u, q);
            d.wear = v === 0 ? 1 : 0;
            if (!l) d.glow = 0.12 * (1 - ease(0, 0.12, q)) * gap(u * 2 - 1) * 8;
          },
          (_p, o) => o.set(side, 0, 0),
        );
        h.sheet(
          24,
          1,
          (u, v, d) => {
            at(u, 0, -v * 2.2, d.p);
            paint(d, u, 0);
            d.wear = 0.8 - v * 0.4;
            if (!l) d.glow = 0.4 * gap(u * 2 - 1) * 8;
          },
          (_p, o) => o.set(side, -ct * lid, st * lid),
        );
      }
      // A thick curled lip along the upper lid is the hold.
      if (lid > 0) {
        const pts: number[][] = [];
        const q = new Vector3();
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          const a = mix(-0.85, 0.55, t);
          const curl = ease(0.7, 1, t);
          put(
            a + 0.08 * Math.sin(curl * 3),
            seam(a) + gap(a) + 0.16 + 0.25 * curl * curl,
            mix(0.4, 1.8, ease(0, 0.35, t)),
            q,
          );
          pts.push([q.x, q.y, q.z, mix(2.3, 0.3, t ** 1.5)]);
        }
        h.tube(
          pts,
          10,
          24,
          (d, t, a) => {
            d.kind = SHELL;
            d.c.copy(bronze).multiplyScalar(1.2);
            d.wear = clamp(ease(0.85, 1, Math.cos(a)) + ease(0.85, 1, t) * 0.5);
            d.open = mix(0.4, 1, 0.5 + 0.5 * Math.cos(a));
          },
          (t, a) =>
            (Math.cos(a) > 0 ? 0.7 : 1) * (0.95 + 0.08 * Math.sin(Math.PI * ((t * 10) % 1))),
          new Vector3(side, 0, 0),
        );
      }
    }
  }
  return fit(h, half);
}

/** The wound stays still in the eye of the wheel while the wreckage turns past it. */
export function wound(half: Vector3) {
  const h = new Hide();
  // A knot of flesh and horn, rooted in the rim below.
  h.sheet(
    32,
    16,
    (u, v, d) => {
      const b = u * tau;
      const c = v * 2 - 1;
      const k = Math.sqrt(Math.max(0, 1 - Math.abs(c) ** 6 * 0.4));
      const fold =
        1 + 0.06 * Math.sin(b * 9 + c * 3) + 0.05 * noise(c * 3, Math.cos(b) * 2, Math.sin(b) * 2);
      const sb = Math.sin(b),
        cb = Math.cos(b);
      const y = Math.sign(sb) * Math.abs(sb) ** 0.7 * half.y * k * fold,
        z = Math.sign(cb) * Math.abs(cb) ** 0.7 * half.z * k * fold;
      // Below, its box reaches on down into the rim, and the flesh fills that too.
      d.set(c * (half.x - 0.5), y < 0 ? y * (1 + 4.5 / half.y) : y, z);
      d.kind = mix(HIDE, HORN, 0.6 + 0.4 * Math.sin(b * 9));
      d.c.copy(tones.shell).lerp(tones.hide, 0.5);
      d.wear = 0.2;
      d.open = 0.8;
      d.uv(u * 50, v * 24);
    },
    new Vector3(),
    true,
  );
  for (const side of [-1, 1]) {
    const x = half.x - 0.5;
    // Torn lips of flesh around the opening.
    h.sheet(
      40,
      5,
      (u, v, d, _i, j) => {
        const b = u * tau;
        const rag =
          (1 +
            0.2 * noise(Math.cos(b) * 1.6 + 4, Math.sin(b) * 1.6, side + 2) +
            0.1 * noise(Math.cos(b) * 5, Math.sin(b) * 5, side)) *
          (1 - 0.18 * Math.abs(Math.sin(b - 0.45)));
        const r = j ? [0, 0.98, 0.88, 0.78, 0.72, 0.7][j] * rag : 0.6;
        d.set(
          side * (x + [-1, 0.4, 1.5, 1.5, 0.8, -1][j]),
          Math.sin(b) * r * half.y * 1.2,
          Math.cos(b) * r * half.z * 1.12,
        );
        d.kind = HIDE;
        d.c.copy(tones.hide).lerp(rgb("#6a2c22"), ease(0.3, 0.9, v));
        d.glow = ease(0.7, 1, v) * 0.25;
        d.open = 0.9;
      },
      (_p, o) => o.set(side, 0, 0),
      true,
    );
    h.sheet(
      40,
      6,
      (u, v, d) => {
        const b = u * tau;
        const rag =
          (1 +
            0.2 * noise(Math.cos(b) * 1.6 + 4, Math.sin(b) * 1.6, side + 2) +
            0.1 * noise(Math.cos(b) * 5, Math.sin(b) * 5, side)) *
          (1 - 0.18 * Math.abs(Math.sin(b - 0.45)));
        const r = v * 0.72 * rag;
        d.set(
          side * (x - 0.6 - 1.5 * (1 - v * v) + 1.2),
          Math.sin(b) * r * half.y * 1.2,
          Math.cos(b) * r * half.z * 1.12,
        );
        d.kind = GLOW;
        d.c
          .set("#fff1c4")
          .lerp(rgb("#ffae2e"), ease(0.2, 0.6, v))
          .lerp(rgb("#e3541a"), ease(0.65, 1, v));
        d.glow =
          mix(1.2, 0.45, v) * (0.85 + 0.35 * noise(Math.cos(b) * 6, Math.sin(b) * 6, v * 1.5));
      },
      (_p, o) => o.set(side, 0, 0),
      true,
    );
  }
  // Below, its box reaches on down into the rim.
  return fit(h, half, 4.5);
}
