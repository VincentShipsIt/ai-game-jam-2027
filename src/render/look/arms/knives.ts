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
  steel,
  weapon,
} from "./forge";

const heel = 0.108;
// Enlarge the cutting surface for the chase camera. The hilt still fits the glove.
const bladeScale = 0.88;
const widthScale = 0.65;
const length = [0.72, 0.778, 0.83, 0.873, 0.925, 0.992];
const rise = [0.103, 0.139, 0.168, 0.188, 0.218, 0.252];
const breadth = [0.067, 0.079, 0.094, 0.099, 0.113, 0.131];

function edge(level: number, t: number): Mark {
  return [
    heel + length[level] * 2.2 * bladeScale * t,
    breadth[level] * 2 * widthScale * (1 - t ** 5) - rise[level] * 3.3 * bladeScale * t ** 2,
  ];
}

// The shell fans out across the spine. Each petal has its own raised brass lip.
function shell(s: Sculpt, level: number) {
  const count = level < 4 ? 3 : 5;
  const radius = 0.071 + 0.012 * (level - 3);
  for (let n = 0; n < count; n++) {
    const angle = (n - (count - 1) * 0.5) * 0.49 - 0.94;
    const size = radius * (1 - 0.09 * Math.abs(n - (count - 1) * 0.5));
    s.grid(10, 5, (u, _v, _i, j) => {
      const a = u * tau;
      const w = size * [0.1, 0.24, 0.31, 0.3, 0.22, 0][j];
      const l = size * [0, 0.52, 0.79, 0.93, 1.05, 1.1][j];
      const depth = [0.023, 0.033, 0.036, 0.034, 0.028, 0][j];
      return [
        [
          depth * Math.sin(a),
          0.094 + l * Math.cos(angle) - w * Math.cos(a) * Math.sin(angle),
          0.041 + l * Math.sin(angle) + w * Math.cos(a) * Math.cos(angle),
        ],
        [bronze, sea, "#76bfb2", brass, glint, bronze][j],
      ];
    });
  }
}

const blade = part((s, level) => {
  const rich = level >= 3;
  const bend = (y: number) => (rich ? 0.02 * (y / 0.11) ** 2 : 0);
  // The glove covers most of the wrap. Keep the raised seam visible at each end.
  binding(s, -0.105, 0.096, 0.022, 6, rich ? "#304562" : "#c89a64", bend);
  collar(s, -0.108, 0.024, 0.016, rich ? brass : leather, bend(-0.108));
  collar(s, 0.104, 0.028, 0.026, rich ? brass : patina, bend(0.104));
  if (rich) {
    collar(s, -0.11, 0.025, 0.009, sea, bend(-0.108));
    shell(s, level);
  } else {
    rivet(s, 0.105, 0, 0.026, 0.008);
    if (level > 0) collar(s, 0.089, 0.039 + level * 0.015, 0.011, brass);
  }

  const stations = [0, 0.055, 0.12, 0.19, 0.28, 0.4, 0.52, 0.64, 0.74, 0.83, 0.9, 0.96, 1];
  faces(
    s,
    stations.map((t) => {
      const [y, z] = edge(level, t);
      const wave = Math.exp(-((t - 0.155) ** 2) / 0.009);
      const root = 0.47 + 0.53 * (1 - Math.exp(-t * 18));
      const swell =
        level === 1
          ? 0.35 * Math.sin(t * Math.PI) ** 4
          : level === 2
            ? 0.4 * wave
            : rich
              ? 0.33 * wave
              : 0;
      const w =
        root *
        4.4 *
        widthScale *
        breadth[level] *
        (1 - t ** 6) *
        (0.68 + 0.37 * Math.sin(t * Math.PI) + swell);
      const spine = z - w;
      const seam = spine + w * (rich ? 0.28 + 0.24 * wave : 0.33);
      const x = 0.023 * (1 - t ** 3);
      const light = 1 + 0.32 * Math.sin(16 * t);
      if (level < 2) {
        return [
          y,
          [
            [spine, 0, iron],
            [spine + w * 0.18, x, "#273549"],
            [z - w * 0.22, x * 0.52, "#415671", light],
            [z - w * 0.22, x * 0.52, "#90aec3"],
            [z, 0, "#abc9dc"],
          ],
        ];
      }
      return [
        y,
        [
          [spine, 0, sea],
          [(seam + spine) / 2, x, rich ? "#72bfb3" : "#44526c", light],
          [seam, x, sea],
          [seam, x * 1.12, brass],
          [seam + 0.03 * w, x * 1.12, glint, 1.5],
          [seam + 0.03 * w, x * 1.12, bevel],
          [z - w * 0.17, x * 0.31, steel, light],
          [z, 0, silver, 1.07],
        ],
      ];
    }),
  );
});

export function knife(material: Material) {
  return blade(0, material);
}
export function knives(level: number, material?: Material) {
  const make = () => weapon(blade(level, material), edge(level, 0), edge(level, 1));
  return { left: make(), right: make() };
}
