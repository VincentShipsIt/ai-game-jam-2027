import { Group, type Material, MathUtils, Vector3 } from "three";
import { type Sculpt, tau } from "../sculpt";
import { brass, bronze, glint, iron, leather, part, patina, sea, socket } from "./forge";

const back = 0.17;
// The belt seam remains the rig origin. The casing and rotating drum share the left mounting plate.
const mountX = 0.165,
  mountY = 0.068,
  mountZ = -0.032;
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

const hip = 0.69;
const approach = 0.53,
  cross = 0.84;

// The cable leaves the channel on two short guides and runs along the static rim between them.
function outlet(at: Vector3, level: number, sn: number, c: number, over: number) {
  const arc = Math.PI * MathUtils.smoothstep(sn, 0.12, 0.68);
  const rim = 0.13 + 0.0025 * level;
  at.set(
    MathUtils.lerp(0.317 * sn, mountX - rim * Math.cos(arc), over),
    over * (mountY + rim * Math.sin(arc)) + 0.2 * (1 - c) * over * (1 - over),
    MathUtils.lerp(back - 0.206 * c, mountZ - 0.078, over),
  );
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
      [
        (0.311 - inset) * Math.sin(a) - mountX,
        y - mountY,
        back - (0.2 - inset) * Math.cos(a) - mountZ,
      ],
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
      (0.317 + gauge * Math.cos(v * tau)) * Math.sin(u * tau) - mountX,
      gauge * Math.sin(v * tau) - mountY,
      back - (0.206 + gauge * Math.cos(v * tau)) * Math.cos(u * tau) - mountZ,
    ],
    cord[cable],
    (i + j) % 3 === 0 ? 0.34 : 1.04,
  ]);
  const at = new Vector3();
  for (const side of [-1, 1]) {
    const path: [number, number, number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const sector = MathUtils.lerp(approach, cross, i / 10);
      const a = hip + side * Math.acos(sector);
      outlet(at, level, Math.sin(a), Math.cos(a), MathUtils.smoothstep(sector, approach, cross));
      path.push([at.x - mountX, at.y - mountY, at.z - mountZ, 0.01]);
    }
    s.sweep(bronze, path);
  }
  // Leather saddle bridges the curve of the belt and the flat back of the casing.
  s.oval(leather, [0, -0.045, 0.025], 0.118, 0.081, 0.063, 12);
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

// The free span changes length independently as the guide passes the casing.
const feed = part((s, level) => {
  const radius = 0.007 + level * 0.0017;
  s.grid(6, 18, (u, v, i, j) => [
    [radius * Math.sin(u * tau), v, radius * Math.cos(u * tau)],
    cord[level],
    (i + j) % 3 === 0 ? 0.34 : 1.04,
  ]);
});
const up = new Vector3(0, 1, 0);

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
  const frame = housing(winch * 4 + cable, material);
  frame.position.set(mountX, mountY, mountZ);
  root.add(frame);
  const drum = socket(root, "drum", mountY, mountZ - 0.06);
  drum.position.x = mountX;
  drum.add(spool(reel, material));
  const ring = socket(root, "ring");
  ring.add(guide(winch, material));
  const rest = socket(ring, "rest", -0.119);
  const hook = tackle(cable, material);
  rest.add(hook);

  const line = feed(cable, material);
  const direction = new Vector3();
  root.add(line);

  function setGuide(angle: number) {
    const c = Math.cos(angle),
      sn = Math.sin(angle);
    // The guide travels outboard of the drum and rises clear of the lantern bail.
    const over = MathUtils.smoothstep(Math.cos(angle - hip), approach, cross);
    ring.position.set((0.336 + 0.156 * over) * sn, 0.129 * over, back - (0.228 + 0.232 * over) * c);
    ring.rotation.y = -angle;
    // Pick up the line from the belt channel, following the fixed upper rim past the moving wheel.
    outlet(line.position, winch, sn, c, over);
    direction.subVectors(ring.position, line.position);
    line.scale.y = direction.length();
    line.quaternion.setFromUnitVectors(up, direction.normalize());
    // Pivot the stowed hook about the eye, keeping the barb clear of the bail.
    const swing = 1.05 * over;
    rest.rotation.x = swing;
    rest.position.set(0, -0.119 * Math.cos(swing), -0.119 * Math.sin(swing));
  }
  setGuide(-0.77);
  return { root, drum, ring, rest, hook, setGuide };
}
