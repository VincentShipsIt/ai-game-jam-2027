import {
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  Points,
  PointsMaterial,
  RepeatWrapping,
} from "three";
import { random } from "../../sim/boxes";
import { glow } from "../shapes";
import { block } from "./masonry";
import { type Point, paint, Sculpt } from "./sculpt";

const brass = "#be9154",
  iron = "#383337",
  slate = "#484447",
  brick = "#99482c";

/** Staggered eaves shed thin lines of water at the corners. */
export function rainCape() {
  const shell = new Sculpt(),
    run = new Sculpt(),
    rand = random(328);
  const group = new Group();
  for (let k = 0; k < 3; k++) {
    const front = 21 - 12.5 * k;
    for (const side of [-1, 1]) {
      function at(u: number, v: number, drop = 0): Point {
        const overhang = Math.max(0, 2 * v - 1);
        const x = side * u * (18.5 + overhang * 0.52 - 0.8 * k);
        const y =
          3.5 -
          0.28 * k -
          u ** 4 * (9 + 1.4 * k) -
          0.58 * Math.sin(Math.PI * v) +
          overhang * 0.66 * u;
        return [x, y - drop, front - (16 + u * 1.1) * v + u ** 3 * 1.35];
      }
      shell.grid(
        15,
        10,
        (u, v, i, j) => [
          at(u, v),
          j === 10 || i === 15
            ? "#dab373"
            : j === 9 || i === 14
              ? brass
              : k === 1
                ? "#507262"
                : "#637261",
          0.67 + 0.54 * rand(),
        ],
        3,
      );
      for (const end of [true, false]) {
        shell.grid(15, 1, (u, v) => [
          end ? at(u, 1, 1.04 * v) : at(1, u, 1.04 * v),
          v === 0 ? brass : iron,
        ]);
      }
      shell.grid(7, 4, (u, v) => [at(u, v, 1.04), iron]);
      const [x, y, z] = at(1, 0.84);
      for (let i = 0; i < 5; i++) {
        const w = rand() * 0.72 + 0.21,
          offset = rand() * 3,
          height = 8 + rand() * 19;
        run.grid(1, 7, (u, v) => [
          [x + side * (v ** 0.48 * 1.76 + u * 0.17), y - height * v, z + offset + u * w + v * 1.7],
          "#cfebf4",
          1 - v,
        ]);
      }
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = "white";
    ctx.globalAlpha = rand() * 0.62;
    ctx.fillRect(rand() * 64, rand() * 256, rand() * 6, rand() * 48);
  }
  const map = new CanvasTexture(canvas);
  map.wrapT = RepeatWrapping;
  const water = run.mesh(
    new MeshBasicMaterial({
      map,
      vertexColors: true,
      transparent: true,
      side: DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      opacity: 0.59,
    }),
  );
  water.castShadow = false;
  group.add(shell.mesh(paint()), water);
  return {
    group,
    draw(time: number) {
      map.offset.y = -time * 0.67;
    },
  };
}

export function station() {
  const group = new Group(),
    works = new Sculpt(),
    truss = new Sculpt(),
    pane = new Sculpt(),
    stamp = new Object3D();
  const stacks: Point[] = [],
    rand = random(507);
  const count = 16,
    stampColor = new Color();
  block(works, iron, 0, 4.14, 0, 20, 1.54, 74);
  block(works, "#725649", 0, 4.9, 0, 19.8, 0.2, 74);
  for (const x of [-3.6, 3.6]) block(works, brass, x, 4.97, 0, 0.14, 0.06, 73.85);
  block(truss, iron, 0, -0.87, 0, 0.67, 9.3, 0.65);
  block(truss, brass, 0, 2.77, 0, 0.92, 0.27, 0.88);
  for (const sign of [-1, 1])
    truss.sweep(
      iron,
      [
        [0, -5, 0, 0.37],
        [0, 3.46, sign * 4.52, 0.29],
      ],
      4,
    );
  const trestle = new InstancedMesh(truss.geometry(), paint(), count * 2);
  // Pairs of arched windows and their transoms share one lit mesh.
  for (const x of [-1, 1]) {
    pane.grid(3, 1, (u, v) => [
      [x * 1.83, 0.66 + v * (1.54 + 0.25 * Math.sin(u * Math.PI)), (u - 0.5) * 0.84],
      "#ffba58",
      1.94,
    ]);
    pane.grid(1, 1, (u, v) => [[x * 1.86, 1.43 + 0.11 * v, 0.9 * (u - 0.5)], iron]);
    pane.grid(1, 1, (u, v) => [[x * 1.86, 0.66 + 1.7 * v, 0.08 * (u - 0.5)], iron]);
  }
  const lamps = new InstancedMesh(
    pane.geometry(),
    new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }),
    160,
  );
  lamps.count = 0;
  let index = 0;
  for (const side of [-1, 1]) {
    const x = side * 7.75;
    for (let i = 0; i < count; i++) {
      stamp.position.set(x, 0, -34.5 + i * 4.6);
      stamp.updateMatrix();
      trestle.setMatrixAt(index++, stamp.matrix);
    }
    block(works, brass, side * 9.94, 4.55, 0, 0.26, 0.29, 74);
    for (const y of [5.38, 6.12]) block(works, iron, side * 9.95, y, 0, 0.09, 0.09, 73.75);
    for (let i = 0; i < 33; i++)
      block(works, iron, side * 9.95, 5.51, 2.28 * (i - 16), 0.11, 1.26, 0.11);
    for (let k = 0; k < 6; k++) {
      const z = 30 - k * 12;
      const h = k === 2 || k === 4 ? 5.7 : 3;
      block(works, brick, x, 5 + h / 2, z, 3.62, h, 10.96);
      for (const e of [-1, 1]) {
        works.grid(1, 1, (u, v) => [
          [x + e * 2.15 * u, 5 + h + 1.46 * (1 - u), z + (v - 0.5) * 11.5],
          slate,
        ]);
        works.grid(2, 1, (u, v) => [
          [x + (u - 0.5) * 3.62 * (1 - v), 5 + h + v * 1.46, z + e * 5.48],
          brick,
        ]);
        block(works, brass, x + e * 2.11, 5 + h, z, 0.16, 0.19, 11.58);
        for (let i = 0; i < 8; i++)
          block(works, "#713c30", x + e * 1.83, 5 + h / 2, z + i * 1.5 - 5.25, 0.31, h, 0.16);
      }
      block(works, iron, x, 6.46 + h, z, 0.26, 0.31, 11.67);
      if (k % 2 === 0) {
        block(works, brick, x, 6.52 + h, z - 1.6 * side, 1.68, 1.85, 1.69);
        block(works, slate, x, 7.53 + h, z - 1.6 * side, 2.11, 0.36, 2.14);
      }
      for (let j = 0; j < h - 1; j += 2.7)
        for (let i = -3; i <= 3; i++) {
          stamp.position.set(x, 5 + j, z + i * 1.5);
          stamp.updateMatrix();
          lamps.setMatrixAt(lamps.count, stamp.matrix);
          stampColor.setScalar(rand() < 0.19 ? 0.035 : 0.64 + rand() * 0.67);
          lamps.setColorAt(lamps.count++, stampColor);
        }
      const top = 5 + h + 3.1 + 4 * rand(),
        dz = z + 3 * side;
      works.loft(
        "#843d2b",
        [
          [5, 1, 1, x, dz],
          [top - 0.95, 0.54, 0.54, x, dz],
          [top - 0.82, 0.75, 0.75, x, dz],
          [top, 0.75, 0.75, x, dz],
        ],
        10,
      );
      works.loft(
        iron,
        [
          [top - 0.38, 0.8, 0.8, x, dz],
          [top, 0.8, 0.8, x, dz],
          [top, 0, 0, x, dz],
        ],
        10,
      );
      stacks.push([x, top, dz]);
    }
  }
  const steam = new BufferGeometry(),
    pos = new Float32BufferAttribute(new Float32Array(stacks.length * 29 * 3), 3);
  steam.setAttribute("position", pos);
  const plumes = new Points(
    steam,
    new PointsMaterial({
      map: glow(),
      size: 4.12,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
      color: "#c0c6ce",
    }),
  );
  plumes.frustumCulled = false;
  group.add(works.mesh(paint()), trestle, lamps, plumes);
  return {
    group,
    draw(time: number, dead: boolean) {
      lamps.visible = plumes.visible = !dead;
      if (dead) return;
      for (let i = 0; i < pos.count; i++) {
        const [x, y, z] = stacks[Math.floor(i / 29)],
          t = (time * 0.25 + i / 29) % 1;
        pos.setXYZ(i, x - 9 * t * t + Math.sin(i * 17) * t, y + 8 * t, z + Math.cos(i * 23) * t);
      }
      pos.needsUpdate = true;
    },
  };
}
