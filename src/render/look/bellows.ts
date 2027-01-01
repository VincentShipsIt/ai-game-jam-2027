import {
  CanvasTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  type Material,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  Object3D,
} from "three";
import { random } from "../../sim/boxes";
import { block } from "./masonry";
import { type Point, paint, Sculpt, tau } from "./sculpt";

const steel = "#453d3c",
  soot = "#27242a",
  brass = "#bc854a",
  lip = "#f2c879";
const sides = [-1, 1];

function barrel(skin: Material, rump: boolean) {
  const s = new Sculpt(),
    rand = random(844);
  // A full shoulder under the station, pinched at the base of the throat.
  const stations = rump
    ? [
        [-21, 0, 0],
        [-20, 8, 7],
        [-18, 13, 11],
        [-12, 16, 14],
        [-7, 17, 15],
        [0, 17, 15],
        [8, 16.9, 14.7],
        [15, 16, 14.1],
        [21, 14, 13],
        [21, 0, 0],
      ]
    : [
        [-28, 0, 0],
        [-28, 14, 13],
        [-24, 17.1, 16.9],
        [-21, 18.3, 17.8],
        [-14, 19, 18.4],
        [-8, 19.5, 18.7],
        [0, 19.6, 18.8],
        [8, 19.7, 18.9],
        [16, 19.3, 18.6],
        [22, 18.8, 18.5],
        [26, 17.2, 17.5],
        [28, 14, 15],
        [28, 0, 0],
      ];
  s.grid(
    32,
    stations.length - 1,
    (u, v, i, j) => {
      const [z, w, h] = stations[j],
        a = tau * u;
      const r = 1 + 0.013 * Math.sin(13 * a + v * 7) + (i % 32 ? rand() - 0.5 : 0) * 0.024;
      return [
        [Math.sin(a) * w * r, Math.min(h, Math.cos(a) * h * r), z],
        "#42383a",
        (0.47 + 0.56 * rand()) * (0.66 + 0.32 * Math.cos(a)),
      ];
    },
    9,
  );

  if (rump) {
    // Worn belly hoops disappear into the edges of the rain cape.
    for (const z of [-14, -6, 3, 12]) {
      const r = z === -14 ? 0.93 : 1;
      s.grid(18, 5, (u, _v, _i, j) => {
        const angle = Math.PI * (0.39 + u * 1.22);
        const offset = [-0.42, 0.38, 0.73, 0.7, 0.38, -0.44][j];
        return [
          [
            (17 * r + offset) * Math.sin(angle),
            (15 * r + offset) * Math.cos(angle),
            z + [-1.81, -1.45, -1.24, 0.94, 1.12, 1.46][j],
          ],
          j === 2 || j === 4 ? brass : j === 3 ? "#63574b" : soot,
          0.72 + 0.38 * rand(),
        ];
      });
    }
  } else {
    for (const side of sides) {
      // Service lines join the inspection lamps underneath the pressure bands.
      for (let j = 0; j < 3; j++) {
        const z = j * 14 - 21;
        const x = side * 14.2;
        for (const offset of [0, 1.37]) {
          s.grid(4, 8, (u, v) => [
            [
              x + side * (0.22 * Math.sin(tau * u) + offset * 0.51),
              -12.4 - (6.4 - offset) * Math.sin(Math.PI * v) + 0.23 * Math.cos(tau * u),
              z + 14 * v,
            ],
            offset ? "#96703d" : "#57463f",
          ]);
        }
        s.sweep(
          steel,
          [
            [x, -11.9, z, 0.81],
            [x, -14.5, z, 0.88],
            [x, -15.08, z, 0.53],
          ],
          6,
        );
        for (const y of [-15.05, -16.43])
          s.loft(
            brass,
            [
              [y - 0.22, 0.77, 0.77, x, z],
              [y + 0.22, 0.91, 0.91, x, z],
            ],
            6,
          );
      }
    }
  }
  return s.mesh(skin);
}

/** One expanding row of ribs. Each hoop carries a raised bronze bead. */
export function lung(skin: Material) {
  const group = new Group(),
    ribs = new Sculpt(),
    piston = new Sculpt(),
    heat = new Sculpt();
  const section: [number, number, string][] = [
    [-4.6, -1.7, soot],
    [-3.4, -0.5, soot],
    [-2.2, -0.18, "#514442"],
    [-0.9, 0.07, "#403539"],
    [-0.77, 0.32, brass],
    [-0.52, 0.55, lip],
    [0.59, 0.55, brass],
    [0.84, 0.32, "#815738"],
    [0.92, 0.09, soot],
    [2.5, -0.06, "#50413f"],
    [3.4, -0.37, "#382f32"],
    [4.6, -1.8, soot],
  ];
  ribs.grid(
    24,
    section.length - 1,
    (u, _v, _i, j) => {
      const [z, r, c] = section[j],
        a = u * tau;
      return [
        [Math.sin(a) * (20 + r), Math.cos(a) * (19 + r), z],
        c,
        (0.8 + 0.18 * Math.sin(a * 7 + j)) *
          (0.8 + 0.35 * Math.cos(a)) *
          (j === 0 || j === 11 ? 0.17 : 1),
      ];
    },
    10,
  );
  const band = new InstancedMesh(ribs.geometry(), skin, 7);
  band.receiveShadow = true;
  const stamp = new Object3D();
  const body = barrel(skin, false);
  group.add(band, body);

  for (const side of sides)
    for (const z of [-17, -5, 9, 21]) {
      const first = piston.vertexCount;
      const x = side * 20.8;
      piston.loft(
        "#857156",
        [
          [1, 1, 1, x, z],
          [10, 1, 1, x, z],
        ],
        14,
      );
      for (const [y, r, c] of [
        [1.8, 1.94, steel],
        [7.3, 1.61, "#685650"],
        [10, 2.1, steel],
      ] as const) {
        piston.loft(
          c,
          [
            [y - 1, r - 0.31, r - 0.31, x, z],
            [y - 0.74, r, r, x, z],
            [y + 0.82, r, r, x, z],
            [y + 1, r - 0.33, r - 0.33, x, z],
          ],
          10,
        );
        piston.loft(
          brass,
          [
            [y + 0.4, r + 0.05, r + 0.05, x, z],
            [y + 0.66, r + 0.05, r + 0.05, x, z],
          ],
          10,
        );
      }
      piston.loft(
        "#62402a",
        [
          [10.42, 2.38, 2.38, x, z],
          [10.78, 2.41, 2.41, x, z],
          [11.74, 2.21, 2.21, x, z],
        ],
        10,
      );
      piston.tilt(first, x, 1, side * 0.49);
      heat.oval("#ffa62d", [side * 16.88, 10.52, z], 1.99, 1.9, 2.12, 9);
    }
  const lamps = new Sculpt();
  for (const side of sides)
    for (const z of [-21, -7, 7]) {
      const x = side * 14.2;
      lamps.loft(
        "#ffb241",
        [
          [-16.41, 0.58, 0.58, x, z],
          [-15, 0.57, 0.57, x, z],
        ],
        6,
      );
    }
  const pumps = piston.mesh(skin),
    light = heat.mesh(new MeshBasicMaterial({ vertexColors: true }));
  const bulbs = lamps.mesh(light.material);
  bulbs.castShadow = light.castShadow = false;
  pumps.castShadow = false;
  group.add(pumps, light, bulbs);
  return {
    group,
    rump: barrel(skin, true),
    draw(air: number, dead: boolean) {
      for (let i = 0; i < 7; i++) {
        const n = i - 3,
          r = 0.999 + 0.048 * air - 0.0048 * n * n;
        stamp.position.z = n * (7.04 + air * 1.03);
        stamp.scale.set(r, r, 1);
        stamp.updateMatrix();
        band.setMatrixAt(i, stamp.matrix);
      }
      band.instanceMatrix.needsUpdate = true;
      pumps.scale.y = light.scale.y = 0.91 + 0.21 * air;
      light.material.color.setScalar(dead ? 0.03 : 0.85 + 0.61 * air);
    },
  };
}

/** Map the whole casting in metres so a rust streak can cross several slats.
 * The two caged lamps sit above the maintenance ledge. */
export function shutterMetal(material: MeshStandardMaterial) {
  const lamps = document.createElement("canvas");
  lamps.width = lamps.height = 512;
  const c = lamps.getContext("2d")!;
  c.fillStyle = "black";
  c.fillRect(0, 0, 512, 512);
  for (const x of [70, 442]) {
    const a = c.createRadialGradient(x, 41, 0, x, 41, 108);
    a.addColorStop(0, "#ffbc5c");
    a.addColorStop(0.12, "#c65f1a");
    a.addColorStop(0.52, "#381801");
    a.addColorStop(1, "#000000");
    c.fillStyle = a;
    c.fillRect(x - 108, 0, 216, 160);
  }
  material.emissiveMap = new CanvasTexture(lamps);
  material.emissive.set(0xffffff);
  return material;
}

const lit = new MeshBasicMaterial({ side: DoubleSide, vertexColors: true });
/** Build both types of cover in front elevation. Turn the shutters onto the
 * sides when mounting them. The dark recess stays when the cover falls. */
export function valve(reed: boolean, metal: MeshStandardMaterial) {
  const group = new Group(),
    seat = new Group(),
    s = new Sculpt(),
    recess = new Sculpt(),
    fire = new Sculpt(),
    split = new Sculpt();
  const w = reed ? 13 : 11,
    h = reed ? 11 : 10;
  // The casting bells out of the round barrel. Its scalloped bottom leaves
  // room to see the ribs expanding behind the hinge.
  const casting: [number, number, string][] = [
    [-11, 0.56, soot],
    [-7, 0.77, steel],
    [-6.4, 0.8, brass],
    [-6.1, 0.83, steel],
    [-3, 0.94, "#554139"],
    [-2.8, 0.98, brass],
    [-2.3, 1, steel],
    [-1.28, 1.02, soot],
    [-0.63, 0.97, brass],
    [-0.49, 0, soot],
  ];
  recess.grid(
    24,
    casting.length - 1,
    (u, _v, _i, j) => {
      const [z, r, c] = casting[j],
        a = tau * u;
      const corner = (x: number) => Math.sign(x) * Math.abs(x) ** (reed ? 0.86 : 0.51);
      return [[corner(Math.sin(a)) * w * r, corner(Math.cos(a)) * h * r, z], c];
    },
    5,
  );
  if (!reed) {
    for (let i = -3; i <= 3; i++) {
      const y = i * 2.39;
      recess.grid(1, 4, (u, v) => [
        [
          (u - 0.5) * (w * 1.93 - 0.18 * i * i),
          y + 0.38 * Math.sin(tau * v),
          -0.02 + 0.48 * Math.cos(tau * v),
        ],
        steel,
      ]);
    }
    for (const side of sides) {
      for (const y of [-7, -2, 3, 7])
        recess.sweep(
          steel,
          [
            [side * w * 0.52, y * 0.62, -10, 0.86],
            [side * w * 0.94, y, -2.36, 0.72],
            [side * w * 0.93, y, -0.51, 0.36],
          ],
          6,
        );
    }
  }
  fire.grid(24, 3, (u, v) => [
    [Math.cos(u * tau) * w * 0.92 * v, Math.sin(u * tau) * h * 0.93 * v, reed ? 0.12 : -0.39],
    v < 0.58 ? "#ffdb71" : "#f58a26",
    (reed ? 1.77 : 0.87) - (reed ? 1 : 0.42) * v,
  ]);
  const rand = random(489);
  if (reed) {
    for (let i = -9; i <= 9; i++) {
      const x = i * 1.34;
      const length = 19 - 0.041 * x * x + rand() * 1.3;
      s.grid(5, 6, (u, v) => {
        const a = (u - 0.5) * Math.PI;
        return [
          [
            x * (0.46 + 0.54 * v) + 0.87 * Math.sin(a) * (1 - v ** 8),
            -10 + length * v,
            0.28 + 1.12 * Math.cos(a) * (1 - v ** 4),
          ],
          i % 3 ? "#d6a64f" : "#ebd3a1",
          0.74 + 0.32 * rand(),
        ];
      });
    }
    for (const side of sides)
      s.sweep(
        lip,
        [
          [0, -10, 1.2, 0.81],
          [side * 5, -8, 1.25, 0.69],
          [side * 10, -3, 1.25, 0.62],
          [side * 12.6, 6, 0.7, 0.14],
        ],
        9,
      );
  } else {
    for (let k = 0; k < 5; k++) {
      const y = k * 3.76 - 9.41;
      const slat: [number, number, string][] = [
        [0, 0, steel],
        [0, 1.14, brass],
        [0.23, 1.61, lip],
        [0.41, 1.59, "#1d5149"],
        [0.59, 1.57, "#559983"],
        [2.98, 0.92, "#327263"],
        [3.8, 0.49, "#254641"],
      ];
      s.grid(
        10,
        slat.length - 1,
        (u, _v, i, j) => {
          const [dy, z, c] = slat[j];
          return [
            [
              (2 * u - 1) * 10.68,
              y + dy + 0.91 * Math.abs(2 * u - 1) ** 2,
              z - ((k * 13 + i * 7) % 17 === 3 ? 0.35 : 0),
            ],
            c,
            (0.57 + 0.61 * rand()) * (j === 5 ? 0.57 : 1),
          ];
        },
        3,
      );
    }
    // Thick tread at box height with a dark return and two ladder rails.
    block(s, steel, 0, 9.52, 0, 21.82, 0.96, 3);
    block(s, lip, 0, 9.76, 1.52, 21.78, 0.38, 0.14);
    for (const side of sides) {
      const x = side * 8;
      block(s, soot, x, 8.48, 1.88, 0.97, 1.92, 0.83);
      block(s, lip, x, 8.48, 2.35, 0.59, 1.07, 0.23);
      for (const y of [7.77, 9.21]) block(s, brass, x, y, 2.16, 1.21, 0.25, 1.08);
      for (const dx of [-0.85, 0.85]) block(s, steel, x + dx, 0.3, 1.65, 0.18, 13.3, 0.34);
      for (let j = 0; j < 10; j++)
        block(s, j % 3 ? brass : lip, x, 6.37 - j * 1.36, 1.85, 1.86, 0.15, 0.21);
    }
    // Salt worn through to the brass along the exposed lips.
    for (let i = 0; i < 64; i++) {
      const x = (rand() - 0.5) * 18,
        y = Math.floor(rand() * 5) * 3.76 - 9.41,
        length = 0.1 + rand() ** 3 * 1.41;
      s.grid(1, 1, (u, v) => {
        const along = x + u * length;
        const height = 0.58 + v * (0.1 + rand() * 0.32) * (1 - u);
        return [
          [along, y + height + 0.91 * (along / 10.68) ** 2, 1.63 - (height - 0.59) * 0.27],
          i % 4 ? "#af925e" : "#183a34",
        ];
      });
    }
    for (const side of sides) {
      s.grid(4, 2, (u, v) => [
        [
          side * (9.85 + 0.48 * Math.sin(tau * u)),
          (v - 0.5) * 19.98,
          1.06 + 0.68 * Math.cos(tau * u),
        ],
        brass,
      ]);
      for (let j = -2; j <= 2; j++)
        s.grid(5, 1, (u, v) => [
          [
            side * 9.85 + 0.33 * v * Math.sin(tau * u),
            j * 3.93 + 0.33 * v * Math.cos(tau * u),
            1.96 - 0.31 * v,
          ],
          lip,
        ]);
    }
  }
  // A cast lifting ring and two stops give the hook a clear seat.
  s.grid(20, 5, (u, v) => {
    const a = tau * u,
      r = 2.77 + 0.42 * Math.cos(tau * v);
    return [
      [r * Math.sin(a), r * Math.cos(a), 1.69 + 0.42 * Math.sin(tau * v)],
      v > 0.5 ? brass : lip,
    ];
  });
  for (const side of sides) block(s, brass, side * 2.8, 0, 1.69, 1.17, 1.62, 1.22);

  // Index order is the propagation order of the split.
  for (const side of sides) {
    const path: Point[] = Array.from({ length: 24 }, (_, j) => [
      side * ((j / 24) * w),
      Math.sin(j * 0.36) * 2 + rand() * 1.36 + (j / 24) * 6,
      2.21,
    ]);
    split.grid(1, 23, (u, _v, _i, j) => {
      const [x, y, z] = path[j];
      return [[x, y + u * (0.54 - j * 0.017), z], "#ffbf45", 2.4];
    });
  }
  const cracks = split.mesh(lit),
    light = fire.mesh(lit.clone());
  light.castShadow = cracks.castShadow = false;
  const housing = recess.mesh(paint());
  housing.castShadow = false;
  seat.add(housing, light);
  const cover = s.mesh(reed ? paint() : metal);
  if (!reed) {
    const { position, uv } = cover.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      uv.setXY(i, 0.5 + position.getX(i) / 22, 0.5 + position.getY(i) / 20);
    }
    for (const mesh of [cover, cracks, light, housing]) {
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) / w,
          y = pos.getY(i) / h;
        pos.setXYZ(
          i,
          w * x * (1 - 0.049 * y * y + 0.022 * y),
          h * y * (1 - 0.046 * x ** 4 * (1 - Math.max(0, y))),
          pos.getZ(i) - 0.51 * x * x - 0.48 * y * y,
        );
      }
    }
  }
  group.add(cover, cracks);
  return { group, seat, light, cracks };
}
