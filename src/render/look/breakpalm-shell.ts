import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { random } from "../../sim/boxes";
import {
  bell,
  blend,
  clamp,
  crease,
  Form,
  fbm,
  mix,
  noise,
  type P,
  type Stuff,
  ss,
  tau,
} from "./breakpalm-form";
import { BELLY, DEEP, HIDE, layDepth, RAW, skin } from "./breakpalm-hide";
import { barnacles, folds } from "./breakpalm-limbs";
import { coastRadius } from "./coast";
import { GASH, type Marks } from "./wear";

/** The four states of the fight, then the two of growing back. */
export type ShellState = "whole" | "cracked" | "loose" | "gone" | "soft" | "hard";
type Kind = "leg" | "shoulder" | "chest" | "hand";

const BRONZE = "#52553f";
const BRONZE2 = "#7d6236";

/** The frame a plate is built in: x across, y up, d out of the body, all in metres. */
interface Frame {
  kind: Kind;
  W: number;
  H: number;
  at: (x: number, y: number, d: number, sculpt?: boolean) => P;
  /** How deep relief may be. */
  relief: number;
  /** Depth of the bed the shell lies on. */
  bed: number;
  wrap: boolean;
}

/** Roll the last metre of the shell back into its seat. The tangent at
 * the start of the bevel is unchanged, so there is no flat cut face. */
function bevel(x: number, limit: number, radius = 1) {
  const edge = limit - radius;
  const over = Math.abs(x) - edge;
  if (over <= 0) return x;
  return Math.sign(x) * (edge + radius * Math.tanh(over / radius));
}

// Keep the carved normals of the full relief, then press the bronze into
// a shallow layer outside the climbing surface. Only buried roots go deeper.
// A struck leg can expand by 0.9%, a cracked breast or shoulder lifts 20 cm.
function relief(d: number, sculpt: boolean, leg = false) {
  if (sculpt) return d * 0.65;
  const depth = d + 1.2;
  const base = leg ? 0.132 : 0.01;
  return base + (depth < 0 ? depth * 0.65 : (0.09 * depth) / (depth + 1.5));
}

/** The free tips curl into the hide. Round off the corners of the scutes
 * together so that their rims, splits and loose edges keep the same bend. */
function lip(x: number, y: number, width: number, height: number, d: number): P {
  const u = bevel(x, width + 0.18, 0.82);
  const v = bevel(y, height + 0.27, 0.92);
  const dx = Math.max(0, Math.abs(u) - width + 3);
  const dy = Math.max(0, Math.abs(v) - height + 3);
  const r = Math.hypot(dx, dy);
  const radius = 3 - 0.28 * ss(0.1, 0.8, Math.sin(x * 1.7 + y * 1.8));
  const cut = r > radius ? 1 - radius / r : 0;
  const roll = ss(2.2, 3.15, r) * (0.74 + 0.16 * Math.sin(x * 2 + y));
  return [u - Math.sign(u) * dx * cut, v - Math.sign(v) * dy * cut, d - roll];
}

function frameOf(kind: Kind, h: Vector3, side: number): Frame {
  if (kind === "leg") {
    const R = h.x;
    return {
      kind,
      W: Math.PI * R,
      H: h.y,
      wrap: true,
      relief: 1,
      bed: -1.7,
      at: (x, y, d, sculpt = false) => {
        const a = x / R;
        // The leg narrows under the overlapping tiers and at the two
        // ends. Ease that taper off where the corners already turn in.
        const lap = y + h.y * 0.16 + 0.51 * Math.sin(6 * a) + 0.18 * Math.sin(11 * a);
        const t = Math.abs(y / h.y);
        const ledge = ss(-0.02, 0.32, lap) * ss(1.3, 0.44, lap);
        const fold = bell(lap + 0.21, 0.51);
        // Do not cut a second shadow across the carved face. Only the
        // physical surface and the marks on it follow the narrow step.
        const tier = sculpt
          ? 0.88 * Math.sin(a) ** 6 * bell(lap, 1.1)
          : (0.06 + 0.83 * Math.sin(a) ** 6) * fold - 0.02 * ledge;
        const edge = 0.88 * ss(0.8, 1, t) + tier;
        const taper = edge * (1 - 0.92 * ss(0.72, 0.98, Math.abs(Math.sin(2 * a))));
        const r = (R + relief(d, sculpt, true) - taper) * coastRadius(a, 8);
        return [Math.sin(a) * r, bevel(y, h.y + 0.48, 1.35), Math.cos(a) * r];
      },
    };
  }
  if (kind === "shoulder") {
    const s = side ? 1 : -1;
    return {
      kind,
      W: h.z,
      H: h.y,
      wrap: false,
      relief: 1,
      bed: -1.6,
      at: (x, y, d, sculpt = false) => {
        const [u, v, z] = lip(x, y, h.z, h.y, relief(d, sculpt));
        return [s * (h.x + z), v, -s * u];
      },
    };
  }
  if (kind === "hand")
    return {
      kind,
      W: h.x,
      H: h.z,
      wrap: false,
      relief: 0.42,
      bed: -1.0,
      at: (x, y, d, sculpt = false) => {
        // Spread the outer scutes towards the knuckles, leaving the central coil round.
        const u = bevel(x * (1 + 0.12 * ss(4, 9, Math.abs(x))), h.x + 0.38, 0.92);
        const reach = 0.15 + 0.055 * Math.cos(x * 0.94);
        const v = bevel(y * (1 + reach * ss(4, 9, -y)), h.z + 0.48, 1);
        const edge = Math.min(h.x - Math.abs(u), h.z - Math.abs(v));
        const curl = ss(0.12, -0.48, edge) * (0.3 + 0.11 * Math.sin(x + y * 1.6));
        // The cracked plate lifts another 20 cm. Keep the carved normals of the spiral.
        const rise = sculpt ? d : 0.02 + Math.min(0, d + 0.8) + 0.08 * ss(-0.8, 2, d);
        return [u, h.y + rise - curl, -v];
      },
    };
  return {
    kind,
    W: h.x,
    H: h.y,
    wrap: false,
    relief: 1,
    bed: -1.4,
    at: (x, y, d, sculpt = false) => {
      return lip(x, y, h.x, h.y, h.z + relief(d, sculpt));
    },
  };
}

interface Scute {
  socket?: [number, number, number];
  x: number;
  /** Height of the root. */
  y: number;
  w: number;
  len: number;
  /** Depth at the root and at the free edge. */
  d0: number;
  d1: number;
  point: number;
  keel: number;
  seed: number;
  lean?: number;
  thick?: number;
}

/** Collects pieces of shell together with how each moves when cracked or still soft. */
class Pieces {
  f = new Form();
  shift: number[] = [];
  soft: number[] = [];
  /** Marks everything added since `first` as one rigid piece. */
  close(first: number, fr: Frame, coords: number[], move: (c: P) => P, soft: (c: P) => P) {
    for (let i = first; i < this.f.count; i++) {
      const k = (i - first) * 3;
      const c: P = [coords[k], coords[k + 1], coords[k + 2]];
      // Form has already calculated the bevel and keel normals.
      const p = fr.at(...c);
      for (let j = 0; j < 3; j++) this.f.pos[i * 3 + j] = p[j];
      const m = fr.at(...move(c));
      this.shift.push(m[0] - p[0], m[1] - p[1], m[2] - p[2]);
      this.soft.push(...fr.at(...soft(c)));
    }
  }
}

/** Records plate coordinates while a grid is built. */
function recorder(fr: Frame) {
  const coords: number[] = [];
  return {
    coords,
    at: (x: number, y: number, d: number) => {
      coords.push(x, y, d);
      return fr.at(x, y, d, true);
    },
  };
}

function scuteShape(s: Scute, fr: Frame) {
  const R = fr.relief;
  const thick = (s.thick ?? 1.15) * R;
  const halfW = (v: number) => {
    // Broad shoulders, then narrowing to a blunt or sharp point.
    const t = clamp((v - 0.4) / 0.6);
    const round = Math.sqrt(Math.max(0, 1 - t * t * 0.8));
    const sharp = 1 - t ** 1.5 * 0.8;
    return s.w * mix(round, sharp, s.point) * mix(0.86, 1, ss(0, 0.3, v));
  };
  // Chips knocked out of the free edge.
  const chip = (u: number) => {
    const n = noise(u * 3.1 + s.seed * 7.1, s.seed);
    const n2 = noise(u * 8 + s.seed * 3.3, s.seed + 5);
    const corner = ss(0.58, 1, Math.abs(u)) * ss(-0.2, 0.55, noise(s.seed, u * 0.7));
    return Math.max(0, n - 0.22) * 0.23 + Math.max(0, n2 - 0.27) * 0.14 + corner * 0.13;
  };
  const place = (u: number, v: number): [number, number] => {
    const vv = v - chip(u) * ss(0.6, 1, v);
    const nick = noise(v * 6 + s.seed, u > 0 ? 3 : 9);
    const edgeBite = 1 - Math.max(0, nick - 0.14) * 0.3 * u * u;
    // The top row grows in separate scallops. The rim light uses this
    // same contour where a loose plate peels away from the hide.
    const bite =
      s.y > fr.H * 0.9 && fr.kind !== "hand"
        ? (0.78 * u * u + 2.4 * chip(u) + 0.25 * noise(u * 4, s.seed)) * (1 - ss(0, 0.28, vv))
        : 0;
    return [s.x + u * halfW(vv) * edgeBite + (s.lean ?? 0) * vv * vv, s.y - vv * s.len - bite];
  };
  const height = (u: number, v: number) => {
    const dome = Math.sqrt(Math.max(0, 1 - u * u)) * 0.9 - 0.3;
    const keel = Math.max(0, 1 - Math.abs(u) / 0.4) ** 1.5 * s.keel * ss(0, 0.5, v);
    // Two lesser ribs beside the keel.
    const ribs = crease(Math.abs(u) - 0.55 - v * 0.1, 0.14) * 0.22 * ss(0.2, 0.6, v);
    const swell = Math.sin(Math.PI * Math.min(1, v * 1.05)) * 0.35;
    const turn = noise(u * 3.2, v * 3, s.seed);
    const lip = ss(0.78, 0.97, v) * (0.32 + 0.38 * turn - 1.8 * chip(u));
    const rough = noise(u * 2 + s.seed, v * 3, s.seed) * 0.1;
    let hollow = 0;
    if (s.socket) {
      const [x, y] = place(u, v);
      const [cx, cy, radius] = s.socket;
      hollow = ss(1.95, 0.65, Math.hypot(x - cx, y - cy) / radius);
    }
    // Seat the roots of the three finger scales below the rolled side scales.
    const tuck = fr.kind === "hand" && s.y < 0 ? 0.74 * ss(0.52, 0.06, v) : 0;
    return (
      -hollow -
      tuck +
      mix(s.d0, s.d1, v ** 0.8) +
      (dome + keel + ribs + swell + lip + rough) * R * ss(0, 0.3, v + 0.05)
    );
  };
  return { halfW, place, height, thick };
}

/**
 * One scute, or the part of it between two cuts. `cut0` and `cut1` give the limits in u along v.
 */
function scute(
  out: Pieces,
  fr: Frame,
  s: Scute,
  cut0: ((v: number) => number) | null,
  cut1: ((v: number) => number) | null,
  move: (c: P) => P,
) {
  const { place, height, thick } = scuteShape(s, fr);
  const rec = recorder(fr);
  const first = out.f.count;
  const span = ((cut1 ? cut1(0.5) : 1) - (cut0 ? cut0(0.5) : -1)) / 2;
  const cols = Math.max(3, Math.round((fr.wrap ? 1.86 * s.w : 8.5) * span));
  const rows = fr.wrap ? 6 : 7;
  const tone = blend(BRONZE, BRONZE2, noise(s.seed, 1.7) * 0.5 + 0.5);
  const R = fr.relief;
  // Rows of the section: 0 underside back, 1 wall foot, 2 wall head, 3.. top.
  const lo = (v: number) => (cut0 ? clamp(cut0(v), -1, 0.98) : -1);
  const hi = (v: number) => (cut1 ? clamp(cut1(v), -0.98, 1) : 1);
  // Column list with walls on both sides.
  const C: [number, number][] = [
    [0, 2],
    [0, 1],
  ];
  for (let i = 0; i <= cols; i++) C.push([i / cols, 0]);
  C.push([1, 1], [1, 2]);
  const Rw: [number, number][] = [];
  const faceEnd = fr.kind === "chest" ? 0.91 : 0.948;
  for (let j = 0; j <= rows; j++) Rw.push([(j / rows) * faceEnd, 0]);
  Rw.push([1, 1], [1, 2], [0.55, 3]);
  const bev = 0.44 * R;
  const coordsFor = (ci: number, rj: number) => {
    const [cu, ck] = C[ci];
    const [rv, rk] = Rw[rj];
    const v = rv;
    const a = lo(v),
      b = hi(v);
    const inset = (0.085 + 0.034 * noise(v * 5, s.seed)) / Math.max(0.3, span);
    let u = mix(a, b, cu);
    if (ck === 0) u = mix(a + inset, b - inset, cu);
    const k = Math.max(ck, rk === 3 ? 0 : rk);
    // A broken free end curls back over its own wall. The two sides
    // of a fault must still meet when the plate is whole.
    const free = fr.kind !== "hand" && !(cut0 && cu === 0) && !(cut1 && cu === 1);
    const bend = free ? ss(0.48, 0.98, v) * ss(0.28, 0.92, Math.abs(u)) : 0;
    const knock = free ? ss(0.6, 1, v) * bell(u - 0.53 * Math.sign(s.lean || 1), 0.23) : 0;
    const foot = k === 2 && free ? -0.02 : 0;
    const [x, y] = place(u * (1 - foot), v - foot * v - 0.075 * knock);
    const top = height(u, v) - R * (0.61 * bend + 0.44 * knock);
    let d = top;
    // The underside spans several rows. Keep its long triangles beneath
    // the curled face even when the broken pieces spread apart.
    if (rk === 3) d = fr.kind === "hand" ? Math.min(-1.42, top - thick) : -2.5;
    else if (k === 1) {
      d = top - bev * (1 + 0.48 * noise(u * 5, v * 4, s.seed));
      if (free) d = Math.min(d, -0.5 - 0.72 * bend - 0.61 * knock);
    } else if (k === 2) d = Math.min(fr.kind === "hand" ? -1.32 : -2.05, top - thick);
    return { x, y, d, u, v, k: rk === 3 ? 3 : k, cu };
  };
  const grid: ReturnType<typeof coordsFor>[] = [];
  out.f.grid(
    C.length - 1,
    Rw.length - 1,
    (_a, _b, i, j) => {
      const q = coordsFor(i, j);
      grid.push(q);
      const { u, v, k } = q;
      const onCut = (cut0 && q.cu === 0) || (cut1 && q.cu === 1);
      const edge = Math.min((1 - Math.abs(u)) * s.w * 0.5, (1 - v) * s.len);
      const toCut = Math.min(cut0 ? (u - lo(v)) * s.w : 9, cut1 ? (hi(v) - u) * s.w : 9);
      const rimWear = k === 1 ? 1 : k === 0 ? ss(0.9, 0.1, edge) * 0.73 : 0.2;
      const keelWear =
        k === 0 ? crease(u, 0.14) * 0.32 * ss(0.3, 0.8, v) * Math.min(1, s.keel * 1.5) : 0;
      const patchy = 0.72 + 0.82 * noise(u * 3.5 + s.seed * 5, v * 5, 2.2);
      // The roots sit in the shadow of the row above. Keep the torn
      // walls dark even where the open sky catches the worn bevel.
      const shade = mix(0.12, 1, ss(0.13, 0.51, v)) * (onCut ? 0.32 : 1);
      const wall = k >= 2 ? 0.08 : k === 1 ? 0.81 : 1;
      const st: Stuff = {
        c: k === 1 ? blend(tone, "#926942", 0.62) : tone,
        shell: 1,
        l: (0.9 + 0.2 * noise(s.seed, 4.4)) * (k >= 2 ? 0.25 : 1),
        wear: onCut ? 0 : k >= 2 ? 0.25 * patchy : clamp((rimWear + keelWear) * patchy),
        ao: shade * wall,
        ring: Math.hypot(u * 0.8, (v - 0.15) * 1.1) * s.len * 0.9 + s.seed,
        uv: [q.x + s.seed * 3.1, q.y + s.seed * 1.7],
        // Heat from the split spills a little way over the shell beside it.
        glow: k === 3 ? 0 : toCut < 1.2 ? -Math.max(0.001, ss(1.2, 0.2, toCut)) : 0,
      };
      return [rec.at(q.x, q.y, q.d), st];
    },
    { inside: fr.at(s.x, s.y - s.len * 0.5, s.d0 - 6), hard: [rows, rows + 1, rows + 2] },
  );
  // Hard rows duplicate corners; repeat their coordinates in the same order.
  const W = C.length;
  for (const j of [rows, rows + 1, rows + 2])
    for (let i = 0; i < W; i++) {
      const q = grid[j * W + i];
      rec.coords.push(q.x, q.y, q.d);
    }
  const softD = fr.bed + (fr.kind === "hand" ? 0.55 : 1.35);
  out.close(first, fr, rec.coords, move, ([x, y, d]) => {
    // Young shell: drawn in toward its root, thin and close to the body.
    return [mix(s.x, x, 0.88), mix(s.y, y, 0.84), softD + (d - fr.bed) * 0.25];
  });
}

/** Adds a form built in plate coordinates. */
function graft(out: Pieces, fr: Frame, tmp: Form, move: (c: P) => P, soft: (c: P) => P) {
  const rec = recorder(fr);
  const first = out.f.count;
  const g = new Form();
  g.add(tmp);
  for (let i = 0; i < tmp.count; i++) {
    const c: P = [tmp.pos[i * 3], tmp.pos[i * 3 + 1], tmp.pos[i * 3 + 2]];
    const p = rec.at(...c);
    // Carry the normal through the bend of the frame.
    const n = new Vector3(tmp.nor[i * 3], tmp.nor[i * 3 + 1], tmp.nor[i * 3 + 2]);
    const q = fr.at(c[0] + n.x * 0.05, c[1] + n.y * 0.05, c[2] + n.z * 0.05, true);
    n.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
    for (let k = 0; k < 3; k++) {
      g.pos[i * 3 + k] = p[k];
      g.nor[i * 3 + k] = n.getComponent(k);
    }
  }
  out.f.add(g);
  out.close(first, fr, rec.coords, move, soft);
}

/**
 * The hold for the cable grows in a spiral. A dark channel winds between
 * two weathered ridges. Only the hands retain the projecting hook.
 */
function hold(
  out: Pieces,
  fr: Frame,
  x: number,
  y: number,
  d: number,
  size: number,
  move: (c: P) => P,
  turn = 1,
) {
  const hook = fr.kind === "hand";
  const flat = hook ? 0.45 : 0.63;
  const tmp = new Form();
  const spine = (t: number) => {
    // Starts buried above and to one side, sweeps down and winds inward.
    const ang = Math.PI * 0.55 + t * Math.PI * 1.95;
    // Vary the arc and its cross section independently. The cable
    // still aims at the same opening even where the lip has broken.
    const warp = noise(t * 7, x + y);
    const R = mix(1.6, 0.5, t ** 0.8) + 0.19 * warp;
    const flatSpot = ss(0.15, 0.07, Math.abs(t - 0.45));
    const crack = bell(t - 22 / 36, 0.018);
    const r = mix(0.7, 0.05, t ** 1.0) * (0.7 + 0.3 * ss(0, 0.2, t));
    const lift = mix(-0.6, 0.6, ss(0, 0.4, t)) + 0.3 * Math.sin(t * Math.PI);
    return {
      x: Math.cos(ang) * R * turn * size,
      y: mix(Math.sin(ang) * R * 1.08, -0.89, flatSpot) * size,
      r: r * size * (1 + 0.42 * noise(t * 12, y)) * (1 - 0.63 * crack - 0.23 * flatSpot),
      crack,
      z: lift * size * 0.6 * flat,
    };
  };
  tmp.grid(
    10,
    36,
    (u, t) => {
      const c = spine(t);
      const a1 = spine(Math.min(1, t + 0.01)),
        a0 = spine(Math.max(0, t - 0.01));
      let tx = a1.x - a0.x,
        ty = a1.y - a0.y;
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      const a = (u - 0.5) * Math.PI * 1.5;
      const across = Math.sin(a),
        up = Math.cos(a);
      // Growth rings stand out as collars; a worn crest runs along the top.
      const ph = t * 22;
      const collar = (ph - Math.floor(ph)) * 0.07;
      const crest = Math.max(0, 1 - Math.abs(a) / 0.9);
      const w = c.r * (1 + collar);
      if (!hook) {
        const ridge = crease(Math.abs(a) - 0.87 - 0.22 * noise(t * 11, x), 0.86);
        const chip = noise(t * 19, u * 3);
        const broken = ss(0.12, 0.69, noise(t * 16, y + 3));
        const lip = (0.52 + 0.32 * chip - 0.68 * broken) * ridge;
        const z = c.z + lip + 0.12 * up + Math.min(up, 0) * 1.5 - c.crack * 1.33;
        return [
          [x - ty * across * w + c.x, y + tx * across * w + c.y, d + z],
          {
            c: "#69472d",
            shell: 1,
            wear: ridge * (0.58 + 0.55 * chip) * (1 - broken),
            ao:
              (0.19 + ridge * (0.78 - 0.5 * broken) + Math.abs(across) * 0.12) *
              (1 - 0.97 * c.crack),
            ring: ph / 1.6,
            uv: [t * 20, u * 6],
          },
        ];
      }
      const hgt = c.r * (0.8 + 0.7 * crest) * (1 + collar) * 0.55;
      const z = c.z + (up > 0 ? up * hgt : up * c.r * 1.6);
      return [
        [x - ty * across * w + c.x, y + tx * across * w + c.y, d + z],
        {
          c: "#6a5c3e",
          shell: 1,
          l: 1.15,
          wear: clamp(crest ** 1.5 * 1.0 + collar + t * 0.25) * ss(0.05, 0.25, t),
          ao: mix(0.3, 1.25, ss(-0.3, 0.8, up)),
          ring: ph / 1.6,
          uv: [t * 20, u * 6],
        },
      ];
    },
    { inside: [x, y, d - 60] },
  );
  // The hollow inside the curl.
  tmp.grid(
    14,
    3,
    (u, v) => {
      const a = u * tau;
      const r = v * size * (1.11 + 0.09 * Math.sin(3 * a + y) + 0.06 * Math.sin(5 * a));
      return [
        [
          x + Math.cos(a) * r,
          y + Math.sin(a) * r,
          d + (0.45 - 0.3 * (1 - v) - 0.5 * ss(0.7, 1, v)) * flat,
        ],
        { c: blend("#0b0a09", "#3a3a2c", ss(0.6, 1, v)), ao: 0.05 + v * v * 0.4, wet: 0.5 },
      ];
    },
    { inside: [x, y, d - 10] },
  );
  if (fr.wrap) {
    // Lay the coil out in metres on the nearest broad face, then convert
    // back to the angular coordinates of the leg. This keeps it round.
    const r = fr.W / Math.PI;
    const axis = (Math.round((x / fr.W) * 2) * Math.PI) / 2;
    const origin = Math.tan(x / r - axis);
    for (let i = 0; i < tmp.count; i++) {
      const along = (tmp.pos[i * 3] - x) / r;
      tmp.pos[i * 3] = r * (axis + Math.atan(origin + along));
    }
  }
  const softD = fr.bed + (fr.kind === "hand" ? 0.6 : 1.6);
  graft(out, fr, tmp, move, ([cx, cy, cd]) => [
    mix(x, cx, 0.5),
    mix(y, cy, 0.5),
    softD + (cd - d) * 0.15,
  ]);
}

/** A jagged fault running down the plate. */
function fault(x0: number, slope: number, seed: number) {
  const r = random(seed);
  const knots = Array.from({ length: 40 }, () => r() - 0.5);
  return (y: number) => {
    const t = (y + 50) / 2.6;
    const i = clamp(Math.floor(t), 0, 38);
    return x0 + slope * y + mix(knots[i], knots[i + 1], t - i) * 2.6;
  };
}

interface Panel {
  /** Middle of the panel across the plate, and half its width. */
  x: number;
  w: number;
  scutes: Scute[];
  faults: ((y: number) => number)[];
  holds: [number, number, number][];
}

function layout(fr: Frame, side: number, seed: number): Panel[] {
  const r = random(seed);
  const { W, H } = fr;
  const j = (a: number) => (r() - 0.5) * a;
  let n = seed * 10;
  const S = (
    x: number,
    y: number,
    w: number,
    len: number,
    d0: number,
    d1: number,
    point = 0.6,
    keel = 0.5,
    lean = 0,
  ): Scute => {
    n += 1.37;
    return { x, y, w, len, d0, d1, point, keel, lean, seed: n };
  };
  if (fr.kind === "leg") {
    const panels: Panel[] = [];
    // Three overlapping panels wrap the leg. The first faces forward.
    const count = 3;
    const w = W / count;
    for (let p = 0; p < count; p++) {
      const cx = (p * 2 * W) / count;
      const sc: Scute[] = [];
      const o = p ? j(1.2) : 0;
      // Lowest first; every higher scute laps over those below.
      sc.push(
        S(
          cx - w * 0.55 + j(0.6),
          -H * 0.25 + o,
          w * 0.62,
          H * 0.72 + j(1),
          -1.0,
          0.5,
          0.6,
          0.5,
          -0.6,
        ),
      );
      sc.push(
        S(
          cx + w * 0.55 + j(0.6),
          -H * 0.22 + o,
          w * 0.62,
          H * 0.74 + j(1),
          -1.0,
          0.55,
          0.7,
          0.5,
          0.6,
        ),
      );
      sc.push(S(cx + j(0.5), -H * 0.05 + o, w * 0.72, H * 1.05, -0.9, 0.95, 0.95, 1.0));
      sc.push(S(cx - w * 0.6, H * 0.55 + o, w * 0.6, H * 0.85 + j(1), -0.9, 0.9, 0.6, 0.6, -0.5));
      sc.push(S(cx + w * 0.6, H * 0.5 + o, w * 0.6, H * 0.85 + j(1), -0.9, 0.95, 0.6, 0.6, 0.5));
      sc.push(S(cx, H * 1.0, w * 1.02, H * 1.2, -0.9, 1.35, 0.7, p ? 1.0 : 0.5));
      const holds: Panel["holds"] = [];
      if (p === 0) holds.push([cx + (side ? 1.65 : -1.65), H * 0.38, 1.9]);
      else if (p === (side ? 1 : 2)) holds.push([cx + (side ? -2.35 : 2.35), H * 0.4, 1.7]);
      // The seam parts around the spiral, which stays on a single scute.
      const split = (dir: number, slope: number, n: number) => {
        const line = fault(cx + dir * w * 0.5, slope, seed + p * 7 + n);
        if (!holds.length) return line;
        const [x, y, size] = holds[0];
        return (v: number) => {
          const space = Math.sqrt(Math.max(0, (size * 2.15) ** 2 - (v - y) ** 2));
          return x + dir * Math.max(space, dir * (line(v) - x));
        };
      };
      panels.push({
        x: cx,
        w,
        scutes: sc,
        faults: [split(-1, 0.12, 1), split(1, -0.1 + (p % 2) * 0.04, 2)],
        holds,
      });
    }
    return panels;
  }
  const sc: Scute[] = [];
  if (fr.kind === "chest") {
    for (const e of [-1, 1]) {
      sc.push(S(e * W * 0.5, -H * 0.1, W * 0.36, H * 0.9, -1.0, 0.5, 0.7, 0.6, -e * 1.5));
      sc.push(S(e * W * 0.64, H * 0.6, W * 0.4, H * 1.05, -0.9, 0.8, 0.6, 0.7, -e * 1.2));
    }
    sc.push(S(0, H * 0.15, W * 0.45, H * 1.25, -0.8, 1.2, 1, 1.3));
    for (const e of [-1, 1])
      sc.push(S(e * W * 0.52, H * 1.02, W * 0.5, H * 0.85, -0.8, 1.1, 0.5, 0.7, -e));
    sc.push(S(0, H * 1.05, W * 0.52, H * 1.4, -0.6, 1.6, 0.9, 0.6));
    return [
      {
        x: 0,
        w: W,
        scutes: sc,
        faults: [fault(-W * 0.48, 0.15, 11), fault(W * 0.46, -0.12, 12)],
        holds: [[0, H * 0.3, 2.6]],
      },
    ];
  }
  if (fr.kind === "hand") {
    for (const e of [-1, 1, 0])
      sc.push(
        S(
          e * W * 0.62,
          -H * 0.15 + (e ? 1 : 0),
          W * 0.4,
          H * (e ? 0.8 : 0.9),
          -0.7,
          -0.1,
          0.8,
          0.7,
          e * 0.6,
        ),
      );
    for (const e of [-1, 1])
      sc.push(S(e * W * 0.55, H * 0.55, W * 0.48, H * 1.0, -0.6, 0.05, 0.6, 0.7, e * 0.5));
    sc.push(S(0, H * 1.0, W * 0.78, H * 1.45, -0.6, 0.25, 0.7, 0.4));
    return [
      {
        x: 0,
        w: W,
        scutes: sc,
        faults: [fault(-W * 0.52, 0.1, 21 + side), fault(W * 0.52, -0.12, 23 + side)],
        holds: [[0, H * 0.25, 2.5]],
      },
    ];
  }
  for (const e of [-1, 1])
    sc.push(S(e * W * 0.5, -H * 0.15, W * 0.6, H * 0.85, -0.8, 1.0, 0.8, 0.8, e * 0.5));
  sc.push(S(0, H * 0.0, W * 0.66, H * 1.08, -0.6, 1.5, 1, 1.3));
  for (const e of [-1, 1])
    sc.push(S(e * W * 0.55, H * 0.62, W * 0.62, H * 0.95, -0.6, 1.5, 0.7, 0.8, e * 0.4));
  sc.push({ ...S(0, H * 1.05, W * 1.05, H * 1.3, -0.4, 2.0, 0.75, 0.6), thick: 1.6 });
  return [
    {
      x: 0,
      w: W,
      scutes: sc,
      faults: [fault(-W * 0.56, 0.08, 31 + side), fault(W * 0.56, -0.1, 33 + side)],
      holds: [[0, H * 0.35, 1.9]],
    },
  ];
}

function seedOf(kind: Kind, side: number, variant: number) {
  return 100 + variant * 17 + side * 5 + kind.length;
}

/** The two overlapping tiers of each leg plate shed sparks along their chipped lips. */
export function legLips(half: Vector3, side: number, name: string) {
  const fr = frameOf("leg", half, side);
  const seed = seedOf("leg", side, name.startsWith("thigh") ? 1 : 0);
  return layout(fr, side, seed).flatMap((panel) =>
    panel.scutes.map((s) => {
      const { place, height } = scuteShape(s, fr);
      return (u: number, v: number) => {
        const across = (u * 2 - 1) * 0.96;
        const [x, y] = place(across, 1);
        return fr.at(x, y + 0.48 * v, height(across, 1));
      };
    }),
  );
}

/** Outline of a flat plate, as a share of its half width at height y. */
function girth(fr: Frame, y: number) {
  if (fr.wrap) return 1;
  const t = y / fr.H;
  if (fr.kind === "chest")
    return (
      0.95 *
      Math.sqrt(Math.max(0, 1 - Math.max(0, Math.abs(t) - 0.3) ** 2 / 0.5)) *
      (t < 0 ? 1 + t * 0.35 : 1)
    );
  if (fr.kind === "hand")
    return 0.97 * Math.sqrt(Math.max(0.05, 1 - Math.max(0, Math.abs(t) - 0.55) ** 2 / 0.22));
  return 0.95 * Math.sqrt(Math.max(0.05, 1 - Math.max(0, Math.abs(t) - 0.4) ** 2 / 0.4));
}

/** A continuous lower layer of bronze between the chipped scales. The outer
 * rings turn down into the hand and close underneath when the plate falls. */
function handBed(out: Pieces, h: Vector3, seed: number) {
  const first = out.f.count;
  // Cross section from the centre of the face, over the lip and back under it.
  const inset = [1, 0.38, 0.065, 0, 0, 0.012, 1];
  const depth = [0.09, 0.18, 0.36, 0.46, h.y, 2 * h.y, 2 * h.y];
  const shade = [0.23, 0.32, 0.5, 0.64, 0.48, 0.28, 0.15];
  // Spend more of each ring on the three knuckles and the folds between them.
  const back = [-1, -0.74, -0.25, 0.25, 0.74];
  const sides = [-1, -0.89, -0.38, 0, 0.38, 0.89];
  const front = [-1, -0.87, -0.68, -0.47, -0.32, -0.11, 0.11, 0.32, 0.47, 0.68, 0.87];
  const rim = [back, sides, front, sides].flatMap((points, side) =>
    points.map((t) => ({ side, t })),
  );
  out.f.grid(
    rim.length,
    6,
    (u, _v, i, j) => {
      const { side, t } = rim[i % rim.length];
      const a = u * tau;
      const chip = noise(Math.cos(a) * 7, Math.sin(a) * 7, seed);
      const corner = t === -1;
      const fingers = side === 2 || (side === 3 && corner);
      const notch = fingers ? bell(Math.abs(t) - 0.4, 0.16) : 0;
      const flake = Math.cos(12 * a + chip + j * 0.85);
      const bite = corner
        ? 0.52 - 0.16 * bell(j - 4, 0.58)
        : fingers
          ? -0.36 + 1.1 * notch + 0.11 * flake
          : 0.47 * flake - 0.07;
      const w = (h.x - bite) * (1 - inset[j]);
      const l = (h.z - bite) * (1 - inset[j]);
      const x = [t, 1, -t, -1][side] * w;
      const z = [-1, t, 1, -t][side] * l;
      const furrow = fingers ? Math.max(notch, corner ? 1 : 0) : 0;
      const roll = j === 3 || j === 4 ? 0.12 * flake + 0.22 * notch : 0;
      const root = j === 5 ? (corner ? 0.12 : 0.14 * (1 + flake) + 0.06 * notch) : 0;
      const y = h.y - depth[j] - roll + root;
      const fold = fingers ? Math.max(furrow, ss(2, 4, j)) : 0;
      const bronze = blend(BRONZE, BRONZE2, 0.5 + chip * 0.45);
      return [
        [x, y, z],
        {
          c: blend(j < 3 ? "#5a2a28" : bronze, blend(HIDE, BELLY, 0.23 * furrow), fold),
          shell: j < 3 ? 0 : 1 - fold,
          raw: j < 3 ? 0.6 * (1 - fold) : 0,
          wet: fold,
          ao: shade[j] * (1 - 0.35 * notch) + 0.22 * fold,
          wear: j === 3 || j === 4 ? 0.38 - 0.31 * flake : 0,
          ring: j * 1.8 + chip + roll,
          uv: [x + y, z - y],
          glow: j < 3 ? -1.24 : 0,
        },
      ];
    },
    { wrap: true, inside: [0, 0, 0] },
  );
  const p = out.f.pos;
  for (let i = first * 3; i < p.length; i += 3) {
    out.shift.push(0, 0, 0);
    out.soft.push(p[i] * 0.9, p[i + 1] * 0.8 - 0.22, p[i + 2] * 0.9);
  }
}

function buildPanel(fr: Frame, pn: Panel, seed: number) {
  const out = new Pieces();
  const r = random(seed);
  const nf = pn.faults.length;
  const region = (x: number, y: number) => pn.faults.filter((f) => f(y) < x).length;
  // Each column between faults is broken once more across, at its own height.
  const crossY = Array.from(
    { length: nf + 1 },
    (_, i) => (i % 2 ? -0.25 : 0.1) * fr.H + (r() - 0.5) * 2,
  );
  // On a leg the pieces cannot all move apart, so each draws in toward its own middle.
  const gap = fr.kind === "hand" ? 1 : 0.5;
  const mover = (col: number, upperHalf: boolean) => {
    const c = col - nf / 2;
    const dx = fr.wrap ? c * gap * 0.35 : c * gap;
    const dy = (upperHalf ? 0.5 : -0.45) * gap + (col % 2 ? 0.3 : -0.25);
    const dd = 0.1 + ((col + (upperHalf ? 1 : 0)) % 2) * 0.25;
    const twist = (r() - 0.5) * 0.06;
    const py = upperHalf ? fr.H * 0.5 : -fr.H * 0.5;
    const x0 = col ? pn.faults[col - 1](0) : pn.x - pn.w * 1.1,
      x1 = col < nf ? pn.faults[col](0) : pn.x + pn.w * 1.1;
    const mid = (x0 + x1) / 2;
    const draw = fr.wrap ? 1 - (gap * 0.9) / (x1 - x0) : 0.97;
    return ([x, y, d]: P): P => [
      mid + (x - mid) * draw + dx - (y - py) * twist,
      y + dy + (x - mid) * twist,
      d + dd * fr.relief,
    ];
  };
  const movers = crossY.map((_, c) => [mover(c, false), mover(c, true)]);
  const pick = (x: number, y: number) => {
    const c = region(x, y);
    return movers[c][y > crossY[c] ? 1 : 0];
  };
  const softD = fr.bed + (fr.kind === "hand" ? 0.4 : 1.0);

  for (const s of pn.scutes) {
    const { halfW, place, height } = scuteShape(s, fr);
    const midY = s.y - s.len * 0.5;
    const toU = (f: (y: number) => number) => (v: number) => {
      const y = s.y - v * s.len;
      return (f(y) - s.x - (s.lean ?? 0) * v * v) / Math.max(0.5, halfW(Math.min(v, 0.8)));
    };
    const cuts = pn.faults.map(toU).filter((c) => Math.abs(c(0.45)) < 0.75);
    const edges: (((v: number) => number) | null)[] = [null, ...cuts, null];
    const moves: ((c: P) => P)[] = [];
    for (let i = 0; i < edges.length - 1; i++) {
      const a = edges[i],
        b = edges[i + 1];
      const um = ((a ? a(0.45) : -1) + (b ? b(0.45) : 1)) / 2;
      const xm = s.x + um * halfW(0.45);
      moves.push(pick(xm, midY));
      scute(out, fr, s, a, b, moves[i]);
    }
    // Only the deepest part of a tear catches light. Leave dark bridges between embers.
    for (const [i, cut] of cuts.entries()) {
      const rec = recorder(fr);
      const first = out.f.count;
      out.f.grid(
        2,
        10,
        (u, v) => {
          const c = clamp(cut(v), -0.98, 0.98);
          const [x, y] = place(c, v);
          const deep = u === 0.5 && Math.abs(cut(v)) < 0.97;
          const ember = deep ? ss(-0.55, 0.23, noise(v * 8, s.seed + i)) : 0;
          return [
            rec.at(x, y, height(c, v) - 0.55 * fr.relief - (u === 0.5 ? 0.25 : 0)),
            { c: "#150c09", glow: -(0.64 + 1.56 * ember), ao: 0.16 },
          ];
        },
        { inside: fr.at(s.x, midY, -8) },
      );
      let k = 0;
      out.close(
        first,
        fr,
        rec.coords,
        (c) => {
          const side = k++ % 3;
          const A = moves[i](c),
            B = moves[i + 1](c);
          const t = side / 2;
          // Reach a little under both halves.
          const e = (t - 0.5) * 0.3;
          return [mix(A[0], B[0], t) + e, mix(A[1], B[1], t), mix(A[2], B[2], t)];
        },
        ([x, y]) => [x, y, softD - 0.5],
      );
    }
  }
  for (const [x, y, size] of pn.holds) {
    // It grows from the topmost scute.
    const host = pn.scutes[pn.scutes.length - 1];
    const { height, halfW } = scuteShape(host, fr);
    const v = (host.y - y) / host.len;
    const d = height((x - host.x) / halfW(v), v) + (host.socket ? 0.32 : -0.35);
    hold(out, fr, x, y, d, size, pick(x, y), seed % 2 ? 1 : -1);
  }

  // Barnacles gather low on the shell and in its lee.
  const clusters = fr.wrap ? 3 : 5;
  let onKnuckle = fr.kind === "hand";
  for (let i = 0; i < clusters; i++) {
    const s = pn.scutes[(i * 2 + Math.floor(r() * 2)) % pn.scutes.length];
    const { place, height } = scuteShape(s, fr);
    const u = (r() < 0.5 ? -1 : 1) * (0.3 + r() * 0.35),
      v = 0.55 + r() * 0.25;
    let [x, y] = place(u, v);
    if (pn.holds.some(([hx, hy, hs]) => Math.hypot(hx - x, hy - y) < hs * 2)) continue;
    if (pn.faults.some((f) => Math.abs(f(y) - x) < 1.2)) continue;
    // The first colony straddles the outer finger scale and its bed.
    let d = height(u, v);
    if (onKnuckle) {
      x = fr.W * 0.84;
      y = -fr.H * 0.8;
      d = -0.54;
      onKnuckle = false;
    }
    const tmp = new Form();
    barnacles(
      tmp,
      [x, y, d - 0.1],
      [0, 0, 1],
      (0.55 + r() * 0.3) * (fr.kind === "hand" ? 0.7 : 1),
      6 + Math.floor(r() * 5),
      r,
    );
    graft(out, fr, tmp, pick(x, s.y - s.len * 0.5), () => [x, y, fr.bed - 0.3]);
  }

  // The bed under the scutes. It stays behind when pieces part, and burns in the gaps.
  if (fr.kind !== "hand") {
    const rec = recorder(fr);
    const first = out.f.count;
    out.f.grid(
      fr.wrap ? 30 : 14,
      6,
      (u, v) => {
        const y = mix(-fr.H * 0.8, fr.H * 0.88, v);
        const x = pn.x + (u * 2 - 1) * pn.w * (fr.wrap ? 1 : girth(fr, y) * 0.84);
        return [
          rec.at(x, y, fr.wrap ? -1.86 : -2.22),
          { c: BRONZE, shell: 1, ao: 0.28, uv: [x, y], glow: -1.24 },
        ];
      },
      { inside: fr.at(pn.x, 0, -8) },
    );
    out.close(
      first,
      fr,
      rec.coords,
      (c) => c,
      ([x, y]) => [mix(pn.x, x, 0.9), y * 0.9, softD],
    );
  }
  return out;
}

/** What is left when the shell is torn away. */
function woundOf(fr: Frame, seed: number) {
  const f = new Form();
  const r = random(seed + 99);
  if (fr.kind === "chest") {
    // The way in: a throat of torn flesh and broken ribs around a deep gold light.
    const W = fr.W,
      H = fr.H;
    // Torn bundles fan from the throat to the lip. The grooves cross
    // the edge of the wound rather than following its circumference.
    f.grid(
      84,
      17,
      (u, v) => {
        const a = u * tau;
        const x = Math.sin(a),
          y = Math.cos(a);
        const grain = noise(x * 6, y * 6, seed + v * 3);
        const split = a * 25 + 1.6 * Math.sin(5 * a + v * 3) + grain;
        const strand = 0.5 + 0.5 * Math.sin(split);
        const valley = ss(0.55, 0.08, strand);
        const t = ss(0.34, 1, v);
        const flare = ss(0, 0.31, v);
        const rip = 0.05 * Math.sin(a * 5 + 1) + 0.04 * grain + 0.045 * strand;
        const k = (1 - t) * (1.042 - 0.145 * flare + rip) + 0.04;
        const stone = ss(0, 0.1, v) * ss(0.28, 0.1, v) * ss(0.2, 0.67, grain + strand * 0.55);
        const rag = 0.64 * grain + 0.9 * strand - 0.53 * valley;
        const depth = mix(-3.3, 0.26, flare) - 9.5 * t + (1 - t) * rag;
        const pulp = blend("#311419", "#803b32", strand);
        const skin = blend(HIDE, pulp, ss(0, 0.12, v + grain * 0.08));
        return [
          [x * W * k * (1 - t * 0.45), y * H * k - t * 0.8, depth],
          {
            c: blend(skin, "#ae9e86", stone),
            bone: stone,
            raw: ss(0, 0.14, v) * (1 - stone) * 0.48,
            wet: 0.24 + 0.63 * valley,
            ao: (0.54 + 0.44 * strand - 0.22 * valley) * (1 - t * 0.65),
            glow: t ** 3 * 1.6 + valley * ss(0.25, 0.65, v) * 0.22,
            ring: valley * ss(0.17, 0.44, v) * 0.24,
            uv: [u * 65, v * 19 + 2 * grain],
          },
        ];
      },
      { wrap: true, inside: [0, 0, -40] },
    );
    f.lump([0, -0.8, -9.3], [2.2, 3.2, 1], 12, 8, () => ({ c: DEEP, glow: 2.2 }));
    // Broken ribs reach in from both sides.
    for (const e of [-1, 1])
      for (let i = 0; i < 5; i++) {
        const y = mix(5.5, -5.5, i / 4) + (r() - 0.5);
        const reach = 0.35 + r() * 0.35;
        const x0 = e * W * 0.95 * Math.sqrt(1 - (y / H) ** 2 * 0.8);
        const z0 = -1 - Math.abs(y) * 0.1;
        f.tube(
          [
            [x0 * 1.1, y + 0.5, z0 - 1.5, 0.9, 0.7],
            [x0 * 0.85, y + 0.2, z0 + 0.6, 0.75, 0.55],
            [x0 * (1 - reach * 0.7), y - 0.8, z0 + 0.4 - reach * 2, 0.55, 0.4],
            [x0 * (1 - reach), y - 1.6, z0 - reach * 3, 0.2, 0.15],
          ],
          5,
          5,
          (t) => ({
            c: blend(RAW, "#b09a80", ss(0.1, 0.6, t)),
            bone: ss(0.1, 0.5, t),
            raw: 1 - ss(0.1, 0.5, t),
            glow: 0.25 * t,
            wet: 1,
          }),
          { up: [0, 0, 1] },
        );
      }
    // Remnants of the attachment lie across the torn edge.
    for (const side of [-1, 1])
      for (let i = 0; i < 10; i++) {
        const a = (i - 4.5 + r() * 0.57) * 0.16;
        const x = side * Math.cos(a) * W,
          y = Math.sin(a) * H;
        const chip = i === 1 || i === 4 || i === 8;
        const w = 0.42 + r() * 0.5;
        const draw = 0.997 + r() * 0.072;
        f.tube(
          [
            [x * 1.03, y * 1.23, -2.85, 0.04],
            [x * (draw + 0.06), y * 1.1 + 0.27, -0.75, w, w * 0.77],
            [x * draw, y + 0.14, 0.41, w * 0.76, w * 0.54],
            [x * (draw - 0.16), y * 0.88 - 0.34, 0.18, w * 0.32],
          ],
          5,
          3,
          (t, angle) => ({
            c: chip ? blend("#483933", "#bcaa8f", t) : blend("#391318", "#9d5944", t * t),
            raw: chip ? 0 : 0.54,
            bone: chip ? 0.92 : 0,
            wet: chip ? 0.18 : 0.44,
            ao: 0.68 + 0.25 * Math.sin(angle),
          }),
          { up: [0, 1, 0] },
        );
      }
    // The torn roots turn under the rim instead of jutting past the
    // climbable seat when the hand closes the shell.
    for (let i = 0; i < f.pos.length; i += 3) {
      f.pos[i] = bevel(f.pos[i], W + 0.4, 1.65);
      f.pos[i + 1] = bevel(f.pos[i + 1], H + 0.4, 1.45);
    }
    return f;
  }

  const R = fr.kind === "hand" ? 0.4 : 1;
  const span = fr.W;
  const cols = fr.wrap ? 72 : 30;
  const rows = 34;
  // Rows of attachment ridges where each tier of scutes was anchored.
  const anchors = [0.6, 0.08, -0.45].map((k) => k * fr.H + (r() - 0.5));
  const surf = (u: number, v: number) => {
    const y0 = mix(-fr.H, fr.H, v);
    const xr = fr.wrap ? (u * 2 - 1) * span : u * 2 - 1;
    const ang = fr.wrap ? (xr / span) * Math.PI : 0;
    const nx = fr.wrap ? Math.sin(ang) * 4 : xr * 2.5,
      nz = fr.wrap ? Math.cos(ang) * 4 : 0;
    const n = fbm(nx * 1.3 + seed, y0 * 0.25, nz * 1.3);
    const ragged = fr.wrap ? 0.92 + 0.08 * n : 1;
    const y = y0 * ragged;
    const x = fr.wrap ? xr : xr * span * girth(fr, y0) * (0.95 + 0.08 * n);
    const edge = fr.wrap
      ? ss(0.72, 1, Math.abs(v * 2 - 1))
      : ss(0.62, 1, Math.max(Math.abs(xr), Math.abs(v * 2 - 1) * 0.98));
    // Muscle strands run along the limb; folds cross them.
    const along = fr.wrap ? (ang / tau) * 24 : x * 0.45;
    const strand = Math.abs(Math.sin((along + n * 0.8 + y * 0.04) * Math.PI));
    const bundle = Math.sin(((fr.wrap ? (ang / tau) * 14 : x * 0.3) + n * 0.5) * Math.PI);
    let ridge = 0,
      under = 0;
    for (const [i, a] of anchors.entries()) {
      const wave = fr.wrap ? Math.sin(ang * 6 + i * 2) : Math.sin(x * 0.5 + i * 2);
      const ay = a + wave * 1.4 + n * 0.8;
      const broken = ss(-0.6, -0.1, noise(nx * 2 + i * 7, nz * 2 + i + seed));
      ridge = Math.max(ridge, bell(y - ay, 0.8) * broken);
      under = Math.max(under, bell(y - ay + 1.2, 0.7) * broken);
    }
    const fo = folds(y * 0.4 + n * 1.2 + (fr.wrap ? Math.sin(ang * 3) : x * 0.08), seed);
    const pitK = ss(0.45, 0.7, noise(nx * 3 + 3, y * 0.6, nz * 3 + seed));
    let d =
      fr.bed +
      (0.7 + bundle * 0.3 + strand * 0.15 + fo * 0.25 + ridge * 0.8 - under * 0.2 - pitK * 0.25) *
        R;
    // Torn lip of hide around the edge.
    const lip = bell(edge - 0.55, 0.3) * 0.8 * R;
    d = mix(d + lip, fr.bed - (fr.wrap ? 0.2 : fr.kind === "hand" ? 0.1 : 1.2), ss(0.6, 1, edge));
    return { x, y, d, edge, strand, bundle, ridge, under, fo, n, pitK };
  };
  f.grid(
    cols,
    rows,
    (u, v) => {
      const q = surf(u, v);
      const flesh = blend(
        blend("#5a2224", "#9a4c42", q.strand * 0.45 + q.bundle * 0.3 + 0.2),
        "#2e1216",
        ss(0.1, -0.5, q.fo) * 0.6 + q.under * 0.8 + q.pitK * 0.6,
      );
      const sinew = blend(flesh, "#b89480", ss(0.3, 1, q.ridge) * 0.7);
      const skinK = ss(0.35, 0.7, q.edge + q.n * 0.3);
      // Light behind a loose plate gathers under its upper edge; afterwards embers linger in the pits.
      const upperGlow = ss(-0.6, 0.55, q.y / fr.H) * (1 - ss(0.85, 1, q.edge));
      return [
        fr.at(q.x, q.y, q.d),
        {
          c: blend(sinew, HIDE, skinK),
          raw: 1 - skinK,
          wet: 1 - skinK * 0.5,
          ao: clamp(
            0.9 +
              q.bundle * 0.2 +
              q.strand * 0.15 +
              q.fo * 0.4 +
              q.ridge * 0.3 -
              q.under * 0.5 -
              q.pitK * 0.4,
            0.25,
            1.2,
          ),
          glow:
            (1 - skinK * 0.5) *
            (0.25 + upperGlow * 1.5) *
            (0.6 + 0.6 * (1 - q.strand) + q.under * 0.4),
          ring: (1 - skinK) * (q.pitK * 0.4 + ss(0.6, 1, q.under) * ss(0.15, 0.4, q.n) * 0.35),
          uv: [q.x, q.y],
        },
      ];
    },
    { wrap: fr.wrap, inside: fr.wrap ? (p) => [0, p[1], 0] : fr.at(0, 0, -10) },
  );
  // Snapped cords of sinew still hanging from the anchors.
  const cords = fr.wrap ? 10 : 6;
  for (let i = 0; i < cords; i++) {
    const u = fr.wrap ? (i + r()) / cords : 0.2 + r() * 0.6;
    const v = 0.3 + r() * 0.5;
    const q = surf(u, v);
    const L = 1.8 + r() * 2.5;
    const sway = (r() - 0.5) * 1.5;
    const lift = 0.6 * R;
    const w = 0.5 * Math.max(0.6, R);
    f.tube(
      [
        [...fr.at(q.x, q.y + 0.5, q.d - 0.4), w, w * 0.7],
        [...fr.at(q.x + sway * 0.3, q.y - L * 0.3, q.d + lift), w * 0.8, w * 0.55],
        [...fr.at(q.x + sway * 0.7, q.y - L * 0.7, q.d + lift * 0.8), w * 0.5, w * 0.35],
        [...fr.at(q.x + sway, q.y - L, q.d + lift * 0.3), 0.04, 0.04],
      ],
      5,
      6,
      (t) => ({ c: blend("#7a3029", "#c2a48c", t), raw: 0.7, wet: 1, ao: 0.95 }),
    );
  }
  return f;
}

const MOVE_HEAD = "uniform vec4 stateU; attribute vec3 shiftA; attribute vec3 softA;";
const MOVE = "moved=mix(position,softA,stateU.x)+shiftA*stateU.w;";

/** The outside of a whole plate, read off its scutes, for laying marks of light on it. */
function outsideOf(fr: Frame, panels: Panel[]) {
  const nx = fr.wrap ? 96 : 48,
    ny = 48;
  const X0 = -fr.W * (fr.wrap ? 1 : 1.3),
    XS = -2 * X0;
  const Y0 = -fr.H * 1.3,
    YS = -2 * Y0;
  const top = new Float32Array(nx * ny).fill(-99);
  const cellX = (x: number) => {
    const i = Math.floor(((x - X0) / XS) * nx);
    return fr.wrap ? ((i % nx) + nx) % nx : clamp(i, 0, nx - 1);
  };
  const cellY = (y: number) => clamp(Math.floor(((y - Y0) / YS) * ny), 0, ny - 1);
  for (const pn of panels)
    for (const s of pn.scutes) {
      const { place, height } = scuteShape(s, fr);
      const n = 40;
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++) {
          const u = (i / n) * 2 - 1,
            v = j / n;
          const [x, y] = place(u, v);
          const k = cellY(y) * nx + cellX(x);
          top[k] = Math.max(top[k], height(u, v));
        }
    }
  for (const pn of panels)
    for (const [hx, hy, hs] of pn.holds) {
      const base = top[cellY(hy) * nx + cellX(hx)];
      const up = hs * (fr.kind === "hand" ? 0.7 : 0.62);
      for (let j = -12; j <= 12; j++)
        for (let i = -12; i <= 12; i++) {
          const r = Math.hypot(i, j) / 12;
          if (r > 1) continue;
          const k = cellY(hy + (j / 12) * hs * 1.8) * nx + cellX(hx + (i / 12) * hs * 1.8);
          top[k] = Math.max(top[k], base + up * (1 - r * r * 0.7));
        }
    }
  const has = (x: number, y: number) => top[cellY(y) * nx + cellX(x)] > -50;
  const depth = (x: number, y: number) => {
    let d = -99;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++)
        d = Math.max(d, top[clamp(cellY(y) + b, 0, ny - 1) * nx + cellX(x + (a * XS) / nx)]);
    return d > -50 ? d : fr.bed + 0.5;
  };
  /** How far the shell reaches from its middle in direction `a`. */
  const reach = (a: number) => {
    let r = 0;
    for (let t = 0.2; t < 1.3; t += 0.02)
      if (has(Math.sin(a) * t * fr.W, Math.cos(a) * t * fr.H)) r = t;
    return r;
  };
  return { has, depth, reach };
}

/** Ribbons of light, each a strip of quads. */
function ribbons() {
  const pos: number[] = [],
    col: number[] = [],
    idx: number[] = [];
  return {
    strip(cols: number, rows: number, at: (u: number, v: number) => [P, number]) {
      const first = pos.length / 3;
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) {
          const [p, k] = at(i / cols, j / rows);
          pos.push(...p);
          col.push(k, k, k);
        }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const a = first + j * (cols + 1) + i,
            c = a + cols + 1;
          idx.push(a, a + 1, c, a + 1, c + 1, c);
        }
    },
    geometry() {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute("color", new BufferAttribute(new Float32Array(col), 3));
      g.setIndex(idx);
      return g;
    },
  };
}

/**
 * The marks the fight lays on a plate, shaped to this shell: hairline splits, a bright rim and a
 * bed of light for when it hangs loose, and the gash of an open seam.
 */
function marksOf(fr: Frame, panels: Panel[], seed: number): Marks {
  const o = outsideOf(fr, panels);
  const lift = 0.35 * Math.max(0.6, fr.relief);
  const on = (x: number, y: number, up = lift) => fr.at(x, y, o.depth(x, y) + up);
  const r = random(seed + 7);

  const splits = ribbons();
  for (const pn of panels)
    for (const [n, f] of pn.faults.entries()) {
      // Short branches off the real faults.
      for (const [k, dir] of [
        [0.45, 1],
        [-0.1, -1],
        [-0.45, 1],
      ]) {
        const y0 = (k + (r() - 0.5) * 0.2) * fr.H;
        const x0 = f(y0);
        const s = (n ? -dir : dir) * (1.5 + r() * 1.5);
        const pts = Array.from({ length: 7 }, (_, i) => {
          const t = i / 6;
          return [x0 + s * t, y0 - t * 2.2 + noise(i, x0) * 0.31 * ss(0, 0.3, t)];
        });
        if (!pts.every(([x, y]) => o.has(x, y))) continue;
        if (
          fr.wrap &&
          pn.holds.some(([hx, hy, size]) =>
            pts.some(([x, y]) => Math.hypot(x - hx, y - hy) < size * 2),
          )
        )
          continue;
        splits.strip(2, 6, (u, v) => {
          const [x, y] = pts[Math.round(v * 6)];
          const heat = ss(-0.6, 0.25, noise(v * 6, y0));
          const width = (0.04 + 0.16 * heat) * (1 - v);
          return [on(x, y + (u - 0.5) * width, lift * 0.3), u === 0.5 ? heat : 0];
        });
      }
    }

  // A fine core of light down each real fault, pale once the plate hangs loose.
  for (const pn of panels)
    for (const f of pn.faults) {
      const ys: number[] = [];
      for (let y = fr.H * 0.85; y > -fr.H * 0.85; y -= 0.6) if (o.has(f(y), y)) ys.push(y);
      if (ys.length < 4) continue;
      splits.strip(2, ys.length - 1, (u, v) => {
        const y = ys[Math.round(v * (ys.length - 1))];
        const heat = ss(-0.52, 0.1, noise(y * 1.4, seed));
        const w = (u - 0.5) * (0.08 + 0.16 * heat) * Math.sin(Math.PI * v) ** 0.5;
        return [on(f(y) + w + 0.13 * noise(y * 2, pn.x), y, lift * 0.35), u === 0.5 ? heat : 0];
      });
    }

  // The rim runs along those free edges of scutes that form the outline of the whole.
  const rim = ribbons();
  // The hand scutes are much longer. Limit the rim width in metres so
  // the curled ends stay as fine as the cracks between the fingers.
  for (const pn of panels)
    for (const s of pn.scutes) {
      const { place, height } = scuteShape(s, fr);
      const band = (fr.kind === "hand" ? 0.13 : 0.25) / s.len;
      const edge: [number, number][] = [];
      for (let i = 0; i <= 16; i++) edge.push([-1 + (i / 16) * 2, 0.97]);
      const out = edge.map(([u, v]) => {
        const [bx, by] = place(u * 1.05, v + 1.2 / s.len);
        return !o.has(bx + u * 0.6, by - 0.6);
      });
      let run: [number, number][] = [];
      const flush = () => {
        if (run.length > 3) {
          const pts = run;
          rim.strip(1, pts.length - 1, (a, b) => {
            const [u, v] = pts[Math.round(b * (pts.length - 1))];
            const vv = v - a * band * Math.sin(Math.PI * b) ** 0.5;
            const [x, y] = place(u * 0.97, vv);
            return [fr.at(x, y, height(u * 0.97, vv) + lift), 1];
          });
        }
        run = [];
      };
      for (const [i, e] of edge.entries()) {
        if (out[i]) run.push(e);
        else flush();
      }
      flush();
    }
  // Let the light break at the roots instead of bridging the gaps.
  for (const pn of panels)
    for (const s of pn.scutes) {
      if (s.y < fr.H * 0.9) continue;
      const { place, height } = scuteShape(s, fr);
      for (const side of [-1, 1])
        rim.strip(10, 1, (u, v) => {
          const x = side * (0.025 + u * 0.92);
          const [px, py] = place(x, 0);
          const intact = pn.faults.every((cut) => Math.abs(cut(py) - px) > 0.45);
          const width = intact ? (0.18 + 0.1 * noise(x * 7, s.seed)) * Math.sin(Math.PI * u) : 0;
          const y = (0.62 + 0.2 * noise(x * 5, s.seed) + v * width) / s.len;
          return [fr.at(...place(x, y), height(x, y) + lift * 0.72), 1];
        });
    }

  /** The open seam, as wide as this share of half the plate. */
  const gash = (width: number) => {
    const seam = ribbons();
    for (const pn of panels) {
      const w = fr.wrap ? pn.w * 0.8 : fr.W * 0.7;
      seam.strip(1, 32, (u, v) => {
        const taper = Math.sin(Math.PI * v);
        const zig = (Math.round(v * 8) % 2 ? 0.4 : -0.4) * taper;
        const x = pn.x + (v * 2 - 1) * w + zig;
        const y = (0.6 - 1.2 * v) * fr.H;
        const across = (share: number): [number, number] => [
          x + share * taper * w,
          y + share * taper * fr.H,
        ];
        // Both edges stand as high as the highest scute under the open seam, at either width.
        // Otherwise the line would not close where it crosses from one scute to the next.
        const top = Math.max(
          ...[-GASH.wide, 0, GASH.wide].map((share) => o.depth(...across(share))),
        );
        return [fr.at(...across((u * 2 - 1) * width), top + lift), 1];
      });
    }
    return seam.geometry();
  };

  // Light behind a loose plate. It spills out past the upper edge, where the gap is.
  const bed = ribbons();
  const back = fr.bed + (fr.kind === "hand" ? 0.9 : 1.9);
  if (fr.wrap)
    bed.strip(48, 12, (u, v) => {
      const up = 0.09 + 0.25 * v;
      return [
        fr.at((u * 2 - 1) * fr.W, (v * 2 - 1) * fr.H * 1.1, back),
        up * Math.min(1, (1 - v) * 5),
      ];
    });
  else {
    const d = fr.kind === "chest" ? -3.1 : back;
    bed.strip(48, 10, (u, v) => {
      const a = u * tau;
      const t = v * (fr.kind === "chest" ? 0.95 : 1.3);
      const x = Math.sin(a) * t * fr.W,
        y = Math.cos(a) * t * fr.H + 0.12 * fr.H;
      const up = 0.09 + 0.25 * clamp(y / fr.H / 2 + 0.5);
      return [fr.at(x, y, d), up * ss(1, 0.72, v)];
    });
    // It pours out around the outline, strongest over the top, and lies over the hide there.
    const N = 64;
    const edge = Array.from({ length: N }, (_, i) => o.reach((i / N) * tau));
    const even = edge.map((_, i) => {
      let s = 0;
      for (let k = -3; k <= 3; k++) s += edge[(i + k + N) % N];
      return s / 7;
    });
    const front = fr.kind === "hand" ? 0.1 : fr.kind === "chest" ? -3.1 : 0.6;
    bed.strip(N, 6, (u, v) => {
      const i = Math.round(u * N) % N;
      const a = (i / N) * tau;
      const up = clamp(Math.cos(a) * 0.6 + 0.5);
      const t = even[i] * mix(0.85, 1.15 + up * 0.2, v);
      const k = ss(0, 0.3, v) * (1 - ss(0.35, 1, v));
      return [
        fr.at(
          Math.sin(a) * t * fr.W,
          Math.cos(a) * t * fr.H,
          mix(front - 1.2, front, ss(0, 0.4, v)),
        ),
        k * (fr.kind === "chest" ? 0.08 * up : 0.06 + 0.22 * up),
      ];
    });
  }

  return {
    splits: splits.geometry(),
    rim: rim.geometry(),
    seam: { wide: gash(GASH.wide), narrow: gash(GASH.narrow) },
    bed: bed.geometry(),
  };
}

interface Built {
  geo: BufferGeometry;
  wound: BufferGeometry;
  marks: () => Marks;
  /** Point on the lower edge, the axis to turn about, and the way out from the body. */
  at: Vector3;
  axis: Vector3;
  out: Vector3;
}
const cache = new Map<string, Built>();

/** The lower edge each plate hangs from, and the axis that carries its top away from the body. */
function hingeOf(kind: Kind, h: Vector3, side: number) {
  const s = side ? 1 : -1;
  if (kind === "hand")
    return { at: new Vector3(0, 0, h.z), axis: new Vector3(1, 0, 0), out: new Vector3(0, 1, 0) };
  if (kind === "shoulder")
    return { at: new Vector3(0, -h.y, 0), axis: new Vector3(0, 0, -s), out: new Vector3(s, 0, 0) };
  if (kind === "leg") {
    const out = new Vector3(Math.sin(s * 0.2 * Math.PI), 0, Math.cos(0.2 * Math.PI));
    return {
      at: out
        .clone()
        .multiplyScalar(h.x * 0.8)
        .setY(-h.y),
      axis: new Vector3(0, 1, 0).cross(out).normalize(),
      out,
    };
  }
  return { at: new Vector3(0, -h.y, 0), axis: new Vector3(1, 0, 0), out: new Vector3(0, 0, 1) };
}

function build(kind: Kind, h: Vector3, side: number, variant: number): Built {
  const key = `${kind}${side}${variant}${h.x}${h.y}${h.z}`;
  const had = cache.get(key);
  if (had) return had;
  const fr = frameOf(kind, h, side);
  const seed = seedOf(kind, side, variant);
  const all = new Form();
  const shift: number[] = [],
    soft: number[] = [];
  const panels = layout(fr, side, seed);
  for (const [i, pn] of panels.entries()) {
    if (kind !== "hand") for (const s of pn.scutes) s.socket = pn.holds[0];
    const b = buildPanel(fr, pn, seed + i);
    if (kind === "hand") handBed(b, h, seed);
    all.add(b.f);
    for (let k = 0; k < b.shift.length; k++) {
      shift.push(b.shift[k]);
      soft.push(b.soft[k]);
    }
  }
  const geo = all.geometry();
  geo.setAttribute("shiftA", new BufferAttribute(new Float32Array(shift), 3));
  geo.setAttribute("softA", new BufferAttribute(new Float32Array(soft), 3));
  geo.computeBoundingSphere();
  if (kind === "hand") {
    // The bevel limits how far the cracked scutes spread beyond the rim.
    const p = new Vector3();
    const delta = new Vector3();
    for (let i = 0; i < all.count; i++) {
      p.fromArray(all.pos, 3 * i).add(delta.fromArray(shift, 3 * i));
      geo.boundingSphere!.expandByPoint(p);
      geo.boundingSphere!.expandByPoint(p.fromArray(soft, 3 * i));
    }
  } else geo.boundingSphere!.radius += 2;
  let marks: Marks | undefined;
  const built = {
    geo,
    // The wound stays down on the tendons after the raised bronze pulls away.
    wound: woundOf(
      kind === "hand"
        ? { ...fr, at: (x, y, d) => [x, h.y - 0.45 + d - 0.6 * Math.min(1.3, (x / h.x) ** 4), -y] }
        : fr,
      seed,
    ).geometry(),
    marks: () => {
      marks ??= marksOf(fr, panels, seed);
      return marks;
    },
    ...hingeOf(kind, h, side),
  };
  cache.set(key, built);
  return built;
}

const KINDS: Kind[] = ["leg", "shoulder", "chest", "hand"];

/**
 * One plate of grown bronze shell.
 *
 * `group` sits on the plate's box and holds the whole shell as one rigid piece. `hinge` lies on
 * its lower edge. `show` never moves either: whoever swings a loose plate turns `group`, or turns
 * `hinge` about `axis` to carry the top edge out along `out`.
 */
export function shell(p: {
  box: { half: Vector3 };
  side: number;
  kind: string;
  name?: string;
  pressed: number;
}) {
  const kind = (KINDS as string[]).includes(p.kind) ? (p.kind as Kind) : "chest";
  const variant = p.name?.startsWith("thigh") ? 1 : 0;
  const { geo, wound: wgeo, at, axis, out, marks } = build(kind, p.box.half, p.side, variant);

  const mat = skin(MOVE_HEAD, MOVE, [geo]);
  const group = new Group();
  const hinge = new Group();
  const mesh = new Mesh(geo, mat.material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = "shell";
  layDepth(mesh, MOVE_HEAD, MOVE, mat.state);
  hinge.name = "hinge";
  hinge.position.copy(at);
  mesh.position.copy(at).negate();
  hinge.add(mesh);
  group.add(hinge);

  const wmat = skin("", "", [wgeo]);
  const wound = new Mesh(wgeo, wmat.material);
  wound.receiveShadow = true;
  wound.name = "wound";
  wound.visible = false;

  // The fight's wear reveals scratches by draw range. Here `show` scratches the shell itself.
  const cracks = new Mesh(crackStub(), stubMat);
  cracks.visible = false;

  const chest = kind === "chest";
  let state: ShellState = "whole";
  let heat = 0,
    behind = 0;

  /**
   * `progress` runs from 0 to 1 inside the state. Whole: scratches gather. Cracked: the gaps
   * widen. Loose: light burns behind it. Soft: from fresh and pale (0) to fully hard (1).
   */
  function show(next: ShellState, progress = 0) {
    const t = clamp(progress);
    // The way in never closes again.
    if (chest && (next === "soft" || next === "hard")) next = "gone";
    state = next;
    const st = mat.state.value;
    st.set(0, 0, 0, 0);
    heat = 0;
    behind = chest ? 1 : 0;
    group.visible = next !== "gone";
    wound.visible = next === "gone" || next === "loose" || (next === "soft" && t < 0.8);
    wmat.state.value.y = 0;
    const pressure = chest && next === "loose" ? p.pressed : 0;
    if (chest) wound.scale.set(1 - 0.09 * pressure, 1 - 0.07 * pressure, 1 - 0.24 * pressure);
    if (next === "whole") st.z = t;
    else if (next === "cracked") {
      st.z = 1;
      st.w = 0.7 + 0.3 * t;
      heat = 0.8 + 0.3 * t;
    } else if (next === "loose") {
      st.z = 1;
      st.w = 0.6;
      heat = 0.45;
      behind = (1 + 0.25 * t) * (1 - pressure);
      if (chest) wmat.state.value.y = 1.4 * (1 - pressure);
    } else if (next === "gone") {
      wmat.state.value.y = chest ? 0 : 1 - 0.6 * t;
    } else if (next === "soft") {
      st.x = 1 - t;
      wmat.state.value.y = 0.3 * (1 - t);
    }
    st.y = heat;
    wmat.light.value.x = behind;
  }

  /** Lets the light in the cracks and behind the plate breathe. Moves nothing. */
  function pulse(time: number, flare = 0) {
    const k = 0.9 + 0.1 * Math.sin(time * (state === "loose" ? 6 : 4)) + flare * 0.3;
    mat.state.value.y = heat * k;
    if (state === "loose") wmat.light.value.x = behind * k;
  }

  /** After the shell is torn off the wound cools from a blaze to embers. */
  function cool(age: number) {
    wound.visible = true;
    const k = Math.exp(-age * 0.8);
    if (chest) {
      wmat.light.value.x = 1 + k * 0.5;
      wmat.state.value.y = 0;
    } else {
      wmat.light.value.x = k * 0.9;
      wmat.state.value.y = 0.5 + k * 0.5;
    }
  }

  /** Torn off: the piece falls away still glowing, and the wound stays open behind it. */
  function tear() {
    show("loose", 1);
    wound.visible = true;
  }

  show("whole", 0);
  return {
    /** The shapes of the light that the fight lays on this plate. */
    marks,
    tear,
    group,
    hinge,
    axis: axis.clone(),
    out: out.clone(),
    kind,
    wound,
    cracks,
    show,
    pulse,
    cool,
    get state() {
      return state;
    },
  };
}
export type Shell = ReturnType<typeof shell>;

const stubMat = new MeshBasicMaterial({ visible: false });
let stub: BufferGeometry | undefined;
function crackStub() {
  if (!stub) {
    const f = new Form();
    f.grid(1, 1, () => [[0, 0, 0], { c: "#000000" }]);
    stub = f.geometry();
  }
  return stub;
}
