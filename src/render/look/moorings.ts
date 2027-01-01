import { DoubleSide, Group, MeshBasicMaterial } from "three";
import { random } from "../../sim/boxes";
import { block } from "./masonry";
import { shipSkin } from "./salt";
import { type Point, paint, Sculpt, tau } from "./sculpt";

const brass = "#edc799",
  pale = "#ffe1b3",
  iron = "#48383a";

function hoop(s: Sculpt, x: number, y: number, r: number, t: number, side: number) {
  s.grid(32, 8, (u, v, i, j) => {
    const a = tau * u,
      b = tau * v,
      radius = r + t * Math.cos(b);
    return [
      [side * (x + t * Math.sin(b)), y + radius * Math.cos(a), radius * Math.sin(a)],
      i % 8 === 0 ? pale : j === 2 ? "#e9c9a5" : j === 1 ? "#927669" : iron,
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
  // The saddle follows the box at the centre of each edge. Roll its
  // corners down slightly to meet the curve of the wheel.
  function across(x: number, u: number, v: number): Point {
    if (hub) return [x, 8.52 * v * (1 - 0.075 * u * u), 12.28 * u * (1 - 0.15 * v * v)];
    return [x, 8.76 * v - (1.26 - 0.36 * v) * u * u, 11 * u * (1 + 0.07 * v)];
  }
  // Meet the side plates on the same eight samples as the bevel. There is
  // no second coplanar surface underneath the rolled lip when the saddle spins.
  const extent = (u: number, v: number) => width + 0.82 - 0.77 * (u * u + v * v);
  const panels: [number, number][] = [];
  for (const side of [-1, 1]) {
    function at(u: number, v: number, raise = 0): Point {
      const x = extent(u, v) + raise;
      return across(side * x, u, v);
    }
    // A rolled metal rim overlaps the painted skin.
    const border = (u: number, v: number, k: number, h: number) => at(u * k, v * k, h);
    for (const axis of [-1, 1]) {
      for (const vertical of [true, false]) {
        s.grid(8, 4, (u, _v, _i, j) => {
          const [k, h] = [
            [1, 0.09],
            [0.987, 0.29],
            [0.933, 0.29],
            [0.913, 0.13],
            [0.912, -0.15],
          ][j];
          const pos = u * 2 - 1;
          return [
            vertical ? border(axis, pos, k, h) : border(pos, axis, k, h),
            j === 1 ? pale : j === 2 ? brass : iron,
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
    const first = s.vertexCount;
    if (wood) {
      // The caulk and nail heads follow the individual boards.
      s.grid(24, 8, (u, v, i) => [
        at(1.84 * u - 0.92, 1.84 * v - 0.92, i % 2 ? 0.13 : -0.09),
        "#fff5de",
      ]);
      panels.push([first, s.vertexCount]);
      for (const v of [-0.54, 0.54])
        s.grid(16, 3, (u, t, _i, j) => [
          at(u * 2 - 1, v + 0.13 * (t - 0.5), j === 1 || j === 2 ? 0.32 : -0.24),
          iron,
        ]);
    } else {
      s.grid(12, 10, (u, v) => [
        at(u * 1.84 - 0.92, v * 1.84 - 0.92),
        hub ? "#d2c2d0" : "#fff3eb",
        0.84 + rand() * 0.46,
      ]);
      panels.push([first, s.vertexCount]);
    }
    // A forged backing plate seats the iron eye. The dark lower reveal
    // separates the ring from the painted field even in diffuse light.
    s.grid(32, 3, (u, _v, _i, j) => {
      const r = (hub ? 4.37 : 4.12) + [-1.28, -1.06, 1.12, 1.31][j];
      const a = u * tau;
      return [
        [side * (width + [0.48, 0.89, 0.86, 0.27][j]), r * Math.cos(a) - 0.36, r * Math.sin(a)],
        j === 2 ? "#643e2a" : "#231b20",
      ];
    });
    for (const z of [-1, 1]) {
      const x = side * (width + 0.94);
      block(s, iron, x, 4.14, z * 1.72, 0.49, 2.01, 1.68);
      for (const y of [3.58, 4.7]) block(s, brass, x + side * 0.26, y, z * 1.72, 0.25, 0.36, 0.36);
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
    // Paired iron stiles and brass steps cross the seam at the rim.
    if (!hub) {
      for (const u of [0.63, 0.79]) {
        s.grid(3, 8, (t, v, i) => [
          at(u + 0.028 * (t - 0.5), 1.69 * v - 0.845, i === 1 || i === 2 ? 0.33 : -0.12),
          iron,
        ]);
      }
      for (let j = 0; j < 13; j++) {
        const v = (j - 6) * 0.13;
        s.grid(1, 4, (u, t) => [
          at(0.616 + 0.188 * u, v + 0.018 * Math.sin(t * tau), 0.33 + 0.13 * Math.cos(t * tau)),
          j % 3 === 0 ? pale : brass,
        ]);
      }
    }
    hoop(s, width + 1.76, -0.36, hub ? 4.37 : 4.12, 0.84, side);
  }
  // Close the saddle all the way around. Its underside is exposed as it tumbles.
  for (const sign of [-1, 1]) {
    const first = s.vertexCount;
    s.grid(8, 8, (u, v, i, j) => {
      const x = (u * 2 - 1) * (extent(v * 2 - 1, sign) + 0.09);
      return [
        across(x, v * 2 - 1, sign),
        i === 0 || i === 8 || j === 0 || j === 8 ? "#aaa5a2" : "#fff7ee",
        0.83 + rand() * 0.31,
      ];
    });
    panels.push([first, s.vertexCount]);
    const end = s.vertexCount;
    s.grid(8, 8, (u, v, i) => [
      across((u * 2 - 1) * (extent(sign, v * 2 - 1) + 0.09), sign, v * 2 - 1),
      i % 3 ? "#ba9d87" : "#805844",
    ]);
    panels.push([end, s.vertexCount]);
    // Low metal runners follow the crown between the two brass edge strips.
    // They sit flush enough that the hunter can run straight across.
    for (const side of [-1, 1]) {
      for (const x of [3.6, 11.6])
        s.grid(4, 8, (u, v, i) => [
          across(
            side * (x + (u - 0.5) * 0.95),
            v * 2 - 1,
            sign * [0.99, 1.013, 1.018, 1.013, 0.99][i],
          ),
          i === 1 ? brass : iron,
        ]);
      for (let j = 0; j < 14; j++) {
        const z = (j - 6.5) / 7.25;
        s.grid(1, 3, (u, v, _i, k) => [
          across(
            side * (0.34 + 3.26 * u),
            z + 0.04 * (v - 0.5) + 0.054 * u,
            sign * (k === 1 || k === 2 ? 1.014 : 0.992),
          ),
          k === 0 || k === 3 ? iron : j % 4 === 0 ? brass : "#7a6656",
        ]);
      }
    }
  }
  const metal = paint().clone();
  metal.map = metal.bumpMap = shipSkin();
  metal.bumpScale = 0.16;
  metal.roughness = 0.49;
  metal.metalness = 0.19;
  const mesh = s.mesh(metal);
  const uv = mesh.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i),
      v = uv.getY(i);
    if (panels.some(([a, b]) => i >= a && i < b))
      uv.setXY(i, (wood ? 0.5 : 0) + 0.002 + 0.496 * u, 0.204 + 0.792 * v);
    else uv.setXY(i, u * 0.25, 0.008 + 0.184 * v);
  }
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
