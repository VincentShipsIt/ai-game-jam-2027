import { expect, test } from "bun:test";
import { DoubleSide, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { palm } from "../src/render/look/limbs";
import { Giant } from "../src/sim/giant";

test("both hand backs carry a hunter at the exact height of the climbable box", () => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const ray = new Raycaster();
  for (const [i, hand] of new Giant().hand.entries()) {
    const mesh = palm(hand.half, material, i ? 1 : -1);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox?.max.y).toBe(hand.half.y);
    for (const z of [-8, -4, 0, 3, 5])
      for (const x of [-7, -5, -2.7, 0, 2.7, 5, 7]) {
        ray.set(new Vector3(x, 10, z), new Vector3(0, -1, 0));
        const [hit] = ray.intersectObject(mesh);
        expect(hit?.point.y).toBeCloseTo(hand.half.y, 5);
      }
  }
});
