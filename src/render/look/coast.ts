import {
  AdditiveBlending,
  DoubleSide,
  Group,
  type Material,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";
import { type Box, random } from "../../sim/boxes";
import type { Giant } from "../../sim/giant";
import { SKY } from "../shapes";
import { Sculpt, tau } from "./sculpt";

const chalk = "#eee3cc",
  shale = "#8d9395",
  flint = "#626970",
  moss = "#647454";

/** Round only the corners of the collision footprint. */
export function coastRadius(a: number, power: number) {
  return (Math.abs(Math.sin(a)) ** power + Math.abs(Math.cos(a)) ** power) ** (-1 / power);
}

/** Sea haze builds near the waterline and clears within climbing distance. */
let wetChalk: MeshStandardMaterial | undefined;
function seaMist(stone: MeshStandardMaterial) {
  if (wetChalk) return wetChalk;
  wetChalk = stone.clone();
  wetChalk.onBeforeCompile = (shader) => {
    shader.uniforms.mistColor = { value: SKY };
    shader.vertexShader =
      "varying float mist;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      vec3 cliff = (modelMatrix * vec4(transformed, 1.)).xyz;
      mist = smoothstep(18., 125., length(mvPosition.xyz)) *
        (1. - smoothstep(-16., 57., cliff.y + 3.5 * sin(cliff.x * .21)));`,
      );
    shader.fragmentShader =
      "uniform vec3 mistColor; varying float mist;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `outgoingLight = mix(outgoingLight, mistColor, .88 * mist);
      #include <opaque_fragment>`,
      );
  };
  return wetChalk;
}

/** Run a continuous band of turf and fractured chalk down to the sea. */
function headland(s: Sculpt, part: Box, side: number, slope: number, rand: () => number) {
  const h = part.half;
  // Section through the cliff, starting at the centre of its grassy top.
  const beds: [number, number, string][] = [
    [0, 1, moss],
    [0.68, 1, "#7c8849"],
    [0.96, 1, moss],
    [1, 0.84, "#526343"],
    [1, 0.75, chalk],
    [1, 0.48, "#d5d1bd"],
    [0.98, -0.13, "#a9aba4"],
    [1, -0.31, shale],
    [0.95, -0.81, "#798692"],
    [0.78, -1, "#637582"],
    [0.17, -1, "#5b6976"],
    [-0.92, -0.92, flint],
    [-1, -0.5, shale],
    [-1, 0.76, chalk],
    [-0.91, 1, moss],
    [0, 1, moss],
  ];
  const cuts = Array.from({ length: 73 }, () => rand());
  s.grid(cuts.length + 1, beds.length - 1, (_, _v, col, j) => {
    const i = Math.max(0, Math.min(cuts.length - 1, col - 1));
    const u = i / (cuts.length - 1);
    if (col === 0 || col > cuts.length) return [[side * (2 * u - 1) * h.x, 0, 0], shale];
    const [z, y, color] = beds[j];
    const seam = cuts[i];
    const tilt = Math.sin(17 * u) * 0.54 + Math.sin(39 * u) * 0.36;
    const x = (2 * u - 1) * h.x;
    const ledge = 0.6 * Math.sin(x * 0.27) + 0.43 * Math.cos(x * 0.76);
    const depth = z * (h.z + 0.28 * ledge + 0.33 * seam - 0.32);
    const height = y * h.y + (y < 0 ? 4.1 * (seam - 0.5) + tilt * 2 : tilt * 0.27);
    const foot = u > 0.61 && j > 3;
    return [
      [side * (x + (1 - y) * (1.32 + tilt)), height, depth],
      foot ? (y < -0.3 ? "#778693" : "#b2babc") : color,
      0.73 + 0.33 * seam + 0.12 * Math.sin(j * 3 + u * 13),
    ];
  });
  for (let i = 0; i < 38; i++) {
    const x = h.x * (-0.96 + (1.58 * (i + rand())) / 38);
    const w = 1.3 + 2.4 * rand();
    const z = h.z - w * 0.81;
    s.sweep(
      i % 4 ? "#c4c3b9" : shale,
      [
        [side * x, h.y - 1.58, z - 0.63 * w, w * 0.47],
        [side * (x + 0.4), h.y - 3, z, w * 0.92],
        [side * (x + 1.6), 1.1 + 4 * rand(), z + 0.34, w * 0.76],
        [side * (x + 2.6), -h.y + 4 * rand(), z - 1.2, 0],
      ],
      4,
    );
  }
  // Sparse clumps run along the broken skyline, leaving a broad climbable strip.
  for (let i = 0; i < 21; i++) {
    const x = side * h.x * (-0.96 + 1.49 * ((i + rand()) / 21));
    const z = (i % 4 === 0 ? -0.67 : 0.59) * h.z + 1.5 * rand();
    const r = 2.4 + rand() * 2;
    s.oval(i % 3 ? moss : "#465a4a", [x, h.y - 0.54, z], r * 1.67, 1.8 + rand() * 1.8, r, 5);
    pine(s, x, z, 3.2 + rand() * 4.8, rand, h.y, side * slope);
  }
}

/** Shelves run from the nape into both upper arms, cupping the bell from behind. */
function shoulder(s: Sculpt, part: Box, side: number, rand: () => number) {
  const h = part.half;
  s.grid(20, 12, (u, v) => {
    const a = u * tau;
    const t = 2 * v - 1;
    const r = coastRadius(a, 3) * (1 - t ** 4) ** 0.36;
    const bed = 0.93 + 0.07 * Math.cos(5 * a + 3 * t) + 0.06 * rand();
    return [
      [side * t * h.x, h.y * r * Math.cos(a) * bed, h.z * r * Math.sin(a) * bed - t * 3],
      Math.cos(a) < -0.44 ? shale : Math.cos(a) > 0.84 ? moss : chalk,
      0.74 + rand() * 0.32,
    ];
  });
  for (let i = 0; i < 3; i++) {
    const x = side * (-7 + 7 * i + rand() * 2);
    s.oval(moss, [x, h.y - 1, 3], 5, 1.72, 4, 5);
    pine(s, x, 3, 3 + rand() * 3, rand, h.y);
  }
  for (let i = 0; i < 5; i++) {
    const y = 6 - i * 2.55 + rand();
    const z = 10.3 - 0.11 * y * y;
    s.sweep(
      i % 2 ? "#c5c6bf" : chalk,
      [
        [side * -13, y - 0.44, z + 1, 0],
        [side * (-6 - rand() * 3), y + 1.2, z + rand() * 3, 2.08],
        [side * (rand() * 7 - 3), y + rand() * 2, z - 1.4, 2 + rand()],
        [side * 8, y - 2.64, z - 4.6, 2.53],
        [side * 12.5, y - 3, z - 6, 0],
      ],
      6,
    );
  }
}

export function coastline(part: Box, g: Giant, material: MeshStandardMaterial) {
  const s = new Sculpt(),
    h = part.half;
  const rand = random(31 + g.parts.indexOf(part));
  const ridge = part === g.ridge,
    torso = part === g.torso;
  const foot = g.foot.includes(part),
    hand = g.hand.includes(part);
  const hill = ridge || part === g.back || g.haunches.includes(part);
  const large = hill || torso;
  if (g.arches.includes(part)) {
    const crest = part.name.startsWith("rib");
    s.grid(10, 14, (u, v) => {
      const x = 2 * v - 1,
        a = u * tau;
      const r = 0.89 + 0.26 * x * x + 0.12 * Math.sin(5 * a + 11 * v);
      return [
        [x * h.x, h.y * (r * Math.cos(a) + 0.81 * (1 - x * x)), h.z * r * Math.sin(a)],
        Math.cos(a) < -0.35 ? flint : crest ? chalk : shale,
        0.77 + rand() * 0.28,
      ];
    });
    return s.mesh(seaMist(material));
  }
  if (g.flanks.includes(part)) {
    headland(s, part, g.flanks.indexOf(part) ? 1 : -1, g.flankAngle, rand);
    return terrain(s, seaMist(material));
  }
  if (g.shoulders.includes(part)) {
    shoulder(s, part, g.shoulders.indexOf(part) ? 1 : -1, rand);
    return terrain(s, material);
  }
  const cols = large ? 48 : 32;
  const rows = large ? 10 : 9;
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
      const r = coastRadius(a, torso ? 3.1 : ridge ? 3.6 : 6);
      const cut =
        (edge ? 1.1 : 0) + 0.38 * phase + 0.55 * (0.5 - chip) + (seam < 0.15 ? 0.54 : -0.15);
      const waist = torso ? 0.99 - 0.17 * y * y + 0.04 * y : 1;
      const x = cap ? 0 : Math.sin(a) * (r * h.x - cut) * waist;
      const z = cap ? 0 : Math.cos(a) * (r * h.z - cut) * (torso ? 1 - 0.09 * y * y : 1);
      const height =
        y * h.y +
        (edge ? 0.45 * y : 0) +
        (cap ? 0 : 0.45 * phase + (chip - 0.5) * 0.54) +
        (torso && y < 0 ? (1.45 + 1.37 * Math.sin(3 * a)) * y * y : 0);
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
    const trees = g.haunches.includes(part) ? 6 : 12;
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
  if (!hill) return s.mesh(material);
  const mesh = terrain(s, material);
  mesh.castShadow = !g.haunches.includes(part);
  return mesh;
}

function terrain(s: Sculpt, material: Material) {
  const mesh = s.mesh(material);
  const pos = mesh.geometry.attributes.position,
    uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.43) / 9, (pos.getZ(i) + pos.getY(i) * 0.62) / 9);

  return mesh;
}

function pine(
  s: Sculpt,
  x: number,
  z: number,
  h: number,
  rand: () => number,
  base: number,
  slope = 0,
) {
  const first = s.vertexCount;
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
  if (slope) s.tilt(first, x, base, slope);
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
  const flame = fire.mesh(
    new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, fog: false }),
  );
  group.add(shell.mesh(material), flame, lamp);
  return { group, lamp, flame };
}
