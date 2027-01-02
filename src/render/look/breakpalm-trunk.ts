import { Matrix4, Vector3 } from "three";
import { type Box, random } from "../../sim/boxes";
import type { Giant } from "../../sim/giant";
import {
  bell,
  blend,
  clamp,
  crease,
  curve,
  Form,
  fbm,
  mix,
  noise,
  type P,
  ss,
  tau,
} from "./breakpalm-form";
import { BACK, BELLY, GAP, HIDE } from "./breakpalm-hide";
import { hang, kelp, type Surf, shingle, shingles } from "./breakpalm-kit";
import { barnacles, folds } from "./breakpalm-limbs";

/** Where the water leaves each flank, along it and how wide. The falls hang from the same lips. */
const SPILLS = [
  [-64, 21],
  [-44, 12],
  [-19, 10],
];

/** The middle of the worn way, which wanders a little. */
const wander = (s: number) => Math.sin(s * 0.07) * 1.1 + Math.sin(s * 0.19 + 1) * 0.4;

interface Slope {
  /** Half length, half width, half height. */
  L: number;
  W: number;
  H: number;
  rows: number;
  lane: number;
  seed: number;
  /** Maps along, up, across to the box. */
  at: (s: number, y: number, c: number) => P;
  /** How far the ribs swell out to meet the climbing face at this section. */
  roll?: (s: number, side: number) => number;
  /** Spacing of the ribs under the hide. */
  rib?: number;
  roots?: Giant["steps"];
  /** How much the front (+c) side is cut back at s, for spillways. */
  notch?: (s: number) => number;
  ends?: [number, number];
  taper?: number;
  /** Share of the width the hide fills, leaving room for slabs. */
  core?: number;
}

/**
 * A stretch of back that can be walked on. The top stays level at the height of the box across
 * the way; outside it the hide rolls over the shoulders of the slope and hangs in folds.
 */
function slope(f: Form, o: Slope) {
  const { L, W, H } = o;
  // Section from the middle of the top, over the +c side, under, and back over the -c side.
  const half: [number, number][] = [
    [0, 1],
    [0.12, 1],
    [0.24, 1],
    [0.36, 1],
    [0.5, 1],
    [0.64, 1],
    [0.76, 1],
    [0.86, 0.985],
    [0.93, 0.93],
    [0.975, 0.82],
    [1, 0.66],
    [1.005, 0.46],
    [1, 0.24],
    [0.99, 0.02],
    [0.975, -0.2],
    [0.95, -0.42],
    [0.91, -0.62],
    [0.84, -0.8],
    [0.72, -0.93],
    [0.5, -1],
    [0.25, -1.02],
  ];
  const ring: [number, number][] = [
    ...half,
    [0, -1.03],
    ...half
      .slice(1)
      .reverse()
      .map(([c, y]): [number, number] => [-c, y]),
  ];
  const cols = ring.length;
  const rib = o.rib ?? 7;
  const [e0, e1] = o.ends ?? [0.06, 0.06];
  f.grid(
    cols,
    o.rows,
    (_u, v, i) => {
      const [c0, y0] = ring[i % cols];
      // Crowd the last rings together where a hunter can round the end.
      const roundEnd = o.roll && !o.notch;
      const along =
        roundEnd && v > 0 && v < 1 ? mix(0.005, 0.995, (v * o.rows - 1) / (o.rows - 2)) : v;
      const station = mix(-L, L, along);
      // The forward ridge rolls down to the shoulders. Its last section
      // bows around the centre of the trail, then ends at a single pole.
      const bow =
        o.taper && v < 1 ? ss(L - 7, L, station) * (2.6 * c0 ** 4 + 1.8 * ss(0.82, 0, y0)) : 0;
      const s = station - bow;
      const endK = Math.min(e0 ? ss(0, e0, v) : 1, e1 ? ss(1, 1 - e1, v) : 1);
      const ac = Math.abs(c0);
      const sgn = Math.sign(c0) || 1;
      const w = W * mix(1, o.core ?? 1, ss(1, 0.7, y0));
      let c = c0 * w;
      let y = y0 * H;
      const side = ss(0.99, 0.6, y0); // 0 on top, 1 down the side
      const n = fbm(s * 0.08 + o.seed, y0 * 1.5, sgn * 3);
      // Ribs slant back as they go down.
      const ph = (s + (1 - y0) * H * 0.45) / rib + 0.25 * noise(s * 0.05, o.seed);
      const fr = ph - Math.floor(ph);
      const ribK = Math.sin(Math.PI * fr) ** 1.5 - 0.45;
      const ribAmt = ss(0.95, 0.5, y0) * ss(-1, -0.5, y0);
      const sag = folds(y0 * 3.2 + n * 1.2 + s * 0.03, o.seed) * ss(0.3, -0.3, y0);
      const relief = (ribK * 1.5 * ribAmt + sag * 0.9 + n * 0.8) * side;
      c += sgn * relief * ss(0.5, 0.9, ac);
      if (y0 < -0.5) y -= relief * 0.6;
      // Low swells of hide beside the way, never above a knee.
      const laneD = Math.abs(c - wander(s + o.seed));
      const off = ss(o.lane, o.lane + 4, laneD);
      const vert = Math.sin((Math.PI * ((((s + ac * 6) / (rib * 0.8)) % 1) + 1)) % 1);
      const swell = off * (1 - side) * (0.28 * (vert * vert) * (0.5 + n) - 0.25 * ss(0.6, 0.9, ac));
      y += swell;
      if (o.notch && c0 > 0) {
        const k = o.notch(s);
        y -= k * 0.5 * ss(0.5, 1, ac) * (1 - side);
        c -= k * 0.8 * side;
      }
      if (o.roll) {
        // The broad rib ends turn over the lip and tuck under the belly.
        // Leave the central path, water channels and hanging folds alone.
        const strength = o.roll(s, sgn);
        const outer = ss(0.52, 0.85, ac);
        const edge = 0.59 * ribK + 0.42 * relief;
        const bend = ss(0.7, 1, Math.abs(y0));
        const radius = W + 0.04 + edge - 0.82 * bend;
        c = mix(c, sgn * radius, strength * outer);
        if (roundEnd)
          c *= 1 - (0.012 + (o.taper ?? 0) * ss(0, L, s)) * ss(L - 4, L, Math.abs(station));
        const crest = H + 0.25 + n * 0.18 + 0.32 * ribK;
        y = mix(
          y,
          Math.sign(y0) * crest,
          strength * ss(0.56, 0.84, Math.abs(y0)) * ss(0.45, 0.8, ac),
        );
      }
      if (o.taper) {
        // Carry the ridge muscles up beside the path, with a shallower
        // valley between them and a shoulder that rolls off at the rim.
        const shoulder = ss(0.35, 0.9, ac) * ss(0.56, 0.94, y0);
        const fall = ss(L - 9, L, Math.abs(station));
        y -= shoulder * (0.32 + 0.22 * fall - 0.36 * ribK) + 0.23 * fall * ss(0.4, 1, y0);
        c *= 1 - 0.055 * shoulder * ss(0.84, 1, y0);
      }
      // Bunch the hide up under the stone. The step sinks into the
      // shoulder here, including where the side would otherwise roll away.
      let root = 0;
      if (o.roots && y0 > 0) {
        const [px, , pz] = o.at(s, 0, c0 * W);
        for (const { at, box } of o.roots) {
          const d = Math.max(Math.abs(px - at.x) - box.half.x, Math.abs(pz - at.z) - box.half.z);
          root = Math.max(root, ss(5, 0, d));
        }
        const lip = root * ss(0.25, 0.78, y0);
        const fold = 0.44 * ribK + n * 0.27;
        y = mix(y, H + 0.08 + fold - 1.05 * ss(0.88, 0.52, y0), lip);
        c = mix(c, sgn * (W + 0.07 + fold), lip * ss(0.78, 0.97, ac));
      }
      // Round the ends.
      const k = e0 || e1 ? 0.15 + 0.85 * Math.sqrt(endK) : 1;
      const kk = (v === 0 && e0) || (v === 1 && e1) ? 0 : k;
      c *= kk;
      y = y0 > 0.9 && kk > 0.99 ? y : y * mix(0.3, 1, kk) - (1 - kk) * H * 0.3;
      if (kk === 0) y = 0;

      const worn = ss(o.lane + 1.5, o.lane - 1.5, laneD + n * 2.5) * (1 - side);
      const topness = 1 - side;
      const col = blend(
        blend(blend(HIDE, BACK, topness * 0.8), BELLY, ss(-0.2, -0.9, y0) * 0.6),
        GAP,
        o.core ? side * 0.6 : 0,
      );
      const notch = o.notch && c0 > 0 ? o.notch(s) : 0;
      return [
        o.at(s, y, c),
        {
          c: blend(col, HIDE, root * 0.52),
          l: 0.95 + ribK * 0.15 * ribAmt,
          ao: clamp(
            0.9 + relief * 0.22 - ss(-0.3, -1, y0) * 0.35 + swell - (o.core ? side * 0.35 : 0),
            0.3,
            1.15,
          ),
          wear:
            Math.max(worn * (0.32 + n * 0.2), 0.12 * topness + 0.23 * Math.max(0, ribK) * ribAmt) *
            (1 - notch),
          wet: Math.max(notch, ss(0.2, -0.8, y0) * 0.7 + 0.2),
          uv: [c + sgn * (1 - y0) * H * side, s],
        },
      ];
    },
    { wrap: true, inside: o.at(0, 0, 0) },
  );
}

/** The flank of a slope, for laying slabs: x along it, y up its side, rolling over onto the top. */
function flankOf(at: Slope["at"], W: number, H: number, sgn: number): Surf {
  return (x, y, lift) => {
    // y = 0 at mid height; above 0.6 H it bends inward over the top.
    const bend = 0.55 * H;
    let c = W,
      yy = y,
      nc = 1,
      ny = 0;
    if (y > bend) {
      const R = H - bend;
      const a = (y - bend) / R;
      if (a < Math.PI / 2) {
        nc = Math.cos(a);
        ny = Math.sin(a);
        c = W - R + nc * R;
        yy = bend + ny * R;
      } else {
        nc = 0;
        ny = 1;
        c = W - R - (y - bend - (R * Math.PI) / 2);
        yy = H;
      }
    } else if (y < -0.3 * H) c = W - ((-0.3 * H - y) / H) ** 2 * W * 0.4;
    return at(x, yy + ny * lift, sgn * (c + nc * lift));
  };
}

function relative(g: Giant, part: Box) {
  const m = new Matrix4().makeRotationFromQuaternion(
    g.torso.quat.clone().invert().multiply(part.quat),
  );
  return m.setPosition(g.torso.toLocal(part.pos, new Vector3()));
}

/** Everything that moves as one with the chest, in the chest's own frame. */
export function trunk(g: Giant) {
  const all = new Form();
  const put = (part: Box, build: (f: Form, h: Vector3, rand: () => number) => void) => {
    const f = new Form();
    build(f, part.half, random(31 + g.parts.indexOf(part) * 7));
    // The underside also faces hunters swinging beneath the mantle.
    if (part !== g.torso) f.fit(part.half);
    f.cavity(0.6);
    const from = all.count;
    all.add(f, relative(g, part));
    all.own(part.name, from);
  };

  const along: Slope["at"] = (s, y, c) => [c, y, s];
  /** Slabs down both sides of a stretch of back, swept toward the tail. */
  const dress = (
    f: Form,
    h: Vector3,
    rand: () => number,
    core: number,
    w: number,
    len: number,
    lift: number,
    over = 0,
  ) => {
    for (const e of [-1, 1])
      shingles(f, flankOf(along, h.x * core, h.y, e), rand, {
        x0: -h.z + 6,
        x1: h.z - 2,
        y0: -h.y * 0.5,
        y1: h.y + over + 2,
        w,
        len,
        lift,
        thick: lift * 0.8,
        point: 0.75,
        dir: -0.9,
        keep: (x) => Math.abs(x) > h.z * 0.55,
      });
  };

  put(g.back, (f, h, rand) => {
    slope(f, {
      L: h.z,
      W: h.x,
      H: h.y,
      rows: 40,
      lane: 5,
      seed: 1,
      rib: 6.5,
      at: along,
      ends: [0.05, 0.03],
      core: 0.92,
    });
    dress(f, h, rand, 0.92, 3.6, 10, 1.1);
  });

  put(g.ridge, (f, h, rand) => {
    slope(f, {
      L: h.z,
      W: h.x,
      H: h.y,
      rows: 28,
      lane: 5,
      seed: 5,
      roots: g.steps.filter((step) => step.on === g.ridge),
      rib: 6,
      at: along,
      ends: [0.03, 0.03],
      taper: 0.12,
      roll: (s) => 1 - 0.46 * ss(14, 21, s),
      core: 0.92,
    });
    dress(f, h, rand, 0.945, 4, 10, 1.3);
  });

  for (const [i, part] of g.haunches.entries())
    put(part, (f, h, rand) => {
      slope(f, {
        L: h.z,
        W: h.x,
        H: h.y,
        rows: 26,
        lane: 3.5,
        seed: 9 + i,
        rib: 7,
        at: along,
        roll: (s, sign) => (sign === (i ? 1 : -1) ? ss(-12, 0, s) : 0),
        ends: [0.08, 0.03],
        core: 0.92,
      });
      dress(f, h, rand, 0.92, 3.8, 11, 1.1, -1);
    });

  for (const [i, part] of g.flanks.entries()) {
    const side = i ? 1 : -1;
    const notch = (s: number) => {
      let k = 0;
      for (const [x, w] of SPILLS) k = Math.max(k, ss(w * 0.62, w * 0.35, Math.abs(s - x)));
      return k;
    };
    put(part, (f, h, rand) => {
      const at: Slope["at"] = (s, y, c) => [side * s, y, c];
      slope(f, {
        L: h.x,
        W: h.z,
        H: h.y,
        rows: 72,
        lane: 4.5,
        seed: 13 + i,
        roots: g.steps.filter((step) => step.on === part),
        rib: 9,
        at,
        notch,
        ends: [0.03, 0.05],
        roll: (s, sign) => ss(-11, -25, s) * ss(sign > 0 ? -95 : -75, sign > 0 ? -82 : -52, s),
        core: 0.9,
      });
      // Channels of dark water run over the top to each lip.
      for (const [x, w] of SPILLS)
        f.grid(
          10,
          8,
          (u, v) => {
            const e = Math.abs(2 * u - 1);
            const c = mix(h.z * 0.15, h.z - 0.8, v);
            const s = x - (1 - v) * 8 + (u - 0.5) * w * mix(0.35, 0.95, v);
            return [
              [side * s, h.y + 0.12 - 0.5 * v * v - 0.5 * e ** 4 - 0.4 * (1 - v) ** 6, c],
              { c: "#1d2c33", wet: 1, ao: 0.8, soft: true },
            ];
          },
          { inside: [side * x, 0, 0] },
        );
      // Great overlapping slabs down both faces, swept outward with the fall of the mantle.
      for (const e of [-1, 1])
        shingles(f, flankOf(at, h.z * 0.935, h.y, e), rand, {
          x0: -96,
          x1: 40,
          y0: -h.y * 0.5,
          y1: h.y + 8,
          w: 6.5,
          len: 16,
          lift: 2.4,
          thick: 2,
          point: 0.75,
          dir: 0.55,
          keep: (x) => (e > 0 ? 1 - ss(0.1, 0.5, Math.max(notch(x), notch(x + 6))) : 1),
        });
      // Kelp trails from the leading face between the falls.
      for (let k = 0; k < 22; k++) {
        const s = -85 + rand() * 110;
        if (notch(s) > 0.2) continue;
        kelp(
          f,
          hang(
            [side * s, h.y * 0.3 - rand() * 6, h.z - 0.5],
            [side * 6, 0, 2.5],
            10 + rand() * 12,
            rand,
            [side * 0.55, -0.83, 0],
          ),
          1.2 + rand(),
          [0, 0, 1],
          rand,
          8,
        );
      }
      for (let k = 0; k < 8; k++) {
        const s = -60 + rand() * 90;
        barnacles(
          f,
          [side * s, -h.y * 0.6 + rand() * 4, h.z * 0.88],
          [0, 0, 1],
          1 + rand() * 0.6,
          5,
          rand,
        );
      }
    });
  }

  // Ribs and spurs that carry the mantle.
  for (const part of g.arches)
    put(part, (f, h) => {
      f.tube(
        [
          [-h.x, 0, 0, 0.5, 0.5],
          [-h.x * 0.9, 0, 0, h.z, h.y * 1.1],
          [0, h.y * 0.6, 0, h.z * 0.9, h.y],
          [h.x * 0.9, 0, 0, h.z, h.y * 1.1],
          [h.x, 0, 0, 0.5, 0.5],
        ],
        12,
        30,
        (t) => ({ c: HIDE, ao: 0.7 + 0.3 * Math.sin(t * 60) }),
        { shape: (t) => 1 + 0.1 * Math.sin(t * 60) },
      );
    });

  // Shoulders: great masses of muscle from the neck out over each arm, under heavy slabs.
  for (const [i, part] of g.shoulders.entries()) {
    const side = i ? 1 : -1;
    put(part, (f, h, rand) => {
      const shape = (t: number, a: number, lift: number): P => {
        const r = Math.max(0, 1 - Math.abs(Math.min(1, Math.max(-1, t))) ** 3) ** 0.45;
        const ca = Math.cos(a),
          sa = Math.sin(a);
        // Cut back on the outside, where the shoulder plate sits on the arm.
        const reach = t > 0 ? 0.8 : 1.04;
        return [
          side * (t * h.x * reach + lift * Math.max(0, t) * 0.6),
          (h.y * r * 0.92 + lift) * ca,
          (h.z * r * 0.92 + lift) * sa - t * 2,
        ];
      };
      f.grid(
        28,
        20,
        (u, v) => {
          const t = v * 2 - 1;
          const a = u * tau;
          const ca = Math.cos(a);
          const strand = Math.sin(a * 7 + t * 2.5) * 0.5 + Math.sin(a * 3 - t) * 0.5;
          const under = ss(0, -0.6, ca);
          return [
            shape(t, a, strand * 0.4 * under),
            {
              c: blend(blend(HIDE, GAP, 0.6), HIDE, under),
              ao: mix(0.45, 0.7 + strand * 0.2, under),
              wet: 0.5,
            },
          ];
        },
        { wrap: true, inside: [0, 0, 0] },
      );
      // x runs around the mass, y along it; slabs grow outward over the arm.
      const surf: Surf = (x, y, lift) => {
        const t = -y / h.x;
        const p = shape(clamp(t, -0.95, 0.8), x / 10, lift);
        return [
          p[0] + side * Math.max(0, t - 0.8) * h.x * 0.6,
          p[1] - Math.max(0, t - 0.8) * 3,
          p[2],
        ];
      };
      for (let j = 0; j < 3; j++)
        for (let k = -2; k <= 2; k++) {
          const x = k * 6.5 + (j % 2) * 3;
          if (Math.abs(x) > 15) continue;
          shingle(f, surf, {
            x,
            y: 10 - j * 6 + rand(),
            w: 4.6,
            len: 10,
            lift: 2.2 + j * 0.3,
            thick: 1.8,
            keel: 1.3,
            point: 0.8,
            dir: x * 0.03,
            seed: rand() * 99,
            sink: 1.5,
          });
        }
      // Kelp hangs from under the shoulder.
      for (let k = 0; k < 8; k++) {
        const t = -0.5 + rand() * 1.0;
        const front = k % 2 ? 1 : -1;
        const root = shape(t, front * (2.0 + rand() * 0.5), 0.5);
        kelp(
          f,
          hang(root, [side * 1.5, 0, front * 1.5], 6 + rand() * 7, rand),
          0.8 + rand() * 0.6,
          [0, 0, front],
          rand,
          8,
        );
      }
    });
  }

  put(g.torso, (f, _h, rand) => chest(f, rand));
  return all;
}

/** Chest, belly and neck. The hollow in front holds the wound. */
function chest(f: Form, rand: () => number) {
  // y, half width, front, back
  const sec = curve([
    [-19, 2, 2, -4],
    [-17, 8, 9, -10],
    [-13, 11.5, 14.5, -15],
    [-6, 12.6, 16.6, -17],
    [2, 12.8, 16.8, -17],
    [9, 12, 16, -16],
    [14, 10, 13, -14],
    [18, 5, 6, -8],
    [19, 0, 0, 0],
  ]);
  const row: number[] = [];
  f.grid(
    44,
    36,
    (u, v) => {
      const y = mix(-19.5, 19, v);
      const [, w, fr, bk] = y < -19 ? [0, 0, -1, -1] : sec(y, row);
      const a = (u - 0.5) * tau;
      const sa = Math.sin(a),
        ca = Math.cos(a);
      const e = 0.72;
      const X = Math.sign(sa) * Math.abs(sa) ** e,
        Z = Math.sign(ca) * Math.abs(ca) ** e;
      const mid = (fr + bk) / 2;
      let x = X * w;
      let z = mid + Z * (fr - bk) * 0.5;
      // Ribs down the sides, a breast muscle either side of the wound.
      const ribPh = (y + Math.abs(z) * 0.35) / 4.2;
      const rib =
        (Math.sin(Math.PI * (ribPh - Math.floor(ribPh))) ** 1.4 - 0.45) *
        ss(0.3, 0.8, Math.abs(sa));
      const pec = bell(Math.abs(x) - 8, 4) * bell(y - 7, 4) * ss(0, 0.6, ca);
      const belly = folds(y * 0.4 + Math.abs(x) * 0.08, 5) * ss(-8, -14, y);
      const d = rib * 0.7 + pec * 1.6 + belly * 0.8;
      x += sa * d;
      z += ca * d;
      // The hollow of the wound.
      const hole = clamp(1 - (x / 11.5) ** 4 - ((y + 5) / 9.2) ** 4);
      const inset = ca > 0 ? 11 * ss(0, 0.5, hole) : 0;
      z -= inset;
      // A collar of hide around the wound, over the rim of the plate.
      const rim =
        bell(Math.sqrt((x / 12.5) ** 2 + ((y + 5) / 10.5) ** 2) - 1.02, 0.12) * ss(0.2, 0.7, ca);
      z += rim * 1.8;
      return [
        [x, y, z],
        {
          c: blend(HIDE, BELLY, ss(0.3, 1, ca) * 0.35),
          ao: clamp(
            0.85 + rib * 0.25 + belly * 0.3 + pec * 0.15 - inset * 0.08 - ss(-10, -18, y) * 0.3,
            0.15,
            1.1,
          ),
          wet: 0.4,
          wear: 0.1 + pec * 0.2,
        },
      ];
    },
    { wrap: true, inside: (p) => [0, p[1], 0] },
  );
  // Slabs down both sides of the chest.
  for (const e of [-1, 1]) {
    const surf: Surf = (x, y, lift) => {
      const [, w, fr, bk] = sec(clamp(y, -17, 16), row);
      const a = e * (1.75 + (x / 14) * e);
      const sa = Math.sin(a),
        ca = Math.cos(a);
      const X = Math.sign(sa) * Math.abs(sa) ** 0.72,
        Z = Math.sign(ca) * Math.abs(ca) ** 0.72;
      return [X * w + sa * lift, y, (fr + bk) / 2 + (Z * (fr - bk)) / 2 + ca * lift];
    };
    shingles(f, surf, rand, {
      x0: -8,
      x1: 10,
      y0: -6,
      y1: 14,
      w: 4,
      len: 10,
      lift: 1.6,
      thick: 1.3,
      point: 0.8,
    });
  }
  // The neck reaches forward to the hinge of the head and ends in a ball around it.
  const neck = curve([
    [4, 8, 10],
    [10, 10.5, 9.4],
    [15, 11.8, 8.4],
    [19, 12.8, 7.4],
    [23, 13.6, 6.6],
    [26, 14, 6.2],
    [28, 14, 6],
    [30.5, 14, 5.4],
    [32.5, 14, 4],
    [33.6, 14, 2],
    [34, 14, 0],
  ]);
  f.grid(
    36,
    36,
    (u, v) => {
      const z = mix(4, 34, v);
      const [, cy, r] = neck(z, row);
      const a = u * tau;
      const ca = Math.cos(a),
        sa = Math.sin(a);
      const live = ss(29, 24, z);
      // Cords along the sides, loose rings of hide under the throat.
      const cord = bell(Math.abs(sa) - 0.75, 0.18) * (ca < 0.3 ? 1 : 0.3);
      const ring = folds(z * 0.42 + ca * 0.8, 8) * ss(0.6, -0.4, ca);
      const spine = crease(wrapTop(a), 0.3) * (0.6 + 0.4 * Math.sin(z * 1.3));
      const rr = Math.max(0, r) * (1 + live * (cord * 0.1 + ring * 0.07 + spine * 0.08));
      return [
        [sa * rr * 1.02, cy + ca * rr, z],
        {
          c: blend(blend(HIDE, BACK, ss(0.2, 1, ca)), BELLY, ss(0, -1, ca) * 0.5),
          ao: clamp(0.85 + ring * 0.5 * live + cord * 0.15 - ss(0, -1, ca) * 0.25, 0.3, 1.1),
          wear: 0.25 * ss(0.5, 1, ca),
          wet: 0.35,
        },
      ];
    },
    { wrap: true, inside: (p) => [0, 13, p[2]] },
  );
  // Slabs along the top of the neck.
  const neckTop: Surf = (x, y, lift) => {
    const z = clamp(y, 6, 30);
    const [, cy, r] = neck(z, row);
    const a = x / 8;
    return [Math.sin(a) * (r + lift), cy + Math.cos(a) * (r + lift), y];
  };
  for (let j = 0; j < 4; j++)
    for (const k of j % 2 ? [-1, 1] : [-1, 0, 1])
      shingle(f, neckTop, {
        x: k * (j % 2 ? 3.5 : 6.5),
        y: 27 - j * 4.5,
        w: 3.8,
        len: 8,
        lift: 1.5,
        thick: 1.2,
        point: 0.8,
        seed: rand() * 99,
      });
}
const wrapTop = (a: number) => a - tau * Math.round(a / tau);
