import {
  AdditiveBlending,
  DoubleSide,
  Group,
  type Material,
  MeshBasicMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";
import { type Box, random } from "../../sim/boxes";
import type { Giant } from "../../sim/giant";
import { Sculpt, tau } from "./sculpt";

const chalk = "#eee3cc",
  shale = "#8d9395",
  flint = "#626970",
  moss = "#647454";

/** Round only the corners of the collision footprint. */
export function coastRadius(a: number, power: number) {
  return (Math.abs(Math.sin(a)) ** power + Math.abs(Math.cos(a)) ** power) ** (-1 / power);
}

export function coastline(part: Box, g: Giant, material: Material) {
  const s = new Sculpt(),
    h = part.half;
  const rand = random(31 + g.parts.indexOf(part));
  const ridge = part === g.ridge,
    torso = part === g.torso;
  const foot = g.foot.includes(part),
    hand = g.hand.includes(part);
  const hill = ridge || part === g.back || g.flanks.includes(part) || g.haunches.includes(part);
  const large = hill || torso;
  if (g.arches.includes(part)) {
    const crest = part.name.startsWith("rib");
    s.grid(10, 14, (u, v) => {
      const x = 2 * v - 1,
        a = u * tau;
      const r = 0.87 + 0.29 * x * x + 0.09 * Math.sin(5 * a + 11 * v);
      return [
        [x * h.x, h.y * (r * Math.cos(a) + 0.81 * (1 - x * x)), h.z * r * Math.sin(a)],
        Math.cos(a) < -0.35 ? flint : crest ? chalk : shale,
        0.77 + rand() * 0.28,
      ];
    });
    return s.mesh(material);
  }
  if (g.stacks.includes(part)) {
    const sign = g.stacks.indexOf(part) ? 1 : -1;
    s.grid(18, 9, (u, v) => {
      const r = Math.min(1, 0.15 + v * 1.6) * (0.92 + 0.12 * Math.sin(6 * u * tau) + 0.09 * rand());
      return [
        [
          h.x * Math.sin(u * tau) * r - sign * (1 - v) * 1.3,
          h.y * (v * 2 - 1) + (rand() - 0.5) * 3,
          h.z * r * Math.cos(u * tau),
        ],
        v < 0.35 ? flint : shale,
        0.68 + rand() * 0.36,
      ];
    });
    return s.mesh(material);
  }
  const cols = large ? 60 : 32;
  const rows = large ? 12 : 9;
  const seams = Array.from({ length: cols }, () => rand());
  const chips = Array.from({ length: cols * (rows + 5) }, () => rand());
  // A chipped outer crust with deep vertical seams and sloping beds of sediment.
  s.grid(
    cols,
    rows + 4,
    (u, v, i, j) => {
      const a = u * tau;
      const seam = seams[i % cols];
      const chip = chips[j * cols + (i % cols)];
      const y = Math.min(1, Math.max(0, (j - 2) / rows)) * 2 - 1;
      const edge = j < 2 || j > rows + 2;
      const cap = j === 0 || j === rows + 4;
      const phase = Math.sin(a * 5 + y * 3);
      const r = coastRadius(a, large ? 8 : 6);
      const cut =
        (edge ? 1.1 : 0) + 0.38 * phase + 0.55 * (0.5 - chip) + (seam < 0.15 ? 0.54 : -0.15);
      const x = cap ? 0 : Math.sin(a) * (r * h.x - cut);
      const z = cap ? 0 : Math.cos(a) * (r * h.z - cut);
      const height =
        y * h.y + (edge ? 0.45 * y : 0) + (cap ? 0 : 0.45 * phase + (chip - 0.5) * 0.54);
      const cave = torso && z < -3 && y < 0.52;
      const light = (0.59 + seam * 0.43 + chip * 0.2) * (y < -0.78 ? 0.66 : 1);
      const color = cave
        ? "#364351"
        : hill && v > 0.86
          ? moss
          : y < -0.7
            ? shale
            : seam < 0.23
              ? "#afb0a8"
              : chalk;
      const inset =
        torso && z > 8 ? 12 * Math.max(0, 1 - (x / 11.9) ** 4 - ((height + 5) / 9.3) ** 4) : 0;
      return [[x, height, z - inset], color, light];
    },
    large ? 8 : 4,
  );
  if (hill) {
    // Wind scours the edge into separate vertical chalk faces under the turf.
    for (let i = 0; i < 32; i++) {
      const x = ((i % 16) + rand()) / 8 - 1;
      const z = i < 16 ? 1 : -1;
      const px = x * (h.x - 2);
      const pz = z * (h.z - 0.65 - Math.abs(x) ** 6 * 2.7);
      const w = h.x * (0.045 + 0.054 * rand());
      s.sweep(
        i % 4 ? chalk : shale,
        [
          [px, h.y, pz - z, w * 0.79],
          [px - 1, h.y - 1, pz, w],
          [px - 1, -1 - rand() * 3, pz, w * 0.76],
          [px - 3, -h.y - rand() * 2, pz - z * 2, 0],
        ],
        5,
      );
    }
    const trees = g.haunches.includes(part) ? 9 : ridge ? 13 : 18;
    for (let i = 0; i < trees; i++) {
      const x = (rand() - 0.5) * 1.84 * h.x,
        z = (i % 2 ? (rand() - 0.5) * 1.7 : 0.79 + rand() * 0.14) * h.z;
      const size = 1.6 + rand() * 3.2;
      s.oval(i % 3 ? moss : "#49594b", [x, h.y - 0.14, z], size, 1.27, size * 0.82, 5);
      pine(s, x, z, 2.4 + rand() * 4.6, rand, h.y - 0.1);
    }
  } else if (torso) {
    s.sweep(
      shale,
      [
        [0, 6, 13, 7.4],
        [0, 9, 18, 6.6],
        [0, 10, 22, 5.6],
      ],
      12,
    );
  } else if (hand || foot) {
    const side = part === g.hand[0] ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * h.x * 0.46;
      const length = 1 - Math.abs(i - 1.4) * 0.17;
      if (hand)
        s.sweep(
          chalk,
          [
            [x, 1, 6, 2.3],
            [x, -1, 10, 1.9],
            [x * 1.14, -4, 12, 1.6],
            [x * 1.1, -9 * length, 12, 1.4],
            [x * 0.96, -12 * length, 10, 1],
            [x * 0.9, -12 * length, 8, 0],
          ],
          8,
        );
      else s.oval(i % 2 ? chalk : "#c9c6b9", [x, -0.4, 11.2], 2.35, 3.8, 2.9, 7);
    }
    if (hand)
      s.sweep(
        shale,
        [
          [-side * 5, 1, 0, 3],
          [-side * 9, 0, 4, 2.2],
          [-side * 10, -3, 6, 1.6],
          [-side * 9, -6, 6, 0],
        ],
        8,
      );
  } else {
    // Round knuckles overlap the next bone even at full flexion.
    for (const side of [-1, 1]) {
      s.oval("#c9c7bb", [0, side * (h.y - 1), 0], h.x + 0.4, h.x * 0.83, h.z + 0.35, 11);
      for (let i = 0; i < 9; i++) {
        const a = (tau * i) / 9;
        const x = Math.sin(a) * h.x,
          z = Math.cos(a) * h.z;
        s.sweep(
          i % 3 ? chalk : "#b4b1a7",
          [
            [x * 0.6, side * (h.y + 1.6), z * 0.6, 0],
            [x * 0.84, side * (h.y - 1), z * 0.84, 1.8],
            [x * 0.93, side * (h.y - 4), z * 0.93, 1.2],
            [x * 0.85, side * h.y * 0.31, z * 0.85, 0],
          ],
          5,
        );
      }
    }
  }
  const mesh = s.mesh(material);
  if (hill) {
    const pos = mesh.geometry.attributes.position,
      uv = mesh.geometry.attributes.uv;
    for (let i = 0; i < pos.count; i++)
      uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.43) / 9, (pos.getZ(i) + pos.getY(i) * 0.62) / 9);
    mesh.castShadow = !g.haunches.includes(part);
  }
  return mesh;
}

function pine(s: Sculpt, x: number, z: number, h: number, rand: () => number, base: number) {
  s.sweep(
    "#393e36",
    [
      [x, base, z, 0.21],
      [x + h * 0.08, base + h * 0.48, z, 0.15],
      [x - h * 0.23, base + h * 0.87, z, 0.09],
      [x - h * 0.55, base + h, z, 0],
    ],
    5,
  );
  for (let i = 0; i < 5; i++) {
    const y = h * (0.42 + i * 0.135),
      dx = h * ((i % 2 ? 0.14 : -0.24) - i * 0.078),
      dz = (rand() - 0.5) * h * 0.41;
    s.sweep(
      "#333d36",
      [
        [x - h * 0.04 * i, base + y - 0.5, z, 0.1],
        [x + dx, base + y, z + dz, 0.04],
      ],
      4,
    );
    const w = h * (0.16 + rand() * 0.14);
    s.loft(
      i % 2 ? "#293f39" : "#354b40",
      [
        [base + y - h * 0.068, 0, 0, x + dx, z + dz],
        [base + y, w, h * 0.16, x + dx, z + dz],
        [base + y + h * 0.14, 0, 0, x + dx - h * 0.082, z + dz],
      ],
      6,
    );
  }
}

export function halo(map: Texture, size: number, color: string) {
  const glow = new Sprite(
    new SpriteMaterial({
      map,
      color,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  );
  glow.scale.setScalar(size);
  return glow;
}

/** A continuous bell with a recessed, tapering opening. All light is local to the aperture. */
export function bell(material: Material, map: Texture) {
  const group = new Group(),
    shell = new Sculpt(),
    fire = new Sculpt();
  const rings = [
    [-12, 0, 0],
    [-11, 2.5, 0.18],
    [-9, 4.85, 0.68],
    [-6, 5.8, 1.2],
    [-3, 6.6, 1.55],
    [0, 7, 1.36],
    [4, 7.3, 0.75],
    [7, 7, 0.16],
    [9, 6.3, 0],
    [11, 4.7, 0],
    [12, 0, 0],
  ];
  shell.grid(36, rings.length - 1, (u, _v, _i, j) => {
    const [y, r, gap] = rings[j];
    const a = u * tau;
    const radius = r * coastRadius(a, 3.5);
    const x = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    return [
      [x + (u < 0.5 ? 1 : -1) * gap * Math.max(0, 1 - Math.abs(x) / 5), y, z],
      chalk,
      0.93 + 0.07 * Math.cos(8 * a),
    ];
  });
  for (const side of [-1, 1]) {
    shell.grid(2, 7, (u, _v, _i, j) => {
      const [y, r, gap] = rings[j];
      return [
        [side * gap * (1 - u * 0.68), y, r - u * 1.32],
        u === 0 ? shale : flint,
        u === 0 ? 0.8 : 0.21,
      ];
    });
  }
  fire.grid(4, 7, (u, _v, _i, j) => {
    const [y, r, gap] = rings[j];
    return [[(u * 2 - 1) * gap * 0.61, y, r - 0.67], u === 0.5 ? "#fffac3" : "#ff9b1e"];
  });
  const lamp = halo(map, 8, "#ff9f21");
  lamp.position.set(0, -2, 7.7);
  lamp.scale.x = 5;
  lamp.scale.y = 14;
  group.add(
    shell.mesh(material),
    fire.mesh(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, fog: false })),
    lamp,
  );
  return { group, lamp };
}
