import { Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import { head, strand } from "./keelpicker-head";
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
  softly,
  sq,
  tau,
  withShadow,
} from "./keelpicker-mesh";
import { B, rest } from "./keelpicker-rig";
import { band, bedOn, type Coat, coat, type Slab, slab, tones } from "./keelpicker-scute";

const row = [0, 0, 0, 0, 0, 0];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

function flesh(d: Dot, u: number, v: number, under = 0) {
  d.kind = HIDE;
  const n = noise(d.p.x * 0.15 + 5, d.p.y * 0.15, d.p.z * 0.15);
  d.c
    .copy(tones.hide)
    .lerp(tones.belly, under)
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
      d.c.copy(tones.shell).lerp(tones.worn, ease(0.3, 1, t) * wear);
      d.wear = ease(0.4, 1, t) * wear;
      d.open = mix(0.5, 1, ease(0, 0.4, t));
    },
    (_t, a) => 1 + 0.18 * Math.cos(3 * a),
  );
}

/** A row of slabs across a skin, rooted at `s` and growing toward `s + dir`. */
function rowOf(
  h: Hide,
  on: Coat,
  s: number,
  dir: number,
  arcs: number[],
  girth: number,
  o: Slab,
  splay = 0,
  stiff = 0.45,
) {
  for (const [i, a] of arcs.entries()) {
    const j = noise(o.seed + i * 3.1, s) * 0.7;
    slab(h, bedOn(on, s + j, a, s + dir * o.len, a + Math.sign(a) * splay, girth, stiff), {
      ...o,
      len: o.len * (1 + 0.12 * j),
      seed: o.seed + i * 13,
    });
  }
}

// ---------------------------------------------------------------- trunk and neck

// z, half width, top, bottom, widest
const trunkRows = curve([
  [-23, 2, 25, 21, 23],
  [-20, 11, 31.5, 15, 23],
  [-14, 15.5, 34.5, 12.5, 23.5],
  [-4, 17, 35.3, 12, 24],
  [5, 17.5, 35.6, 11.5, 24],
  [12, 18, 35.5, 11, 23.5],
  [18, 18.2, 34.8, 10.5, 22.5],
  [23, 17.2, 32.2, 9.5, 21],
  [28, 15.4, 29.6, 8.5, 19.5],
  [34, 14.4, 28.6, 7.6, 18.5],
  [39, 13.4, 27.6, 8, 17.5],
  [42, 11.5, 26, 10, 17.5],
  [44.5, 6, 23, 13, 18],
]);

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

function body(h: Hide) {
  h.bind = trunkBind;
  const skin = coat(trunk, 10, 0.7, new Vector3(0, 24, 10));
  h.sheet(
    44,
    64,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        m = Math.abs(a);
      const z = v < 0.25 ? mix(-23, 12, v / 0.25) : mix(12, 44.5, (v - 0.25) / 0.75);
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
    const under = (1 - ease(1.0, 1.5, m)) * (1 - ease(40, 46, z));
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
  // Layered slabs over the hump and down the neck.
  const base = {
    len: 17,
    wide: 8,
    thick: 2.8,
    lift: 2.4,
    keel: 2.2,
    point: 0.75,
    seed: 0,
    wear: 0.85,
    root: 0.7,
    sink: 1.2,
    skew: 0,
  };
  const rows: [number, number[], number, number][] = [
    [43, [0, -0.7, 0.7], 0.8, 0.6],
    [36, [-0.36, 0.36, -1.05, 1.05], 0.92, 0.7],
    [29, [0, -0.7, 0.7], 1.05, 0.8],
    [20, [-0.36, 0.36, -1.05, 1.05], 1.05, 0.6],
  ];
  for (const [i, [z, arcs, k, up]] of rows.entries())
    rowOf(
      h,
      skin,
      z,
      -1,
      arcs,
      17,
      { ...base, len: base.len * k, wide: base.wide * k, lift: base.lift * up, seed: 100 + i * 50 },
      0.08,
      0.3,
    );

  // A crest of taller slabs rides the spine over the hump.
  for (let i = 0; i < 3; i++) {
    const z = 40 - i * 7.5;
    slab(h, bedOn(skin, z, 0, z - 10, 0, 17, 0.8), {
      len: 13,
      wide: 3.6,
      thick: 2.6,
      lift: 1.8 + i * 0.3,
      keel: 2.2,
      point: 1,
      seed: 350 + i,
      wear: 1,
      root: 0.6,
      skew: 0,
      sink: 0,
    });
  }

  // Kelp caught on the neck.
  const rand = random(91);
  const p = new Vector3();
  for (let i = 0; i < 8; i++) {
    const s = i % 2 ? 1 : -1;
    const z = mix(20, 38, rand());
    trunk(z, s * mix(1.1, 1.5, rand()), p);
    const L = 8 + rand() * 8;
    strand(
      h,
      [
        [p.x * 0.95, p.y + 1, p.z],
        [p.x + s * 1.5, p.y - 2, p.z - 0.5],
        [p.x + s * 2.2, p.y - L * 0.55, p.z - 2 - rand() * 2],
        [p.x + s * 1.5, p.y - L, p.z - 4 - rand() * 3],
      ],
      0.9 + rand() * 0.7,
      rand,
    );
  }
  trunk(27, -1.2, p);
  strand(
    h,
    [
      [p.x * 0.9, p.y + 2, p.z + 2],
      [p.x - 1.8, p.y - 1, p.z + 1],
      [p.x - 2.6, p.y - 7, p.z - 1],
      [p.x - 2.2, p.y - 12, p.z - 5],
      [p.x - 1, p.y - 15, p.z - 10],
    ],
    0.7,
    rand,
    true,
  );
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
  const base = {
    len: 14,
    wide: 7,
    thick: 2.4,
    lift: 1.8,
    keel: 1.6,
    point: 0.75,
    seed: 0,
    wear: 0.85,
    root: 0.7,
    sink: 1.4,
    skew: 0,
  };
  rowOf(h, skin, -13, 1, [-0.55, 0.55], 12, { ...base, seed: 400 + i * 90 }, 0.05, 0.2);
  rowOf(h, skin, -6, 1, [-1.05, 0, 1.05], 12, { ...base, seed: 430 + i * 90 }, 0.05, 0.2);
  rowOf(h, skin, 1, 1, [-0.55, 0.55], 11, { ...base, len: 11, seed: 460 + i * 90 }, 0.05, 0.15);
  h.move(first, new Matrix4().makeScale(s, 1, 1).premultiply(rest[B.girdle + i]));
}

// ---------------------------------------------------------------- arms

// Along the arm from shoulder (0) past elbow (21) to wrist (42): radius out, radius across.
const armRows = curve([
  [-8, 1, 1],
  [-5, 7.5, 7.5],
  [0, 9.8, 9.8],
  [6, 9.6, 9.4],
  [12, 8.8, 8.8],
  [17, 8, 8.4],
  [21, 8, 8.6],
  [26, 8.8, 8.8],
  [31, 8, 8.3],
  [36, 6.8, 7.8],
  [40, 7, 8.6],
  [44, 6.6, 8.6],
  [47, 1, 1],
]);

function armFolds(l: number, m: number) {
  const inner = ease(1.3, 2.4, m);
  const k = bump(l - 21, 6) * inner * 0.8 + bump(l - 38.5, 3.2) * (0.4 + 0.6 * inner);
  return k * (roll((l + 1.0 * Math.sin(m * 1.5)) / 3.4) * 1.6 - 0.8);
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
  push -= 2.6 * bump(l - 21, 6) * ease(1.4, 3.1, m);
  // Deltoid, ending in a point down the arm.
  const tip = 12 - 5 * Math.abs(w - 0.3);
  push += 1.6 * ease(tip + 2.5, tip - 4, l) * ease(-6, 1, l) * bump(w - 0.3, 1.4);
  // Biceps in front, triceps behind.
  push += 2.4 * bump(l - 13, 5.5) * bump(w - 1.75, 0.55);
  push += 2.0 * bump(l - 11, 6.5) * bump(w + 1.35, 0.65);
  push -= 1.4 * bump(l - 14, 5) * bump(w - 1.0, 0.22);
  // The point of the elbow and the knuckles either side.
  push += 1.8 * bump(l - 22, 4.2) * bump(w + 0.25, 0.55);
  push -= 2.4 * bump(l - 21, 5) * (1 - ease(0.5, 1.5, m));
  push += 1.5 * bump(l - 21, 3) * bump(m - 1.5, 0.35);
  // Forearm muscles twist from the elbow to the wrist.
  const tw = (l - 24) * 0.06;
  push += 2.3 * bump(l - 28, 5.5) * bump(w - 0.9 - tw, 0.6);
  push += 2.0 * bump(l - 29, 6) * bump(w + 1.8 + tw, 0.6);
  push -= 1.4 * bump(l - 32, 5.5) * bump(w - 1.75 - tw, 0.22);
  push -= 1.2 * bump(l - 30, 6) * bump(w + 0.9 + tw, 0.22);
  // Wrist bones.
  push += 1.4 * bump(l - 39.5, 2.2) * bump(m - 1.55, 0.4);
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
function onArm(i: number, p: Vector3, out: Vector3) {
  const f = i ? 1 : -1;
  const put = (bone: number, v: Vector3) => {
    if (bone === B.upper + i) return v.set(p.x, 10.5 - p.y, f * p.z).applyMatrix4(rest[bone]);
    if (bone === B.elbow + i) return v.set(p.x, 21 - p.y, f * p.z).applyMatrix4(rest[bone]);
    return v.set(p.x, 31.5 - p.y, f * p.z).applyMatrix4(rest[B.fore + i]);
  };
  armWeights(p.y, i, wts);
  put(wts[0], q0);
  put(wts[1], q1);
  return out.lerpVectors(q1, q0, wts[2]);
}

function limbOf(h: Hide, i: number) {
  const first = h.count;
  const skin = coat(arm, 10, 0, new Vector3(0, 10, 0));
  h.on(B.upper + i);
  h.sheet(
    32,
    48,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        l = mix(-8, 47, v);
      arm(l, a, d.p);
      flesh(d, a * 9 + i * 20, l, ease(1.6, 2.8, Math.abs(a)) * 0.7);
      d.open = clamp(1 + Math.min(0, armFolds(l, Math.abs(a))) * 0.6, 0.35, 1);
      d.open *= 1 - 0.4 * bump(l - 21, 5) * ease(1.8, 3, Math.abs(a));
      // Shade the grooves between the muscles and light their bellies.
      const tip = 12 - 5 * Math.abs(a - 0.3);
      const tw = (l - 24) * 0.06;
      const groove = Math.max(
        bump(l - tip - 1.5, 1.6) * bump(a - 0.3, 1.4),
        bump(l - 14, 5) * bump(a - 1.0, 0.2),
        bump(l - 32, 6) * bump(a - 1.75 - tw, 0.2),
        bump(l - 30, 6) * bump(a + 0.9 + tw, 0.2),
      );
      const swell = Math.max(
        bump(l - 13, 4) * bump(a - 1.75, 0.4),
        bump(l - 11, 5) * bump(a + 1.35, 0.45),
        bump(l - 28, 4) * bump(a - 0.9 - tw, 0.4),
        bump(l - 29, 4.5) * bump(a + 1.8 + tw, 0.4),
      );
      d.open *= 1 - 0.45 * groove;
      d.c.multiplyScalar(1 + 0.25 * swell);
      d.open *= mix(0.55, 1, ease(-4, 6, l));
    },
    (p, o) => o.set(p.x, 0, p.z),
    true,
  );
  const base = {
    len: 12,
    wide: 6.5,
    thick: 2.2,
    lift: 2,
    keel: 1.6,
    point: 0.75,
    seed: 0,
    wear: 0.85,
    root: 0.7,
    sink: 0.8,
    skew: 0,
  };
  const sd = 600 + i * 100;
  rowOf(h, skin, 4, 1, [-0.55, 0.55], 10, { ...base, seed: sd }, 0.05, 0.25);
  rowOf(h, skin, 10, 1, [0], 10, { ...base, len: 10, wide: 6, seed: sd + 20 }, 0, 0.25);
  rowOf(
    h,
    skin,
    25,
    1,
    [-0.5, 0.6],
    9.5,
    { ...base, len: 10, wide: 5.5, lift: 1.6, seed: sd + 30 },
    0.05,
    0.25,
  );
  rowOf(
    h,
    skin,
    31,
    1,
    [0.05],
    9,
    { ...base, len: 9, wide: 5.5, lift: 1.5, seed: sd + 60 },
    0,
    0.25,
  );
  // The cap of the elbow.
  slab(h, bedOn(skin, 27, -0.2, 17, -0.2, 9.5, 0.2), {
    ...base,
    len: 10,
    wide: 5.5,
    thick: 2.2,
    lift: 1.2,
    keel: 1.4,
    point: 0.95,
    seed: sd + 80,
    wear: 1,
  });
  const p = new Vector3(),
    n = new Vector3(),
    e = new Vector3();
  for (let k = first; k < h.count; k++) {
    p.fromArray(h.pos, k * 3);
    n.fromArray(h.nor, k * 3);
    const rad = Math.hypot(p.x, p.z) || 1,
      held = softly(rad, mix(11, 10, ease(15, 27, p.y))) / rad;
    p.x *= held;
    p.z *= held;
    armWeights(p.y, i, wts);
    h.bone[k * 4] = wts[0];
    h.bone[k * 4 + 1] = wts[1];
    h.weight[k * 4] = wts[2];
    h.weight[k * 4 + 1] = 1 - wts[2];
    e.copy(p).addScaledVector(n, 0.2);
    onArm(i, p, p);
    onArm(i, e, e);
    p.toArray(h.pos, k * 3);
    e.sub(p)
      .normalize()
      .toArray(h.nor, k * 3);
  }
  if (i === 1) h.turn(first);
}

// ---------------------------------------------------------------- feet

const toes = [
  [-8.6, 13, 2.7],
  [-3, 16.8, 3.1],
  [3, 15.6, 2.9],
  [8.6, 12, 2.5],
];

function paw(z: number, a: number, out: Vector3) {
  const c = Math.cos(a),
    s = Math.sin(a);
  const t = clamp((z + 15) / 21);
  const end = z > 2 ? Math.max(0, 1 - ((z - 2) / 4.5) ** 2) ** 0.5 : 1;
  const w = mix(9, 12, ease(0.1, 0.7, t)) * Math.min(1, (t / 0.3) ** 0.5) * end;
  const hh = 4.5 * Math.min(1, (t / 0.25) ** 0.5) * Math.max(0.05, end);
  const x = w * sq(s, 0.65);
  let y = c > 0 ? hh * c ** 0.5 : -hh * (-c) ** 0.6;
  if (c > 0) y += 0.7 * (Math.cos(((x + 8.6) / 5.8) * tau) - 0.3) * ease(-8, 1, z) * c;
  return out.set(x, y - 0.2, z);
}

function foot(h: Hide, i: number) {
  const s = i ? 1 : -1;
  const first = h.count;
  const rand = random(300 + i);
  h.on(B.foot + i);
  const skin = coat(paw, -4, 0.3, new Vector3(0, 0, -4));
  h.sheet(
    28,
    14,
    (u, v, d) => {
      const a = (u - 0.5) * tau,
        z = mix(-15, 6.5, v);
      paw(z, a, d.p);
      flesh(d, a * 10, z, 0.1);
      d.open = mix(1, 0.5, ease(1.4, 2.6, Math.abs(a)));
    },
    (p, o) => o.set(p.x, p.y, (p.z + 4) * 0.3),
    true,
  );
  for (let k = 0; k < 2; k++)
    band(h, skin, {
      from: -12 + k * 6,
      to: -4 + k * 6,
      a0: -1.45,
      a1: 1.45,
      lift: 0.8,
      thick: 0.7,
      bow: 1.5,
      lobes: 4,
      lobe: 1.8,
      keel: 0.5,
      seed: 200 + k + i * 5,
      cols: 20,
      rows: 3,
      girth: 10,
      round: 0.7,
      wear: 0.7,
    });
  for (const [k, [x, len, w]] of toes.entries()) {
    const root = 4.5 + (len - 12) * 0.4;
    const splay = x * 0.1;
    const cx = x + splay * 0.5;
    h.on(B.foot + i);
    h.tube(
      [
        [x * 0.85, -0.4, -5, w * 1.05],
        [x, 0, 0.5, w * 1.08],
        [cx, 0.3, root - 2, w * 1.1],
        [cx, 0, root, w * 1.02],
        [cx, -0.3, root + 1, w * 0.7],
      ],
      10,
      8,
      (d, t, a) => {
        d.c.copy(tones.hide);
        d.open = (0.65 + 0.35 * roll(t * 4)) * mix(0.6, 1, 0.5 + 0.5 * Math.cos(a));
      },
      (t, a) => (1 + 0.4 * Math.abs(Math.cos(a))) * (0.94 + 0.1 * roll(t * 4)),
    );
    // A scale over each knuckle.
    h.tube(
      [
        [cx, 2.2, root - 6, w * 0.7],
        [cx, 3.3, root - 2.5, w * 0.95],
        [cx, 3.2, root + 0.5, w * 0.8],
        [cx, 2.6, root + 1.6, w * 0.2],
      ],
      8,
      5,
      (d, t) => {
        d.kind = HORN;
        d.c.copy(tones.shell).lerp(tones.worn, ease(0.6, 1, t) * 0.5);
        d.wear = ease(0.6, 1, t) * 0.6;
      },
      (_t, a) => 1 - 0.6 * Math.abs(Math.cos(a)),
    );
    h.on(B.claws + i);
    const L = len - root;
    const chip = rand() * 6;
    h.tube(
      [
        [cx, 0, root - 2.5, w * 0.95],
        [cx, 0.6, root + L * 0.15, w],
        [cx + splay * 0.2, 0.7, root + L * 0.45, w * 0.9],
        [cx + splay * 0.3 - 0.2, -0.3, root + L * 0.75, w * 0.68],
        [cx + splay * 0.3 - 0.5, -2.3, root + L * 0.97, w * 0.38],
        [cx + splay * 0.3 - 0.7, -4.4, root + L * 1.03, 0.08],
      ],
      10,
      10,
      (d, t, a) => {
        d.kind = HORN;
        d.c.copy(tones.shell).lerp(tones.hornTip, ease(0.55, 1.1, t) * 0.6);
        d.wear = ease(0.5, 1, t) * 0.6 + 0.15 * Math.max(0, Math.cos(a));
        d.open = mix(0.5, 1, ease(0.1, 0.4, t)) * mix(0.7, 1, 0.5 + 0.5 * Math.cos(a));
      },
      (t, a) => {
        const c = Math.cos(a),
          sn = Math.abs(Math.sin(a));
        return (
          (c > 0 ? 1 + 0.5 * c ** 3 : 1 + 0.15 * c * c) * (1 - 0.3 * sn) +
          0.03 * noise(t * 8 + chip, a * 2 + k)
        );
      },
    );
  }
  h.move(first, new Matrix4().makeScale(s, 1, 1).premultiply(rest[B.foot + i]));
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
      slab(h, bedOn(skin, l, a, l - 12, a, 11, 0.1), {
        len: 11,
        wide: 6.5,
        thick: 2,
        lift: 1.8,
        keel: 1.4,
        point: 0.8,
        seed: 800 + i * 7 + k,
        wear: 0.9,
        root: 0.7,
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

function grow(detail: number) {
  const h = new Hide(detail);
  body(h);
  head(h);
  for (const i of [0, 1]) {
    shoulder(h, i);
    limbOf(h, i);
    foot(h, i);
  }
  coiled(h);
  return h;
}

/** The whole animal in one skin, and a coarse copy of it for shadows and reflections. */
export function chitin() {
  return { full: withShadow(grow(1), grow(0.3)), coarse: grow(0.3).geometry() };
}
