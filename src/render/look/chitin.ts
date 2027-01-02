import { Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import { SIZE } from "../../sim/keelpicker";
import type { Strand } from "./keelpicker-hang";
import { head, headFit } from "./keelpicker-head";
import {
  bump,
  clamp,
  curve,
  type Dot,
  ease,
  HIDE,
  Hide,
  HORN,
  mix,
  noise,
  path,
  SLATE,
  softly,
  sq,
  tau,
  withShadow,
} from "./keelpicker-mesh";
import { B, frame, rest, stretch } from "./keelpicker-rig";
import {
  band,
  bedAt,
  bedOn,
  type Coat,
  coat,
  type Layer,
  layer,
  outward,
  tones,
} from "./keelpicker-scute";

const row = [0, 0, 0, 0, 0, 0];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function flesh(d: Dot, u: number, v: number, under = 0) {
  d.kind = HIDE;
  const n = noise(d.p.x * 0.15 + 5, d.p.y * 0.15, d.p.z * 0.15);
  d.c
    .copy(tones.hide)
    .lerp(tones.belly, under)
    .lerp(tones.kelp, clamp(noise(d.p.x * 0.08, d.p.y * 0.08 + 9, d.p.z * 0.08)) * 0.7)
    .multiplyScalar(1 + 0.2 * n);
  d.uv(u, v);
}

/** Heavy rolls of skin with sharp creases between them. */
function roll(t: number) {
  const f = t - Math.floor(t);
  // Each roll sags toward its lower crease.
  return Math.sin(Math.PI * f ** 0.75) ** 0.7;
}

function spur(h: Hide, pts: number[][], wear = 0.7, sides = 8) {
  h.tube(
    pts,
    sides,
    6,
    (d, t) => {
      d.kind = HORN;
      d.c.copy(tones.claw).lerp(tones.worn, ease(0.5, 1, t) * wear * 0.5);
      d.wear = ease(0.4, 1, t) * wear;
      d.open = mix(0.5, 1, ease(0, 0.4, t));
    },
    (_t, a) => 1 + 0.18 * Math.cos(3 * a),
  );
}

/**
 * Layers of armour scattered over a skin in loose, overlapping courses. All grow the same way:
 * from `s0` toward `s1`, drifting outward by `drift` per course.
 */
function courses(
  h: Hide,
  on: Coat,
  o: {
    s0: number;
    s1: number;
    n: number;
    /** Half the arc covered at the first and the last course. */
    arc: [number, number];
    /** Layers in the first and the last course. */
    per: [number, number];
    len: [number, number];
    wide: [number, number];
    girth: number;
    drift?: number;
    mid?: number;
    stiff?: number;
    base: Omit<Layer, "len" | "wide" | "seed">;
    seed: number;
  },
) {
  const rand = random(o.seed);
  const rr = (a: number, b: number) => a + (b - a) * rand();
  const dir = Math.sign(o.s1 - o.s0);
  for (let c = 0; c < o.n; c++) {
    const t = o.n > 1 ? c / (o.n - 1) : 0;
    const per = Math.round(mix(o.per[0], o.per[1], t));
    const arc = mix(o.arc[0], o.arc[1], t);
    const shift = (c % 2 ? 0.5 : -0.5) * (arc / per);
    for (let k = 0; k < per; k++) {
      const f = per > 1 ? (k / (per - 1)) * 2 - 1 : 0;
      const a = f * arc + shift + rr(-0.08, 0.08);
      const s = mix(o.s0, o.s1, t) + rr(-1.5, 1.5);
      const len = mix(o.len[0], o.len[1], t) * rr(0.8, 1.2);
      const wide = mix(o.wide[0], o.wide[1], t) * rr(0.8, 1.25);
      const m = (o.mid ?? 0) + a;
      layer(h, bedOn(on, s, m, s + dir * len, m + f * (o.drift ?? 0), o.girth, o.stiff ?? 0.25), {
        ...o.base,
        len,
        wide,
        lift: o.base.lift * rr(0.8, 1.25),
        thick: o.base.thick * rr(0.85, 1.15),
        seed: o.seed * 31 + c * 7 + k,
      });
    }
  }
}

// ---------------------------------------------------------------- trunk and neck

/** Where trunk and head stood in the drawing of the trunk. */
const DRAWN_TORSO = frame(0, 24, 0);
const DRAWN_HEAD = frame(0, 17, 42, 0.04);

// z, half width, top, bottom, widest
const trunkSt = [
  [-23, 2, 25, 21, 23],
  [-20, 11, 31.5, 15, 23],
  [-14, 15.5, 34.5, 12.5, 23.5],
  [-4, 17, 35.3, 12, 24],
  [5, 17.5, 35.6, 11.5, 24],
  [12, 18, 35.5, 11, 23.5],
  [18, 18.2, 34.8, 10.5, 22.5],
  [23, 17.2, 32.2, 9.5, 21],
  [28, 15.6, 30.4, 8.5, 19.5],
  [33, 14.4, 29.6, 8, 18.5],
  [36, 13, 28.8, 11, 19.5],
  [37.5, 10, 27, 16, 21],
  [38.5, 5, 25, 19, 22],
];
const trunkRows = curve(trunkSt);

const torsoRow = trunkRows(-4),
  neckRow = trunkRows(28);
const torsoFit = stretch(
  SIZE.half.torso,
  new Vector3(torsoRow[1], (torsoRow[2] - torsoRow[3]) / 2, -trunkSt[0][0]),
  1,
  0.97,
  1.1,
);
// Its length is the way from the trunk to the head, wherever the rules hold them.
const neckFit = stretch(
  SIZE.half.neck,
  new Vector3(neckRow[1], (neckRow[2] - neckRow[3]) / 2, SIZE.half.neck.z),
  1.04,
  0.91,
  1,
);
/** From the drawing of the trunk into the pose and the sizes of the rules. */
const carried = (() => {
  const into = (drawn: Matrix4, now: Matrix4, k: Vector3) =>
    new Matrix4().makeScale(k.x, k.y, k.z).multiply(drawn.clone().invert()).premultiply(now);
  const torso = into(DRAWN_TORSO, rest[B.torso], torsoFit);
  const m: Matrix4[] = [];
  m[B.torso] = m[B.rump] = m[B.chest] = torso;
  m[B.neck] = into(DRAWN_HEAD, rest[B.neck], neckFit);
  m[B.head] = into(DRAWN_HEAD, rest[B.head], headFit);
  return m;
})();

function folds(z: number, m: number, side: number) {
  const k = ease(15, 23, z) * (1 - ease(33, 41, z));
  if (k <= 0) return 0;
  // Folds lean back as they fall from the nape to the throat, and break up.
  const warp = 7 * (m / 3) ** 1.4 + 2 * noise(m * 1.1 + side * 3, z * 0.07);
  const t = (z + warp) / 6.4;
  const part = 0.6 + 0.4 * noise(Math.floor(t) * 1.7, m * 1.1 + side);
  const low = ease(0.7, 1.5, m) * (0.75 + 0.45 * ease(1.6, 2.6, m));
  return k * low * part * (roll(t) * 2.6 - 1.5);
}

function trunk(z: number, a: number, out: Vector3) {
  trunkRows(z, row);
  const [, w, top, bottom, mid] = row;
  const c = Math.cos(a),
    s = Math.sin(a),
    m = Math.abs(wrap(a));
  let x = w * sq(s, c > 0 ? 0.7 : 0.85);
  let y = c > 0 ? mid + (top - mid) * c ** 0.7 : mid - (mid - bottom) * (-c) ** 0.8;
  let push = folds(z, m, Math.sign(s));
  // Two long muscles beside the spine carry the head.
  const nape = ease(-4, 8, z) * (1 - ease(32, 42, z));
  push += 1.3 * bump(m - 0.45, 0.28) * nape * ease(14, 24, z);
  push -= 0.8 * bump(m, 0.1) * ease(16, 24, z);
  // The trapezius spreads from the neck to the shoulders.
  push += 2.6 * bump(m - 1.0, 0.45) * bump(z - 17, 9);
  // The cord from behind the jaw down to the breastbone.
  const cord = mix(2.3, 1.45, ease(14, 38, z));
  push += 1.8 * bump(m - cord, 0.16) * ease(14, 22, z);
  push -= 0.8 * bump(m - cord + 0.25, 0.12) * ease(14, 22, z);
  // Chest.
  push += 3 * bump(m - 2.0, 0.5) * bump(z - 14, 9);
  const lap = bump(m - Math.PI, 0.45) * ease(16, 28, z) * (1 - ease(34, 42, z));
  x += Math.sign(s) * push * Math.abs(s);
  y += push * c - 1.2 * lap;
  return out.set(x, y, z);
}

function trunkBind(p: Vector3, o: number[]) {
  const z = p.z;
  if (z < 0) {
    o[0] = B.torso;
    o[1] = B.rump;
    o[2] = 1 - ease(0, -14, z);
  } else if (z < 14) {
    o[0] = B.torso;
    o[1] = B.chest;
    o[2] = 1 - ease(2, 14, z);
  } else if (z < 26) {
    o[0] = B.chest;
    o[1] = B.neck;
    o[2] = 1 - ease(14, 26, z);
  } else {
    o[0] = B.neck;
    o[1] = B.head;
    o[2] = 1 - ease(26, 38, z);
  }
}

function body(h: Hide, strands: Strand[]) {
  h.bind = trunkBind;
  const skin = coat(trunk, 10, 0.7, new Vector3(0, 24, 10));
  h.sheet(
    44,
    64,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        m = Math.abs(a);
      const z = v < 0.25 ? mix(-23, 12, v / 0.25) : mix(12, 38.5, (v - 0.25) / 0.75);
      trunk(z, a, d.p);
      flesh(d, a * 15, z, ease(1.7, 2.8, m));
      const f = folds(z, m, Math.sign(a));
      d.open = clamp(1 + Math.min(0, f) * 0.6, 0.3, 1) * mix(1, 0.7, ease(2, 3.1, m));
      d.open *= 1 - 0.5 * ease(36, 43, z);
    },
    (p, o) => o.set(p.x, p.y - 22, 0),
    true,
  );
  // Dark skin shows deep between the slabs.
  for (let k = 0; k < h.count; k++) {
    const x = h.pos[k * 3],
      y = h.pos[k * 3 + 1],
      z = h.pos[k * 3 + 2];
    trunkRows(z, row);
    const m = Math.abs(Math.atan2(x, y - row[4]));
    const under = (1 - ease(1.3, 2.0, m)) * (1 - ease(40, 46, z));
    h.surf[k * 4 + 2] *= 1 - 0.6 * under;
  }
  // Flat bands over the back, where hunters stand.
  for (const [i, z] of [3, -6, -14].entries())
    band(h, skin, {
      from: z + 8,
      to: z - 5,
      a0: -1.45,
      a1: 1.45,
      lift: 0.8,
      thick: 1.2,
      bow: 3.5,
      lobes: 3,
      lobe: 1.6,
      keel: 0.6,
      seed: 20 + i,
      cols: 30,
      rows: 4,
      girth: 15,
      round: 0.8,
      wear: 0.75,
      color: tones.slate,
      edge: tones.slateEdge,
    });
  // Layers grow back from the skull over the hump and sweep out toward the shoulders.
  // z, arc, length, half width, drift
  const flow = [
    [38, 0.3, 13, 6, 0.08],
    [37.5, 0.85, 13, 5.8, 0.12],
    [37, 1.4, 12, 5, 0.12],
    [33, 0.55, 15, 7, 0.12],
    [32.5, 1.15, 14, 6.5, 0.15],
    [32, 1.7, 12, 5, 0.12],
    [28, 0.3, 16, 8, 0.1],
    [27, 0.9, 16, 7.8, 0.16],
    [26.5, 1.5, 14, 6.5, 0.16],
    [22, 0.6, 16, 8.5, 0.14],
    [21, 1.2, 15, 7.5, 0.18],
    [16, 0.3, 14, 8, 0.1],
    [15, 0.95, 13, 7.5, 0.14],
  ];
  for (const s of [-1, 1])
    for (const [k, [z, a, len, wide, drift]] of flow.entries()) {
      const j = noise(k * 3.7, s * 5);
      // Flatter on the back and on top of the hump, where hunters stand.
      const back = Math.max(ease(26, 14, z), 0.7 * ease(1.0, 0.5, a));
      layer(h, bedOn(skin, z + j * 1.2, s * a, z - len, s * (a + drift), 17, 0.1), {
        len: len * (1 + 0.08 * j),
        wide: wide * (1 - 0.08 * j),
        thick: mix(2.4, 1.6, back),
        lift: mix(2.2, 1.1, back),
        keel: mix(1.4, 0.7, back),
        wear: 0.85,
        seed: 100 + k * 3 + (s > 0 ? 1 : 0),
      });
    }
  // A crest of taller, broken layers rides the spine.
  for (let i = 0; i < 4; i++) {
    const z = 37 - i * 6.5;
    layer(h, bedOn(skin, z, 0, z - 10, 0, 17, 0.3), {
      len: 12 + i,
      wide: 3.6 + i * 0.4,
      thick: 2.4,
      lift: i < 3 ? 1.6 : 1.2,
      keel: i < 3 ? 1.4 : 1,
      point: 0.5,
      skew: 0,
      slant: 0,
      sweep: 0,
      seed: 350 + i,
      wear: 1,
    });
  }

  const carry = (p: Vector3, a: number, b: number, w: number) =>
    p.lerpVectors(q1.copy(p).applyMatrix4(carried[b]), q0.copy(p).applyMatrix4(carried[a]), w);
  const n = new Vector3(),
    e = new Vector3();
  for (let k = 0; k < h.count; k++) {
    const a = h.bone[k * 4],
      b = h.bone[k * 4 + 1],
      w = h.weight[k * 4];
    e.fromArray(h.pos, k * 3);
    n.fromArray(h.nor, k * 3)
      .multiplyScalar(0.2)
      .add(e);
    carry(e, a, b, w).toArray(h.pos, k * 3);
    carry(n, a, b, w)
      .sub(e)
      .normalize()
      .toArray(h.nor, k * 3);
  }

  // Kelp and a torn rope caught on the neck.
  const rand = random(91);
  const p = new Vector3();
  const unNeck = carried[B.neck].clone().premultiply(rest[B.neck].clone().invert());
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1;
    const z = mix(23, 34, rand());
    trunk(z, s * mix(1.7, 2.1, rand()), p);
    p.x += s * 1.5;
    strands.push({
      on: B.neck,
      at: p.clone().applyMatrix4(unNeck),
      out: new Vector3(s, 0, 0),
      len: 8 + rand() * 8,
      wide: 0.7 + rand() * 0.5,
      seed: 40 + i,
    });
  }
  trunk(28, -1.8, p);
  p.x -= 1.5;
  strands.push({
    on: B.neck,
    at: p.clone().applyMatrix4(unNeck),
    out: new Vector3(-1, 0, 0),
    len: 14,
    wide: 0.6,
    rope: true,
    seed: 60,
  });
}

// ---------------------------------------------------------------- shoulders

/**
 * The mass over one shoulder. `l` runs from inside the flank (-16) out over the joint (14).
 * `a` is 0 on top and positive in front.
 */
const girdleRows = curve([
  [-18, 2, 2, 1.5],
  [-14, 8, 10, 1.5],
  [-8, 10.2, 12, 1.2],
  [-2, 10.6, 12, 0.8],
  [4, 10.4, 11.2, 0.5],
  [9, 9.6, 10.2, 0.3],
  [13, 6, 6.5, -0.3],
  [15, 0.5, 0.5, -0.8],
]);
function girdle(l: number, a: number, out: Vector3) {
  girdleRows(l, row);
  const [, hh, dd, lift] = row;
  const c = Math.cos(a),
    s = Math.sin(a),
    w = wrap(a);
  let push = 0;
  // The blade lies on the upper flank; its spine runs down to the point of the shoulder.
  const blade = ease(-15, -8, l) * (1 - ease(6, 11, l));
  const spine = mix(-0.55, 0.35, ease(-12, 8, l));
  push +=
    blade *
    (2.0 * bump(w - spine, 0.2) -
      1.3 * bump(w - spine - 0.55, 0.3) -
      1.3 * bump(w - spine + 0.55, 0.3));
  // The rear corner of the blade stands up.
  push += 1.2 * bump(l + 7, 5) * bump(w + 0.5, 0.5);
  // Deltoid: front, side and rear heads.
  const d = bump(l - 5, 6);
  push += d * (2.0 * bump(w - 1.35, 0.45) + 1.2 * bump(w - 0.2, 0.5) + 1.6 * bump(w + 1.3, 0.45));
  push -= d * 0.8 * bump(w - 0.8, 0.15);
  // Chest muscle in front and below.
  push += 2 * bump(l + 8, 6) * bump(w - 2.1, 0.5);
  const y = lift + (hh + push) * (c > 0 ? c : c * 0.85);
  const z = (dd + push) * s + l * 0.35;
  return out.set(l, y, z);
}

function shoulder(h: Hide, i: number) {
  const s = i ? 1 : -1;
  const first = h.count;
  h.bind = (p, o) => {
    if (p.x < 2) {
      o[0] = B.girdle + i;
      o[1] = B.torso;
      o[2] = 1 - 0.7 * ease(0, -14, p.x);
    } else {
      o[0] = B.girdle + i;
      o[1] = B.upper + i;
      o[2] = 1 - 0.6 * ease(3, 14, p.x);
    }
  };
  const skin = coat(girdle, 0, 0, new Vector3(0, 3, 0));
  h.sheet(
    30,
    18,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        l = mix(-18, 15, v);
      girdle(l, a, d.p);
      flesh(d, a * 12, l, 0.5 * ease(1.6, 2.8, Math.abs(a)));
      d.open = mix(1, 0.55, ease(1.5, 2.8, Math.abs(a))) * mix(0.7, 1, ease(-14, -6, l));
      d.open *= 1 - 0.5 * (1 - ease(1.1, 1.6, Math.abs(a))) * (1 - ease(8, 13, l));
    },
    (p, o) => o.set(p.x * 0.5, p.y - 3, p.z),
    true,
  );
  // The same flow carries on out over the shoulder and back.
  courses(h, skin, {
    s0: -13,
    s1: 3,
    n: 3,
    arc: [0.7, 0.9],
    per: [2, 3],
    len: [14, 12],
    wide: [7, 6.5],
    girth: 12,
    mid: -0.1,
    drift: 0.1,
    stiff: 0.15,
    base: { thick: 2.3, lift: 1.9, keel: 1.3, wear: 0.85 },
    seed: 21 + i,
  });
  const k = upperFit;
  h.move(first, new Matrix4().makeScale(s * k.x, k.x, k.z).premultiply(rest[B.girdle + i]));
}

// ---------------------------------------------------------------- arms

// Along the arm from shoulder (0) past elbow (21) to wrist (42): radius out, radius across.
const armRows = curve([
  [-8, 1, 1],
  [-5, 7.5, 7.5],
  [0, 9.2, 9.2],
  [6, 8.8, 8.8],
  [12, 8, 8.2],
  [17, 7.2, 7.8],
  [21, 7, 7.6],
  [26, 7.2, 7.6],
  [31, 6.6, 7.2],
  [36, 6, 7],
  [40, 6.6, 8.2],
  [44, 6.4, 8.4],
  [47, 1, 1],
]);

/** Length of each bone in the drawing of the arm. */
const DRAWN_BONE = 21;
/** The box of an arm may roll about its bone, so the drawn arm takes its mean girth all round. */
function armFit(half: Vector3, at: number, share: number) {
  const [, a, b] = armRows(at);
  const girth = (half.x + half.z) / 2,
    flesh = (a + b) / 2;
  return stretch(
    new Vector3(girth, half.y, girth),
    new Vector3(flesh, DRAWN_BONE / 2, flesh),
    share,
    1,
    share,
  );
}
const upperFit = armFit(SIZE.half.upper, 0, 0.97),
  foreFit = armFit(SIZE.half.fore, 26, 0.87);

function armFolds(l: number, m: number) {
  const inner = ease(1.4, 2.4, m);
  const k = bump(l - 21, 7) * inner + bump(l - 40.5, 3.4) * (0.7 + 0.3 * inner);
  return k * (roll((l + 1.8 * Math.sin(m * 1.7 + l * 0.2)) / 3) * 2.4 - 1.2);
}

/** The smooth core of the arm, on which its armour lies. */
function armCore(l: number, a: number, out: Vector3) {
  armRows(l, row);
  const k =
    1 + 0.8 * bump(l - 28, 6) - 1.6 * bump(l - 21, 5) * (1 - ease(0.5, 1.5, Math.abs(wrap(a))));
  return out.set(Math.cos(a) * (row[1] + k), l, Math.sin(a) * (row[2] + k));
}

/** `a` is 0 on the outside of the bend and positive toward the front. */
function arm(l: number, a: number, out: Vector3) {
  armRows(l, row);
  const c = Math.cos(a),
    s = Math.sin(a),
    w = wrap(a),
    m = Math.abs(w);
  let push = armFolds(l, m);
  // Give the crook of the elbow room to bend.
  push -= 2.4 * bump(l - 21, 6) * ease(1.4, 3.1, m);
  // Deltoid, ending in a point down the arm.
  const tip = 12 - 5 * Math.abs(w - 0.3);
  push += 1.6 * ease(tip + 2.5, tip - 4, l) * ease(-6, 1, l) * bump(w - 0.3, 1.4);
  // Biceps in front, triceps behind.
  push += 2.6 * bump(l - 13, 5.5) * bump(w - 1.75, 0.55);
  push += 2.2 * bump(l - 11, 6.5) * bump(w + 1.35, 0.65);
  push -= 1.4 * bump(l - 14, 5) * bump(w - 1.0, 0.22);
  // The point of the elbow and the knuckles either side.
  push += 1.6 * bump(l - 22, 4.2) * bump(w + 0.25, 0.55);
  push -= 2.2 * bump(l - 21, 5) * (1 - ease(0.5, 1.5, m));
  push += 1.5 * bump(l - 21, 3) * bump(m - 1.5, 0.35);
  // Forearm muscles twist from the elbow to the wrist.
  const tw = (l - 24) * 0.06;
  push += 2.2 * bump(l - 28, 5.5) * bump(w - 1.3 - tw, 0.5);
  push += 2.2 * bump(l - 29, 6) * bump(w + 1.8 + tw, 0.55);
  push -= 1.4 * bump(l - 32, 5.5) * bump(w - 2.0 - tw, 0.2);
  push -= 1.2 * bump(l - 30, 6) * bump(w + 1.1 + tw, 0.2);
  // Wrist bones.
  push += 1.4 * bump(l - 40.5, 2.2) * bump(m - 1.55, 0.4);
  return out.set(c * (row[1] + push), l, s * (row[2] + push));
}

const q0 = new Vector3(),
  q1 = new Vector3();
function armWeights(l: number, i: number, o: number[]) {
  if (l < 21) {
    o[0] = B.upper + i;
    o[1] = B.elbow + i;
    o[2] = 1 - ease(11, 21, l);
  } else if (l < 33) {
    o[0] = B.elbow + i;
    o[1] = B.fore + i;
    o[2] = 1 - ease(21, 31, l);
  } else {
    o[0] = B.fore + i;
    o[1] = B.foot + i;
    o[2] = 1 - 0.75 * ease(37, 46, l);
  }
}
const wts = [0, 0, 0];
/** From the straight arm into the pose it is built in. */
function onArm(i: number, p: Vector3, out: Vector3, at = p.y) {
  const f = i ? 1 : -1;
  const t = ease(DRAWN_BONE - 6, DRAWN_BONE + 6, p.y);
  const x = p.x * mix(upperFit.x, foreFit.x, t),
    z = f * p.z * mix(upperFit.z, foreFit.z, t);
  const down = Math.min(p.y, DRAWN_BONE) * upperFit.y + Math.max(0, p.y - DRAWN_BONE) * foreFit.y;
  const up = SIZE.half.upper.y,
    fo = SIZE.half.fore.y;
  const put = (bone: number, v: Vector3) => {
    if (bone === B.upper + i) return v.set(x, up - down, z).applyMatrix4(rest[bone]);
    if (bone === B.elbow + i) return v.set(x, 2 * up - down, z).applyMatrix4(rest[bone]);
    return v.set(x, 2 * up + fo - down, z).applyMatrix4(rest[B.fore + i]);
  };
  armWeights(at, i, wts);
  put(wts[0], q0);
  put(wts[1], q1);
  return out.lerpVectors(q1, q0, wts[2]);
}

/** A cord that runs under the skin from (l0, a0) to (l1, a1). */
function cord(
  h: Hide,
  on: Coat,
  l0: number,
  a0: number,
  l1: number,
  a1: number,
  g: number,
  paint: (d: Dot, t: number, a: number) => void,
  lift = 0.1,
  flat = 0.5,
) {
  const pts: number[][] = [];
  const p = new Vector3(),
    n = new Vector3();
  for (let k = 0; k <= 6; k++) {
    const t = k / 6,
      l = mix(l0, l1, t),
      a = mix(a0, a1, t);
    on.at(l, a, p).addScaledVector(outward(on, l, a, n), lift - 0.8 * (1 - ease(0, 0.25, t)));
    pts.push([p.x, p.y, p.z, g * (0.25 + 0.75 * Math.sin(Math.PI * clamp(t * 0.9 + 0.05)) ** 0.5)]);
  }
  outward(on, (l0 + l1) / 2, (a0 + a1) / 2, n);
  h.tube(pts, 6, 10, paint, (_t, a) => 1 + flat * (Math.abs(Math.sin(a)) - 0.5), n.clone());
}

/** An old scar: a pale, raised seam with puckered edges. */
function scar(h: Hide, on: Coat, l0: number, a0: number, l1: number, a1: number, seed: number) {
  if (h.detail < 1) return;
  const p = new Vector3(),
    n = new Vector3();
  const len = Math.hypot(l1 - l0, (a1 - a0) * 9);
  // Across the scar, in (l, a).
  const cl = (-(a1 - a0) * 9) / len,
    ca = (l1 - l0) / len / 9;
  outward(on, (l0 + l1) / 2, (a0 + a1) / 2, n);
  const face = n.clone();
  h.sheet(
    4,
    14,
    (u, v, d) => {
      const c = u * 2 - 1;
      const w = 1 * Math.sin(Math.PI * v) ** 0.6 * (0.8 + 0.4 * noise(v * 9, seed));
      const wig = 0.5 * noise(v * 4, seed + 3);
      const l = mix(l0, l1, v) + cl * (c * w + wig),
        a = mix(a0, a1, v) + ca * (c * w + wig);
      on.at(l, a, p);
      outward(on, l, a, n);
      d.p.copy(p).addScaledVector(n, 0.35 * (1 - Math.abs(c)) + (Math.abs(c) > 0.9 ? -0.3 : 0.15));
      d.c.copy(tones.salt).lerp(tones.hide, 0.25 + Math.abs(c) * 0.7);
      if (c === 0) d.c.lerp(tones.gum, 0.35);
      d.open = 1;
      d.uv(u * 2, v * len);
    },
    (_p, o) => o.copy(face),
  );
}

function limbOf(h: Hide, i: number) {
  const first = h.count;
  const skin = coat(arm, 10, 0, new Vector3(0, 10, 0));
  h.on(B.upper + i);
  h.sheet(
    36,
    60,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        l = mix(-8, 47, v);
      arm(l, a, d.p);
      flesh(d, a * 9 + i * 20, l, ease(1.8, 2.8, Math.abs(a)) * 0.5);
      // Wet and dark toward the water.
      d.c.lerp(tones.wet, 0.6 * ease(28, 44, l));
      d.open = clamp(1 + Math.min(0, armFolds(l, Math.abs(a))) * 0.7, 0.3, 1);
      d.open *= 1 - 0.4 * bump(l - 21, 5) * ease(1.8, 3, Math.abs(a));
      const tip = 12 - 5 * Math.abs(a - 0.3);
      const tw = (l - 24) * 0.06;
      const groove = Math.max(
        bump(l - tip - 1.5, 1.6) * bump(a - 0.3, 1.4),
        bump(l - 14, 5) * bump(a - 1.0, 0.2),
        bump(l - 32, 6) * bump(a - 2.0 - tw, 0.2),
        bump(l - 30, 6) * bump(a + 1.1 + tw, 0.2),
      );
      const swell = Math.max(
        bump(l - 13, 4) * bump(a - 1.75, 0.4),
        bump(l - 11, 5) * bump(a + 1.35, 0.45),
        bump(l - 28, 4) * bump(a - 1.3 - tw, 0.4),
        bump(l - 29, 4.5) * bump(a + 1.8 + tw, 0.4),
      );
      d.open *= 1 - 0.5 * groove;
      d.c.multiplyScalar(1 + 0.3 * swell);
      d.open *= mix(0.55, 1, ease(-4, 6, l));
      // Shade under the armour.
      d.open *=
        1 - 0.5 * (1 - ease(1.5, 2.1, Math.abs(a - 0.4))) * ease(2, 6, l) * (1 - ease(35, 39, l));
    },
    (p, o) => o.set(p.x, 0, p.z),
    true,
  );
  const sd = 600 + i * 100;
  const core = coat(armCore, 10, 0, new Vector3(0, 10, 0));
  // Each slab keeps its shape: it rides on the bone under its middle.
  const rigid: [number, number, number][] = [];
  const grow = (
    l: number,
    a: number,
    o: Partial<Layer> & { len: number; wide: number },
    k: number,
    turn = 0,
  ) => {
    const from = h.count;
    layer(h, bedOn(core, l, a, l + o.len, a + turn, 9, 0.05), {
      thick: 2,
      lift: 2,
      keel: 1.2,
      seed: sd + k,
      wear: 0.85,
      root: 0.85,
      curl: 1,
      sweep: 0,
      ...o,
    });
    rigid.push([from, h.count, l + o.len * 0.5]);
  };
  // Upper arm.
  grow(0, 0.6, { len: 12, wide: 8, point: 0.25 }, 0, 0.05);
  grow(1.5, -0.8, { len: 11, wide: 6.5 }, 1);
  grow(7, 0.2, { len: 12, wide: 8, point: 0.3, skew: 0.2 }, 2);
  // The cap of the elbow.
  grow(
    13.5,
    0,
    { len: 12, wide: 7.5, lift: 2.8, thick: 2.5, keel: 2, point: 0.45, skew: 0, wear: 1 },
    4,
  );
  // Big overlapping slabs down the forearm, in courses that wrap its front and outside.
  grow(
    19.5,
    1.25,
    { len: 12, wide: 7.5, lift: 2.4, thick: 2.4, point: 0.22, slant: 0.08 },
    5,
    0.08,
  );
  grow(21, -0.9, { len: 11, wide: 7, lift: 2.2, thick: 2.3, point: 0.3 }, 6);
  grow(24.5, 0.35, { len: 11, wide: 8.5, lift: 2.4, thick: 2.4, point: 0.28, skew: -0.25 }, 7);
  grow(26.5, 1.75, { len: 10, wide: 6, lift: 2, thick: 2.1, point: 0.35 }, 8, 0.05);
  grow(27.5, -1.05, { len: 9.5, wide: 6.5, lift: 2, thick: 2.1 }, 9);
  grow(30, 0.9, { len: 8.5, wide: 7.5, lift: 2, thick: 2, point: 0.2 }, 10);
  grow(31, -0.3, { len: 7.5, wide: 6, lift: 1.8, thick: 1.8, point: 0.3 }, 11);

  // Tendons run out from under the armour to the wrist, and along the inside of the forearm.
  const sinew = (d: Dot, t: number, a: number) => {
    d.c
      .copy(tones.hide)
      .lerp(tones.wet, 0.4 * t)
      .multiplyScalar(1.1);
    d.open = mix(0.5, 1, 0.5 + 0.5 * Math.cos(a));
  };
  for (let k = 0; k < 4; k++) cord(h, skin, 35, 0.5 + k * 0.35, 46, 0.5 + k * 0.5, 1.2, sinew, 0.3);
  for (let k = 0; k < 3; k++)
    cord(h, skin, 25 + k, 2.1 + k * 0.4, 43, 2.3 + k * 0.3, 1.2, sinew, 0.1);
  for (let k = 0; k < 2; k++)
    cord(h, skin, 26, -1.7 - k * 0.45, 43, -1.9 - k * 0.4, 1.2, sinew, 0.1);
  // Scars.
  for (let k = 0; k < 3; k++) scar(h, skin, 8 + k * 3 + i, 1.45, 14 + k * 3 + i, 2.4, sd + k);
  scar(h, skin, 23, -2.5, 34, -1.7, sd + 7);
  scar(h, skin, 14 + i * 2, 2.7, 22, 2.1, sd + 8);

  const p = new Vector3(),
    n = new Vector3(),
    e = new Vector3();
  for (let k = first; k < h.count; k++) {
    p.fromArray(h.pos, k * 3);
    n.fromArray(h.nor, k * 3);
    const rad = Math.hypot(p.x, p.z) || 1,
      held = softly(rad, mix(11.5, 11, ease(15, 27, p.y)), 1.2) / rad;
    p.x *= held;
    p.z *= held;
    const held2 = rigid.find(([a, b]) => k >= a && k < b);
    const at = held2 ? held2[2] : p.y;
    armWeights(at, i, wts);
    h.bone[k * 4] = wts[0];
    h.bone[k * 4 + 1] = wts[1];
    h.weight[k * 4] = wts[2];
    h.weight[k * 4 + 1] = 1 - wts[2];
    e.copy(p).addScaledVector(n, 0.2);
    onArm(i, p, p, at);
    onArm(i, e, e, at);
    p.toArray(h.pos, k * 3);
    e.sub(p)
      .normalize()
      .toArray(h.nor, k * 3);
  }
  if (i === 1) h.turn(first);
}

// ---------------------------------------------------------------- feet

const toes = [
  [-8.6, 13.5, 3],
  [-3, 17, 3.4],
  [3, 16, 3.2],
  [8.6, 12.5, 2.8],
];

/** The paw as drawn: half width, half height, and how far back the heel reaches. */
const PAW = new Vector3(12, 4.2, 15);
const footFit = stretch(SIZE.half.foot, PAW, 1, 0.93, 1);

function paw(z: number, a: number, out: Vector3) {
  const c = Math.cos(a),
    s = Math.sin(a);
  const t = clamp((z + PAW.z) / 21);
  const end = z > 2 ? Math.max(0, 1 - ((z - 2) / 4.5) ** 2) ** 0.5 : 1;
  const w = mix(9, PAW.x, ease(0.1, 0.7, t)) * Math.min(1, (t / 0.3) ** 0.5) * end;
  const hh = PAW.y * Math.min(1, (t / 0.25) ** 0.5) * Math.max(0.05, end);
  const x = w * sq(s, 0.65);
  let y = c > 0 ? hh * c ** 0.5 : -hh * (-c) ** 0.6;
  if (c > 0) y += 0.6 * (Math.cos(((x + 8.6) / 5.8) * tau) - 0.5) * ease(-8, 1, z) * c;
  return out.set(x, y - 0.4, z);
}

/** A heavy claw with a hard keel and flat flanks. */
function claw(h: Hide, pts: number[][], seed: number) {
  const along = path(pts);
  const steps = h.detail < 1 ? 4 : 12;
  // Half section from the keel down to the sole.
  const prof = [
    [0, 1.45],
    [0.45, 0.95],
    [0.85, 0.2],
    [0.8, -0.6],
    [0.35, -1.05],
    [0, -1.1],
  ];
  const ring = [
    ...prof,
    ...prof
      .slice(1, -1)
      .reverse()
      .map(([x, y]) => [-x, y]),
  ];
  const grid: Vector3[][] = [];
  const frames: { x: Vector3; y: Vector3 }[] = [];
  for (let j = 0; j <= steps; j++) {
    const t = j / steps,
      q = along(t);
    const a = along(Math.max(0, t - 0.03)),
      b = along(Math.min(1, t + 0.03));
    const dir = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const x = new Vector3(1, 0, 0).addScaledVector(dir, -dir.x).normalize();
    const y = new Vector3().crossVectors(dir, x);
    frames.push({ x, y });
    const ridge = 1 + 0.04 * Math.sin(j * 2.4 + seed) * (1 - t);
    grid.push(
      ring.map(([px, py]) =>
        new Vector3(q[0], q[1], q[2])
          .addScaledVector(x, px * Math.max(0.02, q[3]) * ridge)
          .addScaledVector(y, py * Math.max(0.02, q[3]) * ridge),
      ),
    );
  }
  const f = frames[steps >> 1];
  for (let k = 0; k < ring.length; k++) {
    const k1 = (k + 1) % ring.length;
    const mx = (ring[k][0] + ring[k1][0]) / 2,
      my = (ring[k][1] + ring[k1][1]) / 2;
    const face = f.x.clone().multiplyScalar(mx).addScaledVector(f.y, my);
    h.facet([grid.map((g) => g[k]), grid.map((g) => g[k1])], face, (d, u, v) => {
      d.kind = SLATE;
      const top = clamp(my / 1.4);
      d.c.copy(tones.claw).multiplyScalar(1 + 0.6 * top);
      d.c.lerp(tones.hornTip, 0.2 * ease(0.8, 1, u));
      d.wear = 0.45 * ease(0.75, 1, u) + 0.3 * top * ease(0.2, 0.6, u);
      d.open = mix(0.45, 1, ease(0.05, 0.35, u)) * mix(0.6, 1, 0.5 + 0.5 * clamp(my, -1, 1));
      d.uv((k + v) * 2 + seed * 5, u * 14);
    });
  }
}

function foot(h: Hide, i: number) {
  const s = i ? 1 : -1;
  const first = h.count;
  h.on(B.foot + i);
  h.sheet(
    28,
    14,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        z = mix(-PAW.z, 6.5, v);
      paw(z, a, d.p);
      flesh(d, a * 10, z, 0);
      d.c.lerp(tones.wet, 0.7);
      d.open = mix(0.75, 0.5, ease(1.4, 2.6, Math.abs(a)));
    },
    (p, o) => o.set(p.x, p.y, (p.z + 4) * 0.3),
    true,
  );
  // Folds where the wrist meets the foot, broken into short rolls.
  for (let k = 0; k < 4; k++) {
    const pts: number[][] = [];
    const mid = (k % 2 ? 0.55 : -0.5) + 0.1 * k,
      z0 = -11 + k * 1.6;
    for (let j = 0; j <= 6; j++) {
      const a = mid + mix(-0.8, 0.8, j / 6);
      const p = paw(z0 + 1.2 * Math.cos((a - mid) * 2), a, new Vector3());
      pts.push([p.x, p.y - 0.4, p.z, j === 0 || j === 6 ? 0.2 : 1.2]);
    }
    h.tube(
      pts,
      6,
      12,
      (d, _t, a) => {
        d.c.copy(tones.hide).lerp(tones.wet, 0.5);
        d.open = mix(0.5, 1, 0.5 + 0.5 * Math.cos(a));
      },
      (_t, a) => 0.7 + 0.6 * Math.abs(Math.sin(a)),
    );
  }
  for (const [k, [x, len, w]] of toes.entries()) {
    const root = 4 + (len - 12) * 0.4;
    const splay = x * 0.1;
    const cx = x + splay * 0.5;
    h.on(B.foot + i);
    h.tube(
      [
        [x * 0.8, -0.6, -6, w * 1.0],
        [x, -0.3, 0, w * 1.05],
        [cx, 0, root - 2, w * 1.1],
        [cx, -0.2, root, w * 1.05],
        [cx, -0.4, root + 1, w * 0.8],
      ],
      10,
      10,
      (d, t, a) => {
        d.c.copy(tones.hide).lerp(tones.wet, 0.5);
        d.open = (0.6 + 0.4 * roll(t * 5)) * mix(0.6, 1, 0.5 + 0.5 * Math.cos(a));
      },
      (t, a) => (1 + 0.3 * Math.abs(Math.cos(a))) * (0.92 + 0.12 * roll(t * 5)),
    );
    // The tendon that pulls this claw.
    h.tube(
      [
        [x * 0.45, 3, -9, 0.8],
        [x * 0.7, 4.1, -5, 1.2],
        [x * 0.95, 4.2, -0.5, 1.3],
        [cx, 4.2, root - 2.5, 1.3],
        [cx, 3.4, root - 0.5, 1],
      ],
      6,
      10,
      (d, _t, a) => {
        d.c.copy(tones.hide).lerp(tones.wet, 0.25).multiplyScalar(1.15);
        d.open = mix(0.4, 1, 0.5 + 0.5 * Math.cos(a));
      },
      (_t, a) => 0.75 + 0.6 * Math.abs(Math.sin(a)),
    );
    // A cuff of armour over the root of the claw.
    layer(
      h,
      bedAt(new Vector3(cx, 3.6, root - 4.5), new Vector3(0, 0.05, 1), new Vector3(0, 1, 0), 0.12),
      {
        len: 6,
        wide: w * 1.05,
        thick: 1,
        lift: 0.8,
        keel: 0.7,
        seed: 230 + k + i * 9,
        point: 0.35,
        cols: 6,
      },
    );
    h.on(B.claws + i);
    const L = len - root;
    claw(
      h,
      [
        [cx, 0, root - 3, w * 0.95],
        [cx, 0.5, root + L * 0.1, w * 1.05],
        [cx + splay * 0.2, 0.8, root + L * 0.42, w],
        [cx + splay * 0.3 - 0.2, 0, root + L * 0.72, w * 0.78],
        [cx + splay * 0.3 - 0.5, -2, root + L * 0.95, w * 0.45],
        [cx + splay * 0.3 - 0.7, -4.4, root + L * 1.03, 0.06],
      ],
      k + i * 4,
    );
  }
  const k = footFit;
  h.move(first, new Matrix4().makeScale(s * k.x, k.y, k.z).premultiply(rest[B.foot + i]));
}

// ---------------------------------------------------------------- curled up

// Along the coiled spine from the tail (0) to the snout (100): half width, half depth, radius.
const coilRows = curve([
  [0, 0.5, 0.5, 12.5],
  [8, 4, 2.2, 13],
  [22, 9, 4.5, 11.5],
  [40, 12, 7.5, 8.5],
  [58, 12.5, 8, 8],
  [72, 10.5, 7, 8.5],
  [82, 9, 6.5, 8.5],
  [92, 7, 5.5, 8],
  [100, 3.5, 3, 6.5],
  [104, 0.3, 0.3, 5.5],
]);
function coil(l: number, a: number, out: Vector3) {
  coilRows(l, row);
  const [, w, d, r] = row;
  const th = (l / 100) * 6.6;
  const q = r + d * Math.cos(a);
  return out.set(w * Math.sin(a), q * Math.cos(th), q * Math.sin(th));
}

/** The same animal rolled tight, tail over snout. */
function coiled(h: Hide) {
  h.on(B.coil);
  const skin = coat(coil, 50, 0, new Vector3(0, 0, 0));
  h.sheet(
    24,
    40,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        l = v * 104;
      coil(l, a, d.p);
      flesh(d, a * 10, l, ease(1.2, 2.4, Math.abs(a)));
      if (l > 90) {
        d.kind = HORN;
        d.c.copy(tones.horn);
      }
      d.open = l > 90 ? 1 : mix(0.5, 0.35, ease(1.3, 2.6, Math.abs(a)));
    },
    (p, o) => o.copy(p).setX(p.x * 2),
    true,
  );
  for (let i = 0; i < 8; i++) {
    const l = 90 - i * 10;
    const arcs = i % 2 ? [-0.6, 0.6, -1.6, 1.6] : [0, -1.15, 1.15];
    for (const [k, a] of arcs.entries())
      layer(h, bedOn(skin, l, a, l - 12, a, 11, 0.1), {
        len: 12,
        wide: 7,
        thick: 2,
        lift: 1.8,
        keel: 1.4,
        seed: 800 + i * 7 + k,
        wear: 0.9,
        cols: 6,
      });
  }
  // Folded forearms on either flank.
  for (const s of [-1, 1]) {
    h.tube(
      [
        [s * 6, 4, 6, 5],
        [s * 10.5, 0, 3, 5],
        [s * 11, -4, -2, 4],
        [s * 9.5, -5, -6, 2.5],
      ],
      10,
      8,
      (d, t) => {
        d.c.copy(tones.hide);
        d.open = 0.8 - 0.2 * t;
      },
    );
    for (let k = 0; k < 3; k++)
      spur(
        h,
        [
          [s * (8 + k * 1.6), -5, -5, 1.2],
          [s * (8 + k * 1.6), -5.5, -8.5, 0.9],
          [s * (7.5 + k * 1.6), -4, -11, 0.1],
        ],
        0.6,
        6,
      );
  }
}

function grow(detail: number, strands: Strand[] = []) {
  const h = new Hide(detail);
  body(h, strands);
  head(h, strands);
  for (const i of [0, 1]) {
    shoulder(h, i);
    limbOf(h, i);
    foot(h, i);
  }
  coiled(h);
  return h;
}

/** The whole animal in one skin, a coarse copy of it for shadows and reflections, and what hangs from it. */
export function chitin() {
  const strands: Strand[] = [];
  return { full: withShadow(grow(1, strands), grow(0.3)), coarse: grow(0.3).geometry(), strands };
}
