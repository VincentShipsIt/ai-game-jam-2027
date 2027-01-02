import type { Material } from "three";
import {
  binding,
  brass,
  bronze,
  collar,
  faces,
  glint,
  type Mark,
  part,
  rivet,
  socket,
  weapon,
} from "../arms/forge";
import { type Sculpt, tau } from "../sculpt";
import { type Kind, kinds } from "./kinds";

const heel = 0.115;
const pommel = -0.374;
const gold = "#ffb14d";
const shadow = "#543220";
type Section = [y: number, spine: number, edge: number];
type Profile = Parameters<typeof faces>[1][number][1];
type Blade = {
  sections: Section[];
  corner: number;
  studs: Mark[];
  relief: (s: Sculpt, kind: Kind) => void;
};

function hilt(s: Sculpt, kind: Kind, level: number) {
  binding(s, -0.35, 0.09, 0.034, 12, kind.wrap);
  collar(s, -0.35, 0.049, 0.024);
  collar(s, 0.079, 0.053, 0.021, bronze);
  if (level >= 2) collar(s, -0.108, 0.039, 0.014);
  if (level >= 4) collar(s, -0.317, 0.043, 0.01);
  // A shallow bow with flared ends, folded over a dark bronze core.
  const rim: [number, number, string][] = [
    [0, -0.036, bronze],
    [0.061, -0.036, brass],
    [0.077, -0.026, glint],
    [0.079, -0.014, bronze],
    [0.079, 0.02, shadow],
    [0.075, 0.031, gold],
    [0.055, 0.038, glint],
    [0, 0.038, bronze],
  ];
  for (const side of [-1, 1]) {
    s.grid(12, rim.length - 1, (u, _v, i, j) => {
      const t = 2 * u - 1;
      const [x, y, c] = rim[j];
      return [
        [side * x, heel - 0.04 * t * t + y * (1 + 0.58 * t ** 4), 0.224 * t],
        i === 0 || i === 12 ? gold : c,
      ];
    });
    for (const sign of [-1, 1])
      s.grid(1, rim.length - 1, (u, _v, _i, j) => {
        const [x, y] = rim[j];
        return [[side * x * u, heel - 0.04 + y * 1.58, sign * 0.224], brass];
      });
  }
}

function crust(s: Sculpt, kind: Kind) {
  // Each fracture has a buried root, a projecting lip and an off-centre summit.
  const slabs = [
    [0.13, 0.42, -0.09, -0.395, 0.68],
    [0.28, 0.69, -0.117, -0.308, 0.45],
    [0.51, 0.88, -0.108, -0.295, 0.83],
    [0.72, 1.02, -0.098, -0.34, 0.69],
    [0.89, 1.31, -0.115, -0.266, 0.44],
    [1.11, 1.51, -0.102, -0.235, 0.64],
    [1.38, 1.65, -0.13, -0.205, 0.79],
  ];
  for (const [a, b, base, peak, lean] of slabs) {
    for (const side of [-1, 1]) {
      s.grid(4, 4, (_u, _v, i, j) => {
        const t = [0, lean * 0.57, lean, lean + 0.51 * (1 - lean), 1][i];
        const bottom = base + [-0.065, -0.02, 0, -0.038, -0.049][i];
        const top = Math.min(bottom - 0.022, peak + [0.064, 0.047, 0, 0.045, 0.077][i]);
        const z = bottom + (top - bottom) * [0, 0.12, 0.43, 0.83, 1][j];
        const x = [0, 0.081, 0.099, 0.063, 0][j] * [0, 1, 0.82, 0.92, 0][i];
        return [
          [side * x, a + (b - a) * t + (j - 2) * 0.012, z],
          ["#524b50", "#aba6a5", kind.crest, "#fffefa", kind.crest][j],
          0.88 + 0.2 * ((i + j) % 3),
        ];
      });
    }
  }
  for (const y of [0.64, 1.11])
    for (const side of [-1, 1]) {
      s.grid(4, 1, (_u, v, i) => [
        [
          side * [0.039, 0.061, 0.071, 0.061, 0.039][i],
          y + 0.039 * v + 0.014 * (i - 2),
          -0.012 - 0.156 * v,
        ],
        [shadow, brass, glint, gold, shadow][i],
      ]);
    }
}

function wheel(s: Sculpt) {
  // The lower arc clamps the timber on both cheeks. The upper arc is hollow.
  const profile: [number, number, string][] = [
    [0.207, 0, shadow],
    [0.207, 0.073, bronze],
    [0.19, 0.095, gold],
    [0.157, 0.095, "#ee8935"],
    [0.145, 0.082, glint],
    [0.145, 0, shadow],
  ];
  for (const side of [-1, 1])
    s.grid(28, profile.length - 1, (u, _v, _i, j) => {
      const [r, x, c] = profile[j];
      return [
        [side * x, 0.412 + r * Math.cos(tau * u), -0.155 + r * Math.sin(tau * u)],
        c,
        1.18 + 0.36 * Math.cos(tau * u * 3),
      ];
    });
}

function point(z: number): Section {
  return [Math.sqrt(2.25 ** 2 - z * z) + pommel, z, z];
}
const blades: Record<Kind["id"], Blade> = {
  salt: {
    sections: [
      [heel, -0.187, 0.176],
      [0.24, -0.191, 0.184],
      [0.52, -0.193, 0.211],
      [0.89, -0.177, 0.226],
      [1.19, -0.165, 0.222],
      [1.47, -0.152, 0.206],
      [1.56, -0.169, 0.126],
      [1.64, -0.158, 0.048],
      point(-0.19),
    ],
    corner: 1.47,
    studs: [
      [0.262, -0.069],
      [0.503, -0.068],
      [0.785, -0.066],
      [1.01, -0.062],
      [1.246, -0.059],
      [1.425, -0.058],
    ],
    relief: crust,
  },
  timber: {
    sections: [
      [heel, -0.16, 0.172],
      [0.35, -0.16, 0.18],
      [0.69, -0.156, 0.194],
      [1.03, -0.15, 0.202],
      [1.36, -0.141, 0.196],
      [1.48, -0.14, 0.187],
      [1.535, -0.181, 0.133],
      [1.66, -0.184, 0.011],
      point(-0.204),
    ],
    corner: 1.48,
    studs: [
      [0.665, -0.1],
      [0.85, -0.097],
      [1.04, -0.094],
      [1.23, -0.09],
      [1.412, -0.089],
    ],
    relief: wheel,
  },
  reed: {
    sections: [
      [heel, -0.145, 0.163],
      [0.2, -0.127, 0.159],
      [0.32, -0.139, 0.156],
      [0.51, -0.188, 0.155],
      [0.74, -0.224, 0.151],
      [0.96, -0.232, 0.145],
      [1.18, -0.215, 0.13],
      [1.29, -0.205, 0.113],
      [1.325, -0.18, 0.104],
      [1.377, -0.182, 0.087],
      [1.408, -0.21, 0.065],
      [1.54, -0.227, -0.02],
      [1.71, -0.262, -0.158],
      point(-0.318),
    ],
    corner: 1.29,
    studs: [
      [0.213, -0.08],
      [0.38, -0.11],
      [0.561, -0.15],
      [0.75, -0.176],
      [0.94, -0.184],
      [1.12, -0.183],
      [1.242, -0.178],
    ],
    relief: () => {},
  },
};

function section(kind: Kind, [y, back, edge]: Section, level: number): Profile {
  const w = edge - back;
  const x = 0.044 * Math.min(1, w / 0.29);
  const shine = 0.85 + level * 0.105 + 0.26 * Math.cos(y * 16);
  const p: Profile = [
    [back, 0, bronze],
    [back + 0.023 * w, x, kind.id === "timber" ? kind.crest : gold],
  ];
  if (kind.id === "reed") {
    const t = (y - heel) / 1.75;
    p.push([back + 0.042 * w, x, glint], [back + 0.043 * w, x, kind.face]);
    for (let i = 0; i < 3; i++) {
      const a = [0.239, 0.503, 0.715][i] + (0.55 - t) * 0.123 + 0.065 * Math.sin(7 * t + i * 1.65);
      const z = back + w * a;
      p.push(
        [z - 0.047 * w, x * 0.84, i === 0 ? kind.face : kind.crest],
        [z - 0.024 * w, x * 1.22, gold],
        [z, x * 1.25, glint, 1.5],
        [z + 0.008 * w, x * 0.77, "#0a3841"],
        [z + 0.053 * w, x * 0.89, i === 2 ? "#243c46" : "#138c99"],
      );
    }
  } else {
    const timber = kind.id === "timber";
    const seam = back + w * (timber ? 0.32 : 0.445);
    p.push(
      [back + w * 0.069, x * 1.22, timber ? kind.crest : kind.face],
      [seam - 0.054 * w, x * 1.22, kind.face],
      [seam - 0.036 * w, x * 1.25, timber ? shadow : gold],
      [seam, x * 1.25, timber ? bronze : glint],
      [seam + 0.013 * w, x, shadow],
      [seam + 0.021 * w, x, "#16303e"],
      [back + 0.65 * w, x * 0.94, "#335361", shine],
    );
  }
  p.push(
    [edge - 0.15 * w, x * 0.78, "#1d3540"],
    [edge - 0.141 * w, x * 0.78, gold],
    [edge - 0.126 * w, x * 0.76, glint, shine * 1.65],
    [edge - 0.115 * w, x * 0.72, "#c27936", shine],
    [edge, 0, "#ffe7b5", shine * 1.5],
  );
  return p;
}

function forge(kind: Kind) {
  const blade = blades[kind.id];
  const shape = part((s, level) => {
    hilt(s, kind, level);
    faces(
      s,
      blade.sections.map((row) => [row[0], section(kind, row, level)]),
    );
    blade.relief(s, kind);
    for (const [y, z] of blade.studs)
      rivet(s, y, z, kind.id === "reed" ? 0.042 : 0.054, 0.022 + level * 0.0015);
  });
  const edge = ([y, , z]: Section): Mark => [y, z];
  const corner = blade.sections.find((row) => row[0] === blade.corner)!;
  return (level: number, material?: Material) => {
    const model = weapon(
      shape(level, material),
      edge(blade.sections[0]),
      edge(corner),
      edge(blade.sections.at(-1)!),
    );
    return { ...model, grip2: socket(model.root, "grip2", -0.218) };
  };
}

const swords = new Map(kinds.map((kind) => [kind.id, forge(kind)]));
export function sword(id: Kind["id"], level: number, material?: Material) {
  return swords.get(id)!(level, material);
}
