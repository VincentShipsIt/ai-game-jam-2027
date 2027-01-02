import { type Object3D, Raycaster, Vector3 } from "three";
import type { Box } from "../../../sim/boxes";
import type { Plate } from "../../../sim/giant";

// Only test the part being climbed, including its hinged armour. The visual
// shell can be well outside the box when it is on the point of falling off.
const surfaces = new WeakMap<Box, { mesh: Object3D; plate?: Plate }[]>();
export function surface(box: Box, mesh: Object3D, plate?: Plate) {
  const parts = surfaces.get(box) ?? [];
  parts.push({ mesh, plate });
  surfaces.set(box, parts);
}
const ray = new Raycaster();
const from = new Vector3(),
  into = new Vector3();
export function contact(box: Box, at: Vector3, normal: Vector3, offset: number, reach: number) {
  const parts = surfaces.get(box);
  if (!parts) return at;
  ray.set(from.copy(at).addScaledVector(normal, reach), into.copy(normal).negate());
  ray.far = reach * 2;
  for (const { mesh, plate } of parts) {
    if (plate?.broken || !mesh.visible) continue;
    mesh.updateWorldMatrix(true, true);
    const hit = ray.intersectObject(mesh, true)[0];
    if (hit && hit.distance <= ray.far) {
      ray.far = hit.distance;
      at.copy(hit.point).addScaledVector(normal, offset);
    }
  }
  return at;
}
