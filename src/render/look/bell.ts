import {
  AdditiveBlending,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Texture,
  type Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { Sculpt } from "./sculpt";

const ivory = "#fff2db",
  shadow = "#8c8a83",
  throat = "#201e25";

/** The leading edge hangs forward of the lower jaw even in a steep view from the sea. */
export function bell(material: Material, map: Texture, half: Vector3) {
  const group = new Group(),
    shell = new Sculpt(),
    fire = new Sculpt(),
    rand = random(991);
  // Height, breadth, leading edge, trailing edge and half-width of the light.
  const crown = [
    [-8.7, 0, 6.45, 6.45, 0],
    [-7.3, 1.58, 6.91, 5.51, 0],
    [-6.1, 2.4, 7.23, 4.76, 0.18],
    [-4.3, 3.54, 7.4, 3.6, 0.47],
    [-2.4, 4.96, 7.32, 2.1, 0.69],
    [-0.4, 5.85, 7.14, 0.36, 0.78],
    [1.7, 6.51, 6.9, -1.7, 0.58],
    [3.8, 6.92, 6.34, -4.39, 0.27],
    [5.4, 7, 5.73, -6.27, 0],
    [7.6, 6.78, 4.97, -7, 0],
    [9.4, 5.77, 3.62, -6.62, 0],
    [11, 4.12, 2.17, -5.27, 0],
    [12, 1.98, 0.4, -3.47, 0],
    [12, 0, -1.7, -1.7, 0],
  ];
  // A cut through the face turns in sharply at the lip, then back into the black palate.
  const profile = [
    [0, 0],
    [0.09, 0.009],
    [0.23, 0.035],
    [0.39, 0.086],
    [0.56, 0.16],
    [0.73, 0.26],
    [0.86, 0.39],
    [0.96, 0.55],
    [1, 0.7],
    [0.99, 0.84],
    [0.94, 0.97],
    [0.87, 1],
    [0.78, 0.96],
    [0.67, 0.85],
    [0.43, 0.8],
    [0, 0.78],
  ];
  for (const side of [-1, 1]) {
    shell.grid(
      profile.length - 1,
      crown.length - 1,
      (_u, _v, i, j) => {
        const [y, w, front, back, gap] = crown[j];
        const [x, t] = profile[i];
        const chip = i > 1 && i < 11 ? (rand() - 0.5) * w * 0.058 : 0;
        const wrap = Math.min(1, Math.max(0, (y - 4) / 4));
        return [
          [
            side * (gap + (w - gap) * x - gap * t + chip),
            y + chip,
            front - (front - back) * (t + wrap * (1 - t) * Math.max(0, (i - 9) / 6)) + chip,
          ],
          i < 11 || wrap === 1 ? ivory : i === 11 ? shadow : throat,
          (0.9 + rand() * 0.28) * (1 - 0.24 * t),
        ];
      },
      1.6,
      true,
    );
    shell.grid(3, 7, (u, _v, _i, j) => {
      const [y, , , , gap] = crown[j + 1];
      return [
        [side * gap * (1 - 0.5 * u), y, crown[j + 1][2] - u * 0.85],
        u === 0 ? "#ba843a" : throat,
      ];
    });
  }
  fire.grid(6, 7, (u, _v, _i, j) => {
    const [y, , z, , gap] = crown[j + 1];
    return [
      [(2 * u - 1) * gap * 0.91, y, z + gap * (0.41 - 0.58 * Math.abs(2 * u - 1))],
      Math.abs(u - 0.5) < 0.2 ? "#fffcc9" : "#ff8b0a",
    ];
  });

  // A hollow mandible sweeps down from the nape into a second, lower point.
  const jaw = [
    [-12, 0, 3.9, 3.9],
    [-11.3, 1.47, 4.3, 2],
    [-10, 2.64, 4, 0.1],
    [-8.5, 3.72, 3.2, -1.52],
    [-6.2, 4.94, 1.97, -3.57],
    [-3.4, 5.95, 0.31, -5.53],
    [-0.4, 6.5, -1.48, -6.73],
    [2.5, 6.76, -2.14, -7],
    [5.3, 6.88, -1.37, -7],
    [8, 5.77, 0.57, -6.83],
    [10, 0, -3, -3],
  ];
  for (const side of [-1, 1]) {
    const cut = [
      [0, 1],
      [0.36, 0.98],
      [0.61, 0.91],
      [0.81, 0.77],
      [0.96, 0.56],
      [1, 0.32],
      [0.96, 0.1],
      [0.91, 0],
      [0.8, 0.02],
      [0.71, 0.16],
      [0.64, 0.35],
      [0.45, 0.54],
      [0, 0.63],
    ];
    shell.grid(
      cut.length - 1,
      jaw.length - 1,
      (_u, _v, i, j) => {
        const [x, t] = cut[i],
          [y, w, lip, back] = jaw[j];
        const chip = i > 0 && i < 7 ? (rand() - 0.5) * w * 0.052 : 0;
        return [
          [side * w * x + chip, y + chip, lip + (back - lip) * t + chip],
          i < 9 ? ivory : i === 9 ? shadow : throat,
          0.74 + 0.36 * rand(),
        ];
      },
      1.25,
      true,
    );
    // Closely spaced baleen follows the diagonal cut. Tips hang free of the chin.
    for (let i = 0; i < 19; i++) {
      const t = i / 18;
      const x = 1.1 + 4.85 * Math.sin(t * 1.52);
      const z = 5.56 - 6.57 * t,
        y = -6.66 + 11.65 * t;
      const bottom = -10.64 + 10.3 * t * t + rand() * 0.86;
      const r = 0.16 + rand() * 0.16;
      shell.sweep(
        i % 4 === 0 ? "#beaa88" : i % 3 ? "#7c695a" : "#352e2d",
        [
          [side * x, y + 1, z + 0.2, r],
          [side * (x - 0.18), y - 1, z - 0.23, r * 0.91],
          [side * (x - 0.21), bottom + 1.23, z - 0.89, r * 0.63],
          [side * (x - 0.94), bottom, z - 1.73, 0],
        ],
        5,
      );
    }
  }
  // The throat stays dark when the crown is seen against the sky.
  shell.loft(
    throat,
    [
      [-11, 0, 0, 0, 3.4],
      [-8, 2.5, 1.44, 0, 2],
      [-3, 4.3, 2.89, 0, -0.2],
      [3, 5.6, 3.99, 0, -1],
      [7, 4.87, 3.8, 0, -1],
      [9, 0, 0],
    ],
    16,
  );
  // Follow the slit around the brow. A billboard shines out the back of
  // the crown when the bell tips up to expose the chest.
  const glow = new PlaneGeometry(4.5, 1, 1, 7);
  const position = glow.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [y, , z, , gap] = crown[8 - Math.floor(i / 2)];
    position.setY(i, y);
    position.setZ(i, z + gap * 0.44);
  }
  const lamp = new Mesh(
    glow,
    new MeshBasicMaterial({
      map,
      color: "#ffa329",
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    }),
  );
  const flame = fire.mesh(
    new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, fog: false }),
  );
  group.add(shell.mesh(material), flame, lamp);
  // The carved profiles span seven units either side and twelve above and below.
  group.scale.set(half.x / 7, half.y / 12, half.z / 7);
  return { group, lamp, flame };
}
