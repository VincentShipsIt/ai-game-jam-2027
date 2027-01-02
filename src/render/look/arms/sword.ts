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
  type Mark,
  part,
  patina,
  rivet,
  sea,
  silver,
  socket,
  steel,
  weapon,
} from "./forge";

const guard = 0.115;
const length = [1.25, 1.38, 1.48, 1.57, 1.7, 1.85];
const width = [0.357, 0.373, 0.402, 0.435, 0.453, 0.51];
const shoulder = [0.46, 0.59, 0.68, 0.77, 0.81, 0.76];

function outline(level: number, t: number) {
  const heavy = level >= 2;
  const corner = shoulder[level];
  const u = Math.min(1, t / corner);
  const end = Math.min(1, (1 - t) / (1 - corner));
  const belly = heavy
    ? 0.28 + 0.31 * Math.sin(u * 1.52) + 0.087 * Math.exp(-t * 32)
    : 0.405 + (level === 0 ? 0.05 : 0.115) * Math.sin(Math.PI * u);
  const arch =
    level >= 4
      ? 0.25 + 0.17 * Math.sin(u * Math.PI) - 0.23 * u ** 4 + 0.15 * Math.exp(-t * 25)
      : heavy
        ? 0.4 - 0.38 * u ** 2
        : level === 0
          ? 0.48
          : 0.465 - 0.1 * u ** 3;
  const w = width[level];
  const lip = heavy && t > corner + 0.05 ? 0.069 : 0;
  return {
    y: guard + t * length[level],
    edge: w * belly * end,
    spine: -w * (arch + lip) * Math.min(1, (1 - t) / (1 - corner - (heavy ? 0.055 : 0))),
  };
}

function cutting(level: number, t: number): Mark {
  const { y, edge } = outline(level, t);
  return [y, edge];
}

function crossguard(s: Sculpt, level: number) {
  if (level < 2) {
    const radius = 0.19 + level * 0.018;
    s.loft(level === 0 ? "#424552" : bevel, [
      [0.085, 0, 0],
      [0.09, 0.062, radius - 0.018],
      [0.105, 0.073, radius],
      [0.125, 0.065, radius - 0.005],
      [0.13, 0, 0],
    ]);
    return;
  }
  // Drawn out at the tips, curving back toward the hands.
  const span = 0.19 + 0.012 * level;
  s.grid(14, 12, (u, v, _i, j) => {
    const t = 2 * v - 1,
      a = u * tau;
    const flare = 1 + 0.68 * t ** 4;
    const y = guard + 0.037 * flare * Math.cos(a) - 0.066 * t * t;
    const rim = j === 0 || j === 12;
    const color = rim
      ? glint
      : j === 1 || j === 11
        ? brass
        : level >= 4 && Math.abs(Math.cos(a)) < 0.66
          ? sea
          : bronze;
    return [[0.061 * Math.sin(a), y, t * span], color, 1.32];
  });
  for (const side of [-1, 1]) {
    s.grid(14, 1, (u, v) => [
      [
        v * 0.061 * Math.sin(u * tau),
        guard - 0.066 + v * 0.037 * 1.68 * Math.cos(u * tau),
        side * span,
      ],
      bronze,
    ]);
    s.grid(3, 12, (_u, v, i) => {
      const t = v * 2 - 1;
      return [
        [
          side * [0.049, 0.06, 0.044, 0.021][i],
          guard - [0.017, 0.019, 0.032, 0.033][i] * (1 + 0.68 * t ** 4) - 0.066 * t * t,
          t * span,
        ],
        [bronze, glint, brass, bronze][i],
      ];
    });
  }
}

function seal(s: Sculpt) {
  for (const side of [-1, 1]) {
    s.grid(20, 6, (u, _v, _i, j) => {
      const r = [0.102, 0.098, 0.09, 0.071, 0.061, 0.054, 0][j];
      return [
        [
          side * [0.038, 0.052, 0.066, 0.066, 0.06, 0.053, 0.054][j],
          0.257 + r * Math.cos(u * tau),
          r * Math.sin(u * tau),
        ],
        [iron, bronze, glint, brass, bronze, iron, bronze][j],
      ];
    });
    s.grid(1, 4, (u, _v, _i, j) => {
      const y = (u - 0.5) * 0.1;
      return [
        [side * 0.057, 0.257 + y, y * 0.21 + (j - 2) * 0.007],
        ["#a6520a", "#ff950e", "#ffef8e", "#ff950e", "#a6520a"][j],
        j === 2 ? 4 : 1.75,
      ];
    });
  }
  for (let n = 0; n < 6; n++)
    rivet(s, 0.257 + 0.08 * Math.cos((n * tau) / 6), 0.08 * Math.sin((n * tau) / 6), 0.066, 0.009);
}

const plate = part((s, level) => {
  binding(s, -0.35, 0.092, 0.033, 13, leather);
  collar(s, -0.351, 0.044, 0.023);
  collar(s, 0.079, 0.047, 0.021, level > 1 ? brass : iron);
  if (level >= 4) {
    collar(s, -0.103, 0.039, 0.014);
    collar(s, -0.319, 0.04, 0.01);
  }
  crossguard(s, level);
  const heavy = level >= 2;
  const corner = shoulder[level];
  const stations = [0, 0.027, 0.063, 0.12, 0.22, 0.33, 0.46, 0.59, 0.69, 0.76].filter(
    (t) => t < corner - 0.025,
  );
  stations.push(corner, corner + 0.044, corner + 0.061, (corner + 1.065) / 2, 1);
  faces(
    s,
    stations.map((t) => {
      const { y, edge, spine } = outline(level, t);
      const w = edge - spine;
      const x = (0.031 + level * 0.003) * Math.min(1, (1 - t) / (1 - corner));
      const point = Math.max(0, (t - corner) / (1 - corner));
      const highlight = 1 + 0.37 * Math.cos(21 * t);
      const seam =
        edge - w * (heavy ? 0.197 + 0.055 * (1 - t) + 0.37 * point : 0.46 + 0.13 * point);
      if (level === 0) {
        return [
          y,
          [
            [spine, 0, iron],
            [spine + 0.055 * w, x, patina],
            [spine + 0.29 * w, x, sea, 1.15],
            [seam, x, sea],
            [seam, x, bevel],
            [edge - w * 0.15, x * 0.31, steel, highlight],
            [edge, 0, silver],
          ],
        ];
      }
      const rich = level >= 4;
      const braid = spine + w * (0.23 + 0.085 * Math.exp(-((t - 0.15) ** 2) / 0.008));
      const lip = level >= 3 ? brass : patina;
      return [
        y,
        [
          [spine, 0, lip],
          [spine + 0.01 * w, x * 0.72, lip],
          [spine + 0.035 * w, x, level >= 3 ? glint : patina],
          [spine + 0.04 * w, x, sea, 0.68],
          [braid - 0.041 * w, x, patina, highlight],
          [braid - 0.04 * w, x * (rich ? 1.16 : 1), rich ? bronze : patina],
          [braid - 0.022 * w, x * (rich ? 1.28 : 1), rich ? glint : patina],
          [braid + 0.023 * w, x * (rich ? 1.28 : 1), rich ? brass : patina],
          [braid + 0.04 * w, x, rich ? "#463529" : sea],
          [(braid + seam) * 0.5, x, level >= 3 ? "#498980" : patina, highlight],
          [seam - 0.054 * w, x, sea, 0.74],
          [seam - 0.016 * w, x, bronze],
          [seam - 0.015 * w, x, brass],
          [seam, x, glint, 2.1],
          [seam, x, "#8595b0"],
          [edge - (edge - seam) * 0.35, x * 0.4, steel, highlight],
          [edge, 0, silver, 1.12],
        ],
      ];
    }),
  );
  const count = level === 0 ? 5 : 6 + Math.floor(level / 2);
  for (let i = 0; i < count; i++) {
    const t = (level === 5 ? 0.09 : 0.055) + i * ((heavy ? corner - 0.1 : 0.61) / (count - 1));
    const { y, edge, spine } = outline(level, t);
    const r = (0.026 + level * 0.0009) * (1 - 0.29 * t);
    rivet(
      s,
      y,
      spine + (edge - spine) * (heavy ? 0.132 : 0.25),
      (0.031 + level * 0.003) * Math.min(1, (1 - t) / (1 - corner)),
      r,
    );
  }
  if (level === 5) seal(s);
});

export function sword(level: number, material?: Material) {
  const model = weapon(
    plate(level, material),
    cutting(level, 0),
    cutting(level, shoulder[level]),
    cutting(level, 1),
  );
  return { ...model, grip2: socket(model.root, "grip2", -0.218) };
}
