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

const neck = 0.795;
const length = [0.64, 0.77, 0.858, 0.955, 1.08, 1.21];
const width = [0.049, 0.076, 0.094, 0.116, 0.14, 0.164];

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

function rim(level: number, t: number): Mark {
  const shape =
    level < 2
      ? (1 - t) * (0.66 + 0.46 * Math.min(t * 6, 1))
      : 0.24 * (1 - t) + 0.9 * Math.sin(Math.PI * t ** 0.75) * (1 - t * 0.43);
  return [neck + length[level] * t, width[level] * shape];
}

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
  const stations = [0, 0.052, 0.104, 0.167, 0.24, 0.34, 0.45, 0.56, 0.67, 0.76, 0.82, 0.93, 1];
  if (level < 2) {
    faces(
      s,
      [0, 0.167, 0.68, 1].map((t) => {
        const [y, w] = rim(level, t);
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
  // Two closed leaves. The aperture is open through both sides and closes into a steel point.
  for (const half of [-1, 1]) {
    faces(
      s,
      stations.map((t) => {
        const [y, w] = rim(level, t);
        const slot = t > 0.167 && t < 0.76 ? Math.sin((Math.PI * (t - 0.167)) / 0.593) : 0;
        const hole = rich ? width[level] * (0.2 + 0.102 * (level - 3)) * slot : 0;
        const span = w - hole;
        const x = 0.034 * (1 - t ** 2);
        const tip = t >= 0.82;
        const trim = tip ? silver : rich ? glint : bevel;
        const field = tip ? steel : patina;
        const border = rich && !tip ? brass : bevel;
        return [
          y,
          [
            [half * hole, rich && t >= 0.167 && t <= 0.76 ? 0 : x, border],
            [half * (hole + span * 0.07), x * 0.7, trim],
            [half * (hole + span * 0.13), x, border],
            [half * (hole + span * 0.16), x, rich && !tip ? sea : bevel],
            [half * (hole + span * 0.47), x, field, 1.32],
            [half * (hole + span * 0.83), x * 0.7, field],
            [half * (w - span * 0.16), x * 0.68, border],
            [half * (w - span * 0.08), x * 0.28, rich ? trim : steel, 1.15],
            [half * w, 0, iron],
          ],
        ];
      }),
    );
  }
});

export function lance(level: number, material?: Material) {
  const model = weapon(spear(level, material), rim(level, 0), rim(level, 1));
  return { ...model, grip2: socket(model.root, "grip2", 0.286) };
}
