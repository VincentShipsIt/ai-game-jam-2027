import type { Material } from "three";
import {
  binding,
  brass,
  bronze,
  collar,
  faces,
  glint,
  part,
  silver,
  socket,
  steel,
  weapon,
} from "../arms/forge";
import { type Sculpt, tau } from "../sculpt";
import { type Kind, kinds } from "./kinds";

const neck = 0.795;
const length = [0.64, 0.77, 0.858, 0.975, 1.087, 1.21];
const width = [0.106, 0.116, 0.128, 0.14, 0.155, 0.17];
// Match the existing lance socket at the heel even on the wider low-level leaves.
const foot = [0.66, 0.66, 0.32, 0.29, 0.24, 0.22].map(
  (f, i) => f * [0.049, 0.076, 0.094, 0.111, 0.143, 0.17][i],
);
const seat = -0.207;
const loop = 0.73;

function shaft(s: Sculpt, kind: Kind, level: number) {
  s.loft(
    kind.id === "timber" ? kind.face : "#49312a",
    [
      [-0.81, 0.027, 0.027],
      [neck, 0.031, 0.031],
    ],
    10,
  );
  collar(s, -0.76, 0.036, 0.077, kind.id === "reed" ? kind.crest : bronze);
  collar(s, -0.809, 0.041, 0.018);
  binding(s, -0.19, 0.39, 0.033, 13, kind.wrap);
  if (level >= 3) collar(s, 0.39, 0.038, 0.016);
  for (const y of [seat, loop]) {
    collar(s, y, 0.05, 0.028);
    s.oval(bronze, [0, y, 0.041], 0.028, 0.029, 0.035);
  }
  s.grid(6, 24, (u, v, i, j) => {
    const a = v * Math.PI;
    const r = 0.015 * Math.cos(tau * u);
    return [
      [
        0.015 * Math.sin(tau * u),
        seat + (loop - seat) * (0.5 - 0.5 * Math.cos(a)) - r * Math.cos(a),
        0.058 + (0.25 + 0.015 * level + r) * Math.sin(a),
      ],
      "#986644",
      (i + j) % 3 === 0 ? 0.34 : 1.28,
    ];
  });
  collar(s, neck, 0.056, 0.055, kind.face);
  collar(s, neck + 0.027, 0.061, 0.013);
}

// A red end grain plug inside the bronze socket and the rear sling mount.
function spoke(s: Sculpt, kind: Kind, y: number, r: number) {
  for (const side of [-1, 1])
    s.grid(14, 5, (u, _v, _i, j) => {
      const radial = r * [1, 1, 0.84, 0.68, 0.59, 0][j];
      return [
        [
          side * r * [0, 0.63, 0.75, 0.76, 0.69, 0.7][j],
          y + radial * Math.sin(u * tau),
          radial * Math.cos(u * tau),
        ],
        [bronze, bronze, brass, glint, kind.face, kind.crest][j],
      ];
    });
}

function crust(s: Sculpt, kind: Kind, level: number) {
  for (const sign of [-1, 1]) {
    for (const [a, b, h] of sign < 0
      ? [
          [0.035, 0.316, 1.02],
          [0.192, 0.53, 0.64],
          [0.401, 0.672, 0.29],
        ]
      : [[0.184, 0.46, 0.39]]) {
      for (const side of [-1, 1])
        s.grid(4, 3, (_u, _v, i, j) => {
          const t = a + (b - a) * [0, 0.21, 0.56, 0.78, 1][i];
          const index = leaf.findIndex(([station]) => station >= t);
          const [start, w0] = leaf[index - 1],
            [end, w1] = leaf[index];
          const root = start === 0 ? foot[level] : w0 * width[level];
          const radius = root + ((w1 * width[level] - root) * (t - start)) / (end - start);
          const peak = width[level] * h * [0.1, 0.38, 1, 0.47, 0.06][i];
          const x = [0, 0.049, 0.058, 0][j] * [0, 1, 0.81, 0.9, 0][i];
          return [
            [
              side * x,
              neck + t * length[level] + 0.019 * (j - 1),
              sign * (radius + [-0.039, -0.021, peak * 0.49, peak][j]),
            ],
            ["#665c57", "#beb7b1", kind.crest, "#fffdf9"][j],
            i === 3 ? 0.72 : 1.11,
          ];
        });
    }
  }
}

// The paired rims part above the socket and reunite before the steel point.
const leaf = [
  [0, 0.28, 0],
  [0.09, 0.49, 0],
  [0.16, 0.71, 0.13],
  [0.28, 0.92, 0.35],
  [0.42, 1, 0.49],
  [0.56, 0.91, 0.46],
  [0.7, 0.67, 0.29],
  [0.83, 0.39, 0],
  [1, 0, 0],
];
function forge(kind: Kind) {
  const shape = part((s, level) => {
    shaft(s, kind, level);
    for (const sign of [-1, 1])
      faces(
        s,
        leaf.map(([t, outer, inner]) => {
          const w = width[level];
          const gap = inner * w,
            span = t === 0 ? foot[level] : (outer - inner) * w;
          const x = 0.038 * (1 - t ** 3);
          const blade =
            kind.id === "reed" ? kind.crest : kind.id === "salt" ? "#294155" : "#a7582e";
          const tip = t >= 0.83;
          return [
            neck + t * length[level],
            [
              [sign * gap, inner === 0 ? x : 0, tip ? steel : bronze],
              [sign * (gap + span * 0.16), x, tip ? steel : brass],
              [sign * (gap + span * 0.21), x, tip ? steel : kind.face],
              [sign * (gap + span * 0.56), x * 0.93, tip ? steel : blade, 1.38],
              [sign * (gap + span * 0.74), x * 0.77, tip ? steel : blade],
              [sign * (gap + span * 0.77), x * 0.76, tip ? silver : glint],
              [sign * (gap + span), 0, tip ? silver : brass],
            ],
          ];
        }),
      );
    if (kind.id === "salt") crust(s, kind, level);
    if (kind.id === "timber") {
      spoke(s, kind, neck + 0.023, 0.104);
      spoke(s, kind, seat, 0.079);
    }
  });
  return (level: number, material?: Material) => {
    const model = weapon(shape(level, material), [neck, foot[level]], [neck + length[level], 0]);
    return { ...model, grip2: socket(model.root, "grip2", 0.286) };
  };
}
const spears = new Map(kinds.map((kind) => [kind.id, forge(kind)]));
export function lance(id: Kind["id"], level: number, material?: Material) {
  return spears.get(id)!(level, material);
}
