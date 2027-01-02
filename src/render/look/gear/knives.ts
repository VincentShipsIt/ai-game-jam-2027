import type { Material } from "three";
import {
  binding,
  brass,
  bronze,
  collar,
  faces,
  glint,
  iron,
  type Mark,
  part,
  rivet,
  weapon,
} from "../arms/forge";
import { type Sculpt, tau } from "../sculpt";
import { type Kind, kinds } from "./kinds";

const heel = 0.108;
const length = [0.72, 0.778, 0.83, 0.873, 0.925, 0.992];
const rise = [0.103, 0.139, 0.168, 0.188, 0.218, 0.252];
type Profile = Parameters<typeof faces>[1][number][1];

function edge(level: number, t: number): Mark {
  return [heel + length[level] * t, (0.028 + 0.003 * level) * (1 - t * t) - rise[level] * t ** 3];
}

// The ring is fitted over a cut timber plug on both faces of the guard.
function plug(s: Sculpt, kind: Kind) {
  for (const side of [-1, 1])
    s.grid(14, 6, (u, _v, _i, j) => {
      const r = [0.072, 0.072, 0.062, 0.047, 0.042, 0.038, 0][j];
      return [
        [
          side * [0, 0.031, 0.045, 0.045, 0.037, 0.039, 0.043][j],
          0.147 + r * Math.cos(tau * u),
          -0.014 + r * Math.sin(tau * u),
        ],
        [bronze, bronze, glint, brass, iron, kind.crest, kind.face][j],
      ];
    });
}

function salt(s: Sculpt, kind: Kind, level: number) {
  for (const [start, end, peak] of [
    [0.013, 0.29, 0.097],
    [0.195, 0.48, 0.06],
    [0.406, 0.68, 0.038],
  ]) {
    for (const side of [-1, 1])
      s.grid(4, 3, (_u, _v, i, j) => {
        const t = start + (end - start) * [0, 0.21, 0.53, 0.74, 1][i];
        const [y, z] = edge(level, t);
        const back = z - width(level, t);
        const height = peak * [0.06, 0.43, 1, 0.32, 0.08][i];
        const x = [0, 0.03, 0.035, 0][j] * [0, 1, 0.94, 0.75, 0][i];
        return [
          [side * x, y + 0.014 * (j - 1), back + [0.017, 0.012, -height * 0.5, -height][j]],
          ["#524b50", "#b8b2ae", kind.crest, "#fffdf9"][j],
          i === 3 ? 0.69 : 1.04,
        ];
      });
  }
}

function width(level: number, t: number) {
  return (0.076 + 0.006 * level) * (1 - t ** 2.25) * (0.61 + 0.39 * (1 - Math.exp(-t * 24)));
}

function profile(kind: Kind, level: number, t: number): Profile {
  const [, z] = edge(level, t);
  const w = width(level, t);
  const back = z - w;
  const x = (0.015 + 0.001 * level) * (1 - t ** 3);
  const p: Profile = [
    [back, 0, iron],
    [back + 0.055 * w, x, kind.face],
  ];
  if (kind.id === "reed") {
    for (const offset of [0.28, 0.57]) {
      const lip = back + w * (offset + 0.088 * Math.sin(t * 7 + offset * 6));
      p.push(
        [lip - 0.08 * w, x * 1.08, kind.crest],
        [lip - 0.036 * w, x * 1.22, brass],
        [lip, x * 1.2, glint],
        [lip + 0.02 * w, x * 0.77, "#0b3846"],
      );
    }
  } else {
    p.push(
      [back + 0.21 * w, x * 1.06, kind.id === "timber" ? kind.crest : kind.face],
      [back + 0.32 * w, x, kind.face],
      [back + 0.35 * w, x, bronze],
      [back + 0.37 * w, x, "#203949"],
    );
  }
  p.push(
    [z - 0.31 * w, x * 0.84, "#284453"],
    [z - 0.3 * w, x * 0.83, brass],
    [z - 0.22 * w, x * 0.68, glint, 1.3],
    [z, 0, "#ecad61"],
  );
  return p;
}

function forge(kind: Kind) {
  const shape = part((s, level) => {
    const bend = (y: number) => 0.016 * (y / heel) ** 2;
    binding(s, -0.105, 0.096, 0.022, 8, kind.wrap, bend);
    collar(s, -0.108, 0.027, 0.016, brass, bend(-0.108));
    collar(s, 0.103, kind.id === "timber" ? 0.031 : 0.042, 0.023, brass);
    if (level >= 3) collar(s, -0.072, 0.024, 0.008, bronze, bend(-0.072));
    faces(
      s,
      [0, 0.045, 0.11, 0.21, 0.35, 0.5, 0.65, 0.78, 0.88, 0.95, 1].map((t) => [
        edge(level, t)[0],
        profile(kind, level, t),
      ]),
    );
    if (kind.id === "timber") plug(s, kind);
    if (kind.id === "salt") salt(s, kind, level);
    if (kind.id !== "reed")
      for (const t of [0.18, 0.34, 0.49]) {
        const [y, z] = edge(level, t);
        rivet(
          s,
          y,
          z - width(level, t) * 0.53,
          (0.015 + 0.001 * level) * (1 - t ** 3),
          0.011 + 0.0006 * level,
        );
      }
  });
  return (level: number, material?: Material) => {
    const make = () => weapon(shape(level, material), edge(level, 0), edge(level, 1));
    return { left: make(), right: make() };
  };
}

const pairs = new Map(kinds.map((kind) => [kind.id, forge(kind)]));
export function knives(id: Kind["id"], level: number, material?: Material) {
  return pairs.get(id)!(level, material);
}
