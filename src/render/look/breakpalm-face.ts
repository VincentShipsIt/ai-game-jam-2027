import { random } from "../../sim/boxes";
import { bell, blend, clamp, crease, Form, fbm, mix, ss } from "./breakpalm-form";
import { DEEP, GAP, GUM, HIDE, OLD_BONE, SCAR, SLATE, TAUT } from "./breakpalm-hide";
import { blade, ridge, scar } from "./breakpalm-kit";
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
      [-8, 10, 0.5, 10, 6.5],
      [-3, 10.6, 0, 10.4, 8.2],
      [2, 9.6, 0.5, 9.2, 7.6],
      [6, 8.4, 1.2, 8.0, 7.0],
      [10, 7.8, 0.6, 7.4, 7.0],
      [13, 7.0, 0, 7.0, 6.8],
      [14.6, 6.0, -0.5, 6.2, 6.0],
      [15.5, 4.2, -0.9, 4.6, 4.4],
      [16, 3.6, -1.2, 0, 0],
    ],
    box: 0.75,
    wedge: 0.35,
    detail: 1.25,
    from: 0.5,
    teeth: 10,
    size: (t, up) => (up ? 2.8 : 2.4) * (0.6 + t * 0.6),
    fangs: [
      [0.7, 7.0, true],
      [0.38, 4.8, true],
      [0.8, 5.6, false],
      [0.52, 4.2, false],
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
      const lip = ss(1.35, 1.57, aa) * 0.5;
      const d = -blind * 1.0 - pit * 4.5 + rim + n * 0.35 * (1 - blind) + lip - marks * 0.3;
      const skinK = ss(0.25, 0.6, blind);
      const gumK = ss(1.42, 1.56, aa);
      let c = blend(blend(SLATE, GAP, 0.45 + n * 0.4), TAUT, skinK);
      c = blend(c, SCAR, marks);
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
      const edge = bell(aa - 1.25, 0.12) * 0.8;
      const soft = ss(0.8, 0.5, aa) * ss(8, 3, z);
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
    [15.6, 6, 3.6, 1.0],
    [11.5, 7, 4.8, 1.5],
    [6.5, 8, 5.6, 2.0],
    [1, 9, 6.2, 2.6],
  ].entries())
    blade(
      f,
      [
        U(z, 0, -0.8, w * 0.7, 0.8),
        U(z - len * 0.4, 0, lift * 0.5, w, 1.1),
        U(z - len * 0.8, 0, lift, w * 0.75, 1.0),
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
        U(14.5, s * 0.3, -0.2, 1.0, 0.8),
        U(11, s * 0.62, 1.0, 2.4, 1.4),
        U(6, s * 0.84, 1.8, 3.4, 1.8),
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
    const on = (z: number, a: number) => M.upperAt(z, s * a, -0.85);
    if (s > 0)
      for (const k of [-1, 0, 1])
        scar(
          f,
          [
            on(0.8 + k * 1.6, 0.98 + Math.abs(k) * 0.05),
            on(2.4 + k * 1.6, 1.1),
            on(3.6 + k * 1.7, 1.2),
            on(5.4 + k * 1.5, 1.34 - Math.abs(k) * 0.05),
          ],
          0.2,
          [s, 0.3, 0],
        );
    else scar(f, [on(0, 1.2), on(2, 1.08), on(4.5, 1.16), on(7, 1.06)], 0.24, [s, 0.3, 0]);
    // Armour along the snout.
    blade(
      f,
      [
        U(15.2, s * 1.2, -0.3, 1, 0.6),
        U(12.5, s * 1.2, 0.5, 2.0, 0.8),
        U(9.5, s * 1.25, 0.9, 1.5, 0.7),
        U(8, s * 1.3, 1.3, 0.1, 0.1),
      ],
      [s, 0.3, 0.3],
      { seed: 40 + s },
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
    // Horns guarding the ear from behind.
    for (const [a, l0, r] of [
      [1.0, 6, 1.5],
      [1.4, 5.5, 1.4],
    ]) {
      const p = M.upperAt(-9.5, s * a, -0.5);
      const l = l0 * (s < 0 ? 0.75 : 1);
      ridge(
        f,
        [
          [p[0] - s, p[1], p[2] + 2, r, r],
          [p[0] + s * 1.2, p[1] + 0.3, p[2] - 1, r * 0.9, r * 0.8],
          [p[0] + s * 2.2, p[1] + 1, p[2] - l * 0.6, r * 0.55, r * 0.5],
          [p[0] + s * 2.4, p[1] + 2.4, p[2] - l, 0.06, 0.06],
        ],
        [0, 1, 0],
        { seed: a * 9 + s, steps: 10 },
      );
    }
  }

  f.bone = LOWER;
  const D = (z: number, a: number, lift: number, w: number, h: number) => [
    ...M.lowerAt(z, a, lift),
    w,
    h,
  ];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const z = 13.5 - i * 9;
      blade(
        f,
        [
          D(z, s * 1.15, -0.6, 1.5, 0.7),
          D(z - 4, s * 1.12, 0.5, 3.2 + i * 0.5, 1.1),
          D(z - 9, s * 1.05, 1.1, 2.4, 1.0),
          D(z - 11, s * 1.0, 2.2, 0.1, 0.1),
        ],
        [s, -0.4, 0],
        { seed: 60 + i + s * 10, steps: 12 },
      );
    }
    const p = M.lowerAt(-6, s * 0.9, -0.5);
    ridge(
      f,
      [
        [p[0], p[1] + 1, p[2] + 2, 1.8, 1.5],
        [p[0] + s, p[1] - 0.8, p[2] - 1, 1.4, 1.2],
        [p[0] + s * 1.8, p[1] - 2, p[2] - 4.5, 0.8, 0.7],
        [p[0] + s * 2, p[1] - 2.2, p[2] - 8, 0.06, 0.06],
      ],
      [s, 0, 0],
      { seed: 5 + s, steps: 10 },
    );
  }
  blade(
    f,
    [
      D(15.6, 0, -0.4, 2, 0.8),
      D(13, 0, 0.8, 3.6, 1.2),
      D(9, 0, 1.2, 2.6, 1),
      D(5, 0, 1.8, 0.1, 0.1),
    ],
    [0, -1, 0.2],
    { bone: 1, seed: 80, c: blend(OLD_BONE, "#55565a", 0.35) },
  );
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
