import { Color, Matrix4, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { DARK, HIDE, RAW, SHELL } from "./hushbill-body";
import { bump, type Corner, clamp, ease, Kind, mix, type Rig, table, tau } from "./hushbill-rig";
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

/**
 * Skull and bill. Both are shaped as one head with the bill nearly shut. The face rides on the
 * upper half and the chin on the lower, so the whole head opens with the gape of the rules.
 */
export function head(rig: Rig, skull: number, bill: number, jaw: number) {
  rig.on(skull, Kind.hide);
  rig.shared = true;
  const feat = { sock: 0, brow: 0, gape: 0, temple: 0 };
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
      const lip = cere(top, k);
      const rim = 0.8 * bump(z, lip + 1.2, 1.3) - 0.5 * bump(z, lip - 1.2, 1);
      x += rim * sx;
      y += sign * rim * sy;

      feat.sock = feat.brow = feat.temple = 0;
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
        const cheek = bump(dz, 0, 7) * bump(dy, -5, 1.6) * flank;
        x += feat.brow * 2.5 + cheek * 1.5 - feat.sock * 3.6 - feat.temple * 1.5;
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

    for (const horn of [false, true]) {
      rig.kind = horn ? Kind.horn : Kind.hide;
      const S = top ? UPPER : LOWER,
        tone = top ? UPPER_TONE : LOWER_TONE,
        worn = top ? UPPER_WEAR : LOWER_WEAR;
      // On the horn every corner of the section has a column of its own, so the planes stay crisp.
      const half = horn ? (S.length - 1) * 2 : 16;
      rig.grid(
        half * 2,
        horn ? 36 : 28,
        (o, u, v, i) => {
          const side = u < 0.5 ? -1 : 1,
            k = Math.abs(u * 2 - 1);
          const lip = cere(top, k);
          const z = horn
            ? v < 0.6
              ? mix(lip, 48, v / 0.6)
              : mix(48, end, (v - 0.6) / 0.4)
            : mix(NAPE, lip, v);
          outer(z, k, side, o.p);
          o.u = (u * 2 - 1) * 20;
          o.v = z;
          if (!horn) {
            o.c
              .copy(HIDE)
              .lerp(SLATE_DARK, 0.5)
              .lerp(RAW, 0.2 * ease(0.5, 0.9, k));
            o.c.lerp(SOOT, clamp(feat.sock * 3.5 + feat.gape));
            o.shade = clamp(0.9 - 1.6 * feat.sock - 0.7 * feat.gape - 0.3 * feat.temple, 0.08, 1);
            return;
          }
          const c = Math.abs(i - half) / 2,
            c0 = Math.floor(c),
            c1 = Math.min(S.length - 1, c0 + 1);
          const light = mix(tone[c0], tone[c1], c - c0),
            edge = mix(worn[c0], worn[c1], c - c0);
          const t = (z - 6) / 56;
          // Dark where it grows out of the face, bleached toward the point that does the work.
          const age = ease(lip, lip + 30, z);
          o.c.copy(SLATE_DARK).lerp(BILL, clamp(light * (0.4 + 0.6 * age) * (top ? 1 : 0.85)));
          o.c.lerp(TIP, ease(0.8, 1.25, t) * (0.2 + 0.5 * light));
          o.wear = clamp(edge * (0.45 + 0.6 * age) + ease(0.95, 1.2, t) * 0.5);
          // Broad shallow facets cut across the planes, as if the horn had split.
          const chisel = Math.sin(z * 0.3 + c0 * 2.1 + side * 2) * Math.sin(z * 0.17 + c0 * 0.7);
          o.p.y += sign * 0.5 * chisel * (1 - ease(0.75, 1, k));
          o.shade = (0.55 + 0.45 * light) * (0.65 + 0.35 * ease(lip, lip + 4, z)) - 0.4 * feat.gape;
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
    }

    // The inside of the mouth: dark, wet, ribbed toward the throat.
    rig.kind = Kind.flesh;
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
        o.glow = (1 - ease(-0.2, 0.1, t)) ** 2 * ease(0.6, 1, k) * 0.2;
        o.shade = (0.55 + 0.45 * ease(0, 0.6, t)) * (1 - 0.45 * (1 - rib) * soft);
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

    for (const side of [1, -1]) {
      const G = ground(side);
      if (!top) {
        // Plates along the jaw.
        for (let i = 3; i >= 0; i--)
          slab(
            rig,
            G,
            {
              from: 10 - i * 6.5,
              to: -5 - i * 5,
              at: 0.66 - (i % 2) * 0.2,
              wide: 0.24,
              thick: 1.8,
              point: 0.6,
              fine: true,
            },
            rand,
          );
        for (let i = 0; i < 3; i++)
          slab(
            rig,
            G,
            { from: 4 - i * 7, to: -10 - i * 5, at: 0.22, wide: 0.22, thick: 1.5, point: 0.7 },
            rand,
          );
        continue;
      }
      // Layers of slate over the back of the skull and the cheek.
      for (let i = 2; i >= 0; i--) {
        const z0 = 6 - i * 8;
        slab(
          rig,
          G,
          {
            from: z0,
            to: z0 - 17,
            at: 0.3,
            wide: 0.2,
            thick: 2 + i * 0.4,
            point: 0.6,
            reach: i * 1.5,
            fine: true,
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
            thick: 2.4 + i * 0.4,
            point: 0.7,
            reach: 2 + i * 2,
            fine: true,
          },
          rand,
        );
      }
      // Plates run from the brow down onto the root of the bill.
      slab(
        rig,
        G,
        { from: 22, to: 8, at: 0.4, wide: 0.12, thick: 1.3, point: 0.8, fine: true },
        rand,
      );
      slab(
        rig,
        G,
        { from: 18, to: 6, at: 0.62, wide: 0.1, thick: 1.5, point: 0.7, fine: true },
        rand,
      );
      // A plate of bone under the eye.
      slab(
        rig,
        G,
        { from: 9, to: -8, at: 0.9, wide: 0.08, thick: 1.8, point: 0.7, tone: BONE, fine: true },
        rand,
      );
      // Cheekbone behind and under the eye.
      slab(
        rig,
        G,
        { from: -6, to: -21, at: 0.85, wide: 0.12, thick: 2.6, point: 0.8, reach: 3, fine: true },
        rand,
      );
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
      e.addScaledVector(look, 2.3);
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
      const at = (f: number, h: number, o: number) =>
        e.clone().addScaledVector(r, f).addScaledVector(up, h).addScaledVector(look, o);
      // Section: top, outer edge, underside, inner side.
      const sec: [number, number][] = [
        [1.3, -1.4],
        [0.85, 0],
        [0.15, 1.1],
        [-0.35, 1],
        [-0.7, -0.4],
        [0.2, -2.4],
      ];
      const wedge = (pts: Vector3[], sz: number[], tone: Color, kind: number) => {
        rig.kind = kind;
        const n = pts.length - 1;
        const c = new Vector3(),
          T = new Vector3(),
          A = new Vector3(),
          B = new Vector3();
        const seed = rand() * 30;
        const rough = Array.from({ length: (n + 1) * 6 }, () => 0.85 + rand() * 0.3);
        rig.grid(
          sec.length,
          n,
          (o, _u, v, i, j) => {
            const m = i % sec.length;
            c.copy(pts[j]);
            T.subVectors(pts[Math.min(n, j + 1)], pts[Math.max(0, j - 1)]).normalize();
            A.copy(up).addScaledVector(T, -up.dot(T)).normalize();
            B.crossVectors(T, A);
            if (B.dot(look) < 0) B.negate();
            const [a, b] = sec[m];
            const s = sz[j] * rough[j * 6 + m];
            o.p
              .copy(c)
              .addScaledVector(A, a * s * 0.85)
              .addScaledVector(B, b * s);
            o.c.copy(tone).lerp(SLATE_DARK, a < 0 ? 0.7 : a > 1 ? 0.5 : 0.1);
            o.wear = (m === 2 ? 0.9 : m === 1 ? 0.3 : 0) * (kind === Kind.shell ? 0.7 : 1);
            o.shade = (a < -0.3 ? 0.3 : 1) * mix(0.5, 1, ease(0, 0.5, v));
            o.u = i * 3 + seed;
            o.v = v * 16 + seed;
          },
          { wrap: true },
        );
      };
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
    }
  }

  // Kelp caught behind the crest hangs down beside the nape.
  rig.bone0 = bill;
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (6 + rand() * 7),
      y = 10 - Math.abs(x) * 0.5 - rand() * 4,
      z = -14 - rand() * 4;
    const len = 16 + rand() * 16;
    const sway = (rand() - 0.5) * 6;
    // In the usual pose the head points down, so down is forward and under.
    kelp(
      rig,
      [
        [x * 0.7, y, z + 4],
        [x * 1.25 + side * 2, y - 3, z - 4],
        [x * 1.35 + side * 3, y - len * 0.45, z - 6 + sway],
        [x * 1.3 + side * 3, y - len, z - 2 + sway],
      ],
      0.9 + rand() * 0.9,
      rand,
      new Vector3(side, 0, 0.3),
    );
  }

  // Flesh between the halves hangs from the bill, through the skull, to the jaw.
  const between = (o: Corner, v: number) => {
    o.a = v < 0.5 ? bill : skull;
    o.b = v < 0.5 ? skull : jaw;
    o.w = v < 0.5 ? v * 2 : v * 2 - 1;
  };
  // The throat: a deep, dark funnel with faint gold far down. Its sides stretch across the
  // corners of the mouth.
  rig.kind = Kind.flesh;
  rig.grid(
    36,
    14,
    (o, u, v) => {
      const a = u * tau;
      const cx = Math.cos(a),
        cy = Math.sin(a);
      const k = 1 - v ** 1.3;
      const pleat = Math.sin(a * 12 + Math.sin(a * 3) * 1.5 + v * 2);
      const folds = 1 + 0.1 * pleat * ease(0.1, 0.5, v) + 0.04 * Math.sin(v * 22);
      const lipZ = mix(7, 20, Math.abs(cy) ** 1.2);
      const z = mix(lipZ, -3, v ** 0.8);
      const [, w, , mid] = profile(Math.max(z, -12), row);
      const rx = Math.min(w - 2.6, 11.5);
      // Deep down the opening narrows to a slit.
      const slit = ease(0.4, 1, v);
      o.p.set(
        cx * rx * k * folds * (1 + 0.5 * slit),
        mid + cy * (cy > 0 ? 5.5 : 5) * k * folds * (1 - 0.4 * slit),
        z,
      );
      between(o, clamp(0.5 - cy * 0.75));
      o.c.copy(GUM).lerp(MOUTH, 0.25 + 0.75 * ease(0, 0.45, v));
      o.glow = ease(0.45, 1, v) ** 2 * (0.65 + 0.35 * pleat) * 1.1;
      o.shade = (0.85 - 0.55 * v) * (0.75 + 0.25 * pleat);
      o.u = a * 10;
      o.v = v * 20;
    },
    { wrap: true, flip: true },
  );
  rig.shared = false;
}
