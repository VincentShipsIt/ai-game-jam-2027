import { DoubleSide, Group, MeshBasicMaterial } from "three";
import { random } from "../../sim/boxes";
import { block } from "./masonry";
import { type Point, paint, Sculpt, tau } from "./sculpt";

const brass = "#edc799",
  pale = "#ffe1b3",
  iron = "#48383a",
  red = "#bf3938";
function hoop(s: Sculpt, x: number, y: number, r: number, t: number, side: number) {
  s.grid(32, 8, (u, v, i, j) => {
    const a = tau * u,
      b = tau * v,
      radius = r + t * Math.cos(b);
    return [
      [side * (x + t * Math.sin(b)), y + radius * Math.cos(a), radius * Math.sin(a)],
      i % 8 === 0 ? brass : j === 2 ? "#b69b8a" : j === 1 ? "#716368" : iron,
      1.16 + 0.38 * Math.cos(b - 0.9),
    ];
  });
  // Hinge that passes through the top of the free iron ring.
  s.grid(12, 6, (u, v) => {
    const d = 1.21 + 0.53 * Math.cos(v * tau);
    return [
      [
        side * (x - 0.77 + d * Math.cos(u * tau)),
        y + r + d * Math.sin(u * tau),
        0.66 * Math.sin(v * tau),
      ],
      brass,
    ];
  });
}

export function shield(wood: boolean, hub = false) {
  const s = new Sculpt(),
    rand = random(122);
  const width = hub ? 13.2 : 14.4;
  for (const side of [-1, 1]) {
    function at(u: number, v: number, raise = 0): Point {
      const x = width + 0.82 - 0.77 * (u * u + v * v) + raise;
      if (hub) return [x * side, 8.48 * v * (1 - 0.18 * u * u), 12.28 * u * (1 - 0.21 * v * v)];
      const r = 37.1 + v * 8.74,
        a = u * 0.294;
      return [side * x, r * Math.cos(a) - 37.1, r * Math.sin(a)];
    }
    // The return sinks past the nearest rib, right around the perimeter.
    const border = (u: number, v: number, k: number, h: number) => at(u * k, v * k, h);
    for (const axis of [-1, 1]) {
      for (const vertical of [true, false]) {
        s.grid(8, 5, (u, _v, _i, j) => {
          const [k, h] = [
            [1, -1.7],
            [1, 0.09],
            [0.987, 0.29],
            [0.933, 0.29],
            [0.913, 0.13],
            [0.912, -0.15],
          ][j];
          const pos = u * 2 - 1;
          return [
            vertical ? border(axis, pos, k, h) : border(pos, axis, k, h),
            j === 2 ? pale : j === 3 ? brass : iron,
          ];
        });
        for (const t of [-0.78, -0.31, 0.31, 0.78]) {
          const p = vertical ? border(axis, t, 0.955, 0.32) : border(t, axis, 0.955, 0.32);
          s.grid(5, 1, (u, v) => [
            [
              p[0] + side * 0.19 * v,
              p[1] + 0.23 * Math.cos(u * tau) * (1 - v),
              p[2] + 0.23 * Math.sin(u * tau) * (1 - v),
            ],
            iron,
          ]);
        }
      }
    }
    s.grid(6, 4, (u, v) => [at(2 * u - 1, 2 * v - 1, -1.68), iron]);
    if (wood) {
      for (let i = 0; i < 11; i++) {
        const tint = ["#986746", "#d5925c", "#865238", "#b5804e"][i % 4];
        s.grid(3, 8, (u, v, k) => [
          at(((i + u - 0.008) * 2) / 11 - 1, v * 2 - 1, k === 0 || k === 3 ? -0.32 : 0.07),
          tint,
          0.65 + rand() * 0.65,
        ]);
      }
      for (const v of [-0.54, 0.54])
        s.grid(16, 3, (u, t, _i, j) => [
          at(u * 2 - 1, v + 0.13 * (t - 0.5), j === 1 || j === 2 ? 0.32 : -0.24),
          iron,
        ]);
    } else {
      s.grid(
        12,
        10,
        (u, v) => [
          at(u * 1.84 - 0.92, v * 1.84 - 0.92),
          hub ? "#782832" : rand() < 0.14 ? "#ce5850" : red,
          0.65 + rand() * 0.78,
        ],
        2,
      );
    }
    if (hub) {
      for (let i = 0; i < 16; i++) {
        const a = (i * tau) / 16;
        s.grid(2, 1, (u, v) => {
          const r = v ? 7.2 + 1.5 * Math.sin(a) ** 2 : 4.34,
            b = a + (u - 0.5) * 0.24 * (1 - v);
          return [
            [side * (width + 1.24 - 0.44 * v), r * Math.cos(b), r * Math.sin(b)],
            u === 0 ? iron : pale,
          ];
        });
      }
    }
    hoop(s, width + 1.58, -0.36, hub ? 4.37 : 4.12, 0.84, side);
  }
  // Close the saddle all the way around. Its underside is exposed as it tumbles.
  function across(x: number, u: number, v: number): Point {
    if (hub) return [x, 8.48 * v * (1 - 0.18 * u * u), 12.28 * u * (1 - 0.21 * v * v)];
    const r = 37.1 + v * 8.74;
    return [x, r * Math.cos(u * 0.294) - 37.1, r * Math.sin(u * 0.294)];
  }
  for (const sign of [-1, 1]) {
    s.grid(
      8,
      10,
      (u, v, i, j) => {
        const x = (u * 2 - 1) * (width - 0.5);
        return [
          across(x, v * 2 - 1, sign),
          i === 0 || i === 8 || j === 0 || j === 10
            ? brass
            : wood
              ? j % 2
                ? "#926142"
                : "#b98158"
              : red,
          0.68 + rand() * 0.48,
        ];
      },
      2,
    );
    s.grid(8, 6, (u, v, i) => [
      across((u * 2 - 1) * (width - 0.5), sign, v * 2 - 1),
      i % 3 ? iron : "#7d5643",
    ]);
    for (const x of [-9, 9])
      s.grid(1, 10, (u, v) => [across(x + u * 0.58, v * 2 - 1, sign * 1.022), iron]);
  }
  const metal = paint().clone();
  metal.roughness = 0.49;
  metal.metalness = 0.19;
  const mesh = s.mesh(metal);
  mesh.castShadow = false;
  return mesh;
}

/** The drum sits deep in the wheel and does not rotate with the hull. */
export function winch() {
  const group = new Group(),
    frame = new Sculpt(),
    fire = new Sculpt();
  // The cradle continues down to the inside of the hull under the stationary drum.
  block(frame, iron, 0, -7.8, 0, 23, 3.8, 18);
  for (let i = -6; i <= 6; i++) {
    block(frame, i % 2 ? iron : "#68504a", i * 1.84, 0, 0, 1.8, 14.4, 20.2);
    block(frame, brass, i * 1.84, 7.36, 0, 1.75, 0.28, 20.7);
  }
  // A capstan with a rope drum and iron cheeks on the gallery roof.
  for (const z of [-9, 9]) {
    frame.sweep(
      iron,
      [
        [-5, 7.92, z, 0.9],
        [5, 7.92, z, 0.9],
      ],
      10,
    );
    for (let n = -4; n <= 4; n++)
      frame.sweep(
        n % 2 ? brass : "#967559",
        [
          [n * 0.83 - 0.34, 7.92, z, 1.02],
          [n * 0.83 + 0.34, 7.92, z, 1.02],
        ],
        8,
      );
    for (const side of [-1, 1])
      frame.sweep(
        iron,
        [
          [side * 4, 7.92, z, 1.44],
          [side * 4.77, 7.92, z, 1.44],
          [side * 4.77, 7.92, z, 0],
        ],
        12,
      );
  }
  for (const side of [-1, 1]) {
    frame.grid(32, 6, (u, _v, _i, j) => {
      const [x, r] = [
        [11, 8.4],
        [12.35, 8.4],
        [12.7, 7.9],
        [12.8, 7.5],
        [12.8, 6.6],
        [12.6, 6.2],
        [11, 6.2],
      ][j];
      return [
        [x * side, r * Math.cos(u * tau), r * Math.sin(u * tau)],
        j === 2 || j === 5 ? brass : iron,
      ];
    });
    fire.grid(48, 9, (u, v) => {
      const r = 6.5 * v * (1 + 0.024 * Math.sin(13 * u * tau));
      return [
        [side * (12.42 + 0.37 * (1 - v)), r * Math.cos(tau * u), r * Math.sin(tau * u)],
        v < 0.35 ? "#fffadb" : v < 0.68 ? "#ffbb36" : "#f36619",
        0.9 + 0.3 * Math.cos(21 * u * tau),
      ];
    });
    for (let i = 0; i < 24; i++) {
      const a = (tau * i) / 24;
      fire.grid(1, 1, (u, v) => [
        [
          side * 12.98,
          (7.7 + 0.51 * v) * Math.cos(a + 0.13 * u),
          (7.7 + 0.51 * v) * Math.sin(a + 0.13 * u),
        ],
        "#ffba38",
      ]);
    }
    for (const z of [-8.7, 8.7]) {
      block(frame, iron, side * 11.7, 0, z, 2.4, 14.7, 1.66);
      block(frame, brass, side * 11.9, 6.3, z, 2.56, 0.36, 1.9);
    }
  }
  const seal = new Sculpt();
  for (const side of [-1, 1]) {
    seal.grid(32, 3, (u, v) => [
      [side * 14.19, (2.3 + v * 0.58) * Math.cos(tau * u), (2.3 + v * 0.58) * Math.sin(tau * u)],
      v > 0.5 ? "#ff8b21" : "#ffdd61",
    ]);
    for (let i = 0; i < 8; i++) {
      const a = (i * tau) / 8;
      seal.grid(1, 1, (u, v) => [
        [
          side * 14.23,
          (0.4 + v * 1.94) * Math.cos(a + 0.19 * u),
          (0.4 + v * 1.94) * Math.sin(a + 0.19 * u),
        ],
        "#ffab32",
      ]);
    }
  }
  const lamp = seal.mesh(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }));
  lamp.castShadow = false;
  group.add(lamp);
  const light = fire.mesh(new MeshBasicMaterial({ side: DoubleSide, vertexColors: true }));
  light.castShadow = false;
  group.add(frame.mesh(paint()), light);
  return { group, light, lamp };
}
