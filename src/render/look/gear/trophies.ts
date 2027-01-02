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
    [-0.321, -0.283, 0.072],
    [-0.271, -0.349, 0.132],
    [-0.19, -0.316, 0.206],
    [-0.121, -0.247, 0.257],
    [-0.05, -0.229, 0.257],
    [0.018, -0.249, 0.257],
    [0.04, -0.195, 0.318],
    [0.154, -0.148, 0.318],
    [0.202, -0.153, 0.318],
    [0.267, -0.092, 0.296],
    [0.309, -0.035, 0.285],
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
  // Cut both cheeks from the same thick block, keeping the top terraces flat.
  function sample(i: number, j: number): [number, number, number] {
    const [x, base, top] = stations[i];
    const [f, z] = section[j];
    const crack = f > 0.89 ? 0 : 0.016 * Math.sin(17 * i + 5 * (j % (section.length - 1)));
    const depth = i === 0 || i === stations.length - 1 ? 1.31 : 1.75;
    return [
      x + 0.088 * (f - 0.5) + crack,
      base + (top - base) * f + crack - z * 0.38,
      z * depth + crack,
    ];
  }
  s.grid(stations.length - 1, section.length - 1, (_u, _v, i, j) => [
    sample(i, j),
    section[j][2],
    0.93 + 0.26 * Math.sin(i * 21 + j * 6),
  ]);
  for (const i of [0, stations.length - 1]) {
    const [x, base, top] = stations[i];
    s.grid(1, section.length - 1, (u, _v, _i, j) => [
      u ? sample(i, j) : [x, (base + top) / 2, 0],
      section[j][2],
      0.72,
    ]);
  }
}

function ring(s: Sculpt, kind: Kind) {
  // Both ends follow the same slant across the section. The offset leaves
  // a narrow crack through the metal even where the broken edges interlock.
  const sides = 12,
    steps = 40;
  function rim(t: number, i: number, j: number): [number, number, number] {
    const b = (j / sides) * tau;
    const cut = -0.294 * Math.cos(b) + 0.03 * Math.sin(5 * b);
    const a = 4.94 + 0.033 + t * (tau - 0.066) + cut * Math.max(0, 1 - Math.min(t, 1 - t) * 4);
    const noise = 0.011 * Math.sin((i % steps) * 132.2 + (j % sides) * 17);
    const r =
      0.293 + 0.014 * Math.sin(a * 5) + (0.118 + 0.009 * Math.sin(a * 9)) * Math.cos(b) + noise;
    return [-0.046 + r * Math.cos(a), r * Math.sin(a) * 1.06, 0.126 * Math.sin(b) + noise];
  }
  s.grid(steps, sides, (t, _u, i, j) => [
    rim(t, i, j),
    j < 2 || j > 9 ? copper : j === 2 ? "#ec9746" : j < 6 ? "#ad572b" : torn,
    0.91 + 0.33 * Math.sin(3 * i + 5 * j),
  ]);
  for (const end of [0, 1]) {
    s.grid(1, sides, (u, _v, _i, j) => [
      u ? rim(end, end * steps, j) : [0.02 + (end ? -0.014 : 0.014), -0.298, 0],
      torn,
    ]);
  }
  // A split pier beam with three jagged ends wedged into the fracture.
  for (let n = 0; n < 3; n++) {
    const x = 0.139 + 0.047 * n;
    s.grid(6, 4, (u, _v, i, j) => {
      const angle = u * tau;
      const r = [0, 0.029, 0.046, 0.029, 0][j];
      const y = [-0.274 + 0.048 * n, -0.16, 0.078, 0.234 - 0.012 * n, [0.333, 0.392, 0.298][n]][j];
      return [
        [
          x + 0.384 * y + r * Math.cos(angle) + (j === 4 ? (n - 1) * 0.025 : 0),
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
  const normalZ = Math.sqrt(1 - 0.721 ** 2);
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
      // Seat the ribs behind the socket floor so none protrude into the bore.
      const z = (i === 0 ? 0 : depth + 0.032 * n) * spread;
      const inset = Math.max(
        0,
        0.091 - 0.51 * (x + 0.248) - 0.51 * (y + wear + 0.199) + normalZ * (z - 0.051),
      );
      return [
        [x + 0.51 * inset, y + wear + 0.51 * inset, z - normalZ * inset],
        i < 2 ? copper : tint,
        0.89 + 0.18 * Math.sin(i * 7.9 + j),
      ];
    });
  }
  // A single torn socket, with the mouth pitched toward the viewer.
  const lip = [
    0.018, -0.009, 0.026, 0.004, 0.012, -0.018, 0.027, 0.006, -0.009, 0.021, -0.014, 0.016, 0.005,
    -0.011,
  ];
  const wall: [number, number, string][] = [
    [-0.12, 0, bronze],
    [-0.12, 0.08, bronze],
    [-0.063, 0.138, copper],
    [0.045, 0.144, copper],
    [0.091, 0.168, brass],
    [0.096, 0.125, copper],
    [0.063, 0.107, torn],
    [-0.043, 0.093, "#352722"],
    [-0.079, 0, "#261b1a"],
  ];
  s.grid(lip.length, wall.length - 1, (u, _v, i, j) => {
    const [d, r, c] = wall[j];
    const tear = lip[i % lip.length] * (j === 4 || j === 5 ? 1 : 0.14);
    const x = (r + tear * 0.46) * Math.cos(u * tau),
      y = r * Math.sin(u * tau);
    const z = d + (r === 0 ? 0 : tear);
    return [
      [
        -0.248 + Math.SQRT1_2 * x + 0.49 * y - 0.51 * z,
        -0.199 - Math.SQRT1_2 * x + 0.49 * y - 0.51 * z,
        0.051 + 0.721 * y + normalZ * z,
      ],
      c,
      0.92 + 0.23 * Math.cos(23 * u),
    ];
  });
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
