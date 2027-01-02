import { Color, Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { DARK, HIDE, HORN, RAW, SHELL } from "./hushbill-body";
import {
  bump,
  type Corner,
  clamp,
  ease,
  Kind,
  mix,
  type Rig,
  sq,
  table,
  tau,
} from "./hushbill-rig";
import { GAP, type Ground, kelp, SLATE, SLATE_DARK, slab } from "./hushbill-slate";

const LINKS = 14;
const row: number[] = [];

/**
 * One skin along the neck. It starts inside the chest, follows both bones of the rules with the
 * bend rounded off, and ends inside the skull.
 */
export function swan(rig: Rig, g: Hushbill) {
  const L = g.neck[0].half.y * 4,
    R = g.neck[0].half.x;
  const before = 12,
    total = L + before;
  const links = Array.from({ length: LINKS }, (_, i) =>
    rig.bone(new Matrix4().makeTranslation(0, 0, (i / (LINKS - 1)) * total)),
  );
  // along, half width, back, throat
  const girth = table([
    [0, 11, 13, 14],
    [0.12, 11.5, 12, 13.5],
    [0.25, R + 1.5, R + 1.5, R + 3],
    [0.42, R - 0.5, R - 0.3, R + 0.5],
    [0.6, R - 1.6, R - 1, R - 1],
    [0.76, R - 1.8, R - 1.5, R - 1.2],
    [0.88, R - 1, R - 0.6, R - 1.2],
    [1, R - 3.5, R - 3, R - 5],
  ]);
  const hang = (o: { a: number; b: number; w: number }, d: number) => {
    const f = clamp(d / total) * (LINKS - 1),
      i = Math.min(LINKS - 2, Math.floor(f));
    o.a = links[i];
    o.b = links[i + 1];
    o.w = f - i;
  };
  rig.on(links[0], Kind.hide);
  rig.shared = true;
  rig.grid(
    28,
    64,
    (o, u, t) => {
      const a = (u - 0.5) * tau, // 0 is the throat
        d = t * total;
      const [, w, back, throat] = girth(t, row);
      const c = -Math.cos(a),
        s = Math.sin(a);
      const spine = bump(Math.abs(a), Math.PI, 0.35);
      const knob = (0.5 + 0.5 * Math.cos((d / 6.5) * tau)) ** 3;
      const cord =
        bump(Math.abs(a), 1.5 + 0.7 * t, 0.2) * 1.3 - bump(Math.abs(a), 1.15 + 0.7 * t, 0.15) * 0.7;
      const loose = 1 - ease(0.5, 1.3, Math.abs(a));
      const fold = Math.sin(d * 1.25 + Math.sin(a * 3) * 1.5) * loose;
      const pleat = Math.cos(a * 9) * loose * 0.35;
      const add = spine * (0.4 + 1.3 * knob) + cord + fold * 0.45 + pleat;
      const ry = (c > 0 ? back : throat) + add;
      o.p.set(s * (w + add * 0.7), c * ry, d);
      // The throat fills with the breath and trembles with the whistle.
      const sac = loose * bump(t, 0.55, 0.3);
      o.swell.set(s * 2.2, c * 4, 0).multiplyScalar(sac);
      o.more = 1;
      o.c
        .copy(HIDE)
        .lerp(RAW, loose * 0.55)
        .lerp(GAP, 0.8 * ease(1.2, 1.8, Math.abs(a)));
      o.shade = 1 - 0.3 * Math.max(0, -fold) - 0.2 * spine * (1 - knob);
      o.u = a * 8;
      o.v = d;
      hang(o, d);
    },
    { wrap: true, inside: (p, out) => out.set(0, 0, p.z) },
  );
  // Overlapping plates down the back of the neck, one great one over each vertebra.
  const rand = random(311);
  const G: Ground = (d, a, out, n) => {
    const [, w, back, throat] = girth(clamp(d / total), row);
    const c = Math.cos(a),
      s = Math.sin(a);
    out.set(s * w, c * (c > 0 ? back : throat), d);
    n.set(s, c, 0);
  };
  const dress = (o: Corner, d: number) => hang(o, d);
  for (let i = 0; i < 11; i++) {
    const d = 6 + i * 6.3;
    const size = 1.25 - i * 0.05;
    for (const side of [1, -1])
      for (const [a, w, th, l] of [
        [1.7, 0.36, 1.3, 12],
        [1.2, 0.48, 1.9, 16],
        [0.62, 0.52, 2.3, 18],
      ])
        slab(
          rig,
          G,
          {
            from: Math.min(total - 2, d + l),
            to: d - 2 + rand() * 2,
            at: side * (a + (i % 2) * 0.12),
            wide: w,
            thick: th * size,
            point: 0.65,
            lean: side * 0.25,
            len: l,
            span: w * 18,
            dress,
            fine: true,
            blade: true,
            salt: a < 1 ? 0.5 : 0.1,
            lift: (2 - a) * 0.6,
            tone: a > 1.5 ? SLATE_DARK.clone().lerp(SLATE, 0.5) : SLATE,
            scarred: i === 4 && a < 1 && side > 0,
          },
          rand,
        );
    slab(
      rig,
      G,
      {
        from: Math.min(total, d + 18),
        to: d - 2,
        at: 0,
        wide: 0.42,
        thick: 4 * size,
        point: 0.9,
        reach: 3,
        len: 20,
        span: 8,
        kind: Kind.shell,
        tone: SHELL,
        dress,
        fine: true,
        blade: true,
        lean: 0,
        wear: 0.9,
      },
      rand,
    );
  }
  // A mane of kelp caught between the plates.
  for (let i = 0; i < 12; i++) {
    const t = 0.2 + (i / 12) * 0.6 + rand() * 0.04,
      d = t * total;
    const [, w, back] = girth(t, row);
    const side = i % 2 ? 1 : -1;
    const len = 8 + rand() * 10;
    const x = side * (w + 2.2);
    kelp(
      rig,
      [
        [side * 2, back, d],
        [x, back * 0.4, d],
        [x + side, back * 0.5 - len * 0.5, d],
        [x + side * (1 + rand() * 2), back * 0.5 - len, d + (rand() - 0.5) * 3],
      ],
      1.2 + rand() * 0.9,
      rand,
      new Vector3(side, 0, 0),
      (o) => hang(o, d),
    );
  }
  rig.shared = false;

  const root = new Vector3(),
    bend = new Vector3(),
    end = new Vector3(),
    start = new Vector3(),
    p = new Vector3(),
    q = new Vector3(),
    T = new Vector3(),
    X = new Vector3(),
    Y = new Vector3(),
    headX = new Vector3(),
    m = new Matrix4();
  const c1 = new Vector3(),
    c2 = new Vector3(),
    d1 = new Vector3(),
    d2 = new Vector3(),
    mid = new Vector3();
  const hermite = (a: Vector3, ta: Vector3, b: Vector3, tb: Vector3, s: number, out: Vector3) => {
    const s2 = s * s,
      s3 = s2 * s;
    const h0 = 2 * s3 - 3 * s2 + 1,
      h1 = s3 - 2 * s2 + s,
      h2 = 3 * s2 - 2 * s3,
      h3 = s3 - s2;
    return out.set(
      h0 * a.x + h1 * ta.x + h2 * b.x + h3 * tb.x,
      h0 * a.y + h1 * ta.y + h2 * b.y + h3 * tb.y,
      h0 * a.z + h1 * ta.z + h2 * b.z + h3 * tb.z,
    );
  };
  const point = (t: number, out: Vector3) => {
    const d = t * total;
    if (d < before) return out.lerpVectors(start, root, d / before);
    const k = (d - before) / L;
    return k < 0.5
      ? hermite(root, d1, mid, c1, k * 2, out)
      : hermite(mid, c1, end, d2, k * 2 - 1, out);
  };
  const shape = () => {
    const half = L / 2;
    d1.subVectors(bend, root).normalize();
    d2.subVectors(end, bend).normalize();
    // Pass just inside the corner, along the line from chest to head.
    c2.addVectors(d2, q.copy(d1).negate());
    const sharp = c2.length();
    mid.copy(bend).addScaledVector(c2.normalize(), Math.min(4.5, 3.5 * sharp));
    c1.addVectors(d1, d2)
      .normalize()
      .multiplyScalar(half * 1.15);
    d1.multiplyScalar(half);
    d2.multiplyScalar(half);
  };
  return (origin: Vector3) => {
    const [n0] = g.neck;
    n0.toWorld(root.set(0, -n0.half.y, 0), root);
    n0.toWorld(bend.set(0, n0.half.y, 0), bend);
    // It ends in the back of the skull, behind the throat.
    g.head.toWorld(end.set(0, 2, -11), end);
    shape();
    g.torso.toWorld(start.set(0, 6, 23 - before), start);
    headX.set(1, 0, 0).applyQuaternion(g.head.quat);
    for (let i = 0; i < LINKS; i++) {
      const t = i / (LINKS - 1);
      point(t, p);
      point(Math.min(1, t + 0.04), T);
      T.sub(point(Math.max(0, t - 0.04), Y)).normalize();
      X.set(1, 0, 0).lerp(headX, ease(0.2, 1, t));
      X.addScaledVector(T, -X.dot(T)).normalize();
      Y.crossVectors(T, X);
      m.makeBasis(X, Y, T).setPosition(p.sub(origin));
      rig.pose(links[i], m);
    }
  };
}

const lx = new Vector3(),
  ly = new Vector3(),
  lz = new Vector3(),
  lm = new Vector3();
/** A frame for a leg bone that never flips: +y up the bone, +x out to the side of the bend. */
export function legFrame(top: Vector3, bottom: Vector3, across: Vector3, out: Matrix4) {
  ly.subVectors(top, bottom).normalize();
  lx.copy(across).addScaledVector(ly, -across.dot(ly)).normalize();
  lz.crossVectors(lx, ly);
  return out.makeBasis(lx, ly, lz).setPosition(lm.addVectors(top, bottom).multiplyScalar(0.5));
}

const SCALE = new Color("#36363a"),
  LEG = new Color("#36373b"),
  CLAW = new Color("#2e2b2a");

/** A curved claw or spur of dark horn, paler where it is worn. */
function talon(
  rig: Rig,
  path: (t: number, out: Vector3) => Vector3,
  w: number,
  d: number,
  up?: Vector3,
) {
  rig.kind = Kind.horn;
  rig.tube(
    path,
    (k) => [w * (1 - k) ** 0.75 + 0.04, d * (1 - k) ** 0.85 + 0.04],
    8,
    8,
    (o, k, a) => {
      o.c.copy(CLAW).lerp(HORN, 0.55 * ease(0.45, 1, k));
      o.wear = 0.7 * ease(0.5, 1, k) + 0.3 * ease(0.8, 1, Math.cos(a));
      o.shade = 0.6 + 0.4 * ease(0, 0.3, k);
      o.u *= 2;
    },
    up,
  );
}

/** The upper leg: a heavy drumstick that narrows to the ankle. +y is the hip, -z the heel. */
export function thigh(rig: Rig, g: Hushbill, bone: number, side: number) {
  const h = g.thigh[0].half.y,
    R = g.thigh[0].half.x;
  // y, half width, front, back
  const girth = table([
    [-h - 6.5, 0.5, 0.5, 0.5],
    [-h - 5, 4.2, 3.8, 4.6],
    [-h - 2, R - 1, R - 1.6, R - 0.2],
    [-h + 1, R - 1, R - 1.6, R],
    [-h + 6, R - 2.1, R - 2.2, R - 1.4],
    [-6, R - 1.7, R - 1.6, R - 0.6],
    [1, R - 0.2, R + 0.2, R + 1.4],
    [9, R + 1.8, R + 2.4, R + 3.2],
    [h, R + 2.4, R + 3, R + 3.4],
    [h + 6, 3, 3, 3],
  ]);
  const at = (y: number, a: number, out: Vector3, more = 0) => {
    const [, w, f, b] = girth(y, row);
    const c = Math.cos(a),
      s = Math.sin(a);
    const belly = ease(-h + 6, 4, y);
    const muscle = (0.9 * Math.cos(a * 3 + y * 0.07) + 0.4 * Math.cos(a * 5 - y * 0.1)) * belly;
    const tendon = bump(Math.abs(a), Math.PI, 0.28) * 1.1 * (1 - belly);
    // Two condyles at the ankle with a groove between.
    const joint = bump(y, -h, 4);
    const condyle = joint * (1.2 * Math.abs(s) ** 2 - 0.8 * bump(Math.abs(a), Math.PI, 0.25));
    const add = muscle + condyle + more;
    out.set(s * (w + add), y, c * ((c > 0 ? f : b) + add + tendon));
    return muscle;
  };
  rig.on(bone, Kind.hide);
  const split = -h + 9;
  for (const bare of [true, false]) {
    rig.kind = bare ? Kind.scale : Kind.hide;
    rig.grid(
      24,
      bare ? 12 : 18,
      (o, u, v) => {
        const a = (u - 0.5) * tau;
        const edge = split + 2 * Math.sin(a * 5) + 1.5 * Math.cos(a);
        const y = bare ? mix(-h - 6.5, edge, v) : mix(edge, h + 8, v);
        const m = at(y, a, o.p);
        o.c.copy(bare ? SCALE : GAP).lerp(HIDE, bare ? 0 : 0.4);
        o.shade = 0.85 + 0.15 * m;
        o.u = a * 7;
        o.v = y;
      },
      { wrap: true, inside: (p, out) => out.set(0, clamp(p.y, -h, h), 0) },
    );
  }
  // Heavy plates of hide sheathe the thigh.
  const rand = random(90 + side);
  const G: Ground = (y, a, out, n) => {
    at(y, a, out);
    n.set(Math.sin(a), 0, Math.cos(a));
  };
  // Long plates over the muscle, short ones where the leg bends.
  const rows: [number, number, number, number][] = [
    [split - 7, 9, 8, 1.3],
    [split - 2, 12, 7, 1.6],
    [split + 4, 17, 6, 2],
    [split + 11, 22, 5, 2.4],
    [split + 19, 24, 5, 2.6],
  ];
  rows.forEach(([y, len, count, thick], i) => {
    for (let j = 0; j < count; j++) {
      const a = ((j + (i % 2) * 0.5) / count) * tau + (rand() - 0.5) * 0.2;
      slab(
        rig,
        G,
        {
          from: Math.min(h + 4, y + len),
          to: y - rand() * 2,
          at: a,
          wide: (Math.PI / count) * 1.15,
          thick,
          point: 0.8,
          len,
          span: (tau / count) * 8,
          fine: true,
          blade: true,
          tone: LEG.clone().lerp(SLATE, i / 8),
          salt: i * 0.06,
          lift: i * 0.25,
          wear: 0.5,
          scarred: i === 3 && j === 1,
          broken: i === 2 && j === 3,
        },
        rand,
      );
    }
  });
  for (let i = 0; i < 4; i++) {
    const a = side * (0.6 + rand() * 1.6),
      y = split + 8 + rand() * 10,
      len = 8 + rand() * 8;
    const p0 = new Vector3(),
      p1 = new Vector3(),
      p2 = new Vector3();
    at(y, a, p0, 1);
    at(y - 2, a, p1, 4);
    at(y - len, a + 0.2, p2, 5);
    kelp(
      rig,
      [p0.toArray(), p1.toArray(), p2.toArray()],
      1 + rand() * 0.6,
      rand,
      new Vector3(Math.sin(a), 0, Math.cos(a)),
    );
  }
}

/** The lower leg: scaled, with broad scutes down the front. +y is the ankle. */
export function shin(rig: Rig, g: Hushbill, bone: number, side: number) {
  const h = g.shin[0].half.y,
    R = g.shin[0].half.x;
  const girth = table([
    [-h - 4, 2, 2, 2],
    [-h - 1, R - 0.3, R - 1.2, R - 1.5],
    [-h + 4, R - 1.4, R - 1.8, R - 1.8],
    [-6, R - 2.2, R - 2.2, R - 2],
    [6, R - 2.1, R - 2.1, R - 1.8],
    [h - 5, R - 1.4, R - 1.6, R - 1.1],
    [h, R - 1, R - 1.6, R - 0.6],
    [h + 4, 4, 3.6, 4.4],
    [h + 5.5, 0.5, 0.5, 0.5],
  ]);
  rig.on(bone, Kind.scale);
  rig.grid(
    20,
    28,
    (o, u, v) => {
      const y = mix(-h - 4, h + 5.5, v),
        a = (u - 0.5) * tau;
      const [, w, f, b] = girth(y, row);
      const c = Math.cos(a),
        s = Math.sin(a);
      // Three long bones grown together leave grooves down the sides.
      const run = ease(-h, -h + 8, y) * (1 - ease(h - 8, h, y));
      const groove = bump(Math.abs(a), 1.9, 0.2) * run;
      const tendon = bump(Math.abs(a), Math.PI, 0.35) * run;
      o.p.set(s * (w - groove * 0.9), y, c * ((c > 0 ? f : b) - groove * 0.5 + tendon * 1.2));
      o.c.copy(SCALE).lerp(DARK, 0.6 * (1 - ease(-h, -h + 16, y)));
      o.shade = 1 - 0.4 * groove;
      o.u = a * 6;
      o.v = y;
    },
    { wrap: true, inside: (p, out) => out.set(0, clamp(p.y, -h, h), 0) },
  );
  // Overlapping plates down the front, each a little different.
  const rand = random(51 + side);
  const G: Ground = (y, a, out, n) => {
    const [, w, f, b] = girth(y, row);
    const c = Math.cos(a),
      s = Math.sin(a);
    out.set(s * w, y, c * (c > 0 ? f : b));
    n.set(s, 0, c);
  };
  for (let y0 = -h + 2, i = 0; y0 < h - 3; y0 += 4.2, i++) {
    slab(
      rig,
      G,
      {
        from: y0 + 8,
        to: y0,
        at: (rand() - 0.5) * 0.2,
        wide: 1.05,
        thick: 1.3,
        point: 0.4,
        len: 8,
        span: 10,
        tone: LEG.clone().lerp(SCALE, 0.4),
        wear: 0.5,
        fine: true,
      },
      rand,
    );
    if (i % 2 === 0)
      slab(
        rig,
        G,
        {
          from: y0 + 9,
          to: y0 + 1,
          at: Math.PI,
          wide: 0.5,
          thick: 2,
          point: 0.9,
          reach: 1.5,
          len: 8,
          span: 5,
          tone: SLATE_DARK.clone().lerp(LEG, 0.6),
        },
        rand,
      );
  }
}

const tm = new Matrix4(),
  tk = new Matrix4(),
  UP = new Vector3(0, 1, 0);

/**
 * Three long toes forward and one back, each ending in a hooked claw. Returns what poses the
 * toes: spread flat on the ground, hanging and drawn together while the foot is lifted.
 */
export function foot(rig: Rig, g: Hushbill, bone: number, side: number) {
  const { x: W, y: H, z: L } = g.foot[0].half;
  const heel = -5;
  rig.on(bone, Kind.scale);
  // The pad under the leg, where the toes meet.
  rig.grid(
    16,
    8,
    (o, u, v) => {
      const a = u * tau,
        b = (v - 0.5) * Math.PI;
      const r = Math.cos(b) ** 0.8;
      const lobe = 1 + 0.08 * Math.cos(a * 3);
      o.p.set(
        Math.sin(a) * r * 8 * lobe,
        -0.5 + Math.sin(b) * (b > 0 ? 4.6 : H - 0.5),
        heel + 1 + Math.cos(a) * r * 9,
      );
      o.c.copy(SCALE).lerp(DARK, 0.55);
      o.u = a * 8;
      o.v = v * 12;
    },
    { wrap: true },
  );
  const rand = random(17 + side);
  // x and z of the claw tip, thickness, length of the claw
  const toes: [number, number, number, number][] = [
    [side * 1, L + 1.5, 4.1, 8],
    [side * (W - 0.5), L - 5, 3.7, 7.5],
    [-side * (W - 1.5), L - 7, 3.9, 9],
    [-side * 4, -L - 1, 3.6, 7],
  ];
  const joints: { bone: number; root: Vector3; across: Vector3; turn: number; drop: number }[] = [];
  for (const [which, [tx, tz, r, claw]] of toes.entries()) {
    const from = new Vector3(tx * 0.2, 0, heel + (tz - heel) * 0.08),
      to = new Vector3(tx, 0, tz);
    const dir = to.clone().sub(from).normalize();
    const len = to.distanceTo(from) - claw;
    const across = new Vector3(dir.z, 0, -dir.x);
    const own = rig.bone();
    const root = from.clone().addScaledVector(dir, 5);
    // The outer toes close in toward the middle one.
    const turn = which === 1 || which === 2 ? Math.atan2(dir.x, dir.z) : 0;
    joints.push({ bone: own, root, across, turn, drop: which === 3 ? 0.6 : 0.68 - which * 0.05 });
    rig.bone0 = own;
    rig.share = (o) => {
      const d = lm.subVectors(o.p, root).dot(dir);
      o.a = bone;
      o.b = own;
      o.w = ease(-4, 9, d);
    };
    const wob = (rand() - 0.5) * 2.4;
    const line = (t: number, out: Vector3) =>
      out
        .copy(from)
        .addScaledVector(dir, len * t)
        .addScaledVector(across, wob * Math.sin(Math.PI * t));
    const knuckle = (t: number) =>
      Math.max(bump(t, 0.36, 0.09), bump(t, 0.68, 0.08), 0.7 * bump(t, 0.93, 0.08));
    const wide = (t: number) => r * (1.2 - 0.42 * t + 0.13 * knuckle(t));
    const high = (t: number) => H - 0.5 + 0.7 * knuckle(t) - 1.3 * t;
    const c = new Vector3();
    const mid = -0.8;
    const skinAt = (t: number, a: number, out: Vector3, more = 0) => {
      line(Math.min(1, t), c);
      const close = t > 1 ? Math.sqrt(Math.max(0, 1 - ((t - 1) / 0.12) ** 2)) : 1;
      if (t > 1) c.addScaledVector(dir, (t - 1) * len);
      const cy = Math.cos(a),
        sx = Math.sin(a);
      const w = wide(Math.min(1, t)) * close + more,
        top = high(Math.min(1, t));
      // Pads spread on the ground.
      const spread = cy < 0 ? 1.12 : 1;
      out.copy(c).addScaledVector(across, sq(sx, 0.9) * w * spread);
      out.y =
        cy > 0
          ? mid + ((top - mid) * close + more) * sq(cy, 0.85)
          : mid - (H + mid) * Math.max(close, 0.6) * -sq(cy, 0.6);
      return out;
    };
    rig.kind = Kind.scale;
    rig.grid(
      12,
      18,
      (o, u, v) => {
        const t = v * 1.12,
          a = (u - 0.5) * tau;
        skinAt(t, a, o.p);
        const k = knuckle(t);
        o.c.copy(SCALE).lerp(DARK, 0.55 - 0.3 * Math.cos(a));
        o.shade = 0.75 + 0.25 * k;
        o.u = a * r;
        o.v = t * len;
      },
      {
        wrap: true,
        inside: (p, out) => {
          const d = clamp(lm.subVectors(p, from).dot(dir), 0, len);
          return out.copy(from).addScaledVector(dir, d).setY(mid);
        },
      },
    );
    // Scutes along the top of each toe.
    rig.kind = Kind.horn;
    const n = Math.round(len / 3.2);
    for (let i = 1; i < n; i++) {
      const t0 = i / n;
      rig.grid(
        6,
        3,
        (o, u, v, _i, j) => {
          const q = u * 2 - 1;
          skinAt(
            t0 + ((v * 1.25 - 0.3 * q * q) / n) * 1,
            q * 1.05,
            o.p,
            [-0.2, 0.3, 0.4, -0.3][j] * (1 - 0.5 * q * q),
          );
          o.c
            .copy(SCALE)
            .lerp(DARK, 0.4)
            .lerp(HORN, 0.15 * v);
          o.wear = j === 2 ? 0.5 : 0;
          o.shade = 0.6 + 0.4 * v;
          o.u = t0 * len + v * 3;
          o.v = u * 6;
        },
        { facing: new Vector3(0, 1, 0) },
      );
    }
    const base = line(1, new Vector3()).addScaledVector(dir, -1.2);
    const w = wide(1) * 0.72,
      d = (high(1) + H) * 0.36;
    const y0 = high(1) - d - 0.3;
    talon(
      rig,
      (k, out) =>
        out
          .copy(base)
          .addScaledVector(dir, (claw + 1.2) * (k - 0.12 * k ** 3))
          .setY(y0 + 1.1 * Math.sin(Math.PI * k) - (y0 + H - 0.2) * k ** 2.2),
      w,
      d,
    );
  }
  rig.share = null;
  rig.bone0 = bone;
  return (pose: Matrix4, lift: number) => {
    for (const j of joints) {
      tm.copy(pose)
        .multiply(tk.makeTranslation(j.root.x, j.root.y, j.root.z))
        .multiply(tk.makeRotationAxis(UP, -j.turn * (0.45 * lift - 0.06)))
        .multiply(tk.makeRotationAxis(j.across, j.drop * lift))
        .multiply(tk.makeTranslation(-j.root.x, -j.root.y, -j.root.z));
      rig.pose(j.bone, tm);
    }
  };
}
