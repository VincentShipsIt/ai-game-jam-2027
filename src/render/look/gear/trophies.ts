import type { Material } from "three";
import { brass, bronze, glint, part } from "../arms/forge";
import { type Sculpt, tau } from "../sculpt";
import { type Kind, kinds } from "./kinds";

const copper = "#c26d33";
const torn = "#70402c";
const dark = "#263949";

// A broken knuckle plate. Each station follows the same diagonal fracture
// from the exposed bronze underneath to the salt on top.
function shell(s: Sculpt, kind: Kind) {
  const stations = [
    [-0.328, -0.39, -0.005],
    [-0.283, -0.311, 0.073],
    [-0.201, -0.32, 0.216],
    [-0.124, -0.233, 0.285],
    [-0.072, -0.213, 0.302],
    [0.012, -0.24, 0.269],
    [0.067, -0.178, 0.3],
    [0.152, -0.116, 0.282],
    [0.202, -0.124, 0.298],
    [0.262, -0.082, 0.27],
    [0.319, 0.032, 0.311],
  ];
  const section: [number, number, string][] = [
    [0, -0.065, torn],
    [0, 0.019, copper],
    [0.045, 0.102, brass],
    [0.18, 0.13, copper],
    [0.216, 0.093, torn],
    [0.236, 0.107, kind.face],
    [0.47, 0.128, dark],
    [0.52, 0.118, "#455563"],
    [0.72, 0.09, kind.face],
    [0.755, 0.119, "#aca69e"],
    [0.9, 0.129, kind.crest],
    [1, 0.048, "#fffffc"],
    [0.98, -0.095, "#d1cbc8"],
    [0.73, -0.112, dark],
    [0.26, -0.127, kind.face],
    [0, -0.065, torn],
  ];
  s.grid(stations.length - 1, section.length - 1, (_u, _v, i, j) => {
    const [x, base, top] = stations[i];
    const [f, z, color] = section[j];
    const middle = i > 0 && i < stations.length - 1;
    const crack = middle ? 0.018 * Math.sin(17 * i + 5 * (j % 15)) : 0;
    const depth = middle ? 1 : 0.13;
    return [
      [x + 0.069 * (f - 0.5) + crack, base + (top - base) * f + crack, z * depth + crack],
      color,
      0.88 + 0.28 * Math.sin(i * 21 + j * 6),
    ];
  });
  for (const end of [0, stations.length - 1]) {
    const [x, base, top] = stations[end];
    s.grid(1, section.length - 1, (u, _v, _i, j) => {
      const [f, z, c] = section[j];
      return [[x + 0.069 * (f - 0.5), base + (top - base) * f, z * 0.13 * u], c, 0.7];
    });
  }
}

function ring(s: Sculpt, kind: Kind) {
  // Two torn ends leave a through-gap below the timber. Neither end is capped flat.
  function arc(from: number, to: number, steps: number) {
    s.grid(steps, 10, (t, u, i, j) => {
      const a = from + (to - from) * t,
        b = u * tau;
      const tear = Math.min(1, Math.min(t, 1 - t) * steps * 0.62);
      const noise = Math.sin(i * 132.2 + (j % 10) * 17) * 0.013;
      const r =
        0.293 +
        0.014 * Math.sin(a * 5) +
        (0.118 + 0.009 * Math.sin(a * 9)) * Math.cos(b) * tear +
        noise * tear;
      const z = (0.126 * Math.sin(b) + noise) * tear;
      return [
        [-0.046 + r * Math.cos(a), r * Math.sin(a) * 1.06, z],
        j < 2 || j > 8 ? copper : j === 2 ? "#ec9746" : j < 5 ? "#ad572b" : torn,
        0.91 + 0.33 * Math.sin(3 * i + 5 * j),
      ];
    });
  }
  arc(-0.11, 4.73, 31);
  arc(4.99, 6.62, 12);
  // A split pier beam with three jagged ends wedged into the fracture.
  for (let n = 0; n < 3; n++) {
    const x = 0.127 + 0.048 * n;
    s.grid(6, 4, (u, _v, i, j) => {
      const angle = u * tau;
      const r = [0, 0.029, 0.046, 0.039, 0][j];
      const y = [-0.274 + 0.048 * n, -0.16, 0.078, 0.294 - 0.019 * n, 0.334 - 0.023 * n][j];
      return [
        [
          x + 0.384 * y + r * Math.cos(angle),
          y + (0.012 * Math.sin(2 * (i % 6)) * r) / 0.04,
          0.089 + 0.019 * n + r * Math.sin(angle),
        ],
        i % 3 === 0 ? kind.face : kind.crest,
        j === 4 ? 1.67 : 0.96,
      ];
    });
  }
}

function shutter(s: Sculpt, kind: Kind) {
  // Fold three tapered ribs around a shared root. The bronze is exposed along
  // each broken lip and the three ribs meet at a single drawn-out tip.
  for (let n = 0; n < 3; n++) {
    s.grid(12, 8, (t, _v, i, j) => {
      const f = [0, 0.04, 0.16, 0.47, 0.86, 1, 0.91, 0.35, 0][j];
      const depth = [0, 0.051, 0.056, 0.073, 0.036, 0.012, -0.037, -0.044, 0][j];
      const spread = (1 - t) * (0.34 + 1.18 * Math.sin(t * 2.59));
      const x = -0.287 + 0.706 * t + 0.039 * (f - n) * spread;
      const y =
        -0.22 +
        0.41 * t +
        0.269 * t ** 6 +
        0.033 * Math.sin(t * 5.2) +
        (1.02 - n + 1.16 * f) * spread * 0.216;
      const wear = 0.006 * Math.sin(i * 19 + n * 7) * spread;
      const tint = [
        bronze,
        glint,
        kind.crest,
        kind.crest,
        kind.face,
        brass,
        bronze,
        kind.face,
        bronze,
      ][j];
      return [
        [x, y + wear, (i === 0 ? 0 : depth + 0.032 * n) * spread],
        i < 2 ? copper : tint,
        0.89 + 0.18 * Math.sin(i * 7.9 + j),
      ];
    });
  }
  for (let n = 0; n < 3; n++) {
    s.sweep(
      n === 1 ? brass : copper,
      [
        [-0.16, -0.089 - 0.04 * n, 0.02, 0],
        [-0.196, -0.118 - 0.04 * n, 0.023, 0.069],
        [-0.326 + 0.055 * n, -0.178 - 0.062 * n, 0.01, 0.067],
        [-0.404 + 0.099 * n, -0.238 - 0.063 * n, 0.04, 0.038],
        [-0.443 + 0.171 * n, -0.348 - 0.051 * (n % 2), 0.032, 0],
      ],
      6,
    );
  }
}

const shapes: Record<Kind["id"], (s: Sculpt, k: Kind) => void> = {
  salt: shell,
  timber: ring,
  reed: shutter,
};
const pieces = new Map(kinds.map((kind) => [kind.id, part((s) => shapes[kind.id](s, kind))]));

// Raw salvage has no forged trim or quality upgrades.
export function trophy(id: Kind["id"], material?: Material) {
  const mesh = pieces.get(id)!(0, material);
  mesh.name = `${id}-trophy`;
  return mesh;
}
