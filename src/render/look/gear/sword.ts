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
import { type Kind, kinds, swordLength } from "./kinds";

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
    [0.108, -0.026, glint],
    [0.109, -0.014, bronze],
    [0.109, 0.02, shadow],
    [0.105, 0.031, gold],
    [0.055, 0.038, glint],
    [0, 0.038, bronze],
  ];
  for (const side of [-1, 1]) {
    s.grid(12, rim.length - 1, (u, _v, i, j) => {
      const t = 2 * u - 1;
      const [x, y, c] = rim[j];
      return [
        [side * x, heel - 0.04 * t * t + y * (1 + 0.58 * t ** 4), (t < 0 ? 0.209 : 0.246) * t],
        i === 0 || i === 12 ? gold : c,
      ];
    });
    for (const sign of [-1, 1])
      s.grid(1, rim.length - 1, (u, _v, _i, j) => {
        const [x, y] = rim[j];
        return [[side * x * u, heel - 0.04 + y * 1.58, sign * (sign < 0 ? 0.209 : 0.246)], brass];
      });
  }
}

function crust(s: Sculpt, kind: Kind) {
  // Split planes meet at an offset crown. Each root sinks through the spine.
  for (const [a, b, base, peak, lean] of [
    [0.161, 0.61, -0.125, -0.445, 0.69],
    [0.43, 0.88, -0.139, -0.323, 0.83],
    [0.76, 1.21, -0.117, -0.396, 0.66],
    [1.08, 1.49, -0.13, -0.31, 0.84],
    [1.38, 1.86, -0.14, -0.262, 0.69],
  ]) {
    const outline = [
      [a, base - 0.077],
      [a + 0.09, base],
      [b - 0.11, base - 0.035],
      [b, base - 0.096],
      [b - 0.13, peak + 0.108],
      [a + (b - a) * lean, peak],
      [a + 0.088, peak + 0.115],
    ];
    for (const side of [-1, 1]) {
      s.grid(outline.length, 2, (_u, _v, i, j) => {
        const [y, z] = outline[i % outline.length];
        const mid = a + (b - a) * 0.49;
        const ridge = base + (peak - base) * 0.46;
        const f = [1, 0.77, 0][j];
        return [
          [side * [0, 0.115, 0.145][j], mid + f * (y - mid), ridge + f * (z - ridge)],
          j === 0 ? "#938888" : i % 3 === 0 ? "#cec9c6" : kind.crest,
          j === 2 ? 0.86 : 1.15,
        ];
      });
    }
  }
  for (const y of [0.715, 1.253])
    for (const side of [-1, 1]) {
      s.grid(4, 1, (_u, v, i) => [
        [
          side * [0.074, 0.105, 0.124, 0.105, 0.074][i],
          y + 0.039 * v + 0.014 * (i - 2),
          0.018 - 0.204 * v,
        ],
        [shadow, brass, glint, gold, shadow][i],
      ]);
    }
}

function wheel(s: Sculpt) {
  // The lower arc clamps the timber on both cheeks. The upper arc is hollow.
  const profile: [number, number, string][] = [
    [0.207, 0, shadow],
    [0.207, 0.113, bronze],
    [0.19, 0.135, gold],
    [0.157, 0.135, "#ee8935"],
    [0.145, 0.122, glint],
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
  return [Math.sqrt(swordLength ** 2 - z * z) + pommel, z, z];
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
      point(-0.22),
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
      point(-0.223),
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
      [1.54, -0.258, -0.069],
      [1.71, -0.327, -0.224],
      point(-0.41),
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
  const x = 0.082 * Math.min(1, w / 0.36);
  const shine = 0.85 + level * 0.105 + 0.26 * Math.cos(y * 16);
  const p: Profile = [
    [back, 0, gold],
    [back, x * 0.68, brass],
    [back + 0.035 * w, x, kind.id === "timber" ? kind.crest : gold],
  ];
  if (kind.id === "reed") {
    const t = (y - heel) / 1.75;
    p.push([back + 0.042 * w, x, glint], [back + 0.043 * w, x, kind.face]);
    for (let i = 0; i < 3; i++) {
      const a = [0.24, 0.457, 0.656][i] + (0.55 - t) * 0.104 + 0.048 * Math.sin(7 * t + i * 1.65);
      const z = back + w * a;
      p.push(
        [
          z - 0.047 * w,
          x * 1.14,
          i === 0 ? kind.face : kind.crest,
          0.76 + 0.35 * Math.sin(16 * y + i),
        ],
        [z - 0.024 * w, x * 1.22, gold],
        [z, x * 1.25, glint, 1.5],
        [z + 0.008 * w, x * 0.77, "#0a3841"],
        [z + 0.053 * w, x * 0.79, i === 2 ? "#243c46" : "#167980"],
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
    [edge - 0.21 * w, x * 0.84, "#1d3540"],
    [edge - 0.205 * w, x * 0.78, gold],
    [edge - 0.186 * w, x * 0.76, glint, shine * 1.65],
    [edge - 0.164 * w, x * 0.72, "#e69735", shine],
    [edge - 0.025 * w, x * 0.24, gold, shine],
    [edge, 0, glint, shine],
  );
  return p;
}

function forge(kind: Kind) {
  const blade = blades[kind.id];
  // Carry the extra mass on the blade, keeping the guard and both hands in place.
  const stretch = (y: number) => heel + (y - heel) * 1.13;
  const sections: Section[] = blade.sections.map(([y, back, edge]) => {
    if (back === edge) return [y, back, edge];
    const swell = Math.min(1, (y - heel) * 4, (edge - back) / 0.28);
    return [stretch(y), back - 0.023 * swell, edge + 0.097 * swell];
  });
  const shape = part((s, level) => {
    hilt(s, kind, level);
    faces(
      s,
      sections.map((row) => [row[0], section(kind, row, level)]),
    );
    blade.relief(s, kind);
    for (const [y, z] of blade.studs)
      rivet(s, stretch(y), z - 0.008, kind.id === "reed" ? 0.079 : 0.1, 0.022 + level * 0.0015);
  });
  const edge = ([y, , z]: Section): Mark => [y, z];
  const corner = sections.find((row) => row[0] === stretch(blade.corner))!;
  return (level: number, material?: Material) => {
    const model = weapon(
      shape(level, material),
      edge(sections[0]),
      edge(corner),
      edge(sections.at(-1)!),
    );
    return { ...model, grip2: socket(model.root, "grip2", -0.218) };
  };
}

const swords = new Map(kinds.map((kind) => [kind.id, forge(kind)]));
export function sword(id: Kind["id"], level: number, material?: Material) {
  return swords.get(id)!(level, material);
}
