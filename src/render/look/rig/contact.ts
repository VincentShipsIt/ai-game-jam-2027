import { Box3, type BufferGeometry, Matrix4, type Mesh, type Object3D, Ray, Vector3 } from "three";
import type { Box } from "../../../sim/boxes";
import type { Fighter } from "../../../sim/fighter";
import type { Plate } from "../../../sim/giant";
import { smooth } from "./motion";

// The offline fault detector also constructs the giant, without a browser.
export const rigEnabled = new URLSearchParams(globalThis.location?.search).get("hunter") === "new";

type Face = NonNullable<Fighter["on"]>;
type Part = { mesh: Mesh; plate?: Plate };
const surfaces = new WeakMap<Box, Part[]>();
const bounds = new WeakMap<BufferGeometry, Box3[]>();
const block = 96;
const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3();
function vertex(g: BufferGeometry, i: number, out: Vector3) {
  return out.fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(i) : i);
}
// The shell is rigid in mesh space. Most of its triangles are nowhere near a
// given handhold. Group adjacent strips once, before the first climb.
export function surface(box: Box, root: Object3D, plate?: Plate) {
  if (!rigEnabled) return;
  const parts = surfaces.get(box) ?? [];
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    parts.push({ mesh, plate });
    const g = mesh.geometry;
    if (bounds.has(g)) return;
    const boxes: Box3[] = [];
    const count = g.index?.count ?? g.attributes.position.count;
    for (let i = 0; i < count; i += block) {
      const box = new Box3();
      for (let j = i; j < Math.min(i + block, count); j++) box.expandByPoint(vertex(g, j, a));
      boxes.push(box);
    }
    bounds.set(g, boxes);
  });
  surfaces.set(box, parts);
}

const ray = new Ray(),
  inv = new Matrix4(),
  hit = new Vector3(),
  from = new Vector3();
export class Pin {
  private part?: Part;
  private box?: Box;
  private face = 0;
  private step = new Vector3();
  private local = new Vector3();
  private point = new Vector3();
  readonly destination = new Vector3();
  private start = new Vector3();
  private elapsed = 1;
  // Lift a moving foot over the lip before it takes weight on the new face.
  private travel(on: Face, normal: Vector3, dt: number) {
    this.destination.copy(this.point);
    this.elapsed += dt;
    if (this.elapsed < 0.1) {
      const t = this.elapsed / 0.1;
      this.point
        .lerp(on.box.toWorld(this.start, a), 1 - smooth(t))
        .addScaledVector(normal, 0.11 * Math.sin(Math.PI * t));
    }
    return this.point;
  }
  // A kick can outlast the climbing state. Follow the same planted point
  // until the boots leave it, including any movement of the plate hinge.
  follow() {
    if (this.part) this.part.mesh.localToWorld(this.point.copy(this.local));
    else this.box?.toWorld(this.local, this.point);
    this.destination.copy(this.point);
    return this.point;
  }
  release() {
    this.box = undefined;
    this.part = undefined;
  }
  // Save the point in the actual hinged plate, including its impact motion.
  // A cut, torso sway or the giant's walk never counts as a step.
  hold(
    on: Face,
    at: Vector3,
    normal: Vector3,
    offset: number,
    reach: number,
    stride: number,
    dt = 0,
  ) {
    const { box, face, local } = on;
    const id = (face.axis + 1) * face.sign;
    if (
      this.box === box &&
      id === this.face &&
      !this.part?.plate?.broken &&
      this.step.distanceToSquared(local) < stride * stride
    ) {
      this.follow();
      return this.travel(on, normal, dt);
    }
    this.elapsed = dt && this.box === box ? 0 : 1;
    if (!this.elapsed) box.toLocal(this.point, this.start);
    this.box = box;
    this.face = id;
    this.step.copy(local);
    this.part = undefined;
    this.point.copy(at);
    from.copy(at).addScaledVector(normal, reach);
    let far = reach * 2;
    for (const part of surfaces.get(box) ?? []) {
      const { mesh, plate } = part;
      if (plate?.broken || !mesh.visible) continue;
      mesh.updateWorldMatrix(true, false);
      inv.copy(mesh.matrixWorld).invert();
      ray.origin.copy(from).applyMatrix4(inv);
      ray.direction.copy(normal).negate().transformDirection(inv);
      const g = mesh.geometry;
      const boxes = bounds.get(g)!;
      const count = g.index?.count ?? g.attributes.position.count;
      for (let k = 0; k < boxes.length; k++) {
        if (!ray.intersectsBox(boxes[k])) continue;
        const end = Math.min((k + 1) * block, count);
        for (let i = k * block; i < end; i += 3) {
          if (
            !ray.intersectTriangle(
              vertex(g, i, a),
              vertex(g, i + 1, b),
              vertex(g, i + 2, c),
              false,
              hit,
            )
          )
            continue;
          hit.applyMatrix4(mesh.matrixWorld);
          const distance = hit.distanceTo(from);
          if (distance >= far) continue;
          far = distance;
          this.part = part;
          this.point.copy(hit).addScaledVector(normal, offset);
        }
      }
    }
    if (this.part) this.part.mesh.worldToLocal(this.local.copy(this.point));
    else box.toLocal(this.point, this.local);
    return this.travel(on, normal, dt);
  }
}
