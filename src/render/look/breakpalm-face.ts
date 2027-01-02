import { random } from "../../sim/boxes";
import { bell, blend, clamp, crease, Form, fbm, mix, ss } from "./breakpalm-form";
import { DEEP, GAP, GUM, HIDE, OLD_BONE, SCAR, SLATE, TAUT, TOOTH } from "./breakpalm-hide";
import { blade } from "./breakpalm-kit";
import { barnacles, folds } from "./breakpalm-limbs";
import {
  type Built,
  frameFor,
  type Hold,
  LOWER,
  mane,
  maw,
  moved,
  nape,
  ROOT,
  rakes,
  through,
  UPPER,
} from "./breakpalm-maw";

/** A heavy, low, armoured head with enormous jaws and deep pits for ears. */
export function buildHead({ shut, slack }: Hold): Built {
  const f = new Form();
  const rand = random(515);
  const EARZ = -4.6,
    EARA = 1.15;
  const gumC = blend(GUM, "#3a2a2c", 0.4);

  const blindAt = (z: number, aa: number) => {
    const ez = (z - 4.4) / 4.6,
      ea = (aa - 1.12) / 0.36;
    return Math.exp(-((ez * ez + ea * ea) ** 1.6));
  };
  const pitAt = (z: number, aa: number) =>
    Math.hypot((z - EARZ + (aa - EARA) * 4) / 3.2, (aa - EARA) / 0.4);

  const M = maw(f, {
    rows: [
      [-11, 6.5, 0.5, 7, 3],
      [-8, 10.1, 0.5, 10.6, 6.9],
      [-3, 10.8, 0.1, 11.6, 9.0],
      [1, 10.2, 1.15, 10.4, 9.2],
      [4.5, 9.2, 0.45, 10.1, 7.9],
      [7, 8.1, -0.25, 9.5, 6.9],
      [9, 7.45, -0.9, 7.9, 6.16],
      [11, 6.78, -1.37, 7.1, 6],
      [13, 6.01, -1.98, 7.22, 6.15],
      [15.8, 5.94, -2.17, 7.8, 6.4],
      [17, 5.56, -2.27, 7.05, 5.85],
      [17.85, 5.09, -2.42, 5.9, 5.1],
      [18.3, 5.0, -2.51, 3.48, 3.8],
      [18.6, 4.1, -2.65, 0, 0],
    ],
    box: 0.69,
    wedge: 0.25,
    detail: 1.25,
    from: 0.5,
    teeth: 10,
    size: (t, up) => (up ? 2.8 : 2.4) * (0.6 + t * 0.6),
    fangs: [
      [0.57, 2.8, true],
      [0.35, 3.4, true],
      [0.8, 2.45, false],
      [0.48, 2.85, false],
    ],
    glow: 0.6,
    cheek: 0.42,
    throat: 0.4,
    rand,
    upper: (z, a, p) => {
      const aa = Math.abs(a),
        side = a < 0 ? -1 : 1;
      const blind = blindAt(z, aa);
      const pr = pitAt(z, aa);
      const pit = ss(1.15, 0.45, pr);
      const rim = bell(pr - 1.3, 0.28) * 1.1;
      const marks =
        side > 0
          ? rakes(z, aa * 9, 3.5, 9.8, 0.9, 3.6, 1.3)
          : rakes(z, aa * 9, 2.5, 10, -0.5, 2.6, 5);
      const n = fbm(p[0] * 0.4, p[1] * 0.4, z * 0.4);
      // The lip hangs over the tusk, with a second roll drawn back into the cheek.
      const root = bell(z - 13.8, 2.35);
      const lip =
        bell(aa - 1.35, 0.29) * (0.42 + 0.74 * ss(9, 14, z)) -
        0.38 * ss(1.46, 1.57, aa) +
        root * (1.38 * bell(aa - 1.12, 0.42) - 0.31 * bell(aa - 0.83, 0.1)) +
        0.53 * bell(z - 10.7 + aa * 1.1, 1.02) * bell(aa - 1.15, 0.42);
      const d = -blind * 1.0 - pit * 4.5 + rim + n * 0.35 * (1 - blind) + lip - marks * 0.48;
      const skinK = ss(0.25, 0.6, blind);
      const gumK = ss(1.42, 1.56, aa);
      let c = blend(blend(SLATE, GAP, 0.45 + n * 0.4), TAUT, skinK);
      c = blend(c, SCAR, marks * 0.26);
      c = blend(c, gumC, gumK * 0.8);
      c = blend(c, blend(GUM, DEEP, pit), ss(0.05, 0.5, pit));
      const hard = (1 - skinK) * (1 - pit) * (1 - gumK);
      return [
        d,
        {
          c,
          shell: -hard,
          raw: pit > 0.1 ? pit * 0.6 : -skinK,
          ao: clamp(
            0.75 + d * 0.2 + rim * 0.2 + skinK * (0.1 + 0.4 * ss(0.95, 1.3, aa)),
            0.15,
            1.15,
          ),
          wet: 0.5 + pit * 0.5,
          ring: z,
        },
      ];
    },
    lower: (z, a, p) => {
      const aa = Math.abs(a);
      const n = fbm(p[0] * 0.4, p[1] * 0.4, z * 0.4);
      const chin = crease(aa, 0.25) * 1.2 * ss(0, 8, z);
      const edge = bell(aa - 1.21, 0.3) * 0.75 - 0.52 * ss(1.38, 1.57, aa);
      const joint = 2.1 * bell(z + 4.4, 4.2) * bell(aa - 1.23, 0.54);
      const mass = 1.6 * bell(z - 9, 8) * bell(aa - 0.85, 0.52);
      const soft = ss(0.8, 0.5, aa) * ss(8, 3, z);
      const pleat = folds(aa * 7, 2) * 0.5 * soft;
      const gumK = ss(1.42, 1.56, aa);
      const c = blend(
        blend(blend(SLATE, GAP, 0.4 + n * 0.4), blend(HIDE, "#7d776c", 0.4), soft),
        gumC,
        gumK * 0.8,
      );
      return [
        chin + edge + joint + mass + n * 0.13 + pleat,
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
  // Armour of the roof: great blades that overlap from the snout back to the crown.
  const U = (z: number, a: number, lift: number, w: number, h: number) => [
    ...M.upperAt(z, a, lift),
    w,
    h,
  ];
  const back = (
    z: number,
    a: number,
    lift: number,
    dz: number,
    dy: number,
    w: number,
    h: number,
  ) => {
    const p = M.upperAt(z, a, lift);
    return [p[0], p[1] + dy, p[2] - dz, w, h];
  };
  for (const [i, [z, len, w, lift]] of [
    [9.5, 10.4, 6.7, 0.77],
    [1, 9, 6.2, 1.35],
  ].entries())
    blade(
      f,
      [
        U(z, 0, -0.8, w * 0.7, 0.8),
        U(z - len * 0.4, 0, lift * 0.5, w, 1.1),
        U(z - len * 0.8, 0, lift, w * 0.75, 1.74),
        back(z - len * 0.8, 0, lift, len * 0.4, lift * 0.5, 0.1, 0.1),
      ],
      [0, 1, 0],
      { seed: i * 5.3, keel: 0.9 },
    );
  blade(
    f,
    [
      U(-3, 0, -0.5, 4, 1),
      U(-7, 0, 1.5, 5.5, 1.3),
      back(-9, 0, 2.5, 3, 1.5, 3.5, 1),
      back(-9, 0, 2.5, 6, 3, 0.1, 0.1),
    ],
    [0, 1, 0],
    { seed: 31, keel: 1 },
  );

  for (const s of [-1, 1]) {
    const L = s < 0 ? 4 : 7;
    // The brow: a heavy shelf of bone that overhangs the blind skin, lowest and angriest in front.
    blade(
      f,
      [
        U(12.1, s * 0.38, -1.1, 1.1, 0.6),
        U(8.9, s * 0.52, 0.58, 2.15, 1.35),
        U(5, s * 0.78, 1.8, 4.4, 2.4),
        U(0.5, s * 0.82, 1.8, 3.4, 1.8),
        U(-5, s * 0.76, 2.4, 2.8, 1.6),
        back(-8, s * 0.72, 3.2, L * 0.5, 1.5, 1.6, 1.1),
        back(-8, s * 0.72, 3.2, L, 4, 0.1, 0.1),
      ],
      [s * 0.3, 1, 0.1],
      {
        bone: 1,
        c: blend(OLD_BONE, "#55565a", 0.25),
        seed: s * 3 + 4,
        steps: 18,
        keel: 0.7,
        jag: 0.2,
      },
    );
    blade(
      f,
      [
        U(4, s * 0.55, 0, 1.5, 0.8),
        U(-1, s * 0.55, 1.4, 2.6, 1.1),
        back(-6, s * 0.52, 2.6, 2, 1, 1.8, 0.9),
        back(-6, s * 0.52, 2.6, 7, 3, 0.1, 0.1),
      ],
      [s * 0.5, 1, 0],
      { seed: s + 8, steps: 10 },
    );
    // A single hooked tusk grows from beneath the heavy upper lip.
    f.tube(
      [
        [s * 4.85, 1.3, 13.2, 1.3, 1.3],
        [s * 5.5, 0.15, 13.55, 1.74, 1.53],
        [s * 6.32, -1.54, 14, 1.37, 1.25],
        [s * 7.22, -5.15, 14.63, 1.04, 0.98],
        [s * 7.08, -8.65, 14.31, 0.64, 0.59],
        [s * 6.07, -11.65, 12.95, 0.036, 0.03],
      ],
      12,
      12,
      (t, a) => ({
        c: blend(GUM, TOOTH, ss(0.1, 0.45, t)),
        bone: 1,
        ao: mix(0.3, 1.06, ss(0.06, 0.48, t)),
        wet: 0.6,
        uv: [a * 1.3, t * 13],
      }),
      { up: [0, 0, 1], shape: (t, a) => 1 + 0.026 * Math.sin(a * 7 + t * 4) },
    );
    // Ear: folds of skin around a deep pit. They flare to listen and clamp shut.
    const ear = (t: number, bb: number, d: number) =>
      M.upperAt(EARZ + t - bb * 0.4, s * (EARA + bb * 0.1), d);
    for (const leaf of [-1, 1])
      for (let layer = 0; layer < 3; layer++)
        f.grid(
          12,
          6,
          (u, v) => {
            const w = u * 2 - 1;
            const span = Math.sqrt(Math.max(0.03, 1 - w * w));
            const H = 4.2 - layer * 0.7;
            const R = (3.6 - layer * 0.7) * span;
            const close = clamp(shut * 1.15 - layer * 0.1 + 0.1);
            const reach = mix((leaf < 0 ? -0.3 : 0.1) + layer * 0.15, layer ? 1.05 : 0.98, close);
            const t = leaf * mix(R * 1.1, R * (1 - reach), v);
            const flare =
              (1 - close) * (5.5 * (leaf < 0 ? 1 : 0.35)) * (1 - layer * 0.38) * (1 - slack * 0.7);
            // The dark outer leaf rolls over the red lining. Crease the
            // closed flap across its width, with a valley down the join.
            const outer = layer === 0;
            const channel = v + 0.04 * Math.sin(w * 4 + leaf);
            const pleat = bell(channel - 0.33, 0.14) + 0.9 * bell(channel - 0.76, 0.14);
            const fold = outer ? close * span * (0.65 * pleat - 0.46 * v ** 5) : 0;
            const d =
              fold +
              (layer === 1 ? 1.65 * (1 - close) * span : 0) -
              0.3 -
              layer * 1.1 +
              v * v * flare * (0.4 + span * 0.6) +
              Math.sin(v * Math.PI) * 0.6 * close +
              v * 0.7 * close;
            const rib = Math.sin(u * 28 + layer) * 0.12;
            return [
              ear(t + rib + slack * v, w * H + slack * v * 1.5, d + rib),
              {
                c: outer
                  ? blend(HIDE, GAP, ss(0.7, 1, v))
                  : blend("#933e36", DEEP, 0.33 * (layer - 1)),
                ao: outer ? 0.65 + 0.27 * pleat - 0.48 * v ** 5 : 1 - layer * 0.24,
                wet: outer ? 0.55 : 0.8,
                raw: outer ? 0 : 0.45,
              },
            ];
          },
          { inside: ear(leaf * 8, 0, -4) },
        );
  }

  f.bone = LOWER;
  // The hinge swells below the ear and runs into the cheek behind the tusk.
  for (const s of [-1, 1]) {
    const D = (z: number, a: number, d: number, w: number, h: number) => [
      ...M.lowerAt(z, s * a, d),
      w,
      h,
    ];
    blade(
      f,
      [
        D(8, 0.8, -1.4, 1, 0.4),
        D(4, 0.78, 0.7, 1.6, 0.68),
        D(-2, 0.81, 1.3, 1.9, 1.04),
        D(-6, 0.96, 1.9, 1.4, 0.84),
        D(-9, 1.05, 2, 0.1, 0.1),
      ],
      [s, -0.45, 0],
      { seed: 55 + s, steps: 14 },
    );
    f.tube(
      [
        [s * 8.45, 1.35, -7, 1.35],
        [s * 10.3, -1.45, -5.7, 1.84],
        [s * 10.5, -3.3, -4.1, 1.81],
        [s * 9.3, -4.4, -0.14, 1.27],
        [s * 8, -4.7, 2.4, 0.22],
      ],
      12,
      12,
      (t, a) => ({
        c: blend(HIDE, SLATE, ss(0.15, 0.55, t)),
        ao: 0.45 + 0.42 * Math.sin(t * Math.PI),
        wet: 0.6,
        uv: [t * 9, a * 2],
      }),
      { up: [0, 1, 0] },
    );
  }
  // Recess the chin and all the lower teeth together beneath the muzzle.
  for (let i = 0; i < f.count; i++) {
    if (f.bones[i * 3] === LOWER) f.pos[i * 3 + 2] -= 1.38 * ss(10, 18.6, f.pos[i * 3 + 2]);
  }
  f.bone = ROOT;

  const frame = frameFor(0.15, 1.0, [0, -3.5, -1.5]);
  const out = moved(f, frame);
  nape(out, through(frame, [0, 6, -12.5]), 7.5, rand);
  mane(out, rand, { y: 10, z: -6, w: 9.5, len: 17, n: 40, slack });
  out.bone = UPPER;
  barnacles(out, through(frame, M.upperAt(0, 0.35, 1.4)), [0.4, 1, 0.2], 0.7, 8, rand);
  out.bone = ROOT;
  return {
    form: out,
    pivot: through(frame, [0, 0, -8]),
    frame,
    gape: { tense: 0.26, roar: 0.95, lift: 0.4 },
  };
}
