import {
  BatchedMesh,
  Group,
  Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
  type Scene,
} from "three";
import { type Box, random } from "../../sim/boxes";
import type { Giant, Plate } from "../../sim/giant";
import type { PlateLook } from "../giant";
import { listeningHead } from "./breakpalm-head";
import { colony, hide as makeHide } from "./breakpalm-hide";
import { coastline, coastRadius } from "./coast";
import { falls } from "./falls";
import { wrist } from "./limbs";
import { Sculpt, tau } from "./sculpt";
import { reflect } from "./tide";

/** A flattened arc across the spine, rolling under the flank into hanging folds. */
function mantle(part: Box, g: Giant, hide: MeshStandardMaterial) {
  const h = part.half,
    flank = g.flanks.includes(part),
    shoulder = g.shoulders.includes(part);
  const along = flank ? h.x : h.z,
    across = flank ? h.z : h.x;
  const side = part === g.flanks[0] ? -1 : 1;
  const skin = new Sculpt();
  const rand = random(g.parts.indexOf(part) + 872);
  const rows = flank ? 66 : shoulder ? 12 : 26;
  const spine = part === g.back || part === g.ridge;
  const path = (t: number) => Math.sin(t * 4) * 0.64 + 0.26 * Math.cos(t * 9);
  skin.grid(36, rows + 2, (u, _v, _i, j) => {
    const a = tau * u;
    const t = Math.max(-1, Math.min(1, (2 * (j - 1)) / rows - 1));
    const x = Math.sin(a),
      y = Math.cos(a);
    const length = t * along;
    const exponent = shoulder ? 2.45 : flank ? 10 : 6;
    const r = (Math.abs(x) ** exponent + Math.abs(y) ** exponent) ** (-1 / exponent);
    const end =
      j === 0 || j === rows + 2 ? 0 : shoulder ? (1 - t ** 4) ** 0.34 : 1 - 0.06 * t ** 10;
    const wave =
      Math.cos(length * 0.42 + x * 2 + y * 1.6 + Math.sin(length * 0.23)) +
      0.38 * Math.sin(length * 1.15 - y * 3);
    const fold = wave * (0.024 + 0.04 * (1 - y));
    const width = x * r * end * across * (1 + fold);
    // Carry the hunter flush through both ends of the slope. The folds start outside the route.
    const height =
      !shoulder && end > 0 && y > 0.84 && Math.abs(width) < across * 0.46
        ? h.y
        : y * r * h.y * end * (1 + fold * (1 - y)) + 0.07 * wave;
    const lane = Math.abs(width - path(t));
    const worn = y > 0.8 && lane < across * 0.32 + 0.55 * wave;
    const salt = y > 0.55 && Math.sin(length * 0.26 + x * 5) > 0.33;
    const color =
      worn && !shoulder
        ? "#ede0be"
        : y < -0.3
          ? "#475660"
          : salt
            ? "#abb4a5"
            : y > 0.57
              ? "#627669"
              : "#858c84";
    const p: [number, number, number] = flank
      ? [side * length, height, width]
      : [width, height, length];
    return [
      p,
      color,
      0.83 + 0.17 * wave + 0.2 * rand(),
      [(width + height * 0.48) / 14, (length + height * 0.71) / 17],
    ];
  });
  // Salt gathers in the low, backward-pointing folds on both sides of the running line.
  if (!shoulder)
    for (const edge of [-1, 1]) {
      const count = Math.floor(along * (spine ? 0.45 : 0.26));
      for (let i = 0; i < count; i++) {
        const t = (2 * (i + 0.33 + 0.37 * rand())) / count - 1;
        const x = path(t) + edge * across * (0.4 + rand() * 0.16),
          z = t * along;
        const at = (w: number, y: number, d: number): [number, number, number] =>
          flank ? [side * d, y, w] : [w, y, d];
        const crest = spine ? 0.46 : 0.34;
        skin.grid(6, 4, (u, _v, _i, j) => {
          const a = u * tau,
            r = [1, 0.94, 0.71, 0.42, 0][j];
          const point = at(
            x + Math.sin(a) * r * (0.94 + 0.28 * rand()) + edge * 0.17 * j,
            h.y + [-0.78, -0.19, 0.02, crest * 0.6, crest][j],
            z + Math.cos(a) * r * 2.7 - j * 0.43,
          );
          return [point, j < 2 ? "#415150" : j === 2 ? "#849187" : "#d4c9a6", 0.78 + 0.26 * rand()];
        });
        if (i % 4 === 1) {
          const [cx, cy, cz] = at(x, h.y - 0.08, z);
          colony(skin, cx, cy, cz, rand);
        }
      }
    }
  if (flank) {
    // Long kelp fronds cling to the wet fore-edge, well outside the worn strip.
    for (let i = 0; i < 32; i++) {
      const anchor = -94 + rand() * 120;
      const length = 3 + rand() * 8;
      for (let j = 0; j < 5; j++) {
        const x = anchor + rand() * 3,
          y = h.y - 2 - rand() * 3;
        const reach = length * (0.45 + 0.65 * rand());
        skin.grid(1, 5, (u, v) => [
          [
            side * (x - 0.57 * v * reach + Math.sin(v * 6 + x) * 0.44 + u * (1 - v) * 0.55),
            y - reach * v,
            h.z - 1.42 + Math.min(1, v * 5) * 2.12 + 0.32 * Math.sin(x + v * 5),
          ],
          v < 0.4 ? "#344739" : j % 2 ? "#79783e" : "#64734c",
        ]);
      }
    }
    // The three pools curl over the same lips as the moving curtains of water.
    for (const [x, w] of [
      [-64, 21],
      [-44, 12],
      [-19, 10],
    ]) {
      skin.grid(20, 8, (u, v) => {
        const edge = Math.abs(2 * u - 1);
        const z = h.z - 0.62 - (1 - v) * (11 - 5 * edge ** 2 + Math.sin(u * 11));
        return [
          [
            side * (x + (u - 0.5) * w * (0.59 + 0.42 * v)),
            h.y + 0.09 - 0.31 * edge ** 4 - 0.47 * (1 - v) ** 8 - 0.24 * v ** 8,
            z,
          ],
          v > 0.85 || edge > 0.93 ? "#cad9c9" : "#5f969a",
          0.8 + 0.38 * rand(),
        ];
      });
    }
  }
  if (shoulder) {
    const side = part === g.shoulders[0] ? -1 : 1;
    for (let i = 0; i < 6; i++) {
      const x = side * (-9 + i * 3.4);
      skin.sweep(
        i % 2 ? "#a5a491" : "#7f8a82",
        [
          [x - 2 * side, 4, -3, 0],
          [x, 5.4, 1, 1.7],
          [x + side, 3.6, 8.86, 2.12],
          [x + 2 * side, 1, 10.83 - 3 * (x / h.x) ** 2, 1.86],
          [x + 3 * side, -4, 8, 0.35],
        ],
        7,
      );
    }
  }
  return skin.mesh(hide);
}

/** Keep the existing flat palm and flexible wrist, including the boarding edge behind the hand. */
function shapeLimb(mesh: Mesh, part: Box, fore: boolean, hide: MeshStandardMaterial) {
  const { position, color } = mesh.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i);
    const fold = fore
      ? Math.cos(y * 1.57 + z * 0.37 + x * 0.14)
      : Math.cos(z * 1.17 + 0.31 * Math.abs(x));
    const salt = 0.69 + 0.09 * fold + 0.13 * Math.cos(x * 0.67 + z * 0.41);
    color.setXYZ(i, color.getX(i) * salt * 0.86, color.getY(i) * salt, color.getZ(i) * salt * 1.14);
    if (fore) {
      const r = 1 + 0.031 * fold + 0.054 * Math.sin(y * 0.19);
      position.setXYZ(i, x * r, y, z * r);
    } else if (Math.abs(x) > 9 || z < -13) {
      const corner =
        Math.max(0, Math.abs(x) - 9) * Math.max(0, -z - 13) * Math.min(1, (part.half.y - y) * 0.5);
      position.setXYZ(i, x - Math.sign(x) * corner * 0.13, y, z + 0.13 * corner);
    }
  }
  mesh.geometry.computeVertexNormals();
  if (!fore) {
    mesh.layers.enable(1);
    const nails = new Sculpt(),
      rand = random(519);
    const h = part.half;
    for (const finger of [-1, 0, 1]) {
      const x = (finger * h.x * 2) / 3,
        z = h.z - Math.abs(finger) * 1.45;
      nails.sweep(
        "#837b64",
        [
          [x, 2.4, z - 6, 1.98],
          [x, 2.27, z - 4.1, 2.33],
          [x, 1.48, z - 1.6, 2.05],
          [x, 0.5, z - 0.15, 1.54],
          [x, -1.34, z + 0.65, 0.85],
          [x, -2.61, z + 0.78, 0.04],
        ],
        12,
      );
      colony(nails, x, h.y, 7 + rand(), rand);
    }
    for (const side of [-1, 1]) {
      colony(nails, side * 10.4, h.y, -1, rand);
      colony(nails, side * 9.5, h.y, -11, rand);
    }
    mesh.add(nails.mesh(hide));
  }
}

export class Breakpalm {
  private readonly followBoxes: () => void;
  private readonly parts: [Box, Object3D][] = [];
  private readonly streams: ReturnType<typeof falls>[] = [];
  private readonly wrists: (() => void)[] = [];
  private readonly head: ReturnType<typeof listeningHead>;
  constructor(
    scene: Scene,
    private readonly g: Giant,
    private readonly armour: PlateLook,
  ) {
    const hide = makeHide();
    this.head = listeningHead(g.head.half, hide);
    // These boxes have their own transforms even when the shoulders rear up.
    const batched = [
      g.back,
      g.ridge,
      ...g.haunches,
      ...g.flanks,
      ...g.shoulders,
      ...g.arches,
      g.torso,
      ...g.shin,
      ...g.thigh,
      ...g.upper,
    ];
    const shapes = batched.map((part) => {
      if (
        part === g.back ||
        part === g.ridge ||
        g.haunches.includes(part) ||
        g.flanks.includes(part) ||
        g.shoulders.includes(part)
      )
        return mantle(part, g, hide).geometry;
      const shape = coastline(part, g, hide).geometry;
      const plate = g.plates.find((p) => p.part === part && p.kind === "leg");
      if (plate) {
        // A soft new shell is thinner than a mature one. Keep the tendons beneath both.
        const pos = shape.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i),
            y = pos.getY(i),
            z = pos.getZ(i);
          const end = Math.max(0, Math.abs(y - plate.local.y) - plate.box.half.y);
          const r = (plate.box.half.x - 0.91 + end * 0.47) * coastRadius(Math.atan2(x, z), 4.2);
          const scale = Math.min(1, r / Math.hypot(x, z));
          pos.setXYZ(i, x * scale, y, z * scale);
        }
        shape.computeVertexNormals();
      }
      return shape;
    });
    const bank = new BatchedMesh(
      batched.length,
      shapes.reduce((n, s) => n + s.attributes.position.count, 0),
      shapes.reduce((n, s) => n + s.index!.count, 0),
      hide,
    );
    bank.castShadow = bank.receiveShadow = true;
    bank.sortObjects = false;
    bank.frustumCulled = false;
    scene.add(bank);
    const matrix = new Matrix4();
    const ids = shapes.map((shape) => bank.addInstance(bank.addGeometry(shape)));
    this.followBoxes = () => {
      for (const [i, box] of batched.entries())
        bank.setMatrixAt(ids[i], matrix.makeRotationFromQuaternion(box.quat).setPosition(box.pos));
    };
    for (const part of g.parts) {
      const body = new Group();
      if (part === g.head) body.add(this.head.group);
      else if (!batched.includes(part)) {
        const mesh = coastline(part, g, hide);
        const fore = g.fore.indexOf(part);
        if (fore >= 0 || g.hand.includes(part)) shapeLimb(mesh, part, fore >= 0, hide);
        if (fore >= 0) this.wrists.push(wrist(mesh, part, g.hand[fore]));
        body.add(mesh);
      }
      const flank = g.flanks.indexOf(part);
      if (flank >= 0) {
        const stream = falls(flank ? 1 : -1, part.half);
        this.streams.push(stream);
        body.add(stream.mesh);
      }
      armour.mount(
        body,
        g.plates.filter((p) => p.part === part),
        g.shin.includes(part),
      );
      if (g.foot.includes(part) || part === g.head) reflect(body);
      if (!body.children.length) continue;
      scene.add(body);
      this.parts.push([part, body]);
    }
  }
  rip(plate: Plate) {
    this.armour.rip(plate);
  }
  draw(dt: number, time: number) {
    for (const [part, mesh] of this.parts) {
      mesh.position.copy(part.pos);
      mesh.quaternion.copy(part.quat);
    }
    this.followBoxes();
    for (const flex of this.wrists) flex();
    for (const stream of this.streams) stream.material.uniforms.time.value = time;
    this.head.draw(this.g.mood, time);
    this.armour.draw(dt, time);
  }
}
