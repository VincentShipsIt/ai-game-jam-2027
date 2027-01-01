import { DoubleSide, Group, type Material, MeshBasicMaterial } from "three";
import { random } from "../../sim/boxes";
import { smooth } from "../../sim/giant";
import type { Keelpicker } from "../../sim/keelpicker";
import { Sculpt, tau } from "./sculpt";

const violet = "#6d547a",
  black = "#231a2b",
  worn = "#c59880",
  plum = "#46354e";
type Section = [z: number, width: number, height: number, y: number];

// The plates telescope toward the bill. A dark return under each chipped, sun-bleached edge
// keeps the overlaps legible even on the side in shadow.
function scute(s: Sculpt, sections: Section[], seed: number, sweep = 0, sides = 32) {
  const rand = random(seed);
  const lip = sections.length - 3;
  const chips = Array.from({ length: sides }, () => rand() ** 4);
  s.grid(
    sides,
    sections.length - 1,
    (u, v, i, j) => {
      const a = tau * u,
        c = Math.cos(a),
        b = Math.sin(a);
      const [z, w, h, y] = sections[j];
      const cut = chips[i % sides];
      const rim = j === lip;
      const ridge = 1 + 0.025 * Math.cos(7 * a + v) + 0.014 * Math.cos(13 * a) - 0.022 * cut;
      const edge = Math.max(0, 1 - Math.abs(j - lip) * 0.45);
      const light = (0.77 + rand() * 0.32) * (0.88 + 0.24 * c) * (j === 0 ? 0.52 : 1);
      return [
        [
          b * w * ridge,
          y + c * h * ridge,
          z + edge * (sweep * (c - 0.6 * Math.cos(3 * a)) - cut * 0.68),
        ],
        j > lip ? black : rim ? (cut > 0.72 ? worn : "#aa8185") : c < -0.25 ? plum : violet,
        light,
      ];
    },
    Math.max(1, sections[1][1] / 3),
  );
}

export function mantle(material: Material) {
  const s = new Sculpt();
  for (let n = 0; n < 4; n++) {
    const z = -24 + n * 10,
      w = [14, 17, 17, 15][n],
      h = [10, 12, 12, 11][n];
    scute(
      s,
      [
        [z - 4, 0, 0, 0],
        [z, w * 0.86, h * 0.9, 0],
        [z + 5, w, h, 0],
        [z + 10, w, h, 0],
        [z + 12, w * 1.03, h * 1.02, 0],
        [z + 12.28, w, h, 0],
        [z + 11, w * 0.88, h * 0.87, 0],
        [z + 11, 0, 0, 0],
      ],
      90 + n,
      2.4,
    );
  }
  return s.mesh(material);
}

export function leg(material: Material, fore: boolean) {
  const s = new Sculpt(),
    w = fore ? 8.5 : 9.5;
  s.oval(black, [0, 0, 0], w * 0.94, 16, w * 0.94, 16);
  for (const sign of [-1, 1]) s.oval(plum, [0, sign * 10, 0], w * 0.84, 6, w * 0.84, 16);
  const start = s.vertexCount;
  const count = fore ? 6 : 4,
    step = 21 / count;
  for (let i = 0; i < count; i++) {
    const z = -11 + i * step,
      r = w * (0.94 + 0.08 * Math.sin((i * 3) / count) - (0.09 * i) / count);
    scute(
      s,
      [
        [z - 1, r * 0.78, r * 0.78, 0],
        [z, r * 0.93, r * 0.93, 0],
        [z + step * 0.67, r, r, 0],
        [z + step, r * 1.015, r * 1.015, 0],
        [z + step + 0.26, r, r, 0],
        [z + step + 0.21, r * 0.86, r * 0.86, 0],
        [z + step - 0.1, 0, 0, 0],
      ],
      167 + i,
      0.72,
      20,
    );
  }
  // Turn the collar stack onto the bone's long axis. The joint caps already run along Y.
  const m = s.mesh(material);
  const p = m.geometry.attributes.position;
  for (let i = start; i < p.count; i++) p.setXYZ(i, p.getX(i), -p.getZ(i), p.getY(i));
  m.geometry.computeVertexNormals();
  return m;
}

export function claw(material: Material, side: number) {
  const s = new Sculpt();
  scute(
    s,
    [
      [-15, 0, 0, 0],
      [-13, 9, 3.8, 0],
      [-9, 11.8, 4.4, 0],
      [-2, 12, 4.6, 0],
      [2, 11.6, 4.5, 0],
      [3, 11.9, 4.5, 0],
      [3.22, 11.7, 4.4, 0],
      [2.8, 11, 3.7, 0],
      [2, 0, 0, 0],
    ],
    61,
    1.3,
  );
  const toes: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 5.82,
      end = 15 - 0.86 * (i - 1.5) ** 2 + side * x * 0.07;
    const first = s.vertexCount;
    scute(
      s,
      [
        [-4, 0, 0, 0],
        [-2, 3.3, 4, 0],
        [4, 3.1, 4.42, 0],
        [7, 2.95, 4.35, 0],
        [9, 2.94, 4.22, 0],
        [9.2, 2.91, 4, 0],
        [8.95, 2.8, 3.8, 0],
        [8, 0, 0, 0],
      ],
      41 + i,
      0.52,
      16,
    );
    s.grid(16, 6, (u, v, k, j) => {
      const [z, r, h, y] = [
        [6, 2.8, 4, 0],
        [9, 2.9, 4, 0],
        [11, 2.71, 4, -0.14],
        [end - 1, 2.6, 3.6, -0.78],
        [end, 2.1, 2.8, -1.7],
        [end + 0.35, 1.62, 1.7, -2.83],
        [end + 0.26, 0, 0, -3.3],
      ][j];
      return [
        [r * Math.sin(tau * u) - side * v * v * 0.74, y + h * Math.cos(tau * u), z],
        j > 3 ? "#a77a64" : k % 4 === 0 ? "#715060" : plum,
        0.78 + 0.23 * Math.cos(tau * u),
      ];
    });

    // The four roots meet under the heel. Translate only this toe.
    toes.push([first, s.vertexCount, x]);
  }
  const m = s.mesh(material),
    p = m.geometry.attributes.position;
  for (const [a, b, x] of toes) for (let i = a; i < b; i++) p.setX(i, p.getX(i) + x);
  return m;
}

/** One continuous arched plate, folding back under itself along both saws. */
function bill(s: Sculpt, lower: boolean) {
  const rand = random(lower ? 414 : 513);
  const profile = [
    [0, 1],
    [0.25, 0.98],
    [0.48, 0.9],
    [0.7, 0.76],
    [0.85, 0.57],
    [0.96, 0.29],
    [1, 0.08],
    [0.99, 0],
    [0.94, -0.04],
    [0.87, 0.05],
    [0.79, 0.24],
    [0.6, 0.41],
    [0.36, 0.5],
    [0, 0.54],
  ];
  const rows = 42;
  for (const side of [-1, 1]) {
    const teeth = Array.from({ length: rows + 1 }, (_, j) =>
      j % 3 === 1 ? 1.1 + rand() * 1.25 : rand() * 0.43,
    );
    s.grid(
      profile.length - 1,
      rows,
      (_u, t, i, j) => {
        const [x, y] = profile[i],
          tip = t ** 5,
          root = (1 - t) ** 4;
        const w = (lower ? 11.8 : 12.75) * (1 - 0.18 * t - 0.82 * tip);
        const edge = lower ? -5.6 + 5 * root + 1.5 * tip : 2.48 - 3.85 * root - 5.3 * tip;
        const h = (lower ? -4.6 : 7.6) * (1 - tip);
        const tooth = teeth[j] * Math.max(0, 1 - Math.abs(i - 8) * 0.36) * (1 - root) * (1 - tip);
        const z = -10 + t * (lower ? 31 : 34) - x * x * (2 + tip * 2) * (1 - tip);
        const chip = x * (1 - tip) * (rand() - 0.5) * 0.32;
        return [
          [side * w * x, edge + h * y + (lower ? 1 : -1) * tooth + chip, z + chip],
          i >= 10 ? black : i === 8 || i === 7 ? worn : i === 6 ? "#986d6c" : lower ? plum : violet,
          0.68 + rand() * 0.54,
        ];
      },
      2,
    );
  }
}

export function beak(material: Material) {
  const group = new Group(),
    face = new Sculpt(),
    jaw = new Sculpt(),
    eyes = new Sculpt(),
    splinters = new Sculpt(),
    rand = random(813);
  face.oval(black, [0, -0.8, -13], 12.2, 9.3, 14, 24);
  bill(face, false);
  bill(jaw, true);
  for (let i = 0; i < 3; i++) {
    const z = -27 + i * 7,
      w = 13.7 - i * 0.23;
    scute(
      face,
      [
        [z - 2, 0, 0, 0],
        [z, w * 0.91, 9, 0],
        [z + 4, w, 10.4, 0],
        [z + 8, w, 10.25, 0.32],
        [z + 9, w * 1.02, 10, 0.23],
        [z + 9.3, w, 9.94, 0.22],
        [z + 8.8, w * 0.89, 9, 0],
        [z + 7, 0, 0, 0],
      ],
      180 + i,
      2.4,
    );
  }
  for (const side of [-1, 1]) {
    const x = side * 12.23;
    face.oval(black, [x, 2, -3.8], 1.3, 2.5, 3.55, 14);
    eyes.oval("#ffeacf", [x + side * 0.54, 2, -3.8], 1.32, 1.39, 1.61, 18);
    eyes.oval("#ffffff", [x + side * 1.78, 2.53, -3.46], 0.12, 0.24, 0.29);
    for (const top of [-1, 1]) {
      face.sweep(
        top > 0 ? violet : "#775669",
        [
          [side * 11, 2 + top * 2.7, -12, 2],
          [side * 13.1, 2 + top * 2.1, -7, 1.34],
          [side * 13.3, 2 + top * 1.92, -4.1, 0.71],
          [side * 12.8, 1.7 + top * 1.1, -1.81, 0.65],
          [side * 11.4, 1.16, 1.9, 0.26],
        ],
        10,
      );
    }
    jaw.sweep(
      plum,
      [
        [side * 9, 0, -14, 2.6],
        [side * 11, -1, -7, 2.4],
        [side * 11, -4.5, -1, 1.83],
        [side * 10, -6, 5, 0.82],
        [side * 8, -7, 11, 0.16],
      ],
      10,
    );
  }
  // A bite of shattered pier, with long fresh fibres left at the breaks.
  for (let i = 0; i < 24; i++) {
    const x = (rand() - 0.5) * 13,
      y = -3.9 + rand() * 3.9,
      z = 6 + rand() * 14;
    const dx = (rand() - 0.5) * 4,
      dy = rand() * 2.2 - 1;
    const r = 0.41 + rand() * 0.76;
    splinters.sweep(
      i % 3 ? "#906147" : "#ca9766",
      [
        [x, y, -9, r],
        [x + dx, y + dy, z - 3, r],
        [x + dx + 0.45, y + dy, z, r * 0.72],
        [x + dx + 0.54, y + dy - 0.29, z + rand() * 4, 0],
      ],
      5,
    );
    for (let j = 0; j < 3; j++) {
      const a = x + dx + rand() - 0.5;
      splinters.sweep(
        "#e2b37c",
        [
          [a, y + dy, z - 1, 0.24],
          [a + rand() - 0.5, y + dy + rand() - 0.5, z + rand() * 4, 0],
        ],
        4,
      );
    }
  }
  const pupil = eyes.mesh(new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
  pupil.castShadow = false;
  const pivot = new Group(),
    lower = jaw.mesh(material),
    wood = splinters.mesh(material);
  pivot.position.z = -9;
  lower.position.z = wood.position.z = 9;
  pivot.add(lower, wood);
  group.add(face.mesh(material), pivot, pupil);
  return {
    group,
    draw(g: Keelpicker, time: number) {
      const t = g.clock,
        eating = g.mood === "eat";
      const bite = eating || g.mood === "bite",
        impact = eating ? 2 : 1.6;
      const snap = bite
        ? smooth(t / 0.9) -
          2.4 * smooth((t - impact + 0.28) / 0.28) +
          1.4 * smooth((t - impact - 0.3) / 0.95)
        : 0;
      pupil.visible = g.mood !== "dead";
      pivot.rotation.x = g.lying ? -0.073 : 0.014 * Math.sin(time * 1.9) + snap * 0.117;
      wood.scale.z = eating
        ? 0.68 + 0.44 * smooth((t - 1.7) / 0.36) - 0.44 * smooth((t - 2.2) / 1.8)
        : 0.68;
    },
  };
}
