import { expect, test } from "bun:test";
import { DoubleSide, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { arm, palm, wrist } from "../src/render/look/limbs";
import { Sculpt } from "../src/render/look/sculpt";
import { Giant } from "../src/sim/giant";

test("both hand backs carry a hunter at the exact height of the climbable box", () => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  const ray = new Raycaster();
  for (const [i, hand] of new Giant().hand.entries()) {
    const mesh = palm(hand.half, material, i ? 1 : -1);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox?.max.y).toBe(hand.half.y);
    for (const z of [-hand.half.z + 0.01, -10, -5, 0, 5, 7, 9])
      for (const x of [-11, -8, -4, 0, 4, 8, 11]) {
        ray.set(new Vector3(x, 10, z), new Vector3(0, -1, 0));
        const [hit] = ray.intersectObject(mesh);
        expect(hit?.point.y).toBeCloseTo(hand.half.y, 5);
      }
  }
});

test("the forearm leaves room for a rider who boards at the rear edge after a slam", () => {
  for (const side of [-1, 1]) {
    const giant = new Giant();
    const i = side < 0 ? 0 : 1;
    const fore = giant.fore[i],
      hand = giant.hand[i];
    const s = new Sculpt();
    arm(s, fore.half, true, side);
    const mesh = s.mesh(new MeshBasicMaterial({ side: DoubleSide }));
    const flex = wrist(mesh, fore, hand);
    giant.attack("slam", giant.body.clone().add(new Vector3(29 * side, 0, 50)));
    for (let frame = 0; frame < 240; frame++) giant.step(1 / 60);
    flex();
    mesh.position.copy(fore.pos);
    mesh.quaternion.copy(fore.quat);
    mesh.updateMatrixWorld();
    for (const x of [-1.6, 0, 1.6]) {
      const feet = hand.pos.clone().add(new Vector3(x, hand.half.y, -hand.half.z));
      const ray = new Raycaster(feet, new Vector3(0, 1, 0), 0, 3);
      expect(ray.intersectObject(mesh)).toHaveLength(0);
    }
  }
});

test("each of the three finger pads fills the end of the hand with a recess on either side", () => {
  const material = new MeshBasicMaterial({ side: DoubleSide });
  for (const [i, hand] of new Giant().hand.entries()) {
    const h = hand.half;
    const mesh = palm(h, material, i ? 1 : -1);
    const reach = (x: number) => {
      const ray = new Raycaster(new Vector3(x, 0, 2 * h.z), new Vector3(0, 0, -1));
      return ray.intersectObject(mesh, false)[0]?.point.z ?? -h.z;
    };
    const radius = h.x / 3;
    for (const finger of [-1, 0, 1]) {
      const center = 2 * finger * radius;
      for (const offset of [-0.5, 0, 0.5]) {
        expect(reach(center + offset * radius)).toBeGreaterThan(0.8 * h.z);
      }
    }
    for (const x of [-radius, radius]) expect(reach(x)).toBeLessThan(0.4 * h.z);
  }
});
