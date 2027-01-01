import {
  AdditiveBlending,
  type BufferGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Box, random } from "../../sim/boxes";
import type { Giant } from "../../sim/giant";
import { SKY } from "../shapes";
import { arm, palm } from "./limbs";
import { type Point, Sculpt, tau } from "./sculpt";
import { strata } from "./strata";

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
export function seaMist(stone: MeshStandardMaterial) {
  if (wetChalk) return wetChalk;
  wetChalk = stone.clone();
  wetChalk.onBeforeCompile = (shader) => {
    shader.uniforms.mistColor = { value: SKY };
    shader.vertexShader =
      "varying float mist;\n" +
      shader.vertexShader.replace(
        "#include <project_vertex>",
        `#include <project_vertex>
      vec4 local = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        local = instanceMatrix * local;
      #endif
      vec3 cliff = (modelMatrix * local).xyz;
      mist = smoothstep(18., 125., length(mvPosition.xyz)) *
        (1. - smoothstep(-16., 57., cliff.y + 3.5 * sin(cliff.x * .21)));`,
      );
    shader.fragmentShader =
      "uniform vec3 mistColor; varying float mist;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `// Cool reflected light under the trees and the warm lantern glass.
         outgoingLight += diffuseColor.rgb * vec3(.23,.29,.34) * (1.-smoothstep(52.,115.,length(vViewPosition)));
         outgoingLight += max(vColor.r-1.6,0.)*vec3(1.,.48,.085);
         outgoingLight = mix(outgoingLight, mistColor, .88 * mist);
      #include <opaque_fragment>`,
      );
  };
  return wetChalk;
}

/** Scalloped edges curl under the plates. Keep the gold lip bright against the recess. */
function scales(
  s: Sculpt,
  start: number,
  end: number,
  count: number,
  rand: () => number,
  at: (x: number, t: number) => Point,
  edge = 0,
) {
  const fold: [number, number, string][] = [
    [0, -1.7, "#372e2b"],
    [0, 0.13, "#997243"],
    [0.016, 0.22, "#fff1c1"],
    [0.07, 0.23, "#ffc669"],
    [0.092, 0.16, "#ffe3a2"],
    [0.1, 0, "#564330"],
    [0.13, 0, "#326d6c"],
    [0.35, 0, "#5e9586"],
    [0.37, 0, "#152b32"],
    [0.39, 0.06, "#bcad71"],
    [0.62, 0, "#4c8d86"],
    [1, 0, "#325c59"],
  ];
  s.grid(count * 4, fold.length - 1, (u, _v, i, j) => {
    const [t, d, c] = fold[j];
    const wave = 1 - ((i % 4) / 2 - 1) ** 2;
    const p = at(start + (end - start) * u, t + 0.18 * wave * (1 - t));
    const offset = d + 0.22 * wave - (i === 0 || i === count * 4 ? 1.6 : 0);
    if (edge) p[0] += edge * offset;
    else p[2] += offset;
    // Patina collects in the joints between neighbouring scales.
    if (i % 4 === 0 && j > 6) return [p, "#1c4340", 0.69];
    return [p, j > 6 && rand() < 0.16 ? "#928d68" : c, j < 6 ? 1.38 : 0.79 + 0.57 * rand()];
  });
}
/** Run a continuous band of turf and fractured chalk down to the sea. */
function headland(
  s: Sculpt,
  detail: Sculpt,
  part: Box,
  side: number,
  slope: number,
  rand: () => number,
) {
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
    [-1, -0.22, "#bac5bd"],
    [-0.965, -0.19, "#445058"],
    [-0.985, 0.38, "#718182"],
    [-1, 0.46, "#bcc6b9"],
    [-0.975, 0.49, "#344b51"],
    [-1, 0.76, chalk],
    [-0.91, 1, moss],
    [0, 1, moss],
  ];
  const cuts = Array.from({ length: 43 }, () => rand());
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
  for (let i = 0; i < 25; i++) {
    const x = h.x * (-0.96 + (1.28 * (i + rand())) / 25);
    const w = 1.3 + 2.4 * rand();
    const z = h.z - w * 0.81;
    detail.sweep(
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
  // The widest break in the scales leaves the portal behind the twin falls clear.
  for (const [from, to] of [
    [-94, -61],
    [-44, -22],
    [-18, 23],
  ]) {
    scales(detail, from, to, Math.ceil((to - from) / 12), rand, (x, t) => [
      side * x,
      2.1 + t * 9.1,
      h.z + 1.25 - 5 * t ** 5,
    ]);
  }
  // The cut side is walked and swung along. Keep a wide lane between the cuts.
  for (let i = 0; i < 17; i++) {
    const x = side * (-89 + (i + rand()) * 6.5);
    const z = -h.z + 4.1 + rand() * 5.6;
    scrub(detail, x, h.y, z, rand);
    if (rand() < 0.57) pine(detail, x, z, 2.1 + rand() * 2.6, rand, h.y - 0.22, side * slope);
  }
}

/** Shelves run from the nape into both upper arms, cupping the bell from behind. */
function shoulder(s: Sculpt, detail: Sculpt, part: Box, side: number, rand: () => number) {
  const h = part.half;
  s.grid(16, 10, (u, v) => {
    const a = u * tau;
    const t = 2 * v - 1;
    const r = coastRadius(a, 3) * (1 - t ** 4) ** 0.36;
    const bed = 0.92 + 0.04 * Math.cos(5 * a + 3 * t) + 0.04 * rand();
    return [
      [side * t * h.x, h.y * r * Math.cos(a) * bed, h.z * r * Math.sin(a) * bed - t * 3],
      Math.cos(a) < -0.44 ? shale : Math.cos(a) > 0.84 ? moss : chalk,
      0.74 + rand() * 0.32,
    ];
  });
  scales(detail, -12, 12, 4, rand, (x, t) => [
    side * x,
    -2 + 10.43 * t - 3.7 * (x / h.x) ** 6,
    13.65 - (3 * x) / h.x - 9.6 * t ** 5 - 4.4 * (x / h.x) ** 4,
  ]);
}

// These twelve boxes move as one. Keep the cliff in a single shadow draw.
// Fine ledges and plants receive shadows but don't duplicate that silhouette.
export function cliffs(g: Giant, stone: MeshStandardMaterial) {
  const parts = new Set([g.ridge, g.back, ...g.haunches, ...g.flanks, ...g.arches, ...g.shoulders]);
  const rock: BufferGeometry[] = [],
    dressing: BufferGeometry[] = [];
  const mist = seaMist(stone);
  for (const part of parts) {
    const detail = new Sculpt();
    const geometry = coastline(part, g, stone, detail).geometry;
    const pos = geometry.attributes.position;
    const bed = new Float32BufferAttribute(new Float32Array(pos.count * 4), 4);
    // A cartway follows the long axis of each of the four slopes.
    const axis = g.flanks.includes(part) ? -1 : g.haunches.includes(part) ? 1 : 0;
    for (let i = 0; i < pos.count; i++)
      bed.setXYZW(i, pos.getX(i), pos.getY(i) - part.half.y, pos.getZ(i), axis);
    geometry.setAttribute("bed", bed);
    const relative = new Matrix4().makeRotationFromQuaternion(
      g.torso.quat.clone().invert().multiply(part.quat),
    );
    relative.setPosition(g.torso.toLocal(part.pos, new Vector3()));
    rock.push(geometry.applyMatrix4(relative));
    if (detail.vertexCount) dressing.push(terrain(detail).applyMatrix4(relative));
  }
  const bank = new Mesh(mergeGeometries(rock), strata(mist));
  const trim = new Mesh(mergeGeometries(dressing), mist);
  bank.castShadow = bank.receiveShadow = trim.receiveShadow = true;
  const group = new Group();
  group.add(bank, trim);
  return { parts, group };
}

export function coastline(
  part: Box,
  g: Giant,
  material: MeshStandardMaterial,
  detail = new Sculpt(),
) {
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
    s.grid(8, 12, (u, v) => {
      const x = 2 * v - 1,
        a = u * tau;
      const r = 0.89 + 0.26 * x * x + 0.12 * Math.sin(5 * a + 11 * v);
      return [
        [x * h.x, h.y * (r * Math.cos(a) + 0.81 * (1 - x * x)), h.z * r * Math.sin(a)],
        Math.cos(a) < -0.35 ? flint : crest ? chalk : shale,
        0.77 + rand() * 0.28,
      ];
    });
    return s.mesh(material);
  }
  if (g.flanks.includes(part)) {
    headland(s, detail, part, g.flanks.indexOf(part) ? 1 : -1, g.flankAngle, rand);
    return new Mesh(terrain(s), material);
  }
  if (g.shoulders.includes(part)) {
    shoulder(s, detail, part, g.shoulders.indexOf(part) ? 1 : -1, rand);
    return new Mesh(terrain(s), material);
  }
  if (hand) return palm(h, material, part === g.hand[0] ? -1 : 1);
  if (g.fore.includes(part) || g.upper.includes(part)) {
    const fore = g.fore.includes(part);
    arm(s, h, fore, part === (fore ? g.fore : g.upper)[0] ? -1 : 1);
    return s.mesh(material);
  }
  const cols = torso ? 48 : hill ? 32 : 20;
  const rows = torso ? 10 : 6;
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
      const r = coastRadius(a, torso ? 3.1 : ridge ? 3.6 : foot ? 3.4 : 6);
      const cut =
        (edge ? 1.1 : 0) + 0.38 * phase + 0.55 * (0.5 - chip) + (seam < 0.15 ? 0.54 : -0.15);
      const waist = torso ? 0.99 - 0.17 * y * y + 0.04 * y : hill ? 1 : 1 - 0.09 * y ** 4;
      const x = cap ? 0 : Math.sin(a) * (r * h.x - cut) * waist;
      const z = cap ? 0 : Math.cos(a) * (r * h.z - cut) * (torso ? 1 - 0.09 * y * y : 1);
      const height =
        (ridge || part === g.back) && y === 1
          ? h.y
          : y * h.y +
            (edge ? 0.45 * y : 0) +
            (cap ? 0 : 0.45 * phase + (chip - 0.5) * 0.54) +
            (torso && y < 0 ? (1.45 + 1.37 * Math.sin(3 * a)) * y * y : 0);
      const cave = torso && z < -3 && y < 0.52;
      const light =
        (0.59 + seam * 0.43 + chip * 0.2) * (y < -0.78 ? 0.38 : torso && y < -0.43 ? 0.68 : 1);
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
    for (let i = 0; i < 14; i++) {
      const x = ((i % 7) + rand()) / 3.5 - 1;
      const z = i < 7 ? 1 : -1;
      const px = x * (h.x - 2);
      const pz = z * (h.z - 0.65 - Math.abs(x) ** 6 * 2.7);
      const w = h.x * (0.045 + 0.054 * rand());
      detail.sweep(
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
    if (ridge)
      scales(detail, -15, 15, 4, rand, (x, t) => [
        x,
        -1.1 + 9.3 * t,
        h.z + 1.33 - 4.9 * t ** 4 - 2.7 * (x / 15) ** 4,
      ]);
    if (part === g.back)
      for (const edge of [-1, 1])
        scales(
          detail,
          -34,
          34,
          6,
          rand,
          (x, t) => [edge * (h.x + 1.1 - 3.1 * t ** 4), -2 + 8 * t, x],
          edge,
        );
    if (!ridge)
      for (const side of [-1, 1]) {
        for (let j = 0; j < 11; j++) {
          const z = (-0.83 + (1.6 * (j + rand())) / 11) * h.z;
          const x = side * (h.x - 2.7 - rand() * 3);
          scrub(detail, x, h.y, z, rand);
          if (j % 4 === 0) pine(detail, x, z, 1.8 + rand() * 2.2, rand, h.y - 0.22);
        }
      }
  } else if (torso) {
    // The head swings around the same point in every pose, even with its chin
    // lifted. Flare the last section inside the crown around that pivot.
    const nape = [
      [5, 8, 0],
      [9, 10, 9.2],
      [14, 11, 8.3],
      [17, 12, 7.3],
      [20, 13.1, 6.4],
      [23, 14.1, 5.9],
      [25, 14.5, 6],
      [27, 14.5, 6.3],
      [29, 14.1, 6.1],
      [31, 13.5, 5.1],
      [33, 12.5, 3.2],
      [34, 12, 0],
    ];
    s.grid(
      20,
      nape.length - 1,
      (u, v, i, j) => {
        const [z, y, radius] = nape[j];
        const a = (u % 1) * tau + 0.13;
        const ridge = Math.sin(a * 7 - v * 3);
        const chip = i % 20 ? rand() - 0.5 : 0;
        const r = radius * (1 + 0.048 * ridge + 0.072 * chip);
        const up = Math.cos(a);
        return [
          [r * Math.sin(a), y + r * up, z + chip * radius * 0.14],
          up > 0.45 ? chalk : up < -0.5 ? flint : shale,
          0.8 + 0.14 * ridge + 0.18 * chip,
        ];
      },
      3,
    );
  } else if (foot) {
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * h.x * 0.46;
      s.oval(i % 2 ? chalk : "#c9c6b9", [x, -0.4, 11.2], 2.35, 3.8, 2.9, 7);
    }
  } else {
    // Round knuckles overlap the next bone even at full flexion.
    for (const side of [-1, 1]) {
      s.oval("#c9c7bb", [0, side * (h.y - 1), 0], h.x + 0.4, h.x * 0.83, h.z + 0.35, 10);
      for (let i = 0; i < 6; i++) {
        const a = (tau * i) / 6;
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
          4,
        );
      }
    }
  }
  if (!hill) return s.mesh(material);
  return new Mesh(terrain(s), material);
}

function terrain(s: Sculpt) {
  const geometry = s.geometry();
  const pos = geometry.attributes.position,
    uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.43) / 9, (pos.getZ(i) + pos.getY(i) * 0.62) / 9);

  return geometry;
}

// Small head-high changes read as speed. Keep growth beside the running lines.
function scrub(s: Sculpt, x: number, y: number, z: number, rand: () => number) {
  const size = 0.78 + rand() * 1.14;
  // A fan of windblown leaves, broad at the roots and broken at the tips.
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4,
      r = size * Math.sqrt(i / 13);
    const dx = Math.sin(a),
      dz = Math.cos(a);
    const h = 0.63 + rand() * 0.83;
    s.grid(1, 1, (u, v) => {
      const w = (u - 0.5) * (0.46 - 0.43 * v);
      return [
        [
          x + dx * (r + 0.32 * v) + dz * w + 0.4 * v,
          y - 0.32 + v * h,
          z + dz * (0.6 * r + 0.27 * v) - dx * w,
        ],
        v ? (i % 3 ? "#bdc958" : "#ffd67b") : "#465942",
      ];
    });
  }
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
  const lean = rand() * 0.16 - 0.23;
  const layers = [
    [0, 0.04],
    [0.29, 0.04],
    [0.24, 0.23],
    [0.51, 0.07],
    [0.45, 0.2],
    [0.71, 0.07],
    [0.63, 0.15],
    [1, 0],
  ];
  s.grid(6, layers.length - 1, (u, _v, i, j) => {
    const [rise, r] = layers[j],
      a = u * tau;
    const branch = j > 1 && j % 2 === 0;
    const spread = branch ? 0.92 + 0.32 * Math.sin(j * 7 + (i % 6) * 4 + x) : 1;
    const width = h * r * spread;
    return [
      [
        x + width * Math.sin(a) + lean * h * rise,
        base + h * (rise + (1 - spread) * 0.21),
        z + width * Math.cos(a),
      ],
      j < 2 ? "#443e31" : branch ? "#395448" : "#8a9b5b",
    ];
  });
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
