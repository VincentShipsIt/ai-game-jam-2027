import { random } from "../../sim/boxes";
import {
  bell,
  blend,
  clamp,
  crease,
  Form,
  fbm,
  mix,
  noise,
  type P,
  ss,
  tau,
} from "./breakpalm-form";
import { BACK, BONE, DEEP, GAP, GUM, HIDE, OLD_BONE, SCAR, SLATE, TAUT } from "./breakpalm-hide";
import { blade, scar } from "./breakpalm-kit";
import { folds, wrapA } from "./breakpalm-limbs";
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

const CY = 4; // height of the dark centre
const MY = -6; // height of the mouth line

/** Outline of the dish: tall, drawn up into two uneven points, narrowing toward the jaw. */
function outline(a: number) {
  // a = 0 straight up, positive toward +x.
  const s = Math.sin(a),
    c = Math.cos(a);
  const hornL = crease(wrapA(a + 0.62), 0.5) * 3.4;
  const hornR = crease(wrapA(a - 0.7), 0.45) * 2.2;
  const notch = crease(wrapA(a - 0.02), 0.3) * 1.6;
  let rx = 9.4 * (1 - 0.3 * ss(0, -1, c));
  let ry = c > 0 ? 10 : 8;
  // Tears bitten out of the rim.
  const tears =
    crease(wrapA(a - 1.35), 0.09) * 2.6 +
    crease(wrapA(a - 1.62), 0.06) * 1.5 +
    crease(wrapA(a + 1.9), 0.12) * 2.2 +
    crease(wrapA(a + 0.95), 0.05) * 1.4 +
    crease(wrapA(a - 2.4), 0.08) * 1.3;
  const rough = noise(s * 3 + 5, c * 3, 2) * 0.7 + noise(s * 9, c * 9, 7) * 0.35;
  const ext = hornL + hornR - notch - tears + rough;
  rx += ext;
  ry += ext;
  return [s * rx, c * ry] as const;
}

/** C: the dish. A deep funnel of skin and cartilage gathers sound above a long hanging jaw. */
export function dish({ shut, slack }: Hold): Built {
  const f = new Form();
  const rand = random(2718);
  f.bone = UPPER;

  /**
   * Point in the dish. r = 0 at the bottom of the funnel, 1 on the rim.
   * Shutting folds both halves forward over the centre like a closing hand.
   */
  const at = (a: number, r: number, lift = 0): P => {
    const [ox, oy] = outline(a);
    const rr = Math.max(0, r);
    // Funnel profile: narrow throat, flaring bowl.
    const spread = rr ** 0.85;
    let x = ox * spread * 0.94 + Math.sin(a) * 1.1 * (1 - Math.min(1, rr));
    let y = oy * spread + Math.cos(a) * 1.5 * (1 - Math.min(1, rr));
    let z = mix(-3.5, 8.6, 1 - (1 - Math.min(rr, 1)) ** 1.7) + Math.max(0, rr - 1) * 6;
    // The rim curls and the upper horns lean forward.
    z += (Math.cos(a) * 1.2 - Math.abs(Math.sin(a)) * 1.8) * rr * rr;
    z += lift;
    // Pleats gather as it closes.
    const k = shut * ss(0.05, 0.8, rr);
    const pleat = Math.sin(a * 14) * k;
    const sideK = Math.abs(Math.sin(a));
    x *= 1 - 0.8 * k;
    z += k * (2.5 * sideK + 0.5) * rr + pleat * 0.7 - k * 1.5;
    y *= 1 - 0.12 * k;
    x += pleat * 0.25;
    // Dead, the rim droops outward and down.
    const d = slack * rr * rr;
    y -= d * (2.2 + 2.5 * Math.max(0, Math.cos(a))) * (Math.sin(a) > 0 ? 1.25 : 0.8);
    x *= 1 + d * 0.06 - d * 0.1 * Math.max(0, Math.cos(a));
    z += d * (Math.cos(a) > 0 ? 1.5 : -1.5) - d * 0.5;
    return [x + 0.4 * (1 - Math.min(1, rr)), CY + y - 0.6 * (1 - Math.min(1, rr)), z];
  };

  const RIBS = 11;
  const ribA = Array.from(
    { length: RIBS },
    (_, i) => ((i + 0.5 + (rand() - 0.5) * 0.5) / RIBS) * tau - Math.PI,
  );
  const ribNear = (a: number) => {
    let m = 9;
    for (const r of ribA) m = Math.min(m, Math.abs(wrapA(a - r)));
    return m;
  };

  // The bowl.
  f.grid(
    104,
    30,
    (u, v) => {
      const a = (u - 0.5) * tau;
      const r = v;
      const near = ribNear(a);
      // Skin sags between the ribs.
      const web = -0.7 * ss(0.02, 0.22, near) * ss(0.2, 0.7, r);
      const fine = Math.sin(a * 52 + r * 6) * 0.08 * r;
      const p = at(a, r, web + fine);
      const inner = ss(0.75, 0.15, r);
      const c = blend(blend(HIDE, "#5d5a60", 0.4), blend("#4a3036", DEEP, ss(0.5, 0.1, r)), inner);
      return [
        p,
        {
          c,
          ao: mix(1, 0.25, ss(0.9, 0.2, r)) * (0.85 + 0.3 * ss(0.2, 0, near)),
          wet: 0.5 + inner * 0.5,
          raw: inner * 0.35,
          glow: ss(0.3, 0.05, r) * 0.5,
          wear: 0.15 * ss(0.8, 1, r),
          uv: [a * 8, r * 12],
        },
      ];
    },
    { wrap: true, inside: [0, CY, -30] },
  );
  // Ember at the very bottom.
  f.grid(
    16,
    6,
    (u, v) => {
      const a = u * tau;
      const p = at(a, 0.0);
      const c0 = at(0, 0),
        c1 = at(Math.PI, 0);
      const cx = 0.4,
        cy = (c0[1] + c1[1]) / 2;
      const k = 1 - v;
      return [
        [mix(cx, p[0], k * 1.05), mix(cy, p[1], k * 1.05), p[2] - v * 1.5],
        { c: DEEP, glow: 0.5 + v * 0.9 },
      ];
    },
    { wrap: true, inside: [0, CY, -30] },
  );

  // Back of the dish, running into the cranium.
  f.grid(
    104,
    14,
    (u, v) => {
      const a = (u - 0.5) * tau;
      const rim = at(a, 1, -0.1);
      const lip = at(a, 1.03, -0.5);
      // Target on the cranium.
      const s = Math.sin(a),
        c = Math.cos(a);
      const back: P = [s * 6.5, 3 + c * 8.5, -8];
      let p: P;
      if (v < 0.08)
        p = [
          mix(rim[0], lip[0], v / 0.08),
          mix(rim[1], lip[1], v / 0.08),
          mix(rim[2], lip[2], v / 0.08),
        ];
      else {
        const t = (v - 0.08) / 0.92;
        const e = t ** 0.8;
        const bulge = Math.sin(t * Math.PI) * 1.2;
        const near = ribNear(a);
        const ridge = crease(near, 0.12) * 0.6 * (1 - t);
        p = [
          mix(lip[0], back[0], e) + s * (bulge + ridge) * 0.6,
          mix(lip[1], back[1], e) + c * (bulge + ridge) * 0.6,
          mix(lip[2], back[2], t ** 1.2),
        ];
        if (v === 1) p = [0, 3, -9.5];
      }
      return [
        p,
        {
          c: blend(HIDE, BACK, 0.3 + 0.5 * Math.max(0, c)),
          ao: 0.85,
          wear: 0.35 * Math.max(0, c) + (v < 0.1 ? 0.2 : 0),
          wet: 0.4,
          bone: v < 0.1 ? 0.6 : 0,
        },
      ];
    },
    { wrap: true, inside: [0, 3, 0] },
  );

  // Layers of skin shingled inside the bowl, each torn on its own.
  const layers = [
    [0.98, 0.7, 0.0],
    [0.74, 0.5, 1.7],
    [0.54, 0.34, 3.1],
    [0.38, 0.22, 4.4],
  ];
  for (const [li, [r0, r1, seed]] of layers.entries()) {
    // Each layer is broken into separate leaves.
    const leaves = 6 + li;
    for (let i = 0; i < leaves; i++) {
      const a0 = ((i + rand() * 0.3) / leaves) * tau + seed;
      const span = (tau / leaves) * (0.75 + rand() * 0.45);
      const reach = (rand() - 0.3) * 0.1;
      const torn = rand() * 20;
      const skip = rand() < 0.12;
      f.grid(
        10,
        5,
        (u, v) => {
          const a = a0 + (u - 0.5) * span * (1 - v * 0.35);
          const rag = noise(u * 5 + torn, seed) * 0.06 + (noise(u * 11 + torn, 3) > 0.4 ? 0.05 : 0);
          const r = mix(
            r0 + 0.04,
            r1 + reach + rag + 0.08 * Math.abs(u - 0.5) * 2,
            skip ? v * 0.3 : v,
          );
          const lift =
            -0.3 + Math.sin(v * 2.2) * (0.9 - li * 0.12) * (1 + shut * 0.3) - slack * v * 0.4;
          const p = at(a, r, lift + 0.25 * Math.sin(u * Math.PI));
          p[1] -= slack * v * 0.8;
          const inner = li / 3;
          return [
            p,
            {
              c: blend(
                blend(blend(HIDE, "#6c6c74", 0.5), "#4d3236", inner),
                BONE,
                ss(0.75, 1, v) * 0.3 * (1 - inner),
              ),
              ao: mix(0.45, 1.05, v) * mix(1, 0.55, inner),
              wet: 0.6,
              raw: inner * 0.4,
              bone: 0.25 * v,
              glow: li === 3 ? 0.15 * v : 0,
            },
          ];
        },
        { inside: [0, CY, -30] },
      );
    }
  }

  // Thin ribs of cartilage stand out from the bowl and run past the rim.
  for (const [i, a] of ribA.entries()) {
    const over = 1.0 + rand() * 0.1 - (rand() < 0.25 ? 0.12 : 0);
    const th = 0.28 + rand() * 0.16;
    const pts: number[][] = [];
    for (let k = 0; k <= 7; k++) {
      const t = k / 7;
      const r = mix(0.18, over, t);
      const p = at(a + 0.05 * Math.sin(t * 3 + i), r, 0.55 + 0.3 * Math.sin(t * Math.PI));
      const w = th * (0.5 + Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.8) * (k === 7 ? 0.08 : 1);
      pts.push([p[0], p[1], p[2], w, w * 1.5]);
    }
    f.tube(
      pts,
      6,
      14,
      (t) => ({
        c: blend(blend("#4a3a36", OLD_BONE, ss(0.1, 0.6, t)), BONE, ss(0.6, 1, t) * 0.7),
        bone: 0.8,
        ao: mix(0.35, 1.1, ss(0, 0.6, t)),
        wet: 0.5,
        glow: 0.1 * ss(0.3, 0, t),
      }),
      { up: [0, 0, 1] },
    );
  }

  // A blade of cartilage rises in front of the centre from below, like the tragus of a bat.
  {
    const lean = shut * 1.0;
    const b0 = at(Math.PI, 0.62, 0),
      b1 = at(Math.PI, 0.4, 2.5),
      b2 = at(Math.PI * 0.97, 0.12, 4.2 - lean);
    f.tube(
      [
        [b0[0], b0[1] - 1, b0[2] - 1.5, 1.8, 0.8],
        [b1[0] + 0.2, b1[1], b1[2], 1.5, 0.6],
        [b2[0] + 0.5 + slack, b2[1] - 1.5 - slack * 2.5, b2[2] + 0.5, 0.8, 0.4],
        [b2[0] + 0.9 + slack * 1.5, b2[1] + 0.8 - slack * 4, b2[2] + 0.2, 0.04, 0.04],
      ],
      8,
      10,
      (t) => ({ c: blend("#4d3a36", OLD_BONE, t), bone: 0.6, ao: mix(0.4, 1, t), wet: 0.6 }),
      { up: [0, 0, 1] },
    );
  }

  // Scars stitched across the bowl.
  for (const [a0, a1, r0, r1] of [
    [0.9, 1.9, 0.95, 0.45],
    [-1.2, -1.6, 0.9, 0.55],
  ]) {
    const pts: number[][] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const p = at(mix(a0, a1, t) + (k % 2) * 0.04, mix(r0, r1, t), 0.75);
      pts.push([...p, 0.22 * Math.sin(Math.PI * (0.1 + t * 0.8)) + 0.02]);
    }
    f.tube(pts, 5, 10, () => ({ c: "#8c7068", ao: 0.9, wet: 0.6 }));
  }

  const gumC = blend(GUM, "#3a2a2c", 0.4);
  const boneC = blend(OLD_BONE, "#55565a", 0.25);
  const M = maw(f, {
    rows: [
      [-8, 6, MY + 2.5, 6, 3],
      [-5, 8.2, MY + 1.6, 7, 5.5],
      [0, 8.4, MY + 0.5, 5.5, 6.2],
      [5, 7.6, MY - 0.4, 3.4, 5.8],
      [8.5, 6.4, MY - 1.2, 2.6, 5.4],
      [10.8, 4.8, MY - 2, 2.2, 4.8],
      [12, 3.0, MY - 2.6, 1.6, 3.4],
      [12.5, 0, MY - 3, 0, 0],
    ],
    box: 0.7,
    from: -2,
    teeth: 11,
    size: (t, up) => (up ? 2.8 : 2.5) * (0.6 + t * 0.7),
    fangs: [
      [0.7, 6.6, true],
      [0.4, 4.6, true],
      [0.8, 5.6, false],
      [0.55, 4.2, false],
    ],
    glow: 0.6,
    cheek: 0.3,
    rand,
    detail: 1.2,
    upper: (z, a, p) => {
      const aa = Math.abs(a);
      const n = fbm(p[0] * 0.4, p[1] * 0.4, z * 0.4);
      const gumK = ss(1.42, 1.56, aa);
      const ph = (z * 0.3 + aa * 1.5) % 1;
      const stp = ((ph + 1) % 1) * 0.6;
      const c = blend(blend(SLATE, GAP, 0.3 + n * 0.4), gumC, gumK * 0.8);
      return [n * 0.3 + stp, { c, shell: -(1 - gumK), ao: 0.6 + stp * 0.6, wet: 0.6, ring: z }];
    },
    lower: (z, a, p) => {
      const aa = Math.abs(a);
      const n = fbm(p[0] * 0.4, p[1] * 0.4, z * 0.4);
      const chin = crease(aa, 0.3) * 1.4 * ss(0, 8, z);
      const edge = bell(aa - 1.2, 0.14) * 0.8;
      const soft = ss(0.8, 0.5, aa) * ss(8, 2, z);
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
  for (const s of [-1, 1]) {
    // Smooth, scarred skin fills the temple between the rim of the dish and the hinge of the jaw.
    const temple = (u: number, v: number, lift = 0): P => {
      // u from the rim backward, v from under the brow down to the jaw.
      const a = s * mix(1.15, 2.3, v);
      const r = at(a, 1.0, -0.6);
      const back: P = [s * 7.5, mix(CY + 4, MY + 2.5, v), -6];
      const bulge = Math.sin(u * Math.PI) * 2.2 + Math.sin(v * Math.PI) * 0.8;
      return [
        mix(r[0], back[0], u) + s * (bulge + lift),
        mix(r[1], back[1], u),
        mix(r[2], back[2], u) + lift * 0.3,
      ];
    };
    f.grid(
      16,
      16,
      (u, v) => {
        const marks =
          s > 0
            ? rakes(u * 10, v * 12, 5, 6, 1.0, 4.5, 1.5)
            : rakes(u * 10, v * 12, 5, 6, -0.6, 4.5, 8);
        const edge = ss(0, 0.2, u) * ss(1, 0.75, u) * ss(1, 0.8, v);
        return [
          temple(u, v, -marks * 0.3),
          {
            c: blend(blend(blend(HIDE, BACK, 0.5), TAUT, edge), SCAR, marks),
            raw: -edge,
            ao: mix(0.5, 1.05, ss(0, 0.5, v)) * (0.7 + 0.3 * edge),
            wet: 0.5,
          },
        ];
      },
      { inside: [0, CY, -2] },
    );
    if (s > 0)
      for (const k of [-1, 0, 1])
        scar(
          f,
          [
            temple(0.3 + k * 0.13, 0.25 + Math.abs(k) * 0.08, 0.05),
            temple(0.45 + k * 0.13, 0.45, 0.05),
            temple(0.55 + k * 0.13, 0.58, 0.05),
            temple(0.68 + k * 0.12, 0.78 - Math.abs(k) * 0.08, 0.05),
          ],
          0.22,
          [s, 0, 0.3],
        );
    else
      scar(
        f,
        [
          temple(0.25, 0.7, 0.05),
          temple(0.4, 0.55, 0.05),
          temple(0.55, 0.48, 0.05),
          temple(0.75, 0.3, 0.05),
        ],
        0.26,
        [s, 0, 0.3],
      );

    // The brow: a heavy beam of bone grown along the upper rim, overhanging dish and temple.
    const L = s < 0 ? 5 : 8;
    const e = temple(0.8, 0, 1.5);
    const r0 = at(s * 0.3, 0.62, 2.5),
      r1 = at(s * 1.15, 1.0, 0.8);
    const mid = (k: number, up: number, w: number, h: number) => [
      mix(r0[0], r1[0], k),
      mix(r0[1], r1[1], k) + up,
      mix(r0[2] + 2, r1[2] + 1, k),
      w,
      h,
    ];
    blade(
      f,
      [
        mid(-0.12, -1.2, 0.8, 0.7),
        mid(0.2, 0, 2.3, 1.4),
        mid(0.6, 0.8, 3.0, 1.8),
        mid(1, 1.5, 3.0, 1.8),
        [e[0] + s * 2, r1[1] + 3, e[2] + 1, 2.2, 1.5],
        [e[0] + s * 2.5, r1[1] + 4 + L * 0.4, e[2] - L, 0.1, 0.1],
      ],
      [s * 0.3, 0.8, 0.6],
      { bone: 1, c: boneC, seed: s * 3 + 4, steps: 18, keel: 0.8, jag: 0.22 },
    );
    // Slabs behind the temple.
    for (let i = 0; i < 3; i++) {
      const v = 0.3 + i * 0.33;
      const q = temple(1, v, 1);
      const l = 5 + rand() * 4;
      blade(
        f,
        [
          [...temple(0.7, v + 0.1, -1), 1.5, 0.8],
          [...temple(0.95, v, 0.8), 2.8, 1.1],
          [q[0] + s * 1.5, q[1] + 0.5, q[2] - l * 0.5, 2.2, 1],
          [q[0] + s * 2.5, q[1] + 1.5 - i, q[2] - l, 0.1, 0.1],
        ],
        [s, 0.3, 0],
        { seed: 20 + i * 3 + s, steps: 9, jag: 0.25 },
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
      const z = 10.2 - i * 7.5;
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
  const chin = M.lowerAt(9.5, 0, 0.5);
  blade(
    f,
    [
      D(11.8, 0, -0.3, 1.6, 0.8),
      D(10, 0, 0.8, 3, 1.2),
      [0, chin[1] - 2, chin[2] - 2, 1.8, 1],
      [0, chin[1] - 4, chin[2] - 5.5, 0.1, 0.1],
    ],
    [0, -0.5, 1],
    { bone: 1, seed: 80, c: boneC },
  );
  f.bone = SKULL;
  nape(f, [0, 5, -8], 8, rand);
  mane(f, rand, { y: 9, z: -5, w: 9, len: 18, n: 40, slack });
  return {
    form: f,
    pivot: [0, MY + 2, -6],
    frame: frameFor(0, 1, [0, 0, 0]),
    gape: { tense: 0.26, roar: 0.85, lift: 0.25 },
  };
}
