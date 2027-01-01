import { type Material, QuadraticBezierCurve3, Vector3 } from "three";
import { type Box, random } from "../../sim/boxes";
import { type Point, paint, Sculpt, tau } from "./sculpt";

const hide = "#363238",
  ash = "#514749",
  scar = "#9e7f62",
  gold = "#bc8c51";

export function plumage() {
  const m = paint().clone();
  m.roughness = 0.61;
  m.bumpMap = m.map;
  m.bumpScale = 0.16;
  return m;
}

/** One continuous neck. The curve follows both climbable bones
 * and rounds off the outside of the bend. Its last ring is inside the skull. */
export function swan(bones: Box[], head: Box, skin: Material) {
  const [base] = bones,
    rand = random(465),
    s = new Sculpt();
  const rings = 40,
    sides = 24;
  s.grid(
    sides,
    rings,
    (u, v, i, j) => {
      const a = u * tau,
        gorget = j === 6 || j === 7;
      const r =
        7.7 +
        1.6 * Math.cos(v * Math.PI) +
        0.34 * Math.sin(5 * a + 4 * v) +
        0.17 * Math.sin(a * 9 + v * 13) +
        (gorget ? 0.48 : 0) +
        (i % sides ? rand() - 0.5 : 0) * 0.37;
      return [
        [Math.cos(a) * r, Math.sin(a) * r, 0],
        gorget ? gold : hide,
        (0.72 + rand() * 0.52) * (1 + 0.12 * Math.cos(13 * a + 5 * v)),
      ];
    },
    5,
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
        [-h, 5.9],
        [-16, 6.6],
        [-14.5, 6.3],
        [-13, 5.8],
        [-10, 5.4],
        [-8, 4.9],
        [-4, 4.8],
        [1, 4.7],
        [5, 4.94],
        [10, 5.5],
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
        [-7, 5.94],
        [-3, 5.98],
        [2, 6.5],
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
        hide,
        (0.89 + rand() * 0.39) * (1 + lobe * 0.52),
      ];
    },
    4,
  );
  // Nested scutes, with worn crescents on the exposed leading edges.
  for (let k = 3; k < stations.length - 3; k++) {
    const [y, r] = stations[k],
      [next, wide] = stations[k + 1],
      reach = 0.9 + rand() * 0.76;
    const offset = rand() * 0.36 - 0.18;
    s.grid(8, 4, (u, v, _i, j) => {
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
  if (!shin)
    for (const [y, r] of [
      [-6, 6.39],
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
  return s.mesh(skin);
}

/** Splayed toes carry the heel out to the corners. The broad web at the
 * ankle is level with the top of the foot box. */
export function roots(skin: Material, side: number) {
  const s = new Sculpt(),
    rand = random(203 + side);
  s.loft(
    hide,
    [
      [-3.5, 0, 0, 0, -4],
      [-3.5, 8.53, 10.96, 0, -4],
      [-2, 9.69, 10.8, 0, -4],
      [0.44, 8.67, 9.98, 0, -4],
      [3.5, 6.98, 7, 0, -5],
      [3.5, 0, 0, 0, -5],
    ],
    24,
  );
  const toes = [
    [-13, 11.5, 3.13],
    [-5.25, 22.94, 3.5],
    [5, 19, 3.19],
    [14, 7.5, 2.77],
    [8, -21.5, 2.81],
    [-9, -18, 2.46],
  ];
  for (const [dx, dz, r] of toes) {
    const len = Math.hypot(dx, dz + 5),
      sin = (side * dx) / len,
      cos = (dz + 5) / len,
      bend = (rand() - 0.5) * 3;
    function axis(v: number, a: number, offset: number): Point {
      const knot = Math.sin(Math.PI * v),
        claw = Math.max(0, (v - 0.81) / 0.19);
      const w =
        r * (1.17 - 0.49 * v + 0.09 * Math.sin(5 * Math.PI * v) - 0.58 * claw ** 2) + offset;
      const x = Math.sin(a) * w + knot * bend;
      return [
        v * side * dx + x * cos,
        Math.min(3.5, -0.32 - v * 2.43 + Math.cos(a) * w + 0.46 * knot),
        -5 + v * (dz + 5) - x * sin,
      ];
    }
    // A tendon climbs out of each root and disappears beneath the ankle.
    s.sweep(
      ash,
      [
        [sin * 2, 3.38, -5 + cos * 2, 0.07],
        [sin * 5, 2.52, -5 + cos * 5, 1.17],
        [sin * 8, 1.68, -5 + cos * 8, 1.35],
        [...axis(0.55, 0, -0.41), 0.23],
      ],
      7,
    );
    s.grid(
      10,
      16,
      (u, v, _i, j) => [
        axis(v, tau * u, j === 16 ? -r * 0.1 : 0),
        j >= 13 ? "#67564c" : hide,
        0.68 + rand() * 0.64,
      ],
      2,
    );
    for (let k = 0; k < 6; k++) {
      const at = 0.22 + 0.107 * k;
      s.grid(6, 3, (u, v, _i, j) => {
        const arc = Math.sin(Math.PI * u);
        return [
          axis(at + v * 0.13 + 0.022 * arc, (u - 0.5) * 3.56, [-0.23, 0.33, 0.56, -0.31][j] * arc),
          j === 2 && k % 4 === 0 ? "#876b53" : ash,
          0.6 + rand() * 0.47,
        ];
      });
    }
  }
  return s.mesh(skin);
}
