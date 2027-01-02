import type { Material } from "three";
import { type Sculpt, tau } from "../sculpt";
import {
  bevel,
  binding,
  brass,
  bronze,
  collar,
  faces,
  glint,
  iron,
  leather,
  part,
  patina,
  rivet,
  silver,
  socket,
  steel,
  weapon,
} from "./forge";

const neck = 0.795;
const length = [0.64, 0.77, 0.858, 0.975, 1.087, 1.21];
const width = [0.049, 0.076, 0.094, 0.111, 0.143, 0.17];

function sling(s: Sculpt, level: number) {
  const rich = level >= 3;
  const from = -0.207,
    to = neck - 0.065;
  for (const y of [from, to]) {
    collar(s, y, 0.049, 0.028, rich ? brass : leather);
    s.oval(rich ? brass : leather, [0, y, 0.045], 0.037, 0.033, 0.039);
    if (rich) rivet(s, y, 0.045, 0.036, 0.017);
  }
  s.grid(6, 48, (u, v, i, j) => {
    const a = u * tau;
    const r = rich ? 0.015 : 0.01;
    const y = from + (to - from) * (0.5 - 0.5 * Math.cos(v * Math.PI));
    const z = 0.06 + (0.235 + level * 0.019) * Math.sin(v * Math.PI);
    return [
      [
        r * Math.sin(a),
        y - r * Math.cos(a) * Math.cos(v * Math.PI),
        z + r * Math.cos(a) * Math.sin(v * Math.PI),
      ],
      rich ? "#725144" : leather,
      (j + i) % 3 === 0 ? 0.34 : 1.21,
    ];
  });
}

// Distance along the head, outer radius and inner radius, as fractions of the blank.
// A solid leaf, a short eye, a diamond and a long open leaf.
type Section = [t: number, outer: number, inner: number];
const heads: Section[][] = [
  [
    [0, 0.32, 0],
    [0.15, 0.72, 0],
    [0.3, 0.96, 0],
    [0.42, 1, 0],
    [0.6, 0.82, 0],
    [0.8, 0.46, 0],
  ],
  [
    [0, 0.29, 0],
    [0.12, 0.64, 0],
    [0.23, 0.81, 0],
    [0.34, 0.88, 0.17],
    [0.4, 0.88, 0.21],
    [0.5, 0.82, 0.16],
    [0.58, 0.73, 0],
    [0.71, 0.55, 0],
    [0.8, 0.39, 0],
  ],
  [
    [0, 0.24, 0],
    [0.12, 0.48, 0],
    [0.28, 1, 0.42],
    [0.43, 0.83, 0.31],
    [0.67, 0.51, 0],
    [0.8, 0.31, 0],
  ],
  [
    [0, 0.22, 0],
    [0.08, 0.32, 0],
    [0.145, 0.53, 0],
    [0.23, 0.77, 0.17],
    [0.34, 0.92, 0.35],
    [0.45, 0.95, 0.43],
    [0.57, 0.85, 0.39],
    [0.69, 0.64, 0.22],
    [0.79, 0.4, 0],
    [0.83, 0.32, 0],
  ],
];

const spear = part((s, level) => {
  const rich = level >= 3;
  s.loft(
    leather,
    [
      [-0.81, 0.024, 0.024],
      [neck, 0.027, 0.027],
    ],
    10,
  );
  collar(s, -0.76, 0.033, 0.077, rich ? patina : bevel);
  if (rich) for (const y of [-0.826, -0.69]) collar(s, y, 0.037, 0.012);
  binding(s, -0.19, 0.39, 0.032, rich ? 16 : 23, rich ? "#304562" : "#c89a64");
  if (level > 0) collar(s, 0.39, 0.038, 0.019, rich ? brass : iron);
  sling(s, level);
  collar(s, neck - 0.045, 0.046, 0.078, patina);
  collar(s, neck + 0.012, 0.052, 0.015, rich ? brass : bronze);

  if (level < 2) {
    faces(
      s,
      [0, 0.167, 0.68, 1].map((t) => {
        const y = neck + length[level] * t,
          w = width[level] * (1 - t) * (0.66 + 0.46 * Math.min(t * 6, 1));
        const x = 0.036 * (1 - t * t);
        return [
          y,
          [
            [-w, 0, iron],
            [-w * 0.92, 0.17 * x, "#485569"],
            [-0.14 * w, x, bevel],
            [0, x, steel],
            [w * 0.84, 0.2 * x, silver],
            [w, 0, "#4f5c70"],
          ],
        ];
      }),
    );
    return;
  }
  const sections = heads[level - 2];
  const [end, shoulder] = sections[sections.length - 1];
  const start = neck + length[level] * end;
  const radius = width[level] * shoulder;
  const ridge = 0.019;
  for (const half of [-1, 1]) {
    faces(
      s,
      sections.map(([t, outer, inner], i) => {
        const w = width[level] * outer;
        const gap = width[level] * inner;
        const span = w - gap;
        const mouth = inner > 0 || sections[i - 1]?.[2] > 0 || sections[i + 1]?.[2] > 0;
        const x = ridge + 0.016 * (1 - t / end);
        const steelEnd = t === end;
        const trim = steelEnd ? steel : rich ? brass : bevel;
        const face = steelEnd ? steel : patina;
        // Blend into one planar bevel on each side of the ridge. No fine bands run down the spike.
        return [
          neck + length[level] * t,
          [
            [half * gap, mouth ? 0 : x, trim],
            [
              half * (gap + span * (steelEnd ? 0 : 0.18)),
              x,
              steelEnd ? steel : rich ? glint : bevel,
            ],
            [half * (gap + span * (steelEnd ? 0 : 0.18)), x, face],
            [half * (gap + span * (steelEnd ? 1 : 0.74)), steelEnd ? 0 : x * 0.64, face],
            [half * (gap + span * (steelEnd ? 1 : 0.74)), steelEnd ? 0 : x * 0.64, trim],
            [half * w, 0, steelEnd ? silver : rich ? glint : steel],
          ],
        ];
      }),
    );
  }
  // Both leaves end on the same diamond cross-section. Four triangles close it at a single point.
  const base = [
    [0, -radius],
    [ridge, 0],
    [0, radius],
    [-ridge, 0],
  ];
  s.grid(4, 1, (_u, v, i) => {
    const [x, z] = base[i % 4];
    return [
      [x * (1 - v), v ? neck + length[level] : start, z * (1 - v)],
      v ? bevel : z < 0 ? bevel : steel,
    ];
  });
});

export function lance(level: number, material?: Material) {
  const foot = level < 2 ? 0.66 : heads[level - 2][0][1];
  const model = weapon(
    spear(level, material),
    [neck, foot * width[level]],
    [neck + length[level], 0],
  );
  return { ...model, grip2: socket(model.root, "grip2", 0.286) };
}
