import { Color, Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Plate } from "../../sim/giant";
import { flank, HIDE, HORN, RAW, SHELL } from "./hushbill-body";
import { bump, clamp, ease, Kind, mix, type Rig, sq, tau } from "./hushbill-rig";
import { GAP } from "./hushbill-slate";

const GILL = new Color("#b04a38"),
  DEEP = new Color("#3a1214"),
  WORN = new Color("#b89a62"),
  SAC = new Color("#9a6a5c");

const LEAN = 0.32;
// Outline of a gill cover, clockwise from its root at the upper front.
const RIM: [number, number][] = [
  [-0.7, 0.98],
  [-0.15, 1.04],
  [0.45, 0.93],
  [0.88, 0.6],
  [1.06, 0.15],
  [1.04, -0.2],
  [1.1, -0.55],
  [1.0, -0.92],
  [0.6, -1.0],
  [0.25, -0.96],
  [-0.1, -1.0],
  [-0.6, -0.86],
  [-0.93, -0.42],
  [-1.02, 0.15],
  [-0.94, 0.65],
];
function outline(a: number, w: number, h: number, out: Vector3) {
  // Walk the rim by angle so that every caller agrees.
  const n = RIM.length;
  const f = ((((a / tau) % 1) + 1) % 1) * n;
  const i = Math.floor(f),
    t = f - i;
  const P = (k: number) => RIM[(i + k + n) % n];
  const c = (q: number) => {
    const p0 = P(-1)[q],
      p1 = P(0)[q],
      p2 = P(1)[q],
      p3 = P(2)[q];
    return (
      0.5 *
      (2 * p1 +
        (p2 - p0) * t +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t +
        (3 * p1 - p0 - 3 * p2 + p3) * t * t * t)
    );
  };
  const x = c(0),
    y = c(1);
  return out.set((x - y * LEAN * 0.6) * w, y * h, 0);
}
/** 1 on the free edge below, 0 at the root above. */
const freedom = (x: number, y: number, w: number, h: number) =>
  ease(-0.7, 0.3, (x / w) * 0.55 - (y / h) * 0.85);

export function frame(p: Plate, reed: boolean) {
  const m = new Matrix4();
  if (reed) return m.makeTranslation(p.local.x, p.local.y, p.local.z + 10);
  const side = p.side ? 1 : -1;
  // x runs back toward the tail, y up, z out.
  m.makeBasis(new Vector3(0, 0, -1), new Vector3(0, 1, 0), new Vector3(side, 0, 0));
  return m.setPosition(p.local.x, p.local.y, p.local.z + 10);
}

/**
 * The hold for a cable: a thick lip of shell that grows out of the cover, arches over a dark
 * hollow and curls back under itself, like the rolled lip of a conch.
 */
function hold(rig: Rig, depth: (x: number, y: number) => number, R: number, ox = 0, oy = 0) {
  rig.kind = Kind.shell;
  const path = (t: number, out: Vector3) => {
    // A ridge runs in from the side, rises over the hollow and winds inward.
    const a = 2.9 - t * 6.4;
    const r = R * (1.5 * (1 - t) ** 0.9 + 0.25);
    const x = Math.cos(a) * r * 1.15,
      y = Math.sin(a) * r;
    const arch = Math.sin(Math.PI * clamp(t * 1.25)) ** 0.7;
    return out.set(x + ox, y + oy, depth(x, y) - 0.8 + 2.6 * arch + 1.2 * t);
  };
  rig.tube(
    path,
    (t) => {
      const k = (1.3 - 1.1 * t) * (0.6 + 0.4 * ease(0, 0.25, t));
      const knurl = 1 + 0.1 * Math.max(0, Math.sin(t * 60));
      return [Math.max(0.1, 1.2 * k * knurl), Math.max(0.1, 1.3 * k * knurl)];
    },
    32,
    8,
    (o, t, a) => {
      const crest = ease(0.1, 1, Math.cos(a));
      o.c.copy(SHELL).lerp(WORN, 0.1 + 0.4 * crest * ease(0.1, 0.5, t));
      o.wear = (0.3 + 0.7 * crest) * ease(0.05, 0.4, t);
      o.shade = 0.5 + 0.5 * crest;
    },
    new Vector3(0, 0, 1),
  );
}

function cracks(
  rig: Rig,
  depth: (x: number, y: number) => number,
  w: number,
  h: number,
  seed: number,
  ox = 0,
  oy = 0,
) {
  const rand = random(seed);
  rig.kind = Kind.crack;
  const branch = (
    x: number,
    y: number,
    a: number,
    n: number,
    t0: number,
    t1: number,
    wide: number,
  ) => {
    const pts: [number, number][] = [[x, y]];
    const base = a;
    for (let i = 0; i < n; i++) {
      a = base + (rand() - 0.5) * 0.9;
      x += Math.cos(a) * 1.3;
      y += Math.sin(a) * 1.3;
      if ((x / w) ** 2 + (y / h) ** 2 > 0.8) break;
      pts.push([x, y]);
    }
    if (pts.length < 2) return pts;
    rig.grid(
      2,
      pts.length - 1,
      (o, u, v, _i, j) => {
        const [px, py] = pts[j];
        const [qx, qy] = pts[Math.min(pts.length - 1, j + 1)];
        const [rx, ry] = pts[Math.max(0, j - 1)];
        const dx = qx - rx,
          dy = qy - ry,
          l = Math.hypot(dx, dy) || 1;
        const k = (u - 0.5) * 2 * wide * (1 - 0.85 * v);
        o.p.set(px - (dy / l) * k, py + (dx / l) * k, 0);
        o.p.z = depth(o.p.x, o.p.y) + 0.35 + (u === 0.5 ? 0.08 : 0);
        o.swell.set(px - o.p.x, py - o.p.y, depth(px, py) - 0.4 - o.p.z);
        o.more = mix(t0, t1, v);
        o.glow = u === 0.5 ? 1 : 0.25;
        o.c.set("#ffb347");
      },
      { facing: new Vector3(0, 0, 1) },
    );
    return pts;
  };
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * tau + rand() * 0.6;
    const t0 = ((i * 5) % 6) * 0.08;
    const pts = branch(ox + Math.cos(a) * 3, oy + Math.sin(a) * 3, a, 11, t0, t0 + 0.5, 0.75);
    for (const j of [3, 6])
      if (pts.length > j + 1) {
        const [x, y] = pts[j];
        branch(
          x,
          y,
          a + (rand() < 0.5 ? 0.7 : -0.7),
          4,
          t0 + 0.15 + j * 0.03,
          t0 + 0.45 + j * 0.03,
          0.45,
        );
      }
  }
}

const round = (a: number, w: number, h: number, out: Vector3) =>
  out.set(sq(Math.cos(a), 0.85) * w * (1 - 0.18 * Math.max(0, -Math.sin(a))), Math.sin(a) * h, 0);

/** The flesh under a cover: folds of gill around a deep opening. */
function bed(rig: Rig, w: number, h: number, deep: number, reed: boolean) {
  const e = new Vector3();
  const edge = reed ? round : outline;
  const rand = random(reed ? 8 : 4);
  rig.kind = Kind.flesh;
  rig.grid(
    40,
    8,
    (o, u, v) => {
      const a = u * tau;
      edge(a, w, h, e);
      const x = e.x * v,
        y = e.y * v;
      // Folds run around the opening like the inside of a throat.
      const folds = 0.5 + 0.5 * Math.sin(a * 22 + 2 * Math.sin(a * 3) + v * 5);
      const wall = ease(0.25, 1, v);
      o.p.set(x, y, -deep * 1.3 * (1 - wall) - 1 + folds * 0.9 * Math.sin(Math.PI * v));
      o.c.copy(DEEP).lerp(GILL, ease(0.3, 0.8, v) * (0.6 + 0.4 * folds));
      o.glow = (1 - ease(0.3, 0.85, v)) * (0.75 + 0.25 * folds);
      o.shade = 0.6 + 0.4 * v;
      o.u = x;
      o.v = y;
    },
    { wrap: true, facing: new Vector3(0, 0, 1) },
  );
  // Soft arches of gill cross the opening, so the light shows between living tissue.
  const count = reed ? 0 : 4;
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count;
    const x0 = mix(-w * 0.62, w * 0.62, f) + (rand() - 0.5);
    const span = h * Math.sqrt(Math.max(0.1, 1 - (x0 / w) ** 2)) * 1.02;
    const bow = 2 + rand() * 1.5,
      thick = 0.8 + rand() * 0.5;
    rig.tube(
      (t, out) => {
        const y = mix(-span, span, t),
          lx = x0 + bow * Math.sin(Math.PI * t) - 1;
        const r = Math.min(1, Math.hypot(lx / w, y / h));
        return out.set(
          lx - (y / h) * w * LEAN * 0.6,
          y,
          -deep * 1.3 * (1 - ease(0.25, 1, r)) - 0.2 + 0.8 * Math.sin(Math.PI * t),
        );
      },
      (t) => {
        const s = (0.5 + 0.6 * Math.sin(Math.PI * t)) * thick * (1 + 0.12 * Math.sin(t * 40 + i));
        return [s * 1.1, s * 0.8];
      },
      14,
      6,
      (o, t, a) => {
        o.c.copy(GILL).lerp(DEEP, 0.35 + 0.3 * Math.cos(a));
        o.glow = 0.25 * Math.sin(Math.PI * t) * Math.max(0, -Math.cos(a) + 0.3);
        o.shade = 0.8 + 0.2 * Math.sin(t * 40 + i);
      },
      new Vector3(0, 0, 1),
    );
  }
  if (reed)
    // Rings of the windpipe lead inward.
    for (let i = 0; i < 3; i++) {
      const r = 0.75 - i * 0.2;
      rig.tube(
        (t, out) => {
          round(t * tau, w * r, h * r, out);
          out.z = -deep * 1.3 * (1 - ease(0.25, 1, r)) - 0.6;
          return out;
        },
        () => 0.9 - i * 0.15,
        20,
        5,
        (o) => {
          o.c.copy(GILL).lerp(DEEP, 0.4);
          o.glow = 0.2 + i * 0.2;
        },
        new Vector3(0, 0, 1),
      );
    }
  // Soft hide folds into the opening. Above, it swells into the hinge the cover grows from.
  rig.kind = Kind.hide;
  rig.grid(
    40,
    4,
    (o, u, v) => {
      const a = u * tau;
      edge(a, w, h, e);
      const hinge = reed ? 0.5 : 1 - freedom(e.x, e.y, w, h);
      const r = mix(0.95, (reed ? 1.45 : 1.12) + 0.25 * hinge, v);
      const crest =
        mix(reed ? -0.4 : -1.4, 1.6, hinge) + 0.4 * Math.sin(a * 9 + v * 3) * Math.sin(a * 4);
      const z = mix(-1.8, crest, ease(0, 0.35, v)) - ease(0.35, 1, v) * (crest + (reed ? 7 : 5));
      o.p.set(e.x * r, e.y * r, z);
      o.c.copy(GAP).lerp(HIDE, ease(0, 0.5, v));
      o.shade = 0.65 + 0.35 * v;
      o.u = a * 10;
      o.v = v * 5;
    },
    { wrap: true, facing: new Vector3(0, 0, 1) },
  );
}

const HOLD = [-0.15, 0.15];
/** The line along which a gill cover bends open, just below its hold. */
export const hingeOf = (p: Plate) => new Vector3(0, -0.05 * p.box.half.y, 1.5);
/** The slant of that line. Turning about it lifts the lower part of the cover outward. */
export const HINGE = new Vector3(-1, -1.1, 0).normalize();

/** One gill cover of grown shell, thick as a shield. */
export function gill(
  rig: Rig,
  p: Plate,
  body: number,
  bone: number,
  flap: number,
  slot: number,
  n: number,
) {
  const w = p.box.half.z * 1.02,
    h = p.box.half.y * 0.94;
  // Follow the curve of the flank, so the cover lies in the body like a grown scale.
  const cx = Math.abs(p.local.x),
    cy = p.local.y,
    cz = p.local.z + 10;
  const S = 40,
    grid = new Float32Array((S + 1) * (S + 1));
  for (let j = 0; j <= S; j++)
    for (let i = 0; i <= S; i++) {
      const d = flank(cz - (i - S / 2), Math.max(cy + j - S / 2, -15)) - cx + 0.6;
      grid[j * (S + 1) + i] = d < 0 ? -5 * (1 - Math.exp(d / 5)) : Math.min(d, 1.5);
    }
  rig.warp = (q) => {
    const fx = clamp(q.x + S / 2, 0, S - 0.001),
      fy = clamp(q.y + S / 2, 0, S - 0.001);
    const i = Math.floor(fx),
      j = Math.floor(fy),
      o = j * (S + 1) + i;
    q.z += mix(
      mix(grid[o], grid[o + 1], fx - i),
      mix(grid[o + S + 1], grid[o + S + 2], fx - i),
      fy - j,
    );
  };
  rig.on(body, Kind.flesh, slot);
  rig.place = frame(p, false);
  bed(rig, w * 0.9, h * 0.86, 3, false);
  rig.place = null;

  rig.on(bone, Kind.shell, slot);
  rig.mirrored = !p.side;
  // The top stays rooted; below the hold the cover bends away like the gill flap of a fish.
  rig.share = (o) => {
    o.a = bone;
    o.b = flap;
    o.w = ease(0, 5, (-0.5 - o.p.y + 1.1 * o.p.x) * 0.67);
  };
  const e = new Vector3();
  const hx = HOLD[0] * w,
    hy = HOLD[1] * h;
  // The shell grew out from its root at the upper front.
  const gx = -w * 0.8,
    gy = h * 1.2;
  const phase = (n >> 1) * 2;
  // Growth leaves broad steps, each overlapping the next like split slate.
  const growth = (x: number, y: number) => {
    const d = Math.hypot((x - gx) / w, (y - gy) / h);
    const ang = Math.atan2(y - gy, x - gx);
    return d * 2 + 0.12 * Math.sin(ang * 4 + phase);
  };
  const depth = (x: number, y: number) => {
    const lx = x + (y / h) * w * LEAN * 0.6;
    const r = Math.min(1.3, Math.hypot(lx / w, y / h));
    const d = Math.hypot((x - gx) / w, (y - gy) / h);
    const ang = Math.atan2(y - gy, x - gx);
    const rays = 0.9 * Math.max(0, Math.cos(ang * 9 + phase)) ** 2 * ease(0.5, 1.5, d);
    const g = growth(x, y),
      step = g - Math.floor(g);
    const dome = 2.4 * Math.max(0, 1 - r * r * 0.8);
    const sink = 1.6 * (1 - ease(0.2, 0.7, d));
    const pit = 1 * bump(Math.hypot(x - hx, y - hy), 0, 2.6);
    return (
      0.6 +
      dome +
      (rays + 0.8 * step ** 1.5) * ease(2.5, 5, Math.hypot(x - hx, y - hy)) -
      sink -
      pit
    );
  };
  const ox = -w * 0.3,
    oy = h * 0.6;
  // Wear gathers where the edge scrapes, in patches.
  const scuff = (a: number) => clamp(0.55 + 0.6 * Math.sin(a * 5 + phase) * Math.sin(a * 3 + 1));
  rig.grid(
    48,
    18,
    (o, u, v) => {
      const a = u * tau;
      outline(a, w, h, e);
      const x = mix(ox, e.x, v),
        y = mix(oy, e.y, v);
      o.p.set(x, y, depth(x, y));
      o.c.copy(SHELL);
      const free = freedom(e.x, e.y, w, h);
      const g = growth(x, y),
        step = g - Math.floor(g);
      const away = ease(2.5, 5, Math.hypot(x - hx, y - hy));
      o.wear = Math.max(
        ease(0.93, 1, v) * (0.4 + 0.6 * free) * (0.4 + 0.6 * scuff(a)),
        0.7 * ease(0.8, 0.95, step) * away * scuff(a + g),
      );
      o.u = Math.hypot(x - gx, y - gy);
      o.v = Math.atan2(y - gy, x - gx) * 14 + n * 3;
      const d = Math.hypot((x - gx) / w, (y - gy) / h);
      o.shade =
        (1 - 0.6 * bump(Math.hypot(x - hx, y - hy), 0, 3)) *
        (0.5 + 0.5 * ease(0.3, 1, d)) *
        mix(1, 0.6 + 0.4 * ease(0, 0.5, step), away);
    },
    { wrap: true, facing: new Vector3(0, 0, 1) },
  );
  rig.grid(
    48,
    5,
    (o, u, v, _i, j) => {
      const a = u * tau;
      outline(a, w, h, e);
      const z0 = depth(e.x, e.y);
      const k = [1, 1.03, 1.0, 0.7, 0.35, 0][j];
      const x = e.x * k,
        y = e.y * k;
      const z = j < 3 ? z0 - [0, 0.8, 2.4][j] : Math.min(depth(x, y), z0 + 2) - 2.6;
      o.p.set(x, y, z);
      if (j > 2) {
        o.kind = Kind.flesh;
        o.c.copy(GILL).lerp(DEEP, 0.55 + 0.3 * v);
        o.shade = 0.6;
      } else {
        o.c.copy(SHELL);
        o.wear = (0.85 - j * 0.3) * scuff(a) * freedom(e.x, e.y, w, h);
        o.shade = 1 - j * 0.25;
      }
      o.u = a * 10;
      o.v = v * 10;
    },
    { wrap: true, inside: new Vector3(0, 0, 4) },
  );
  hold(rig, (x, y) => depth(x + hx, y + hy), 3.4, hx, hy);
  cracks(rig, depth, w * 0.95, h, 100 + n, hx, hy);
  rig.mirrored = false;
  rig.share = null;
  rig.warp = null;
}

/**
 * The reed: a taut sac in the throat, bound by hoops of gristle like a windpipe. Air forced
 * through the slit down its middle makes the whistle.
 */
export function reed(rig: Rig, p: Plate, body: number, bone: number, slot: number) {
  const w = p.box.half.x,
    h = p.box.half.y;
  rig.on(body, Kind.flesh, slot);
  rig.place = frame(p, true);
  bed(rig, w, h, 5, true);
  rig.place = null;
  rig.on(bone, Kind.flesh, slot);
  const e = new Vector3();
  const hoops = 7;
  const hoopY = (i: number, x: number) => mix(-h * 0.78, h * 0.78, i / (hoops - 1)) - 0.022 * x * x;
  const slit = (x: number, y: number) =>
    Math.exp(-((x / (1.2 + 1.6 * (1 - (y / h) ** 2))) ** 2)) *
    (1 - ease(0.55, 0.95, Math.abs(y) / h));
  const swell = (x: number, y: number) => {
    const r = Math.min(1, Math.hypot(x / w, y / h));
    return 0.2 + 3.2 * Math.max(0, 1 - r * r) ** 0.7;
  };
  const gap = (h * 1.56) / (hoops - 1);
  const between = (x: number, y: number) => {
    const f = (y + 0.022 * x * x + h * 0.78) / gap;
    return Math.sin(Math.PI * clamp(f - Math.floor(f)));
  };
  rig.grid(
    48,
    16,
    (o, u, v) => {
      round(u * tau, w, h, e);
      const x = e.x * v,
        y = e.y * v;
      const s = slit(x, y),
        b = between(x, y);
      o.p.set(x, y, swell(x, y) + 0.7 * b * (1 - v * v) - 1.8 * s - 1.8 * ease(0.88, 1, v));
      o.c
        .copy(SAC)
        .lerp(GILL, 0.5 * b)
        .lerp(DEEP, clamp(ease(0.65, 1, v) * 0.8 + s * 0.6));
      o.glow = clamp(s * 1.2 + (1 - ease(0.1, 0.8, v)) * b * 0.3);
      o.more = 4;
      o.swell.set(x * 0.05, y * 0.03, 1.5 * (1 - v * v));
      o.u = x;
      o.v = y;
    },
    { wrap: true, facing: new Vector3(0, 0, 1) },
  );
  rig.grid(
    20,
    2,
    (o, u, v) => {
      round(u * tau, w, h, e);
      o.p.set(e.x * (1 - v), e.y * (1 - v), -1.6 - v);
      o.c.copy(DEEP);
    },
    { wrap: true, facing: new Vector3(0, 0, -1) },
  );
  rig.kind = Kind.horn;
  for (let i = 0; i < hoops; i++) {
    const y0 = hoopY(i, 0);
    const span = w * Math.sqrt(Math.max(0.05, 1 - ((y0 - 1) / h) ** 2)) * (y0 < 0 ? 0.9 : 1);
    for (const side of [1, -1]) {
      const inner = 1.6 + 2.4 * (1 - (y0 / h) ** 2);
      rig.tube(
        (t, out) => {
          const x = side * mix(inner, span * 1.05, t);
          const y = hoopY(i, x) + 0.8 * (1 - t) ** 3 * Math.sign(y0 || 1);
          return out.set(x, y, swell(x, y) + 0.35 - 2.2 * t ** 6 - 0.6 * (1 - t) ** 8);
        },
        (t) => {
          const k =
            (0.6 + 0.6 * Math.sin(Math.PI * clamp(t * 0.85 + 0.15))) *
            (1 + 0.12 * Math.sin(t * 17 + i * 2));
          return [1.1 * k, 1.1 * k];
        },
        12,
        8,
        (o, t, a) => {
          o.c.copy(HORN).lerp(RAW, 0.35 + 0.6 * ease(0.4, 1, t));
          o.wear = 0.4 * (1 - t) * Math.max(0, Math.cos(a));
          o.shade = (1 - 0.4 * t) * (0.6 + 0.4 * Math.max(0, Math.cos(a)));
          o.more = 4;
          o.swell.set(0, 0, 1.5 * (1 - t * t) * (1 - (y0 / h) ** 2));
        },
        new Vector3(0, 0, 1),
      );
    }
  }
  // A knot of shell at the foot of the slit carries the hold.
  const ky = -h * 0.3;
  const knot = (x: number, y: number) => swell(x, y) + 1.2;
  rig.kind = Kind.shell;
  rig.grid(
    24,
    6,
    (o, u, v) => {
      const a = u * tau;
      const R = 5.6 * (1 + 0.25 * Math.max(0, -Math.sin(a)) + 0.06 * Math.sin(a * 5));
      const x = Math.cos(a) * R * v * 1.1,
        y = ky + Math.sin(a) * R * v;
      o.p.set(x, y, knot(x, y) + 0.6 * (1 - v * v) - 2.5 * ease(0.7, 1, v));
      o.c.copy(SHELL);
      o.wear = ease(0.6, 0.8, v) * 0.5;
      o.shade = 0.3 + 0.7 * ease(0.2, 0.6, v);
      o.u = v * 6;
      o.v = a * 4;
    },
    { wrap: true, facing: new Vector3(0, 0, 1) },
  );
  hold(rig, (x, y) => knot(x, y + ky) + 0.4, 3.3, 0, ky);
  cracks(rig, (x, y) => swell(x, y) + 1.5, w, h, 300, 0, ky);
}
