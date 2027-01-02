import { Group, type Material } from "three";
import { type Sculpt, tau } from "../sculpt";
import { brass, bronze, glint, iron, leather, part, patina, sea, socket } from "./forge";

const back = 0.17;
const cord = ["#97603c", "#bb7844", "#d19a58", "#e5ac5c"];

// Cylindrical sections seen from the back (-Z). Increasing depth faces the viewer.
function turn(s: Sculpt, steps: number, profile: [radius: number, depth: number, color: string][]) {
  s.grid(steps, profile.length - 1, (u, _v, _i, j) => {
    const [r, d, color] = profile[j];
    return [[r * Math.sin(u * tau), r * Math.cos(u * tau), -d], color];
  });
}

function eye(s: Sculpt, x: number, y: number, r: number, gauge: number, color: string) {
  s.grid(16, 7, (u, v) => {
    const a = u * tau,
      b = v * tau;
    return [
      [
        x + (r + gauge * Math.cos(b)) * Math.sin(a),
        y + (r + gauge * Math.cos(b)) * Math.cos(a),
        -gauge * Math.sin(b),
      ],
      color,
      1 + 0.32 * Math.sin(b),
    ];
  });
}

const housing = part((s, variant) => {
  const level = Math.floor(variant / 4),
    cable = variant % 4;
  const h = 0.046 + level * 0.004;
  const r = 0.122 + 0.006 * level;
  const trim = level < 2 ? bronze : brass;
  // A continuous leather channel carries the line around the hips under the spool.
  s.grid(32, 9, (u, _v, _i, j) => {
    const a = u * tau;
    const inset = [0.03, 0.008, 0, 0, 0, 0, 0, 0.008, 0.03, 0.03][j];
    const y = h * [-0.76, -1, -0.92, -0.8, 0, 0.8, 0.92, 1, 0.76, -0.76][j];
    return [
      [(0.311 - inset) * Math.sin(a), y, back - (0.2 - inset) * Math.cos(a)],
      [
        leather,
        bronze,
        level === 3 ? glint : "#976747",
        leather,
        "#684735",
        leather,
        level === 3 ? glint : "#976747",
        bronze,
        leather,
        leather,
      ][j],
    ];
  });
  const gauge = 0.007 + cable * 0.0017;
  s.grid(96, 6, (u, v, i, j) => [
    [
      (0.317 + gauge * Math.cos(v * tau)) * Math.sin(u * tau),
      gauge * Math.sin(v * tau),
      back - (0.206 + gauge * Math.cos(v * tau)) * Math.cos(u * tau),
    ],
    cord[cable],
    (i + j) % 3 === 0 ? 0.34 : 1.04,
  ]);
  turn(s, 32, [
    [0, 0.013, leather],
    [r - 0.009, 0.013, bronze],
    [r, 0.024, trim],
    [r, 0.052, level >= 1 ? sea : bronze],
    [r, 0.068, trim],
    [r - 0.005, 0.074, brass],
    [0.111, 0.074, bronze],
    [0.105, 0.067, bronze],
    [0.105, 0.048, iron],
    [0, 0.048, leather],
  ]);
  if (level > 0)
    for (const side of [-1, 1]) {
      s.oval(groundMetal(level), [side * r, 0, -0.021], 0.038, 0.052, 0.022);
      for (const y of [-0.031, 0.031])
        s.oval(brass, [side * (r + 0.017), y, -0.038], 0.01, 0.01, 0.009, 6);
    }
  if (level === 3)
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12;
      s.oval(bronze, [0.122 * Math.sin(a), 0.122 * Math.cos(a), -0.074], 0.006, 0.006, 0.003, 5);
    }
});

function groundMetal(level: number) {
  return level > 1 ? sea : bronze;
}

const spool = part((s, level) => {
  // Three lays of hawser, recessed behind the wheel.
  for (let i = 0; i < 3; i++) {
    const r = 0.045 + i * 0.023;
    s.grid(36, 5, (u, v, j, k) => {
      const a = u * tau,
        b = (v - 0.5) * Math.PI;
      const radius = r + 0.012 * Math.sin(b);
      return [
        [radius * Math.sin(a), radius * Math.cos(a), -0.012 * Math.cos(b)],
        "#b17b45",
        (j + k) % 3 === 0 ? 0.32 : 0.86,
      ];
    });
  }
  turn(s, 32, [
    [0.096, 0.008, bronze],
    [0.108, 0.008, bronze],
    [0.108, 0.022, brass],
    [0.103, 0.026, glint],
    [0.097, 0.021, bronze],
    [0.096, 0.008, bronze],
  ]);
  for (let i = 0; i < 3; i++) {
    const a = (i * tau) / 3;
    s.grid(8, 6, (u, v, j) => {
      const x = u * 2 - 1;
      const r = 0.025 + 0.078 * v;
      const flare = Math.min(0.022 + 0.003 * level + 0.025 * (2 * v - 1) ** 2, r * 1.04);

      const angle = a + (Math.sign(x) * Math.abs(x) ** 0.48 * flare) / r;
      const d = [0.009, 0.025, 0.028, 0.027, 0.032, 0.027, 0.028, 0.025, 0.009][j];
      const tint = [
        bronze,
        brass,
        glint,
        sea,
        level > 1 ? "#5c9993" : patina,
        sea,
        glint,
        brass,
        bronze,
      ][j];
      return [[r * Math.sin(angle), r * Math.cos(angle), -d], tint];
    });
  }
  const cap = 0.028 + level * 0.003;
  turn(s, 18, [
    [cap, 0.011, bronze],
    [cap, 0.031, bronze],
    [cap - 0.004, 0.036, glint],
    [cap - 0.007, 0.038, bronze],
    [cap - 0.009, 0.044, brass],
    [0, 0.05, glint],
  ]);
  if (level > 0)
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3;
      s.oval(
        level === 3 ? glint : brass,
        [0.086 * Math.sin(a), 0.086 * Math.cos(a), -0.032],
        0.006 + 0.002 * level,
        0.006 + 0.002 * level,
        0.005,
        6,
      );
    }
});

const guide = part((s, level) => {
  eye(s, 0, 0, 0.035 + 0.002 * level, 0.01 + 0.001 * level, brass);
  s.oval(groundMetal(level), [0, -0.031, 0.021], 0.024, 0.019, 0.027);
});

const tackle = part((s, level) => {
  const wire = 0.007 + 0.0012 * level;
  s.sweep(cord[level], [
    [0, 0.119, 0.021, wire],
    [0, 0.119, 0, wire],
    [0, 0.103, -0.012, wire],
    [0, 0.089, -0.014, wire],
  ]);
  s.grid(6, 16, (u, v, i, j) => [
    [wire * Math.sin(u * tau), 0.009 + 0.081 * v, -0.014 + wire * Math.cos(u * tau)],
    cord[level],
    (i + j) % 3 === 0 ? 0.27 : 1.1,
  ]);
  s.sweep(cord[level], [
    [0, 0.016, -0.014, wire],
    [0, 0, 0, wire],
  ]);
  for (const y of [0.015, 0.027]) s.oval(bronze, [0, y, -0.012], wire * 1.5, 0.008, wire * 1.5);
  eye(s, 0, 0, 0.011, 0.005, brass);
  const reach = 0.085 + 0.011 * level;
  const color = level < 2 ? brass : glint;
  s.sweep(
    color,
    [
      [0, -0.007, 0, wire],
      [0, -reach * 0.56, 0, wire],
      [0.004, -reach * 0.74, 0, wire],
      [0.014, -reach * 0.86, 0, wire],
      [0.028, -reach * 0.9, 0, wire],
      [0.043, -reach * 0.87, 0, wire],
      [0.054, -reach * 0.75, 0, wire * 0.94],
      [0.057, -reach * 0.62, 0, wire * 0.76],
      [0.049, -reach * 0.39, 0, 0],
    ],
    8,
  );
  s.sweep(
    color,
    [
      [0.055, -reach * 0.62, 0, wire * 0.87],
      [0.037, -reach * 0.68, 0, 0],
    ],
    5,
  );
  if (level > 0) s.oval(level > 1 ? sea : bronze, [0, -0.027, 0], 0.014, 0.016, 0.014);
});

export type WinchLevels = { winch: number; cable: number; reel: number };

/** Place the origin at the back seam of the belt. Angle in radians from -Z toward +X. */
export function winch({ winch, cable, reel }: WinchLevels, material?: Material) {
  const root = new Group();
  root.add(housing(winch * 4 + cable, material));
  const drum = socket(root, "drum", 0, -0.06);
  drum.add(spool(reel, material));
  const ring = socket(root, "ring");
  ring.add(guide(winch, material));
  const rest = socket(ring, "rest", -0.119);
  const hook = tackle(cable, material);
  rest.add(hook);

  function setGuide(angle: number) {
    const c = Math.cos(angle),
      sn = Math.sin(angle);
    // Lift the traveller over the proud axle as it passes dead astern.
    const lift = 0.104 * Math.max(0, Math.min(1, (c - 0.77) / 0.15));
    ring.position.set((0.336 + lift) * sn, 0, back - (0.228 + lift) * c);
    ring.rotation.y = -angle;
  }
  setGuide(-0.77);
  return { root, drum, ring, rest, hook, setGuide };
}
