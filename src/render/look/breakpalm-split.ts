import { random } from "../../sim/boxes";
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
} from "./breakpalm-form";
import { BONE, DEEP, GAP, GUM, HIDE, OLD_BONE, SCAR, SLATE, TAUT } from "./breakpalm-hide";
import { blade, scar } from "./breakpalm-kit";
import { barnacles, folds } from "./breakpalm-limbs";
import {
  type Built,
  frameFor,
  type Hold,
  LOWER,
  mane,
  maw,
  nape,
  rakes,
  SKULL,
  UPPER,
} from "./breakpalm-maw";

const MY = -5; // height of the mouth line
// The hood. y, half width, front, rear.
const HOOD = curve([
  [MY, 5.0, 12.5, -5],
  [MY + 2, 6.0, 13.2, -6.5],
  [1, 7.4, 12.4, -8.5],
  [5, 8.8, 10.6, -10],
  [9, 8.4, 7.8, -10.4],
  [12.5, 6.4, 4.4, -10],
  [15, 3.6, 1.0, -8.6],
  [16.5, 0.2, -3.5, -5.5],
]);
const S0 = MY + 1.5,
  S1 = 11;
const gape = (y: number) => {
  const t = (y - S0) / (S1 - S0);
  return t <= 0 || t >= 1 ? 0 : 1.4 * Math.sin(Math.PI * t ** 0.9) ** 1.1;
};

/** A: the split. A tall hood of bone with one upright ear, over jaws hung with baleen and teeth. */
export function split({ shut, slack }: Hold): Built {
  const f = new Form();
  const rand = random(991);
  const row: number[] = [];
  const gumC = blend(GUM, "#3a2a2c", 0.4);
  const open = (y: number) => gape(y) * (1 - shut) * mix(1, 0.8, slack);

  const M = maw(f, {
    rows: [
      [-7, 5.0, MY + 2.5, 3, 3],
      [-4, 6.8, MY + 1.8, 4, 6],
      [1, 7.0, MY + 0.6, 4, 6.6],
      [6, 6.2, MY - 0.6, 3.5, 6.2],
      [9.5, 5.0, MY - 1.6, 3, 5.6],
      [11.8, 3.6, MY - 2.6, 2.5, 4.6],
      [13, 2.0, MY - 3.4, 1.5, 3.0],
      [13.5, 0, MY - 3.8, 0, 0],
    ],
    box: 0.75,
    wedge: 0.3,
    from: 4,
    teeth: 7,
    size: (t, up) => (up ? 2.6 : 2.3) * (0.6 + t * 0.7),
    fangs: [
      [0.72, 6.4, true],
      [0.42, 4.4, true],
      [0.82, 5.2, false],
      [0.55, 4.0, false],
    ],
    glow: 0.8,
    cheek: 0.3,
    rand,
    upper: (z, a) => [
      0,
      {
        c: blend(blend(SLATE, GAP, 0.5), gumC, ss(1.3, 1.56, Math.abs(a))),
        shell: -0.6,
        ao: 0.6,
        ring: z,
      },
    ],
    lower: (z, a, p) => {
      const aa = Math.abs(a);
      const n = fbm(p[0] * 0.4, p[1] * 0.4, z * 0.4);
      const chin = crease(aa, 0.3) * 1.6 * ss(-2, 6, z);
      const edge = bell(aa - 1.2, 0.14) * 0.8;
      const soft = ss(0.8, 0.5, aa) * ss(6, 0, z);
      const pleat = folds(aa * 7, 2) * 0.5 * soft;
      const gumK = ss(1.42, 1.56, aa);
      const c = blend(
        blend(blend(SLATE, GAP, 0.4 + n * 0.4), blend(HIDE, "#7d776c", 0.4), soft),
        gumC,
        gumK * 0.8,
      );
      return [
        chin + edge + n * 0.3 + pleat,
        {
          c,
          shell: -(1 - soft) * (1 - gumK),
          ao: clamp(0.75 + pleat * 0.6 + edge * 0.3 + chin * 0.2, 0.3, 1.15),
          wet: 0.6,
          ring: z,
        },
      ];
    },
  });

  f.bone = UPPER;
  // s runs from the slit (0) around the cheek to the back (1).
  const face = (side: number, s: number, y: number, lift = 0): P => {
    const [, w0, fr, bk] = HOOD(clamp(y, MY, 16.5), row);
    const w = Math.max(0, w0);
    const g = open(y);
    const a = s * Math.PI;
    const sa = Math.sin(a),
      ca = Math.cos(a);
    // A prow in front.
    const X = sa ** 1.15,
      Z = (1 - ca) / 2;
    const hold = Math.max(0, 1 - s * 2.2) ** 1.3;
    const key = noise(y * 0.45, 9.5) * 0.4 * ss(0, 0.5, gape(y));
    const sag = slack * hold * (side > 0 ? 1 : 0.5);
    const x = X * w + (g + sag * 0.8) * hold + sa * lift;
    const z = fr - Z * (fr - bk) - g * hold * 0.3 + ca * lift;
    // The lower edge follows the mouth line.
    const yy = y + (M.at(z).y - MY) * ss(MY + 8, MY, y) - sag * 0.8;
    return [side * x + key * hold, yy, z];
  };
  // The brow climbs from beside the slit up and out over the cheek.
  const browY = (s: number) => 0.5 + 20 * s;
  const sculpt = (side: number, s: number, y: number) => {
    const dB = y - browY(s);
    const on = ss(0.08, 0.15, s) * ss(0.4, 0.3, s);
    const blind =
      on * ss(-0.3, -1.5, dB) * ss(-7.5 + s * 8, -5.5 + s * 8, dB) * ss(MY + 0.8, MY + 2.2, y);
    const marks =
      side > 0 ? rakes(s * 25, y, 5.5, 0, 1.1, 3.2, 1.2) : rakes(s * 25, y, 5, 0.5, 0.4, 3, 6);
    const keel = crease(s - 0.07, 0.05) * 0.8 * ss(S0 - 1, S0 + 2, y);
    const n = fbm(s * 8 + side * 4, y * 0.5, 1.3) * 0.3 * (1 - blind);
    const lip = bell(y - MY - 0.8, 0.7) * 0.6;
    const ribs = Math.sin(s * 40 + y * 0.5) * 0.5 * (1 - blind) * ss(0.3, 0.45, s);
    const d = keel - blind * 1.1 + n + lip + ribs - marks * blind * 0.3;
    return { d, blind, marks: marks * blind, keel, dB, n };
  };
  for (const side of [-1, 1]) {
    f.grid(
      44,
      60,
      (u, v) => {
        const y = mix(MY, 16.5, v);
        const s = u ** 1.3;
        const r = sculpt(side, s, y);
        const p = face(side, s, y, r.d * ss(16.5, 14.5, y));
        const skinK = ss(0.3, 0.7, r.blind);
        const gumK = ss(MY + 1, MY, y);
        let c = blend(blend(SLATE, GAP, 0.45 + r.n), blend(TAUT, HIDE, 0.3), skinK);
        c = blend(c, SCAR, r.marks);
        c = blend(c, gumC, gumK * 0.8);
        return [
          p,
          {
            c,
            shell: -(1 - skinK) * (1 - gumK),
            raw: -skinK,
            ao: clamp(0.7 + r.d * 0.3 + skinK * (0.1 + 0.45 * ss(-0.5, -4, r.dB)), 0.3, 1.15),
            wear: 0.4 * ss(9, 15, y),
            glow: 0.15 * ss(0.05, 0, s) * ss(0, 1, gape(y)),
            wet: 0.45,
            ring: y * 0.8 + s * 10,
            uv: [s * 20 + side * 20, y],
          },
        ];
      },
      { inside: (p) => [0, p[1], 0] },
    );
    // Wall of the ear.
    f.grid(
      6,
      40,
      (u, v) => {
        const y = mix(S0 - 0.3, S1 + 0.3, v);
        const p = face(side, 0, y, 0.2);
        const g = open(y);
        const rib = Math.max(0, Math.sin(y * 2.6 - u * 3));
        const x = p[0] - side * (g * 0.3 * u - rib * 0.35 * u * Math.min(1, g));
        return [
          [x, p[1], p[2] - u * 3],
          {
            c: blend("#2a1a18", DEEP, u),
            glow: (0.05 + u * u * 0.6) * (0.4 + rib * 0.8) * ss(0, 0.5, gape(y)),
            ao: 0.35,
            wet: 1,
          },
        ];
      },
      { inside: (p) => [side * 20, p[1], p[2]] },
    );
    // Interlocking teeth of bone across the slit.
    for (let i = 0; i < 8; i++) {
      const y = mix(S0 + 2, S1 - 2.5, (i + (side > 0 ? 0.5 : 0)) / 8);
      const p = face(side, 0.01, y, 0);
      const L = (0.5 + rand() * 0.6) * gape(y);
      f.tube(
        [
          [p[0] + side * 0.5, p[1], p[2] - 0.6, 0.36, 0.42],
          [p[0] - side * L * 0.4, p[1] - 0.1, p[2] - 0.7 - shut * 0.6, 0.24, 0.3],
          [p[0] - side * L, p[1] - 0.4, p[2] - 1.0 - shut, 0.02, 0.02],
        ],
        5,
        4,
        (t) => ({ c: blend(OLD_BONE, BONE, t), bone: 1, ao: 0.8, glow: 0.25 * t }),
      );
    }
    const F = (s: number, y: number, lift: number, w: number, h: number) => [
      ...face(side, s, y, lift),
      w,
      h,
    ];
    const boneC = blend(OLD_BONE, "#55565a", 0.25);
    // Keel of bone flanking the slit.
    blade(
      f,
      [
        F(0.05, S0 - 1.5, -0.3, 0.6, 0.5),
        F(0.075, 1, 0.4, 1.3, 0.9),
        F(0.08, 6, 0.5, 1.4, 1.0),
        F(0.07, 11, 0.5, 1.1, 0.9),
        F(0.05, 15, 0.8, 0.1, 0.1),
      ],
      [side * 0.4, 0, 1],
      { bone: 1, c: boneC, seed: side + 2, steps: 14 },
    );
    // The brow.
    const e = face(side, 0.45, browY(0.45) + 1, 3);
    const L = side < 0 ? 3 : 5;
    blade(
      f,
      [
        F(0.08, browY(0.08) - 0.8, 0.2, 1.0, 0.8),
        F(0.15, browY(0.15), 1.2, 2.2, 1.4),
        F(0.25, browY(0.25) + 0.3, 1.8, 2.8, 1.7),
        F(0.36, browY(0.36) + 0.6, 2.0, 2.6, 1.6),
        F(0.46, browY(0.46) + 1, 2.4, 2.0, 1.3),
        [e[0] + side * 1.2, e[1] + L * 0.6, e[2] - L, 0.1, 0.1],
      ],
      [side * 0.5, 0.8, 0.4],
      { bone: 1, c: boneC, seed: side * 3 + 4, steps: 16, keel: 0.7, jag: 0.2 },
    );
    // Ranks of slate above the brow, sweeping up and back.
    for (let i = 0; i < 3; i++) {
      const y = browY(0.12) + 3 + i * 3.4;
      const s1 = 0.42 - i * 0.04;
      const q = face(side, s1, Math.min(15, y + 5), 2);
      blade(
        f,
        [
          F(0.11, y, -0.5, 1.2, 0.7),
          F(0.2, y + 1.8, 0.8, 2.8, 1.1),
          F(0.32, Math.min(15.5, y + 3.8), 1.6, 2.6, 1.1),
          [q[0] + side * 0.8, q[1] + 2 + rand() * 2, q[2] - 4 - rand() * 4, 0.1, 0.1],
        ],
        [side * 0.8, 0.6, 0.2],
        { seed: i * 4.1 + side, steps: 10, keel: 0.8, jag: 0.25 },
      );
    }
    // Scars.
    const on = (s: number, y: number) => face(side, s, y, -0.95);
    if (side > 0)
      for (const k of [-1, 0, 1])
        scar(
          f,
          [
            on(0.17 + k * 0.04, 2.4 + k * 0.8),
            on(0.2 + k * 0.04, 1.2 + k * 0.8),
            on(0.22 + k * 0.04, 0.2 + k * 0.7),
            on(0.25 + k * 0.04, -1 + k * 0.6),
          ],
          0.2,
          [side, 0, 0.6],
        );
    else scar(f, [on(0.15, -0.5), on(0.2, 0.6), on(0.25, 1.4), on(0.3, 3)], 0.24, [side, 0, 0.6]);
    // Great uneven slabs over the back of the cheek.
    for (const [i, [s0, y, w, l, rise]] of [
      [0.32, MY + 2, 3.0, 4, 0.5],
      [0.4, MY + 6.5, 3.8, 6, 2.5],
    ].entries()) {
      const q = face(side, 0.62, y + rise * 0.5, 2.5);
      const k = l * (0.8 + rand() * 0.4);
      blade(
        f,
        [
          F(s0, y, -0.8, w * 0.5, 0.8),
          F(s0 + 0.1, y + rise * 0.2, 0.8, w, 1.2),
          F(0.6, y + rise * 0.5, 1.8, w * 0.8, 1.1),
          [q[0] + side * 0.8, q[1] + rise, q[2] - k, 0.1, 0.1],
        ],
        [side, 0.35, 0],
        { seed: 50 + i * 3 + side, steps: 10, keel: 0.8, jag: 0.25 },
      );
    }
  }
  f.grid(
    4,
    36,
    (u, v) => {
      const y = mix(S0, S1, v);
      const a = face(-1, 0, y),
        b = face(1, 0, y);
      const core = 1 - Math.abs(u * 2 - 1);
      const half = Math.max(0, (b[0] - a[0]) / 2) + 0.5 * Math.min(1, open(y) * 2);
      return [
        [
          (a[0] + b[0]) / 2 + (u * 2 - 1) * half,
          (a[1] + b[1]) / 2,
          (a[2] + b[2]) / 2 - 2.6 + core * 0.5,
        ],
        { c: DEEP, glow: (0.6 + core * 1.0) * ss(0, 0.7, gape(y)) },
      ];
    },
    { inside: [0, 0, -20] },
  );
  // Crest.
  blade(
    f,
    [
      [0, 11.5, 5.5, 1.2, 0.8],
      [0, 14.5, 2, 2.2, 1.4],
      [0, 16.5, -2, 2.0, 1.4],
      [0, 17.2, -8, 0.1, 0.1],
    ],
    [0, 1, 0.3],
    { bone: 1, c: blend(OLD_BONE, "#55565a", 0.35), seed: 9, keel: 1.2, steps: 10 },
  );

  // The comb of baleen hangs from the rear half of the upper jaw, outside the lower one.
  for (const side of [-1, 1]) {
    const n = 30;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const z = mix(-5, 7.5, t);
      const s = M.at(z);
      const layer = i % 2;
      const x = side * (s.w * (0.97 - layer * 0.12));
      const tone = rand(),
        vary = rand();
      const len =
        mix(9, 3.5, t ** 1.2) * (0.8 + vary * 0.4) * (rand() < 0.1 ? 0.55 : 1) * (layer ? 0.85 : 1);
      const w = 0.16 + rand() * 0.12;
      const col = tone > 0.75 ? "#8a7c66" : tone > 0.4 ? "#5e5246" : "#3e352e";
      const y = s.y + 1.2;
      const bow = 0.8 + rand() * 0.5;
      f.tube(
        [
          [x - side * 0.6, y, z, w, 0.8],
          [x + side * bow, y - len * 0.35, z - 0.3, w, 0.85],
          [x + side * bow * 0.9, y - len * 0.75, z - 1, w * 0.8, 0.6],
          [x + side * (bow * 0.3 + slack), y - len - 0.5, z - 1.8, 0.03, 0.08],
        ],
        4,
        5,
        (k) => ({
          c: blend(col, BONE, k * k * 0.4),
          bone: 1,
          ao: mix(0.4, 1.05, ss(0.05, 0.6, k)) * (layer ? 0.7 : 1),
          wet: 0.7,
        }),
        { up: [side, 0, 0.5] },
      );
    }
  }

  f.bone = LOWER;
  const D = (z: number, a: number, lift: number, w: number, h: number) => [
    ...M.lowerAt(z, a, lift),
    w,
    h,
  ];
  for (const s of [-1, 1])
    for (let i = 0; i < 2; i++) {
      const z = 11.5 - i * 7.5;
      blade(
        f,
        [
          D(z, s * 1.15, -0.6, 1.3, 0.7),
          D(z - 3.5, s * 1.1, 0.5, 2.8 + i * 0.4, 1.0),
          D(z - 7.5, s * 1.02, 1.0, 2.0, 0.9),
          D(z - 9.5, s * 0.98, 2.2, 0.1, 0.1),
        ],
        [s, -0.4, 0],
        { seed: 60 + i + s * 10, steps: 12 },
      );
    }
  const chin = M.lowerAt(10.5, 0, 0.5);
  blade(
    f,
    [
      D(12.8, 0, -0.3, 1.5, 0.8),
      D(11, 0, 0.8, 2.8, 1.2),
      [0, chin[1] - 2.5, chin[2] - 1.5, 1.8, 1],
      [0, chin[1] - 3.8, chin[2] - 4, 0.1, 0.1],
    ],
    [0, -0.5, 1],
    { bone: 1, seed: 80, c: blend(OLD_BONE, "#55565a", 0.35) },
  );
  f.bone = UPPER;
  barnacles(f, face(1, 0.3, 11, 1), [0.7, 0.6, 0.3], 0.6, 8, rand);
  f.bone = SKULL;

  nape(f, [0, 6, -8], 7.5, rand);
  mane(f, rand, { y: 9, z: -5, w: 8, len: 18, n: 40, slack });
  return {
    form: f,
    pivot: [0, MY + 2, -5],
    frame: frameFor(0, 1, [0, 0, 0]),
    gape: { tense: 0.24, roar: 0.85, lift: 0.3 },
  };
}
