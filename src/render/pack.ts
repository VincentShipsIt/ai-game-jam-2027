/**
 * Draws the small monsters as one crowd: one call for all bodies of a kind and one for the marks
 * that show where a rush will go. A body knows only where one is, where it faces, its state and
 * for how long, so another body can take the place of the plain blocks.
 */
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  type Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  type Scene,
  Shape,
  ShapeGeometry,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { isSmall, sourceOf } from "../sim/monsters";
import type { Figure, PackKind } from "../sim/pack";
import { T } from "../sim/tuning";
import { noOutline } from "./look/outfit";

/** How a body holds itself in one moment. */
export interface Pose {
  /** Metres up, and forward. */
  lift: number;
  ahead: number;
  /** Radians: nose down, and over to the side. */
  pitch: number;
  roll: number;
  /** Stretch along its width, height and length. */
  wide: number;
  tall: number;
  long: number;
  /** Multiplies its colours. */
  readonly tint: Color;
}

/** What a later drawing delivers for one kind. */
export interface Body {
  /** Facing +z, standing on y = 0. */
  geometry(): BufferGeometry;
  material(): Material;
  /** `beat` differs from one to the next, so that they do not move in step. */
  pose(f: Figure, beat: number, out: Pose): void;
}

const K = T.pack.kinds["small-timber"];
const clamp = (x: number) => Math.min(1, Math.max(0, x));

function block(
  color: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  tilt = 0,
) {
  const g = new BoxGeometry(w, h, d).rotateZ(tilt).translate(x, y, z);
  const c = new Color(color);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.deleteAttribute("uv");
  return g;
}

/** Plain blocks of wood colour, between knee and hip high on the hunter. */
const BLOCKS: Body = {
  geometry() {
    const parts = [
      block("#7a4e2c", 1.1, 0.36, 1.0, 0, 0.4, 0),
      // Planks laid over its back like a shell.
      block("#a8743f", 0.62, 0.14, 1.15, 0, 0.74, -0.04),
      block("#94643a", 0.6, 0.13, 1.0, 0.5, 0.6, -0.06, -0.5),
      block("#9c6a3c", 0.6, 0.13, 1.05, -0.5, 0.6, -0.02, 0.5),
      block("#4e3220", 0.6, 0.28, 0.3, 0, 0.38, 0.6),
      block("#ffd27a", 0.13, 0.09, 0.06, 0.16, 0.43, 0.76),
      block("#ffd27a", 0.13, 0.09, 0.06, -0.16, 0.43, 0.76),
    ];
    for (const x of [-0.52, 0.52])
      for (const z of [-0.34, 0.34])
        parts.push(block("#3f2817", 0.22, 0.32, 0.24, x, 0.15, z, x * 0.5));
    return mergeGeometries(parts);
  },
  material: () =>
    new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.85,
      emissive: "#3a2210",
    }),
  pose({ mood, age }, beat, o) {
    const t = Math.max(0, age);
    switch (mood) {
      case "rise": {
        const k = clamp(t / K.rise);
        o.lift = -1 + k + Math.sin(k * Math.PI) * 0.5;
        break;
      }
      case "wait":
        o.tall = 1 + 0.04 * Math.sin(t * 3 + beat);
        break;
      case "drift":
      case "flee": {
        const hop = Math.abs(Math.sin(t * (mood === "flee" ? 11 : 8) + beat));
        o.lift = hop * 0.35;
        o.pitch = (hop - 0.5) * 0.25;
        o.tall = 0.9 + hop * 0.15;
        if (mood === "flee") o.lift -= 1.4 * clamp((t - T.pack.flee + 0.5) / 0.5);
        break;
      }
      case "windup": {
        // Rears up, shivers and glows hotter until it goes.
        const k = clamp(t / K.windup);
        const up = clamp(k * 3);
        o.tall = 1 + 0.15 * up - 0.3 * k * k;
        o.wide = 1 + 0.2 * k;
        o.ahead = -0.4 * k;
        o.lift = 0.25 * up;
        o.pitch = -0.55 * up;
        o.roll = Math.sin(t * 55) * 0.1 * k;
        o.tint.setRGB(1.6 + 2.4 * k, 0.8 + 0.2 * k, 0.5 - 0.3 * k);
        break;
      }
      case "attack": {
        const k = clamp(t / K.rush);
        o.lift = Math.sin(k * Math.PI) * 0.9;
        o.pitch = 0.5 * k - 0.25;
        o.long = 1.25;
        o.wide = 0.9;
        o.tint.setRGB(3, 1.1, 0.4);
        break;
      }
      case "recover":
        o.tall = 0.85 + 0.15 * clamp(t / K.recover);
        break;
      case "stagger": {
        const k = 1 - clamp(t / 0.5);
        o.pitch = -0.6 * k - 0.15;
        o.roll = Math.sin(t * 18) * 0.3;
        if (t < 0.1) o.tint.setRGB(3, 2.6, 2.2);
        break;
      }
      case "fall": {
        const k = clamp(t / T.pack.lie);
        o.pitch = -Math.min(Math.PI, t * 9);
        o.lift = 0.7 * clamp(t * 4) - 1.6 * clamp((k - 0.6) / 0.4);
        if (t < 0.12) o.tint.setRGB(3.2, 2.8, 2.2);
        else o.tint.setScalar(0.7);
        break;
      }
    }
  },
};

export const BODIES: Record<PackKind, Body> = { "small-timber": BLOCKS };

/** Chevrons on the water, pointing along +z over one metre. */
function lane() {
  const parts = [0, 1, 2, 3, 4].map((i) => {
    const s = new Shape();
    const y = -i / 5;
    s.moveTo(-0.5, y);
    s.lineTo(0, y - 0.1);
    s.lineTo(0.5, y);
    s.lineTo(0.5, y - 0.06);
    s.lineTo(0, y - 0.16);
    s.lineTo(-0.5, y - 0.06);
    s.closePath();
    return new ShapeGeometry(s);
  });
  return mergeGeometries(parts).rotateX(-Math.PI / 2);
}

const o = new Object3D();
const pose: Pose = {
  lift: 0,
  ahead: 0,
  pitch: 0,
  roll: 0,
  wide: 1,
  tall: 1,
  long: 1,
  tint: new Color(),
};

/** All of one kind, drawn together. */
export class Crowd {
  readonly bodies: InstancedMesh;
  readonly lanes: InstancedMesh;
  private readonly length: number;
  private readonly windup: number;

  constructor(
    scene: Scene,
    kind: PackKind = "small-timber",
    private readonly body: Body = BODIES[kind],
  ) {
    const source = sourceOf(kind);
    const most = isSmall(source) ? source.most : 0;
    const k = T.pack.kinds[kind];
    this.length = k.dash * k.rush;
    this.windup = k.windup;
    // Someone who passes in front is no stone to see the player through.
    this.bodies = new InstancedMesh(body.geometry(), noOutline(body.material()), most);
    this.bodies.renderOrder = 4;
    this.bodies.castShadow = true;
    this.lanes = new InstancedMesh(
      lane(),
      new MeshBasicMaterial({
        color: new Color("#ff7a2e").multiplyScalar(1.5),
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
        side: DoubleSide,
      }),
      most,
    );
    this.lanes.renderOrder = 3;
    this.bodies.setColorAt(0, pose.tint);
    for (const mesh of [this.bodies, this.lanes]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.visible = false;
      scene.add(mesh);
    }
    this.bodies.instanceColor!.setUsage(DynamicDrawUsage);
  }

  draw(all: readonly Figure[]) {
    let n = 0;
    let marks = 0;
    const most = this.bodies.instanceMatrix.count;
    for (let i = 0; i < all.length && n < most; i++) {
      const f = all[i];
      if (f.mood === "gone" || f.mood === "asleep" || f.age < 0) continue;
      pose.lift = pose.ahead = pose.pitch = pose.roll = 0;
      pose.wide = pose.tall = pose.long = 1;
      pose.tint.setScalar(1);
      this.body.pose(f, i * 2.4, pose);
      const x = Math.sin(f.facing);
      const z = Math.cos(f.facing);
      o.position.set(f.pos.x + x * pose.ahead, f.pos.y + pose.lift, f.pos.z + z * pose.ahead);
      o.rotation.set(pose.pitch, f.facing, pose.roll, "YXZ");
      o.scale.set(pose.wide, pose.tall, pose.long);
      o.updateMatrix();
      this.bodies.setMatrixAt(n, o.matrix);
      this.bodies.setColorAt(n++, pose.tint);
      if (f.mood !== "windup") continue;
      const k = clamp(f.age / this.windup);
      o.position.set(f.pos.x + x * 0.8, 0.3, f.pos.z + z * 0.8);
      o.rotation.set(0, f.facing, 0);
      o.scale.set(1.1, 1, (this.length - 0.8) * (0.5 + 0.5 * clamp(k * 2)));
      o.updateMatrix();
      this.lanes.setMatrixAt(marks++, o.matrix);
    }
    this.bodies.count = n;
    this.lanes.count = marks;
    this.bodies.visible = n > 0;
    this.lanes.visible = marks > 0;
    if (n) {
      this.bodies.instanceMatrix.needsUpdate = true;
      this.bodies.instanceColor!.needsUpdate = true;
    }
    if (marks) this.lanes.instanceMatrix.needsUpdate = true;
  }
}
