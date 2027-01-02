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
const length = [0.56, 0.643, 0.735, 0.825, 0.904, 0.992];
const rise = [0.035, 0.062, 0.105, 0.147, 0.194, 0.252];
const breadth = [0.062, 0.073, 0.085, 0.097, 0.113, 0.131];

function edge(level: number, t: number): Mark {
  return [heel + length[level] * t, breadth[level] * 0.44 * (1 - t * t) - rise[level] * t ** 3];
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
  binding(s, -0.105, 0.096, 0.022, rich ? 8 : 13, rich ? "#304562" : "#c89a64", bend);
  collar(s, -0.108, 0.024, 0.016, rich ? brass : leather, bend(-0.108));
  collar(s, 0.104, 0.028, 0.026, rich ? brass : patina, bend(0.104));
  if (rich) {
    collar(s, -0.11, 0.025, 0.009, sea, bend(-0.108));
    shell(s, level);
  } else {
    rivet(s, 0.105, 0, 0.026, 0.008);
    if (level > 0) collar(s, 0.089, 0.031 + level * 0.012, 0.011, brass);
  }

  const stations = [0, 0.055, 0.12, 0.19, 0.28, 0.4, 0.52, 0.64, 0.74, 0.83, 0.9, 0.96, 1];
  faces(
    s,
    stations.map((t) => {
      const [y, z] = edge(level, t);
      const wave = Math.exp(-((t - 0.155) ** 2) / 0.009);
      const root = 0.47 + 0.53 * (1 - Math.exp(-t * 18));
      const w =
        root *
        breadth[level] *
        (1 - t ** 2.25) *
        (0.88 + 0.21 * Math.sin(t * Math.PI) + (rich ? 0.33 * wave : 0));
      const spine = z - w;
      const seam = spine + w * (rich ? 0.28 + 0.24 * wave : level === 2 ? 0.29 : 0.174);
      const x = 0.014 * (1 - t ** 3);
      const light = 1 + 0.32 * Math.sin(16 * t);
      return [
        y,
        [
          [spine, 0, iron],
          [spine + 0.055 * w, x * 0.55, rich ? glint : "#364152"],
          [spine + 0.07 * w, x * 0.65, rich ? sea : "#465265"],
          [(seam + spine) / 2, x, rich ? "#72bfb3" : "#44526c", light],
          [seam, x, level >= 2 ? sea : bevel],
          [seam, x * 1.12, level >= 2 ? brass : bevel],
          [seam + 0.03 * w, x * 1.12, level >= 2 ? glint : bevel, 1.5],
          [seam + 0.032 * w, x, bevel],
          [z - w * 0.17, x * 0.31, steel, light],
          [z - w * 0.07, x * 0.13, silver, 1.16],
          [z, 0, "#435267"],
        ],
      ];
    }),
  );
});

export function knives(level: number, material?: Material) {
  const make = () => weapon(blade(level, material), edge(level, 0), edge(level, 1));
  return { left: make(), right: make() };
}
