import { Color, Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { DARK, HIDE, RAW, SHELL } from "./hushbill-body";
import {
  bump,
  type Corner,
  clamp,
  ease,
  Kind,
  mix,
  type Rig,
  table,
  tau,
  through,
} from "./hushbill-rig";
import { GAP, type Ground, kelp, SLATE, SLATE_DARK, slab } from "./hushbill-slate";

const GUM = new Color("#6a2a2a"),
  MOUTH = new Color("#1e0c0e"),
  TIP = new Color("#b8a27c"),
  BILL = new Color("#6e6a64"),
  BONE = new Color("#7a7670"),
  TOOTH = new Color("#a08a66"),
  SOOT = new Color("#141416");

/** How far the rules hold each half of the bill open at rest. */
const REST = 0.1;
const row: number[] = [];

/** Where each half of the bill lies around the head at rest. */
export function restPose(g: Hushbill, top: boolean) {
  const sign = top ? 1 : -1,
    half = (top ? g.bill : g.jaw).half;
  return new Matrix4()
    .makeRotationX(-sign * REST)
    .multiply(new Matrix4().makeTranslation(0, sign * 3.2, 6 + half.z));
}

// Skull and closed bill in one, in the frame of the head: z, half width, top, gape line, bottom.
const profile = table([
  [-22, 1, 4, 2, 0],
  [-20.5, 7, 10, 1, -4],
  [-16, 11.5, 14.5, -1, -9],
  [-9, 13.4, 16.5, -2.5, -12],
  [-2, 13.8, 16.8, -3, -12.8],
  [6, 13.8, 15.8, -2.4, -12.6],
  [14, 13.8, 14.2, -1.4, -12.2],
  [24, 13.8, 13.2, -0.8, -12],
  [34, 13, 12.8, -0.6, -11.6],
  [43, 11.4, 12.6, -0.8, -11.2],
  [50, 9.4, 12.6, -1.4, -10.6],
  [56, 7.4, 12.2, -2.4, -10],
  [62, 5.2, 11.4, -3.4, -8.8],
]);
const NAPE = -22,
  CORNER = -6,
  HOOK = 53,
  CURL = 24,
  CHIN = 59;
const EYE = { y: 5.5, z: 0 };

type Section = [number, number][];
// Half sections from the middle line to the gape line, cut in a few broad planes.
// Upper bill: keel, its bevel, a narrow furrow, one broad cheek, a shoulder, a steep wall, the edge.
const UPPER: Section = [
  [0, 1.04],
  [0.12, 1],
  [0.2, 0.88],
  [0.24, 0.76],
  [0.3, 0.78],
  [0.64, 0.74],
  [0.74, 0.68],
  [0.98, 0.24],
  [1, 0.1],
  [0.97, 0],
];
// How light each corner of that section is, and how worn.
const UPPER_TONE = [0.9, 1, 0.6, 0, 0.2, 0.5, 0.9, 0.15, 0.7, 0.3];
const UPPER_WEAR = [0.5, 1, 0.25, 0, 0, 0.15, 1, 0, 1, 0.3];
const LOWER: Section = [
  [0, 1],
  [0.2, 0.98],
  [0.66, 0.92],
  [0.8, 0.84],
  [0.99, 0.3],
  [1, 0.1],
  [0.96, 0],
];
const LOWER_TONE = [0.7, 0.8, 0.55, 0.8, 0.25, 0.7, 0.3];
const LOWER_WEAR = [0.2, 0.5, 0.1, 0.8, 0, 0.95, 0.3];
const SKULL: Section = [
  [0, 1],
  [0.3, 0.98],
  [0.58, 0.92],
  [0.8, 0.8],
  [0.93, 0.62],
  [1, 0.4],
  [1, 0.18],
  [0.96, 0],
];
function cut(S: Section, k: number): [number, number] {
  const n = S.length - 1,
    f = clamp(k) * n,
    i = Math.min(n - 1, Math.floor(f)),
    t = f - i;
  return [mix(S[i][0], S[i + 1][0], t), mix(S[i][1], S[i + 1][1], t)];
}

/** Where hide ends and horn begins. */
const cere = (top: boolean, k: number) =>
  top ? 8 + 5 * ease(0.1, 0.55, k) - 7 * ease(0.65, 1, k) : 8 - 8 * ease(0.2, 1, k);
/** The same line, drawn out into uneven tongues. */
const ragged = (top: boolean, k: number, side: number) =>
  cere(top, k) +
  (2.2 * Math.sin(k * 13 + side * 2 + (top ? 0 : 1)) + 1.2 * Math.sin(k * 29 - side)) *
    ease(0, 0.2, k);

/**
 * Skull and bill. Both are shaped as one head with the bill nearly shut. The face rides on the
 * upper half and the chin on the lower, so the whole head opens with the gape of the rules.
 */
export function head(rig: Rig, skull: number, bill: number, jaw: number) {
  rig.on(skull, Kind.hide);
  rig.shared = true;
  const feat = { sock: 0, brow: 0, gape: 0, temple: 0, cheek: 0 };
  const rand = random(4242);
  const q = new Vector3();

  for (const top of [true, false]) {
    const sign = top ? 1 : -1,
      bone = top ? bill : jaw,
      end = top ? HOOK + CURL : CHIN;
    const nicks = Array.from({ length: 6 }, () => [
      16 + rand() * 34,
      rand() < 0.5 ? 1 : -1,
      0.6 + rand() * 1.1,
      1 + rand() * 1.5,
    ]);
    const nick = (z: number, side: number) =>
      nicks.reduce(
        (d, [at, sd, k, w]) => (sd === side ? d + k * Math.max(0, 1 - Math.abs(z - at) / w) : d),
        0,
      );
    rig.bone0 = bone;
    const dims = (z: number) => {
      const [, w, hi, mid, lo] = profile(Math.min(z, top ? HOOK : 62), row);
      const open = ease(CORNER, CORNER + 12, z);
      if (top) {
        const c = clamp((z - HOOK) / CURL);
        const k = Math.max(0.01, (1 - c) ** 0.9);
        const m = mix(mid, hi, 0.45);
        return {
          w: Math.max(0.03, w) * Math.max(0.01, (1 - c) ** 0.9),
          ridge: m + (hi - m) * k,
          edge: m + (mid - 0.6 * open - m) * k ** 1.3,
        };
      }
      const taper = 1 - ease(38, CHIN, z) ** 1.5;
      const edge = mid - (0.6 + 0.012 * Math.max(0, z)) * open;
      return {
        w: Math.max(0.03, (w - 0.8 * open - 1.5 * (1 - ease(-16, -4, z))) * taper ** 0.6),
        ridge: mix(edge - 0.1, lo, taper ** 0.7),
        edge,
      };
    };
    // Carry the section round the curve of the hook.
    const curl = (z: number, out: Vector3) => {
      if (!top || z <= HOOK) return out;
      const [, , hi, mid] = profile(HOOK, row);
      const c = mix(mid, hi, 0.5);
      const R = 15,
        ang = (z - HOOK) / R;
      const r = R + out.y - c;
      out.y = c - R + r * Math.cos(ang);
      out.z = HOOK + r * Math.sin(ang);
      return out;
    };
    const outer = (z: number, k: number, side: number, out: Vector3) => {
      const { w, ridge, edge } = dims(z);
      const [bx, by] = cut(top ? UPPER : LOWER, k);
      const [sx, sy] = cut(SKULL, k);
      const grown = ease(2, 16, z);
      const blade = 0.25 * ease(50, 74, z);
      let x = Math.max(0, mix(sx, bx, grown)) * w,
        y = mix(edge, ridge, mix(mix(sy, by, grown), 1 - k ** 1.5, blade));
      y += sign * nick(z, side) * 0.8 * ease(0.85, 1, k);
      feat.sock = feat.brow = feat.temple = feat.cheek = 0;
      const flank = ease(0.35, 0.6, k);
      feat.gape = bump(k, 1, 0.12) * ease(-13, -5, z) * (1 - ease(8, 16, z));
      x -= feat.gape * 1.5;
      if (top) {
        const dz = z - EYE.z,
          dy = y - EYE.y;
        feat.sock = Math.exp(-((dz / 5) ** 2 + (dy / 3.4) ** 2)) * flank;
        const line = 3.6 - dz * 0.35;
        feat.brow =
          bump(dz, 0, 8) *
          (dy > line ? bump(dy, line, 4) : bump(dy, line, 1)) *
          ease(0.15, 0.45, k);
        feat.temple = bump(z, -11, 3.5) * bump(y, 2, 3) * flank;
        // The cheekbone swells out of the root of the bill, runs under the eye and ends in the
        // knot of the jaw hinge.
        const arch = -5.5 + 0.08 * Math.max(0, -dz);
        feat.cheek =
          ease(16, 6, dz) *
          ease(-20, -12, dz) *
          (dy > arch ? bump(dy, arch, 2) : bump(dy, arch, 3)) *
          flank;
        // Bone fills in behind the brow, so that the brow grows out of the skull.
        const mass = bump(dz, -3, 10) * bump(dy, line + 3, 4.5) * ease(0.15, 0.45, k);
        const knot = bump(z, -13, 4) * bump(y, 0.5, 3.5) * flank;
        x +=
          feat.brow * 2.5 +
          mass * 1.2 +
          feat.cheek * 2.6 +
          knot * 1.2 -
          feat.sock * 3.6 -
          feat.temple * 1.5;
        y += feat.brow * 1.2;
      } else x += bump(z, -9, 6) * bump(k, 0.7, 0.25) * 1;
      return curl(z, out.set(side * x, y, z));
    };
    const inner = (z: number, k: number, side: number, out: Vector3) => {
      const { w, ridge, edge } = dims(z);
      const deep = Math.abs(ridge - edge);
      const vault = Math.min(deep * 0.5, top ? 5 : 4);
      const x = w * (top ? 0.965 : 0.955) * (1 - k);
      let d = vault * ease(0.12, 0.45, k);
      if (top) d -= Math.min(deep * 0.12, 1) * bump(k, 1, 0.12);
      else d -= 2 * ease(0.45, 0.8, k) * (1 - ease(28, 48, z)) - 0.5 * bump(k, 1, 0.08);
      return curl(z, out.set(side * x, edge + sign * (d + 0.3 * (1 - ease(0, 0.1, k))), z));
    };

    const S = top ? UPPER : LOWER,
      tone = top ? UPPER_TONE : LOWER_TONE,
      worn = top ? UPPER_WEAR : LOWER_WEAR;
    const hornAt = (o: { c: Color }, z: number, lip: number, light: number) => {
      const t = (z - 6) / 56;
      // Dark where it grows out of the face, bleached toward the point that does the work.
      const age = ease(lip - 4, lip + 26, z);
      o.c.copy(SLATE_DARK).lerp(BILL, clamp(light * (0.5 + 0.5 * age) * (top ? 1 : 0.85)));
      o.c.lerp(TIP, ease(0.8, 1.25, t) * (0.2 + 0.5 * light));
      return age;
    };
    const hideTone = new Color();
    // One skin from nape to hook. Every corner of the section has columns of its own, so the
    // planes stay crisp. The shader decides where hide hardens into horn.
    const per = 3;
    const half = (S.length - 1) * per;
    // The grain follows the true distance round the skull, so that it never stretches.
    const girth = [0];
    const g0 = new Vector3(),
      g1 = new Vector3();
    outer(-4, 0, 1, g0);
    for (let i = 1; i <= half; i++) {
      outer(-4, i / half, 1, g1);
      girth.push(girth[i - 1] + g0.distanceTo(g1));
      g0.copy(g1);
    }
    const grainAt = (k: number, z: number, side: number) => {
      const c = clamp(k) * half,
        i = Math.min(half - 1, Math.floor(c));
      return side * mix(mix(girth[i], girth[i + 1], c - i), k * 20, ease(16, 40, z));
    };
    rig.kind = Kind.cere;
    rig.grid(
      half * 2,
      64,
      (o, u, v, i) => {
        const side = i < half ? -1 : 1,
          k = Math.abs(u * 2 - 1);
        const lip = ragged(top, k, side);
        const z =
          v < 0.5
            ? mix(NAPE, 24, v / 0.5)
            : v < 0.75
              ? mix(24, 48, (v - 0.5) / 0.25)
              : mix(48, end, (v - 0.75) / 0.25);
        outer(z, k, side, o.p);
        o.u = grainAt(k, z, side);
        o.v = z;
        const c = Math.abs(i - half) / per,
          c0 = Math.floor(c),
          c1 = Math.min(S.length - 1, c0 + 1);
        const light = mix(tone[c0], tone[c1], c - c0),
          edge = mix(worn[c0], worn[c1], c - c0);
        const t = (z - 6) / 56;
        const hard = ease(lip - 6, lip + 6, z);
        o.more = hard;
        o.extra[0] = ease(lip - 10, lip, z);
        hideTone
          .copy(HIDE)
          .lerp(SLATE_DARK, 0.5)
          .lerp(RAW, 0.2 * ease(0.5, 0.9, k))
          .lerp(BONE, 0.6 * clamp(feat.cheek * 1.2 + feat.brow * 0.5));
        const hideShade = clamp(
          0.9 - 1.6 * feat.sock - 0.7 * feat.gape - 0.3 * feat.temple,
          0.08,
          1,
        );
        const age = hornAt(o, z, cere(top, k), light);
        o.c.lerp(hideTone, 1 - ease(0.3, 0.6, hard));
        o.c.lerp(SOOT, clamp(feat.sock * 3.5 + feat.gape * (1 - hard)));
        o.wear = Math.max(
          clamp(edge * (0.5 + 0.55 * age) + ease(0.95, 1.2, t) * 0.5) * ease(0.5, 0.9, hard),
          0.5 * ease(0.6, 1, feat.cheek) * (1 - ease(0, 0.4, hard)),
        );
        // Broad shallow facets cut across the planes, as if the horn had split.
        const chisel = Math.sin(z * 0.3 + c0 * 2.1 + side * 2) * Math.sin(z * 0.17 + c0 * 0.7);
        o.p.y += sign * 0.5 * chisel * (1 - ease(0.75, 1, k)) * ease(lip - 4, lip + 6, z);
        const hornShade =
          (0.55 + 0.45 * light) * (0.9 + 0.1 * ease(lip, lip + 6, z)) - 0.4 * feat.gape;
        o.shade = mix(hideShade, hornShade, hard);
        if (top) {
          const nose = bump(z, 22, 3.5) * bump(c, 3.5, 0.7);
          o.shade -= 0.9 * nose;
          o.wear *= 1 - clamp(nose * 2);
          o.p.y -= nose * 1;
          o.p.x -= side * nose * 0.8;
        }
        o.shade = Math.max(0.08, o.shade);
      },
      { facing: new Vector3(0, sign, 0) },
    );

    // The inside of the mouth: dark, wet, ribbed toward the throat.
    rig.kind = Kind.maw;
    rig.grid(
      16,
      40,
      (o, u, v) => {
        const side = u < 0.5 ? -1 : 1,
          k = 1 - Math.abs(u * 2 - 1),
          z = v < 0.8 ? mix(CORNER - 4, 50, v / 0.8) : mix(50, end, (v - 0.8) / 0.2),
          t = (z - 6) / 56;
        inner(z, k, side, o.p);
        o.p.y += sign * nick(z, side) * 0.8 * (1 - ease(0, 0.3, k));
        o.u = (u * 2 - 1) * 14;
        o.v = z;
        if (z > 56) {
          o.kind = Kind.horn;
          o.c.copy(BILL).lerp(DARK, 0.4);
          o.shade = 0.6;
          return;
        }
        const rib = 0.5 + 0.5 * Math.sin(z * 1.1 + k * 6);
        const soft = ease(0.2, 0.4, k) * (1 - ease(40, 54, z));
        o.p.y -= sign * rib * 0.7 * soft;
        o.c.copy(MOUTH).lerp(GUM, ease(0.05, 0.2, k) * (1 - ease(0.25, 0.6, k)));
        if (!top) o.c.lerp(GUM, 0.8 * ease(0.45, 0.8, k) * (1 - ease(0.4, 0.8, t)));
        o.shade = (0.55 + 0.45 * ease(0, 0.6, t)) * (1 - 0.45 * (1 - rib) * soft);
        // Toward the back the floor and roof of the mouth sink away into the throat.
        const back = 1 - ease(0, 22, z);
        o.p.y += sign * 4 * back * ease(0.1, 0.5, k);
        o.c.lerp(MOUTH, 0.7 * back);
        // Behind the hinge both are drawn together, so that they never cross in a hard line.
        o.a = bill;
        o.b = jaw;
        const drawn = 0.5 * (1 - ease(-8, 10, z)) * ease(0, 0.4, k);
        o.w = top ? drawn : 1 - drawn;
      },
      { facing: new Vector3(0, -sign, 0) },
    );

    // Jagged teeth of horn just inside the cutting edge, raked back to hold what it spears.
    rig.kind = Kind.tooth;
    const tooth = (z: number, k: number, side: number, len: number, r: number, lean: number) => {
      const base = inner(z, k, side, new Vector3());
      base.y += sign * 1.6;
      const rake = len * (0.2 + rand() * 0.7);
      const skew = (rand() - 0.5) * 1.2;
      const kink = (rand() - 0.5) * r;
      const blunt = rand() < 0.15 ? 0.3 : 0.03;
      const stain = 0.15 + rand() * 0.5;
      rig.tube(
        (t, out) =>
          out.set(
            base.x - side * lean * len * t,
            base.y - sign * (len + 1.6) * t,
            base.z - rake * t ** 1.5 + skew * t + kink * Math.sin(Math.PI * t),
          ),
        (t) => {
          const s = r * (1 - t) ** 0.8 + blunt;
          return [s * 0.6, s * 1.45];
        },
        4,
        6,
        (o, t) => {
          o.c
            .copy(TOOTH)
            .lerp(DARK, stain)
            .lerp(GUM, 0.7 * (1 - ease(0.1, 0.5, t)));
          o.wear = 0.4 * t;
          o.shade = 0.4 + 0.6 * ease(0.1, 0.6, t);
        },
        new Vector3(0, 0, 1),
      );
    };
    for (const side of [1, -1]) {
      for (let z = top ? 10 : 12; z < (top ? 54 : 51); ) {
        const fang = top
          ? bump(z, 45, 2.5) + bump(z, 27, 2) * 0.8 + bump(z, 15, 2) * 0.5
          : bump(z, 48, 2.5) + bump(z, 35, 2) * 0.7;
        let len =
          ((top ? 1.8 : 1.5) + rand() ** 2.5 * 3 + fang * (top ? 3.4 : 2.4)) *
          (0.6 + 0.4 * ease(4, 16, z));
        if (rand() < 0.2) len *= 0.45;
        const r = 0.6 + len * 0.18;
        tooth(z, top ? 0.2 : 0.14, side, len, r, top ? 0.1 : 0.02);
        z += r * 2 + rand() * 1.6;
      }
      // A second, smaller row further in.
      if (top)
        for (let z = 10; z < 44; z += 3 + rand() * 1.5)
          tooth(z, 0.5, side, 1.2 + rand() * 1.2, 0.6, 0);
    }

    const ground =
      (side: number): Ground =>
      (z, k, out, n) => {
        const sd = k < 0 ? -side : side;
        outer(z, clamp(Math.abs(k), 0, 0.98), sd, out);
        n.set(out.x, (out.y + 2) * 1.1, Math.min(0, z + 12) * 0.8).normalize();
      };

    const own = random(top ? 911 : 577);
    const faceTone = HIDE.clone().lerp(SLATE_DARK, 0.35);
    const lightAt = (k: number) => {
      const c = clamp(k) * (S.length - 1),
        c0 = Math.floor(c);
      return mix(tone[c0], tone[Math.min(S.length - 1, c0 + 1)], c - c0);
    };
    for (const side of [1, -1]) {
      const G = ground(side);
      // Horn grows out of the skin in uneven plates. Each lies flush in the bill and reaches
      // back over the hide as far as it has grown.
      const plates: [number, number, number][] = top
        ? [
            [0.1, 0.08, 7],
            [0.5, 0.075, 9],
            [0.66, 0.06, 6],
            [0.77, 0.055, 8],
            [0.9, 0.06, 6],
          ]
        : [
            [0.2, 0.13, 8],
            [0.45, 0.12, 5],
            [0.68, 0.11, 7],
          ];
      for (const [k0, wide, back] of plates) {
        const at = k0 + (own() - 0.5) * 0.03;
        const lip = ragged(top, at, side);
        const from = lip + 12 + own() * 4,
          to = lip - back * (0.6 + own() * 0.7);
        const high = 0.8 + own() * 0.4;
        const skew = (own() - 0.5) * 0.8;
        const tip = 0.35 + own() * 0.4;
        const rows: [number, number][] = [
          [0, -1.4],
          [0.2, -0.5],
          [0.4, 0.05],
          [0.6, 0.45],
          [0.8, 0.85],
          [0.94, 1],
          [1, 0.7],
          [0.97, -0.8],
        ];
        rig.kind = Kind.cere;
        rig.grid(
          6,
          rows.length - 1,
          (o, u, _v, i, j) => {
            const [v, ht] = rows[j];
            const x = u * 2 - 1;
            const w =
              wide * 1.15 * mix(1.1, 1, ease(0, 0.4, v)) * mix(1, 1 - tip, ease(0.55, 1, v));
            const z = mix(from, to, v - Math.abs(x) * 0.25 * tip * ease(0.5, 1, v));
            const k = at + (x + skew * v) * w;
            G(z, k, o.p, q);
            const h = [-0.8, 0.5, 0.9, 1.15, 0.9, 0.5, -0.8][i];
            const edge = h < 0 || j === rows.length - 1;
            o.p.addScaledVector(q, edge ? -0.8 : ht < 0 ? ht : h * ht * high);
            const light = lightAt(k);
            const shown = ease(0.45, 0.85, v);
            const age = hornAt(o, z, cere(top, k), clamp(mix(light, 0.9, shown)));
            o.c.lerp(TIP, 0.12 * shown);
            o.more = 1;
            o.extra[0] = 1;
            const c = clamp(k) * (S.length - 1),
              c0 = Math.floor(c);
            const wornHere =
              clamp(
                mix(worn[c0], worn[Math.min(S.length - 1, c0 + 1)], c - c0) * (0.5 + 0.55 * age),
              ) * ease(lip, lip + 5, z);
            o.wear = edge ? 0 : Math.max(wornHere, j === 6 ? 0.8 : i === 3 && j >= 4 ? 0.55 : 0);
            const under = (0.55 + 0.45 * light) * (0.9 + 0.1 * ease(lip, lip + 6, z));
            o.shade = edge ? mix(under, 0.3, shown) : mix(under, h < 0.6 ? 0.8 : 1, shown);
            o.u = grainAt(k, z, side);
            o.v = z;
          },
          { inside: new Vector3(0, -2, lip) },
        );
      }
      if (!top) {
        // Plates along the jaw.
        for (let i = 3; i >= 0; i--)
          slab(
            rig,
            G,
            {
              from: 6 - i * 6,
              to: -8 - i * 5,
              at: 0.66 - (i % 2) * 0.2,
              wide: 0.24,
              thick: 1.8,
              point: 0.6,
              fine: true,
              len: 15,
            },
            rand,
          );
        for (let i = 0; i < 3; i++)
          slab(
            rig,
            G,
            {
              from: 4 - i * 7,
              to: -10 - i * 5,
              at: 0.22,
              wide: 0.24,
              thick: 1.5,
              point: 0.7,
            },
            rand,
          );
        continue;
      }
      // Layers of slate over the back of the skull.
      for (let i = 2; i >= 0; i--) {
        const z0 = 6 - i * 8;
        slab(
          rig,
          G,
          {
            from: z0,
            to: z0 - 18,
            at: 0.3,
            wide: 0.21,
            thick: 2.2 + i * 0.4,
            point: 0.65,
            reach: i * 1.5,
            fine: true,
            blade: true,
            salt: 0.5,
            len: 18,
          },
          rand,
        );
      }
      for (let i = 1; i >= 0; i--) {
        const z0 = -7 - i * 6;
        slab(
          rig,
          G,
          {
            from: z0,
            to: z0 - 15,
            at: 0.64,
            wide: 0.2,
            thick: 2.6 + i * 0.4,
            point: 0.7,
            reach: 2 + i * 2,
            fine: true,
            blade: true,
            len: 15,
          },
          rand,
        );
      }
    }
    if (!top) continue;

    // A crest along the crown, each plate longer than the one before.
    const G = ground(1);
    for (let i = 3; i >= 0; i--) {
      const z0 = 18 - i * 9;
      slab(
        rig,
        G,
        {
          from: z0,
          to: z0 - 18,
          at: 0,
          wide: 0.18 + i * 0.03,
          thick: 2 + i * 0.7,
          point: 0.85,
          reach: i * 2,
          len: 16,
          kind: i % 2 ? Kind.slate : Kind.shell,
          tone: i % 2 ? SLATE : SHELL,
          wear: 0.5,
          fine: true,
          lean: 0,
        },
        rand,
      );
    }

    /** The nearest place on the side of the skull to a point, as a share round the section. */
    const nearest = (p: Vector3, side: number) => {
      let best = 0.5,
        far = Infinity;
      for (let k = 0.05; k <= 1; k += 0.02) {
        const d = outer(p.z, k, side, q).distanceToSquared(p);
        if (d < far) {
          far = d;
          best = k;
        }
      }
      return best;
    };

    for (const side of [1, -1]) {
      let best = 0,
        most = -1;
      for (let k = 0.4; k < 1; k += 0.01) {
        outer(EYE.z, k, side, q);
        if (feat.sock > most) {
          most = feat.sock;
          best = k;
        }
      }
      const e = outer(EYE.z, best, side, new Vector3());
      const look = new Vector3(side * 0.84, -0.1, 0.53).normalize();
      e.addScaledVector(look, 2.5);
      const r = new Vector3().crossVectors(new Vector3(0, 1, 0), look).normalize(),
        up = new Vector3().crossVectors(look, r);
      if (r.z < 0) r.negate();
      // A narrow eye, cut flat above by the brow.
      const almond = (a: number, k: number, out: Vector3, lift: number) => {
        const cx = Math.cos(a),
          cy = Math.sin(a);
        const lens = Math.sign(cy) * (1 - cx * cx) ** 0.8;
        const hgt = cy > 0 ? 0.7 : 0.95;
        return out
          .copy(e)
          .addScaledVector(r, cx * 2.8 * k)
          .addScaledVector(up, (lens * hgt - 0.9 * cx) * k)
          .addScaledVector(look, lift);
      };
      rig.kind = Kind.eye;
      rig.grid(
        16,
        3,
        (o, u, v) => {
          almond(u * tau, v, o.p, 0.5 * (1 - v * v));
          q.subVectors(o.p, e);
          const along = q.dot(r);
          o.u = (along - 0.2) / 1.5;
          o.v = (q.dot(up) + (0.9 * along) / 2.8 + 0.1) / 1.5;
          // Shut in death and sleep.
          o.swell.copy(look).multiplyScalar(-1.5);
          o.more = 2;
        },
        { wrap: true, facing: look },
      );
      rig.kind = Kind.hide;
      rig.grid(
        16,
        3,
        (o, u, v) => {
          almond(u * tau, 0.95 + v * 1.4, o.p, 0.2 + 0.4 * Math.sin(Math.PI * v) - v * v * 3.5);
          o.c.copy(SOOT).lerp(GAP, v);
          o.shade = 0.15 + 0.3 * v;
          o.u = u * 12;
          o.v = v * 3;
        },
        { wrap: true, facing: look },
      );

      // The heavy bone brow: thick wedges stacked over the eye, each jutting past the last.
      // Their inner side spreads wide and sinks into the skull, so they grow out of it.
      const at = (f: number, h: number, o: number) =>
        e.clone().addScaledVector(r, f).addScaledVector(up, h).addScaledVector(look, o);
      // Section: up, out, and how far each corner is drawn onto the skull.
      const sec: [number, number, number][] = [
        [2.2, -1.2, 1],
        [1.5, -0.9, 0.4],
        [0.9, 0, 0],
        [0.15, 1.1, 0],
        [-0.35, 1, 0],
        [-0.75, -0.4, 0],
        [-0.6, -1.8, 0.3],
        [0, -2.4, 0.8],
      ];
      const wedge = (pts: Vector3[], sz: number[], tone: Color, kind: number, worn = 0.9) => {
        rig.kind = kind;
        const n = pts.length - 1;
        const c = new Vector3(),
          T = new Vector3(),
          A = new Vector3(),
          B = new Vector3(),
          root = new Vector3(),
          nrm = new Vector3();
        const seed = rand() * 30;
        const steps = n * 2;
        const rough = Array.from({ length: (steps + 1) * 8 }, () => 0.9 + rand() * 0.2);
        const curve = through(pts.map((p) => p.toArray()));
        const size = (v: number) => {
          const f = v * n,
            i = Math.min(n - 1, Math.floor(f));
          return mix(sz[i], sz[i + 1], f - i);
        };
        const ks = Array.from({ length: steps + 1 }, (_, j) => nearest(curve(j / steps, c), side));
        rig.grid(
          sec.length - 1,
          steps,
          (o, _u, v, i, j) => {
            curve(v, c);
            curve(Math.min(1, v + 0.05), T)
              .sub(curve(Math.max(0, v - 0.05), root))
              .normalize();
            A.copy(up).addScaledVector(T, -up.dot(T)).normalize();
            B.crossVectors(T, A);
            if (B.dot(look) < 0) B.negate();
            const [a, b, hold] = sec[i];
            const s = size(v) * rough[j * 8 + i];
            o.p
              .copy(c)
              .addScaledVector(A, a * s * 0.85)
              .addScaledVector(B, b * s);
            if (hold > 0) {
              // Up the skull is toward the crown, a smaller share of the section.
              const k = clamp(ks[j] - (a * Math.max(s, 1.5)) / 26, 0.02, 0.99);
              G2(c.z, k, root, nrm);
              root.addScaledVector(nrm, hold < 1 ? 0.6 : -0.8);
              o.p.lerp(root, hold);
            }
            o.c.copy(tone).lerp(SLATE_DARK, a < 0 ? 0.7 : a > 1.2 ? 0.4 : 0.1);
            if (kind !== Kind.shell) o.c.lerp(faceTone, hold * 0.9);
            o.wear = (i === 3 ? worn : i === 2 ? worn * 0.33 : 0) * (kind === Kind.shell ? 0.7 : 1);
            o.shade = (a < -0.3 ? 0.3 : 1) * mix(0.6, 1, ease(0, 0.5, v)) * (hold === 1 ? 0.8 : 1);
            if (kind === Kind.slate && i === 2) o.extra[2] = 0.25;
            o.u = o.p.y + Math.abs(o.p.x) * 0.7 + seed;
            o.v = o.p.z + seed;
          },
          { facing: look },
        );
      };
      const G2 = ground(side);
      wedge(
        [at(4, 6.5, -6), at(-3, 8.2, -4), at(-9, 8.6, -4.8), at(-13, 8, -7)],
        [1, 3, 2.8, 0.5],
        SHELL,
        Kind.shell,
      );
      wedge(
        [at(2, 4.6, -3), at(-5, 5.8, -1.4), at(-11, 6, -2.8), at(-15, 5.6, -5.5)],
        [1.5, 3.8, 3.4, 0.6],
        SLATE,
        Kind.slate,
      );
      wedge(
        [at(10, 2.4, -5), at(4, 3.4, -1.6), at(-3, 4.1, -0.8), at(-9, 4.8, -3)],
        [1.2, 3.6, 3.8, 0.6],
        BONE,
        Kind.slate,
      );
      wedge(
        [at(17, 0.2, -7.5), at(11, 2.2, -4.2), at(5, 3.6, -1.8), at(1, 4.6, -2.4)],
        [0.8, 2.8, 3.2, 1],
        BONE,
        Kind.slate,
      );
      // A low plate of bone lies along the cheekbone behind the eye, sunk into the skull.
      slab(
        rig,
        G2,
        {
          from: -5,
          to: -21,
          at: 0.84,
          wide: 0.11,
          thick: 2,
          point: 0.75,
          reach: 2,
          lean: 0,
          fine: true,
          len: 16,
          tone: BONE.clone().lerp(SLATE, 0.5),
          dress: (o, z) => {
            o.c.lerp(faceTone, 0.7 * ease(-14, -5, z));
          },
        },
        own,
      );
    }
  }

  // Kelp caught behind the crest hangs down beside the nape.
  rig.bone0 = bill;
  for (let i = 0; i < 12; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (7 + rand() * 6),
      y = 10 - Math.abs(x) * 0.5 - rand() * 4,
      z = -14 - rand() * 4;
    const len = 14 + rand() * 14;
    const sway = (rand() - 0.5) * 5;
    kelp(
      rig,
      [
        [x * 0.6, y, z + 5],
        [x * 1.15 + side * 2, y - 2, z - 3],
        [x * 1.2 + side * 3, y - 2 - len * 0.5, z - 4 + sway],
        [x * 1.2 + side * 3, y - 2 - len, z - 3 + sway],
      ],
      1.1 + rand() * 0.9,
      rand,
      new Vector3(side, 0, -0.3),
    );
  }

  // Flesh between the halves hangs from the bill, through the skull, to the jaw.
  const between = (o: Corner, v: number) => {
    o.a = v < 0.5 ? bill : skull;
    o.b = v < 0.5 ? skull : jaw;
    o.w = v < 0.5 ? v * 2 : v * 2 - 1;
  };
  // The throat: a deep, dark funnel. The light far down it comes from the skin shader.
  rig.kind = Kind.maw;
  rig.grid(
    36,
    16,
    (o, u, v) => {
      const a = u * tau;
      const cx = Math.cos(a),
        cy = Math.sin(a);
      const k = Math.sqrt(Math.max(0, 1 - v ** 1.6));
      const pleat = Math.sin(a * 9 + Math.sin(a * 3) * 1.5 + v * 2);
      const soft = ease(0.1, 0.4, v) * (1 - ease(0.6, 0.95, v));
      const folds = 1 + 0.04 * pleat * soft + 0.03 * Math.sin(v * 22) * soft;
      const lipZ = mix(6, 26, Math.abs(cy) ** 1.2);
      const z = mix(lipZ, -4, v ** 0.9);
      const [, w, , mid] = profile(Math.max(z, -12), row);
      const rx = Math.min(w - 3.4, 10.5);
      const open = 1 + 0.3 * (1 - ease(0, 0.5, v));
      o.p.set(cx * rx * k * folds, mid + cy * (cy > 0 ? 5.5 : 5) * k * folds * open, z);
      // Shared evenly between the halves, so that no crease runs across the throat.
      o.a = bill;
      o.b = jaw;
      o.w = mix(clamp(0.5 - cy * 0.75), 0.5 - cy * 0.25, ease(0.2, 0.8, v));
      o.c.copy(GUM).lerp(MOUTH, 0.25 + 0.7 * ease(0, 0.5, v));
      o.shade = (0.85 - 0.25 * v) * (1 - 0.2 * soft * (0.5 - 0.5 * pleat));
      o.glow = ease(0, 0.6, v);
      // Laid out flat, so that the grain does not pinch into a star.
      o.u = cx * 14 * k;
      o.v = cy * 30 * k;
    },
    { wrap: true, flip: true },
  );

  // In each corner of the mouth a web of folded skin stretches between the halves. Its front
  // edge is torn into a few uneven bites, and one rent runs through it.
  for (const side of [1, -1]) {
    const bites = Array.from({ length: 3 }, (_, i) => [
      0.25 + i * 0.25 + (rand() - 0.5) * 0.1,
      0.08 + rand() * 0.05,
      1.5 + rand() * 2.5,
    ]);
    const phase = rand() * 6;
    const rent = 0.38 + rand() * 0.2;
    const web = (inset: number, reach: number, torn: boolean) =>
      rig.grid(
        torn ? 16 : 8,
        torn ? 28 : 12,
        (o, u, v) => {
          // u runs from the hinge forward, v from the upper half to the lower.
          const slack = Math.sin(Math.PI * v);
          let bite = 0;
          if (torn)
            for (const [at, wide, deep] of bites)
              bite += deep * Math.max(0, 1 - Math.abs(v - at) / wide) ** 1.2;
          const front = reach - 6 * slack ** 0.8 - bite;
          const z = mix(-10, front, u);
          const [, w, , mid] = profile(z, row);
          // Three broad folds run from one half to the other and gather toward the hinge.
          const ph = u * 2.6 + 0.2 * Math.sin(v * 4 + phase) + inset;
          const fold = Math.sin(ph * tau);
          const x = w - 1.6 - inset - 1 * slack * u + 1.4 * fold * slack * (0.3 + 0.7 * u);
          o.p.set(side * x, mid + (0.5 - v) * 4, z);
          between(o, v);
          o.c
            .copy(GUM)
            .lerp(RAW, 0.45)
            .lerp(MOUTH, clamp(0.4 - 0.3 * fold + inset * 0.25 + 0.3 * (1 - u)));
          if (torn) o.c.lerp(RAW, 0.6 * ease(0.85, 1, u));
          o.shade = clamp(0.6 + 0.45 * fold + (torn ? 0.3 * ease(0.85, 1, u) : 0));
          o.u = v * 24;
          o.v = z;
          if (torn) {
            o.extra[0] = z * 1.5;
            o.extra[1] = v * 30;
            // A rent opens in the middle of the web.
            const hole = Math.hypot((u - 0.68) / 0.08, (v - rent) / 0.13);
            o.extra[2] =
              Math.max(ease(0.88, 1, u) * 0.9, 1.3 - hole * 0.5) * ease(0.05, 0.3, slack);
            o.extra[3] = 0.2 + phase * 0.1;
          }
        },
        { facing: new Vector3(side, 0, 0) },
      );
    web(1.8, 11, false);
    web(0, 18, true);
  }
  rig.shared = false;
}
