import { DoubleSide, Group, MeshBasicMaterial } from "three";
import { random } from "../../sim/boxes";
import { type Point, paint, Sculpt, tau } from "./sculpt";

const patina = "#66bba3",
  bronze = "#d59b5f",
  bone = "#ffe7bd",
  root = "#3b3637";

// The edges are squarer than the centre. This lets a single shell wrap
// the tread while the inner lip grows around the opening in the hub.
function outline(n: number) {
  return Math.sign(n) * Math.abs(n) ** 0.55;
}

export function shield(wood: boolean, hub = false) {
  const s = new Sculpt(),
    w = hub ? 13.2 : 14.4,
    d = hub ? 12.5 : 11;
  const rand = random(122);
  const field = wood ? "#c68748" : patina;
  const edge = wood ? "#ffdb98" : bone;
  function at(x: number, a: number, r: number): Point {
    const c = outline(Math.cos(a)),
      b = outline(Math.sin(a));
    const z = d * r * b;
    const y = 8.74 * r * c - (hub ? 0 : 1.26 * r * b * b);
    return [x, y, z];
  }
  function rim(a: number, x: number) {
    const flute = Math.sin(6 * a + 2 * x * x);
    return 1.01 + 0.022 * flute + 0.034 * Math.cos(x * 13 + 2 * flute) - 0.035 * x * x;
  }
  // Cross the running surface and return under it, including the underside
  // exposed as a torn plate falls away.
  s.grid(48, 18, (u, v, _i, j) => {
    const a = tau * u,
      x = 2 * v - 1;
    const r = rim(a, x);
    return [
      at(x * (w - 0.92), a, r),
      j === 1 || j === 17 ? edge : j % 5 === 0 ? bronze : field,
      0.79 + rand() * 0.31,
    ];
  });
  for (const side of [-1, 1]) {
    // Each flange grows from the timber in concentric, chipped layers.
    // Leave the very centre of the hub open to the light underneath.
    const rings = [
      [1, w - 0.92, root],
      [1.02, w - 0.32, bronze],
      [0.98, w + 0.15, edge],
      [0.92, w + 0.28, field],
      [0.78, w, field],
      [0.74, w + 0.32, edge],
      [0.69, w + 0.32, field],
      [0.57, w, field],
      [0.5, w - 0.17, root],
      [0.36, w - 0.31, root],
      [hub ? 0.31 : 0, w - 0.42, root],
    ] as const;
    function layer(a: number, j: number): Point {
      const [r, x] = rings[j];
      if (j === 0) return at(side * x, a, rim(a, side));
      const groove = 0.034 * Math.sin(5 * a) + 0.027 * Math.cos(9 * a) + 0.021 * Math.sin(a * 17);
      return at(side * (x + r * 0.21 * Math.sin(a * 5 + j * 0.29)), a, r * (1 + groove));
    }
    s.grid(48, rings.length - 1, (u, _v, i, j) => [
      layer(u * tau, j),
      rings[j][2],
      0.84 + 0.34 * rand() + (i % 4 === 0 ? 0.12 : 0),
    ]);
    // The open centre needs a return, visible inside the tumbling shell.
    if (hub) {
      s.grid(48, 1, (u, v) => {
        const [x, y, z] = layer(u * tau, rings.length - 1);
        return [[x * v, y, z], root];
      });
    }
    if (wood) {
      // Fresh pale fibres from the last pier run straight across the
      // growth lines of the replacement, under the returning hook.
      for (let j = -3; j <= 3; j++) {
        const z = j * 2.35,
          len = 8.12 - 0.32 * Math.abs(j);
        s.grid(6, 5, (u, v, i, k) => {
          const height = k === 0 || k === 5 ? -0.73 : i === 0 || i === 6 ? -0.24 : 0.43;
          return [
            [
              side * (w + height),
              len * (2 * v - 1) + 0.39 * rand(),
              z + (u - 0.5) * 2.46 + 0.76 * v,
            ],
            k === 5 ? edge : j % 2 ? "#dc984e" : "#a76438",
            0.64 + rand() * 0.63,
          ];
        });
      }
    }
    // A recurved spur grows from the lower rear corner. Its free end
    // leaves room to catch a cable just above the darker hollow.
    const spur = [
      [w - 1.6, -4.6, -6.4, 2.7],
      [w - 0.45, -2, -5.7, 2.05],
      [w, 2.2, -4.1, 1.71],
      [w + 0.57, 4.2, -0.84, 1.52],
      [w + 0.75, 3.8, 2.57, 1.12],
      [w + 1.1, 1.4, 4.08, 0.82],
      [w + 1.37, -1.23, 3.4, 0.51],
      [w + 1.45, -2.3, 1.89, 0],
    ];
    s.grid(12, spur.length - 1, (u, _v, _i, j) => {
      const [x, y, z, r] = spur[j],
        a = tau * u;
      const front = spur[Math.min(j + 1, spur.length - 1)],
        back = spur[Math.max(0, j - 1)];
      const angle = Math.atan2(front[2] - back[2], front[1] - back[1]);
      const b = r * Math.sin(a);
      return [
        [side * (x + r * 0.75 * Math.cos(a)), y - b * Math.sin(angle), z + b * Math.cos(angle)],
        j < 2 ? field : j < 4 ? bronze : edge,
        1 + 0.32 * Math.cos(a),
      ];
    });
  }
  const metal = paint().clone();
  metal.color.setScalar(2.7);
  metal.roughness = wood ? 0.74 : 0.39;
  metal.metalness = wood ? 0 : 0.18;
  metal.bumpMap = metal.map;
  metal.bumpScale = 0.19;
  const mesh = s.mesh(metal);
  mesh.castShadow = false;
  return mesh;
}

/** The wound stays on the animal's axis as the wreckage turns past it. */
export function wound() {
  const group = new Group(),
    s = new Sculpt(),
    fire = new Sculpt();
  s.loft(
    "#86695d",
    [
      [-11, 0, 0],
      [-8.8, 10, 9],
      [-6, 11.8, 11],
      [1, 11.6, 10.7],
      [5, 11, 10],
      [7.7, 8, 7],
      [8, 0, 0],
    ],
    20,
  );
  for (const side of [-1, 1]) {
    s.grid(36, 5, (u, _v, _i, j) => {
      const a = tau * u,
        r = [1.6, 1.3, 1.13, 1.04, 0.97, 0.89][j] * (1 + 0.055 * Math.cos(7 * a));
      return [
        [side * [8, 11.5, 12, 12.6, 12.5, 11.6][j], 5.14 * r * Math.cos(a), 7.37 * r * Math.sin(a)],
        [root, "#79594c", bronze, bone, "#be5932", root][j],
      ];
    });
    fire.grid(42, 8, (u, v) => {
      const a = tau * u,
        r = v * (1 + 0.05 * Math.sin(7 * a));
      return [
        [side * (12.1 - 0.22 * v), r * 5.31 * Math.cos(a), r * 7.42 * Math.sin(a)],
        v < 0.35 ? "#fff1c4" : v < 0.68 ? "#ffb634" : "#e35419",
        0.97 + 0.19 * Math.cos(a * 13),
      ];
    });
  }
  const light = fire.mesh(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }));
  light.castShadow = false;
  group.add(s.mesh(paint()), light);
  return { group, light };
}
