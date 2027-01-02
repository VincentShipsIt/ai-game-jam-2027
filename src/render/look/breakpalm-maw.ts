import { Matrix4, Vector3 } from "three";
import {
  bell,
  blend,
  clamp,
  crease,
  curve,
  Form,
  mix,
  noise,
  type P,
  type Stuff,
  ss,
} from "./breakpalm-form";
import { BACK, DEEP, GUM, HIDE } from "./breakpalm-hide";
import { hang, kelp, type Surf, shingle, teeth, tooth, unit } from "./breakpalm-kit";
import { folds } from "./breakpalm-limbs";

/** Bones of a head. */
export const ROOT = 0,
  UPPER = 1,
  LOWER = 2;

const sq = (x: number, e: number) => Math.sign(x) * Math.abs(x) ** e;

/** How a head is held: `shut` clamps the ear, `slack` lets everything hang. */
export interface Hold {
  shut: number;
  slack: number;
}

export interface Built {
  form: Form;
  /** Pivot of the jaws, in the head's frame. */
  pivot: P;
  /** Turn of the frame the jaws were built in. */
  frame: Matrix4;
  /** Angles of upper and lower jaw, closed, tense and roaring. */
  gape: { tense: number; roar: number; lift: number };
}

/** A frame for building jaws: scaled, nodded forward by `nod` and moved to `to`. */
export function frameFor(nod: number, scale: number | P, to: P) {
  const s = typeof scale === "number" ? new Vector3(scale, scale, scale) : new Vector3(...scale);
  return new Matrix4()
    .makeRotationX(nod)
    .scale(s)
    .setPosition(...to);
}

interface MawSpec {
  /** Rows along the jaws: z, half width, mouth line, height of upper jaw, depth of lower jaw. */
  rows: number[][];
  /** Section: below 1 boxier. */
  box?: number;
  /** Draws the roof of the upper jaw up into a keel. */
  wedge?: number;
  /** Relief and paint of the outside. a = 0 on the midline, 1.57 at the gum. */
  upper: (z: number, a: number, p: P) => [number, Stuff];
  lower: (z: number, a: number, p: P) => [number, Stuff];
  teeth: number;
  /** Length of teeth along the jaw, t 0 at the back, 1 at the front. */
  size: (t: number, upper: boolean) => number;
  /** Great fangs: t, length, upper. */
  fangs: [number, number, boolean][];
  from: number;
  glow: number;
  rand: () => number;
  /** How far the cheek skin reaches forward. */
  cheek?: number;
  detail?: number;
  /** Where the gullet opens, as a share of the length from the back. */
  throat?: number;
}

/** Jaws with gums, uneven teeth, palate, tongue, gullet and the skin across the corners. */
export function maw(f: Form, m: MawSpec) {
  const sec = curve(m.rows);
  const z0 = m.rows[0][0],
    z1 = m.rows[m.rows.length - 1][0];
  const row: number[] = [];
  const e = m.box ?? 0.7;
  const at = (z: number) => {
    const [, w, y, up, dn] = sec(clamp(z, z0, z1), row);
    return { w: Math.max(0, w), y, up: Math.max(0, up), dn: Math.max(0, dn) };
  };
  const upperAt = (z: number, a: number, lift = 0): P => {
    const s = at(z);
    const sa = Math.sin(a),
      ca = Math.max(0, Math.cos(a));
    const wd = (m.wedge ?? 0) * ss(15, 9, z);
    const X = mix(sq(sa, e), sa, wd),
      Y = mix(sq(ca, e), 1 - Math.abs(sa) ** 1.3, wd);
    return [X * s.w + sa * lift, s.y + s.up * Y + ca * lift, z];
  };
  const lowerAt = (z: number, a: number, lift = 0): P => {
    const s = at(z);
    const sa = Math.sin(a),
      ca = Math.max(0, Math.cos(a));
    return [sq(sa, e) * s.w * 0.95 + sa * lift, s.y - s.dn * sq(ca, e) - ca * lift, z];
  };
  const D = m.detail ?? 1;
  const cols = Math.round(36 * D),
    rows = Math.round(36 * D);
  const mid = (z0 + z1) / 2;
  const L = z1 - z0;
  const deep = (z: number) => ss(z0 + L * 0.7, z0, z);
  const flesh = (z: number, k: number): Stuff => ({
    c: blend(blend(GUM, "#5e2c2a", k * 0.5), DEEP, 0.2 + deep(z) * 0.75),
    raw: 0.8,
    wet: 1,
    ao: mix(0.8, 0.25, deep(z)) * (0.7 + 0.4 * k),
  });

  // Both sides of the lip share the same broken edge.
  const lip = (p: P) => {
    const x = Math.abs(p[0]),
      y = p[1],
      z = p[2];
    const front = ss(z1 - 2, z1 - 0.5, z);
    p[2] += front * 0.18 * noise(p[0] * 1.3, 1.3);
    p[1] +=
      front * ss(0.15, -2, y) * (0.4 * noise(x * 1.1, 1.3) - 0.44 * bell(x - 3.5, 1.35) - 0.31);
    p[1] -= ss(4.3, 5.85, x) * bell(z - 13.8, 2.6) * ss(0.1, -1.7, y) * 1.12;
    return p;
  };
  const outside = (isUp: boolean) => {
    f.bone = isUp ? UPPER : LOWER;
    f.grid(
      cols,
      rows,
      (u, v) => {
        // Wrap the last rows down onto a broad lip. Collapsing the entire
        // section to one vertex leaves a fan of creases when the jaws meet.
        const turn = Math.max(0, (v - 0.72) / 0.28);
        const z = v <= 0.72 ? mix(z0, z1 - 3.1, v / 0.72) : z1 - 3.1 * (1 - turn) ** 1.62;
        const a = (u - 0.5) * Math.PI;
        const fn = isUp ? upperAt : lowerAt;
        const [d, s] = (isUp ? m.upper : m.lower)(z, a, fn(z, a));
        const p = fn(z, a, d * ss(z1, z1 - 1.5, z));
        if (isUp && z > 9) {
          // A ragged overhang, then two deep slits rolled into the front face.
          const x = Math.abs(p[0]),
            y = p[1];
          const front = ss(z1 - 2, z1 - 0.5, z);
          const nostril = Math.hypot((x - 3.68 + 0.21 * y) / 0.91, (y - 1.08) / 2.52);
          const hole = ss(1, 0.46, nostril) * front;
          const ridge = bell(nostril - 1.14, 0.32) * front;
          p[2] += 0.4 * ridge - 1.18 * hole;
          lip(p);
          s.wet = 0.51 - 0.39 * hole;
          s.ao = (s.ao ?? 1) * (1 - 0.96 * hole);
          s.l = 1 - 0.94 * hole;
        }
        return [p, { uv: [mix(a * 8, p[0], turn), z + turn * (6 - Math.abs(p[1] + 1.2))], ...s }];
      },
      { inside: (p) => [0, at(p[2]).y + (isUp ? -3 : 3), Math.min(p[2], z1 - 3)] },
    );
    // Gum and the inside of the jaw.
    f.grid(
      16,
      24,
      (u, v) => {
        const z = mix(z0, z1, v);
        const s = at(z);
        const k = u * 2 - 1;
        const w = s.w * (isUp ? 1 : 0.95);
        const ak = Math.abs(k);
        const gum = bell(ak - 0.86, 0.1) * 0.5;
        const vault = (1 - ak ** 3) * Math.min(isUp ? s.up : s.dn, 5) * 0.5;
        const rib = isUp ? Math.max(0, Math.sin(z * 2.4 - ak * 4)) * 0.3 : 0;
        const h = (vault - rib - gum) * ss(z1, z1 - 3, z) * ss(1, 0.95, ak);
        const p: P = [k * w, s.y + (isUp ? h : -h), z];
        return [isUp ? lip(p) : p, flesh(z, rib * 2 + gum)];
      },
      { inside: (p) => [0, at(p[2]).y + (isUp ? 10 : -10), p[2]] },
    );
    // Short, worn teeth across the flat front of the mouth.
    for (const x of [-3.3, -1.2, 0.9, 3.1]) {
      const t = isUp ? 1 : -1;
      tooth(
        f,
        [x, -2.52 + t * 0.35, z1 - 1],
        [0.04, -t, 0.14],
        [0, 0, -1],
        1.7 + 0.32 * Math.sin(x * 4),
        0.58,
        m.rand,
      );
    }
    // Teeth, spaced evenly along the gum so that the front is as full as the sides.
    const line: [number, number][] = [[m.from, 0]];
    let run = 0;
    for (let i = 1; i <= 60; i++) {
      const za = mix(m.from, z1 - 0.15, (i - 1) / 60),
        zb = mix(m.from, z1 - 0.15, i / 60);
      run += Math.hypot(zb - za, at(zb).w - at(za).w);
      line.push([zb, run]);
    }
    const gumAt = (t: number, side: number) => {
      const want = t * run;
      let i = 1;
      while (i < 60 && line[i][1] < want) i++;
      const z = mix(
        line[i - 1][0],
        line[i][0],
        clamp((want - line[i - 1][1]) / (line[i][1] - line[i - 1][1] || 1)),
      );
      const s = at(z),
        s0 = at(z - 0.4),
        s2 = at(z + 0.4);
      const o = unit([side * 0.8, 0, -(s2.w - s0.w)]);
      const inset = isUp ? 0.7 : 1.5;
      return {
        root: [side * s.w - o[0] * inset, s.y + (isUp ? 0.4 : -0.4), z - o[2] * inset] as P,
        o,
      };
    };
    for (const side of [-1, 1]) {
      teeth(
        f,
        m.teeth,
        (t) => {
          const { root, o } = gumAt(t * 0.97, side);
          return {
            root,
            dir: [o[0] * 0.2, isUp ? -1 : 1, o[2] * 0.2],
            back: [-o[0] * 0.6, 0, -0.8],
            size: m.size(t, isUp),
          };
        },
        m.rand,
      );
      for (const [t, len, up] of m.fangs) {
        if (up !== isUp) continue;
        const { root, o } = gumAt(t, side);
        const l = len * (side < 0 ? 0.8 + m.rand() * 0.15 : 1);
        tooth(
          f,
          root,
          [o[0] * 0.28, isUp ? -1 : 1, o[2] * 0.28 + 0.05],
          [-o[0] * 0.5, 0, -0.8],
          l,
          l * 0.21,
          m.rand,
        );
      }
    }
  };
  outside(true);
  outside(false);

  // Tongue.
  f.bone = LOWER;
  const tp = (t: number, r: number) => {
    const z = mix(z0, z0 + L * 0.78, t);
    const s = at(z);
    return [0, s.y - Math.min(s.dn, 5) * 0.3 + 0.2, z, s.w * r, r * 2.2];
  };
  f.tube(
    [tp(0, 0.5), tp(0.3, 0.55), tp(0.65, 0.45), tp(0.9, 0.28), tp(1, 0.03)],
    10,
    12,
    (t, a) => ({
      ...flesh(mix(z0, z0 + L * 0.78, t), 0.6 + 0.4 * Math.cos(a)),
      c: blend(blend("#4a2426", "#5e3030", t), DEEP, (1 - t) * 0.7),
      ao: 0.6,
    }),
    { shape: (_t, a) => 1 - 0.25 * crease(Math.sin(a), 0.3) * (Math.cos(a) > 0 ? 1 : 0) },
  );

  // The back of the throat: a wall stretched between both jaws, with the gullet burning in it.
  f.bone = UPPER;
  const gz = z0 + L * (m.throat ?? 0.24);
  const g0 = at(gz);
  f.grid(
    16,
    16,
    (u, v) => {
      const k = u * 2 - 1,
        c = v * 2 - 1;
      const r = Math.hypot(k * 1.5, c * 0.85);
      const hole = ss(0.9, 0.1, r);
      const ring = Math.sin(r * 18 + noise(k * 3, c * 3) * 2) * 0.5 + 0.5;
      const w = g0.w * 0.9 * (1 - 0.25 * Math.abs(c) ** 2);
      return [
        [k * w, g0.y - c * 1.2, gz - hole * L * 0.07 - (1 - k * k) * 0.6 + ring * 0.3],
        {
          c: blend(blend(GUM, "#5e2c2a", ring * 0.5), DEEP, 0.3 + hole * 0.7),
          raw: 0.7,
          wet: 1,
          ao: 0.55 - hole * 0.3 + ring * 0.15,
          glow: m.glow * hole ** 2.5 * (0.7 + ring * 0.9) * (0.75 + 0.5 * noise(k * 5, c * 5, 3)),
          bind: [LOWER, v],
        },
      ];
    },
    { inside: [0, g0.y, z0 - 30] },
  );
  // Skin stretched across the corners of the mouth.
  const reach = m.cheek ?? 0.3;
  for (const side of [-1, 1])
    f.grid(
      10,
      8,
      (u, v) => {
        const bow = Math.sin(v * Math.PI);
        const z = mix(z0, z0 + L * reach * (1 - bow * 0.45), u);
        const s = at(z);
        const fo = Math.sin(u * 20 + v * 2) * 0.5 + 0.5;
        return [
          [side * s.w * (0.86 - bow * 0.08 - fo * 0.02), s.y + mix(0.8, -0.8, v), z],
          {
            c: blend(blend(HIDE, GUM, 0.5), "#4e2626", u),
            raw: 0.5,
            wet: 1,
            ao: 0.5 + fo * 0.3,
            bind: [LOWER, v],
          },
        ];
      },
      { inside: [0, 0, mid] },
    );
  // A pouch of hide closes the throat behind and beneath the jaws.
  f.grid(
    20,
    10,
    (u, v) => {
      const a = (u - 0.5) * Math.PI;
      const s0 = at(z0 + 1.5);
      const k = Math.sin(a),
        c = Math.cos(a);
      // v runs from the back of the head, around behind the throat, to under the jaw.
      const th = v * Math.PI;
      const y =
        s0.y + Math.cos(th) * (Math.cos(th) > 0 ? s0.up * 0.8 : s0.dn * 1.1) * (0.4 + 0.6 * c);
      const z = z0 + 2.5 - Math.sin(th) * L * 0.16 * (0.3 + 0.7 * c);
      const fo = Math.sin(v * 20) * 0.5;
      return [
        [k * s0.w * 0.98, y, z],
        {
          c: blend(HIDE, BACK, 0.5),
          ao: 0.55 + fo * 0.3,
          wet: 0.6,
          bind: [LOWER, ss(0.2, 0.8, v)],
        },
      ];
    },
    { inside: [0, g0.y, gz] },
  );
  f.bone = ROOT;
  return { at, upperAt, lowerAt };
}

/** Moves a whole form into the head's frame. */
export function moved(f: Form, m: Matrix4) {
  const out = new Form();
  out.add(f, m);
  return out;
}
export const through = (m: Matrix4, p: P): P => new Vector3(...p).applyMatrix4(m).toArray() as P;

/** Three raking claw marks, as a value 0..1 at (x, y). */
export function rakes(
  x: number,
  y: number,
  cx: number,
  cy: number,
  ang: number,
  len: number,
  gap = 1,
) {
  const c = Math.cos(ang),
    s = Math.sin(ang);
  const u = (x - cx) * c + (y - cy) * s,
    v = -(x - cx) * s + (y - cy) * c;
  let k = 0;
  for (const i of [-1, 0, 1]) {
    const l = len * (i ? 0.75 : 1);
    k = Math.max(
      k,
      crease(v - i * gap - 0.1 * Math.sin(u), 0.3 * gap) * ss(l, l * 0.5, Math.abs(u)),
    );
  }
  return k;
}

/** The mass of muscle and hide that joins any head to the hinge of the neck. */
export function nape(f: Form, to: P, r: number, rand: () => number) {
  f.bone = ROOT;
  const first = f.count;
  f.tube(
    [
      [0, 13, -12, 4, 4],
      [0, 12.5, -9, 6.6, 5.6],
      [0, 11.5, -5.5, 7.4, 6.2],
      [0, mix(11.5, to[1], 0.6), mix(-5.5, to[2], 0.6), r, r * 0.8],
      [0, to[1], to[2], r * 0.85, r * 0.65],
      [0, to[1] - 1, to[2] + 1.5, 2, 2],
    ],
    32,
    18,
    (t, a) => {
      const fo = folds(t * 8 + Math.cos(a * 2) * 0.7, 4);
      return { c: blend(HIDE, BACK, 0.7), ao: 0.65 + fo * 0.5, wet: 0.5 };
    },
    { up: [0, 1, 0.3], shape: (t, a) => 1 + 0.06 * folds(t * 8 + Math.cos(a * 2) * 0.7, 4) },
  );
  f.lump([0, 12, -5.5], [6.8, 5.6, 6], 20, 12, () => ({
    c: blend(HIDE, BACK, 0.7),
    ao: 0.65,
    wet: 0.5,
  }));
  f.cavity(0.5, first, 1);
  // Slabs over the nape, their free edges toward the back.
  const surf: Surf = (x, y, lift) => {
    const a = x / 8;
    const R = 7.3 + lift;
    return [Math.sin(a) * R, 10.5 + Math.cos(a) * R * 0.9 - y * 0.15, -6 + y];
  };
  for (let j = 0; j < 2; j++)
    for (let i = -2; i <= 2; i++)
      shingle(f, surf, {
        x: i * 5.2 + (j ? 2.6 : 0),
        y: 4 - j * 4,
        w: 3.3,
        len: 6.5,
        lift: 1.6,
        seed: rand() * 90,
        point: 0.8,
        thick: 1.1,
      });
}

/** A mane of kelp that falls from the back of the head down both sides of the neck. */
export function mane(
  f: Form,
  rand: () => number,
  o: { y: number; z: number; w: number; len: number; n: number; slack: number },
) {
  f.bone = ROOT;
  for (let i = 0; i < o.n; i++) {
    const s = i % 2 ? 1 : -1;
    const k = rand();
    const layer = i / o.n;
    const root: P = [
      s * o.w * (0.4 + 0.55 * k),
      o.y + 4 - k * 9 - layer * 2,
      o.z - rand() * 4 + layer * 2,
    ];
    const len = o.len * (0.6 + rand() * 0.6) * (1 + o.slack * 0.1);
    const out: P = [s * (1.5 + rand() * 2.5) * (1 - o.slack * 0.4), 0, -1 - rand() * 3 + layer * 3];
    kelp(f, hang(root, out, len, rand, [0, -1, -0.2]), 0.6 + rand() * 0.7, [s * 0.6, 0.2, 1], rand);
  }
}
