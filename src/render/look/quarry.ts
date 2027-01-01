import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Object3D,
  Points,
  PointsMaterial,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import type { Giant } from "../../sim/giant";
import { glow } from "../shapes";
import { seaMist } from "./coast";
import { block } from "./masonry";
import { type Point, paint, Sculpt } from "./sculpt";

const iron = "#2b323b",
  slate = "#394654",
  stone = "#9c9989",
  brass = "#deb875";

function house() {
  const s = new Sculpt();
  block(s, stone, 0, 0.81, 0, 2.86, 1.66, 1.92);
  block(s, iron, 0, 1.64, 0, 3.04, 0.15, 2.16);
  for (const side of [-1, 1]) {
    s.grid(1, 1, (u, v) => [[(u - 0.5) * 3.11, 1.68 + 0.72 * v, side * 1.14 * (1 - v)], slate]);
    s.grid(3, 1, (_u, v, i) => [[(i - 1.5) * 0.62, 0.24 + v * 1.18, side * 0.97], "#503623"]);
    for (const x of [-0.97, -0.32, 0.32, 0.97])
      s.grid(1, 1, (u, v) => [
        [x + 0.31 * (u - 0.5), 0.96 + v * 0.37, side * 0.99],
        "#ffad42",
        x === 0.32 ? 0.8 : 2.5,
      ]);
    for (const x of [-0.97, 0.32, 0.97])
      s.grid(1, 1, (u, v) => [
        [x + 0.31 * (u - 0.5), 0.31 + v * 0.39, side * 0.99],
        "#ff9726",
        x < 0 ? 2.7 : 1.8,
      ]);
    s.grid(1, 1, (u, v) => [[side * 1.44, 1.64 + v * 0.76, (u - 0.5) * 2 * (1 - v)], stone]);
  }
  return s.geometry();
}

function crane() {
  const s = new Sculpt();
  const beam = (a: Point, b: Point, r: number, c = iron) =>
    s.sweep(
      c,
      [
        [...a, r],
        [...b, r],
      ],
      4,
    );
  for (const side of [-1, 1]) {
    beam([side * 0.94, 0, 0], [0, 4.2, 0], 0.21);
    beam([0, 4, side * 0.33], [5.3, 7, side * 0.33], 0.16);
    beam([-1.6, 4.1, side * 0.52], [0.2, 7.8, 0], 0.085);
    beam([0.2, 7.8, 0], [5.3, 7, side * 0.33], 0.063);
  }
  beam([0, 3.8, 0], [0.2, 7.8, 0], 0.13);
  beam([5.3, 7, -0.33], [5.3, 7, 0.33], 0.14);
  beam([5.3, 7, 0], [5.3, 2.9, 0], 0.064);
  beam([0, 4, 0], [5.3, 6.35, 0], 0.1);
  for (let i = 0; i < 6; i++)
    beam([i, 4 + 0.44 * i, 0], [i + 0.45, 4.25 + 0.57 * i, 0], 0.073, brass);
  block(s, iron, 0, 3.35, 0, 3.5, 1.58, 1.74);
  block(s, brass, 0, 4.16, 0, 3.76, 0.18, 2);
  block(s, stone, 5.3, 2.54, 0, 1.13, 0.77, 0.94);
  for (const x of [-0.96, -0.3, 0.36])
    s.grid(1, 1, (u, v) => [[x + u * 0.36, 3.23 + v * 0.51, 0.89], "#ffbd50", 2.6]);
  return s.geometry();
}

/** All ledges share the torso's motion. Bake their fixed slopes into one set of instances. */
export function quarry(g: Giant) {
  const group = new Group(),
    works = new Sculpt(),
    rand = random(361);
  const stonework = seaMist(paint());
  const houses = new InstancedMesh(house(), stonework, 144);
  const cranes = new InstancedMesh(crane(), stonework, 12);
  houses.count = cranes.count = 0;
  const stacks: Vector3[] = [];
  const o = new Object3D();
  function place(mesh: InstancedMesh, x: number, y: number, z: number, angle: number, k: number) {
    o.position.set(x, y, z);
    o.rotation.y = angle;
    o.scale.set(k, k * (0.91 + rand() * 0.62), k);
    o.updateMatrix();
    mesh.setMatrixAt(mesh.count++, o.matrix);
  }
  // The salt pans step down the seaward wall. Leave the centre of every slope clear for climbing.
  for (const side of [-1, 1]) {
    const flank = g.flanks[side > 0 ? 1 : 0];
    const local = (x: number, y: number, z: number) =>
      g.torso.toLocal(flank.toWorld(new Vector3(side * x, y, z), new Vector3()), new Vector3());
    for (const [i, x] of [-81, -70, -60, -36, -27, -11, 2, 15].entries()) {
      const high = i % 2 === 1;
      const p = local(x, high ? 12.6 : -1, high ? 11 : 19.8);
      const width = high ? 10 : 12;
      const y = p.y,
        z = p.z;
      block(works, stone, p.x, y - 2.44, z, width, 4.88, 4.15);
      block(works, iron, p.x, y - 0.32, z, width + 0.23, 0.53, 4.49);
      block(works, "#f8ead4", p.x, y, z, width + 0.28, 0.14, 4.54);
      for (let j = 0; j < 4; j++) {
        place(houses, p.x + (j - 1.5) * 2.34, y, z + 0.59, 0, 0.62 + rand() * 0.16);
        if (!high) place(houses, p.x + (j - 1.5) * 2.48, y, z - 0.85, 0, 0.76);
      }
      if (high)
        place(cranes, p.x + side * 2.7, y, z - 1.74, side < 0 ? 3.5 : -0.47, 0.83 + rand() * 0.22);
      else
        for (let j = 0; j < 3; j++) {
          block(
            works,
            "#dad6c5",
            p.x,
            y - 1.42 - j,
            z + 2.17 + j * 0.18,
            width - 0.39 * j,
            0.39,
            0.61,
          );
        }
      if (i === 1 || i === 5) {
        const sx = p.x - side * 3.2,
          sz = z - 1.4;
        works.loft(
          slate,
          [
            [y, 0.65, 0.65, sx, sz],
            [y + 5.9, 0.45, 0.45, sx, sz],
            [y + 6, 0.56, 0.56, sx, sz],
            [y + 6.42, 0.56, 0.56, sx, sz],
          ],
          8,
        );
        stacks.push(new Vector3(sx, y + 6.3, sz));
      }
    }
    // A continuous incline railway, with trestles and brass guardrails.
    for (const [dy, dz, r, c] of [
      [0, 0, 0.57, slate],
      [0.64, 0, 0.11, brass],
      [0.64, 1, 0.11, brass],
    ] as const) {
      const a = local(-91, -6 + dy, 21 + dz),
        b = local(23, -6 + dy, 21 + dz);
      works.sweep(
        c,
        [
          [...a.toArray(), r],
          [...b.toArray(), r],
        ],
        5,
      );
    }
    for (let i = 0; i < 37; i++) {
      const p = local(-91 + 3.1 * i, -6, 21);
      works.sweep(
        iron,
        [
          [p.x, p.y - 2.7, p.z - 4.9, 0.21],
          [p.x, p.y, p.z + 0.5, 0.15],
          [p.x, p.y + 1, p.z + 0.5, 0.09],
        ],
        4,
      );
      // Loaded quarry carts and lamps mark the line at night.
      if (i % 7 === 1 || i % 7 === 2) {
        const first = works.vertexCount;
        block(works, iron, p.x, p.y + 1.12, p.z + 0.27, 2.38, 1.04, 1.62);
        works.oval("#fff2d6", [p.x, p.y + 1.59, p.z + 0.27], 1.04, 0.47, 0.74, 5);
        works.tilt(first, p.x, p.y, -g.flankAngle * side);
      }
      works.grid(1, 1, (u, v) => [
        [p.x + u * 0.19, p.y + 0.98 + v * 0.32, p.z + 0.55],
        "#ffae46",
        2.7,
      ]);
    }
    for (let i = 0; i < 8; i++) {
      const p = g.torso.toLocal(
        g.ridge.toWorld(new Vector3(side * 11.7, 8.28, 14 - 4.1 * i), new Vector3()),
        new Vector3(),
      );
      block(works, slate, p.x, p.y - 1, p.z, 7.4, 2.1, 4.15);
      for (let j = -1; j <= 1; j++) {
        const x = p.x + j * 2.15;
        place(houses, x, p.y, p.z + 0.22, (side * Math.PI) / 2, 0.83 + rand() * 0.21);
      }
      block(works, stone, p.x + side * 3.48, p.y - 0.88, p.z, 0.47, 2.38, 4.12);
      block(works, brass, p.x + side * 3.48, p.y + 0.36, p.z, 0.59, 0.15, 4.15);
      if (i === 1 || i === 6) place(cranes, p.x + side * 3, p.y, p.z, side > 0 ? -0.3 : 3.48, 0.98);
    }
  }
  const bank = works.mesh(stonework);
  bank.castShadow = false;
  const steam = new BufferGeometry();
  const pos = new Float32BufferAttribute(new Float32Array(stacks.length * 21 * 3), 3);
  steam.setAttribute("position", pos);
  const plumes = new Points(
    steam,
    new PointsMaterial({
      map: glow(),
      size: 3.8,
      color: "#ebf5ff",
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  plumes.frustumCulled = false;
  group.add(bank, houses, cranes, plumes);
  return {
    group,
    draw(time: number) {
      for (let i = 0; i < pos.count; i++) {
        const p = stacks[Math.floor(i / 21)];
        const t = (i / 21 + time * 0.22) % 1;
        pos.setXYZ(
          i,
          p.x - 7 * t * t + Math.sin(33 * i) * t,
          p.y + t * 9,
          p.z + t * Math.cos(i * 13),
        );
      }
      pos.needsUpdate = true;
    },
  };
}
