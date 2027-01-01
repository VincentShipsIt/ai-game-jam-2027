import { type Material, QuadraticBezierCurve3, Vector3 } from "three";
import { type Box, random } from "../../sim/boxes";
import { type Point, Sculpt, tau } from "./sculpt";

const hide = "#363238",
  ash = "#514749",
  scar = "#9e7f62",
  gold = "#bc8c51";

/** One continuous neck. The curve follows both climbable bones
 * and rounds off the outside of the bend. Its last ring is inside the skull. */
export function swan(bones: Box[], head: Box, skin: Material) {
  const [base] = bones,
    rand = random(465),
    s = new Sculpt();
  const rings = 38,
    sides = 22;
  s.grid(
    sides,
    rings,
    (u, v, i, j) => {
      const a = u * tau,
        gorget = j === 5 || j === 7;
      const r =
        8.22 +
        1.08 * Math.cos(v * Math.PI) +
        0.52 * Math.sin(5 * a + 4 * v) +
        0.17 * Math.sin(a * 9 + v * 13) +
        (gorget ? 0.48 : 0) +
        (i % sides ? rand() - 0.5 : 0) * 0.37;
      return [
        [Math.cos(a) * r, Math.sin(a) * r, 0],
        gorget ? gold : hide,
        (0.72 + rand() * 0.52) * (1 + 0.12 * Math.cos(13 * a + 5 * v)),
      ];
    },
    2,
  );
  const mesh = s.mesh(skin),
    attr = mesh.geometry.attributes.position,
    section = attr.clone();
  mesh.frustumCulled = false;
  const root = new Vector3(),
    bend = new Vector3(),
    along = new Vector3(),
    normal = new Vector3(),
    cross = new Vector3(),
    point = new Vector3();
  const path = new QuadraticBezierCurve3(root, bend, head.pos);
  return {
    mesh,
    draw() {
      base.toWorld(root.set(0, -base.half.y, 0), root);
      base.toWorld(bend.set(0, base.half.y, 0), bend);
      point.lerpVectors(root, head.pos, 0.5);
      bend.lerp(point, -0.72);
      normal.set(1, 0, 0);
      for (let j = 0; j <= rings; j++) {
        const v = j / rings;
        path.getPoint(v, point);
        path.getTangent(v, along);
        cross.crossVectors(along, normal).normalize();
        normal.crossVectors(cross, along);
        for (let i = 0; i <= sides; i++) {
          const n = j * (sides + 1) + i,
            x = section.getX(n),
            y = section.getY(n);
          attr.setXYZ(
            n,
            point.x + normal.x * x + cross.x * y,
            point.y + normal.y * x + cross.y * y,
            point.z + normal.z * x + cross.z * y,
          );
        }
      }
      attr.needsUpdate = true;
    },
  };
}

export function stilt(skin: Material, shin: boolean, side: number) {
  const s = new Sculpt(),
    rand = random((shin ? 431 : 98) + side),
    h = shin ? 18.5 : 17;
  const stations = shin
    ? [
        [-h - 2.7, 0],
        [-h, 6.93],
        [-16, 6.6],
        [-14.5, 6.66],
        [-13, 6.56],
        [-10, 6.41],
        [-8, 6.1],
        [-4, 5.94],
        [1, 5.89],
        [5, 6.08],
        [10, 6.14],
        [14, 6.42],
        [16, 6.66],
        [h, 6.35],
        [h + 3, 4.6],
        [h + 5, 0],
      ]
    : [
        [-h - 6, 0],
        [-h - 5.3, 3.8],
        [-h - 3, 6.2],
        [-h, 7.44],
        [-14, 7.2],
        [-11, 6.45],
        [-7, 6.63],
        [-3, 6.72],
        [2, 6.91],
        [6, 7],
        [10, 7.51],
        [14, 7.61],
        [h, 7.34],
        [h + 3, 5.4],
        [h + 5, 0],
      ];
  s.grid(
    20,
    stations.length - 1,
    (u, v, i, j) => {
      const [y, r] = stations[j],
        a = tau * u;
      const lobe = 0.28 * Math.cos(7 * a + 4 * v) + 0.17 * Math.cos(13 * a - v * 4);
      const size = r * (1 + 0.13 * lobe + (i % 20 ? rand() - 0.5 : 0) * 0.07);
      return [
        [Math.sin(a) * size, y, Math.cos(a) * size],
        shin && j < 4 ? "#5d5147" : hide,
        (0.81 + rand() * 0.39) * (1 + lobe * 0.52),
      ];
    },
    2,
  );
  // Nested scutes, with worn crescents on the exposed leading edges.
  for (let k = 3; k < stations.length - 3; k++) {
    const [y, r] = stations[k],
      [next, wide] = stations[k + 1],
      reach = 0.9 + rand() * 0.76;
    const offset = rand() * 0.36 - 0.18;
    s.grid(6, 4, (u, v, _i, j) => {
      const a = (u - 0.5) * reach * 2 + offset,
        bow = Math.sin(Math.PI * u);
      const size = r + (wide - r) * v + bow * [0, 0.59, 0.62, 0.39, -0.25][j];
      return [
        [Math.sin(a) * size, y + (next - y) * v - (1 - v) * bow * 1.6, Math.cos(a) * size],
        j === 1 && k % 3 === 0 ? scar : ash,
        0.59 + rand() * 0.49,
      ];
    });
  }
  for (let k = 0; k < 8; k++) {
    const t = rand() * tau,
      start = 4 + Math.floor(rand() * 6);
    s.grid(2, 3, (u, v, i, j) => {
      const [y, r] = stations[start + j];
      const a = t + 0.69 * v + u * 0.086;
      return [
        [Math.sin(a) * (r + 0.24), y, Math.cos(a) * (r + 0.24)],
        i === 0 ? scar : "#251b22",
        0.48 + 0.41 * rand(),
      ];
    });
  }
  if (!shin) {
    for (const [y, r] of [
      [-6, 7.12],
      [5, 7.28],
    ]) {
      s.loft(
        "#866344",
        [
          [y - 0.86, r - 0.46, r - 0.46],
          [y - 0.7, r, r],
          [y + 0.68, r + 0.1, r + 0.1],
          [y + 0.86, r - 0.53, r - 0.53],
        ],
        24,
      );
    }

    // Paired cinches carry a clevis and the dark loop of a service chain.
    for (const z of [-1, 1]) {
      s.sweep(
        "#ae7849",
        [
          [side * 5.96, -6, 4.22 * z, 0.64],
          [side * 6.54, 0, 3.8 * z, 0.47],
          [side * 5.9, 5, 4.28 * z, 0.65],
        ],
        5,
      );
      for (const y of [-6, 5]) {
        s.oval(gold, [side * 6.06, y, 4.13 * z], 0.83, 0.81, 0.72, 6);
      }
    }
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      s.grid(6, 3, (u, v) => {
        const a = tau * u,
          b = tau * v;
        const arc = (0.62 + 0.21 * Math.sin(b)) * Math.sin(a),
          depth = 0.21 * Math.cos(b);
        return [
          [
            side * (6.61 + 2.18 * Math.sin(t * Math.PI) + (i % 2 ? arc : depth)),
            5 - 11 * t + 0.93 * Math.cos(a),
            3.76 + (i % 2 ? depth : arc),
          ],
          i % 2 ? "#665142" : "#bd8951",
        ];
      });
    }
  }
  return s.mesh(skin);
}

/** Splayed toes carry the heel out to the corners. The broad web at the
 * ankle is level with the top of the foot box. */
export function roots(skin: Material, side: number) {
  const s = new Sculpt(),
    rand = random(203 + side);

  // A continuous knuckle at the ankle branches into staggered, blunt claws.
  // Deep notches between the pads stop short of the weight-bearing ridges.
  const profile = [
    [-0.74, -2.62],
    [-1, 0.65],
    [-0.83, 2.24],
    [-0.48, 3.5],
    [0, 3.5],
    [0.49, 3.5],
    [0.84, 2.21],
    [1, 0.24],
    [0.69, -2.71],
    [0, -3.5],
    [-0.74, -2.62],
  ];
  s.loft(
    ash,
    [
      [-3.5, 0, 0, 0, -4],
      [-3.5, 9.3, 9, 0, -4],
      [0.2, 11, 10, 0, -4],
      [3.22, 9, 8, 0, -4],
      [4.57, 7.33, 6.99, 0, -4.4],
      [6.9, 5.34, 5.42, 0, -5],
      [7, 0, 0, 0, -5],
    ],
    14,
  );
  for (const front of [true, false]) {
    const ends = front ? [20.58, 23, 21.67, 17.86] : [21.37, 19.33, 23];
    const radius = 15 / ends.length;
    for (const [index, length] of ends.entries()) {
      const x = radius * (index * 2 + 1) - 15;
      const bend = (rand() - 0.5) * 1.76;
      const reach = (front ? length : -length) + 4;
      function at(i: number, v: number, wear = 0): Point {
        const [u, y] = profile[i];
        const toe = Math.max(0, (v - 0.75) * 4);
        const tip = toe ** 5;
        const swell = Math.sin(Math.PI * v);
        const knuckle = Math.exp(-(((v - 0.65) / 0.08) ** 2));
        const flare = 1 - 0.28 * v + 0.18 * knuckle - 0.59 * toe ** 2;
        const w = x * (0.59 + 0.54 * v - 0.09 * swell) + bend * swell + (radius * flare + wear) * u;
        return [
          side * Math.max(-15, Math.min(15, w)),
          Math.max(
            -3.5,
            Math.min(3.5, y + wear - (y < 3.5 ? toe * 0.48 : 0)) * (1 - 0.64 * tip) - 1.52 * tip,
          ),
          -4 + reach * v - Math.sign(reach) * Math.abs(u) * 0.82 * toe,
        ];
      }
      s.grid(profile.length - 1, 10, (_u, v, i, j) => [
        at(i, v),
        j >= 8
          ? i < 3 || i > 5
            ? "#56412e"
            : "#ae936a"
          : j === 7
            ? "#21181c"
            : j === 6
              ? "#685748"
              : profile[i][1] < 0
                ? "#241d23"
                : hide,
        (j % 3 === 0 ? 0.57 : 0.87) + rand() * 0.32,
      ]);
      for (const end of [0, 1]) {
        s.grid(profile.length - 1, 1, (_u, v, i) => {
          const [px, y, z] = at(i, end);
          return [
            [
              px * (1 - v) + v * x * side * (end ? 1.13 : 0.59),
              y * (1 - v) - 2.85 * end * v,
              z * (1 - v) + v * (-4 + reach * end),
            ],
            end ? "#47382b" : hide,
            0.71 + 0.24 * rand(),
          ];
        });
      }
      // The wrist tendons fork under a boss and vanish inside the flat pads.
      s.sweep(
        "#4c4344",
        [
          [0, 5.6, -5, 1.05],
          [x * side * 0.42, 4.31, -4 + reach * 0.19, 1.81],
          [x * side * 0.61, 2.52, -4 + reach * 0.33, 1.62],
          [x * side * 0.74, 2.13, -4 + reach * 0.51, 0.39],
        ],
        7,
      );
      // Only the two exposed flanks need raised scutes. The dorsal tread
      // between them is already part of the continuous knuckle surface.
      for (let j = 0; j < 4; j++)
        for (const outer of [true, false]) {
          s.grid(2, 2, (u, v, i, k) => {
            const t = 0.16 + j * 0.16 + v * 0.107 + 0.042 * u;
            const [px, y, z] = at(outer ? i + 1 : 7 - i, t, k === 1 ? 0.48 : -0.19);
            return [
              [px, Math.min(y, 3.43), z],
              k === 1 && j % 3 === 0 ? scar : ash,
              0.51 + rand() * 0.49,
            ];
          });
        }
    }
  }
  return s.mesh(skin);
}
