import { expect, test } from "bun:test";
import "../e2e/faults/canvas";
import { type SkinnedMesh, Vector3 } from "three";
import { head } from "../src/render/look/breakpalm-head";

const turns = (mesh: SkinnedMesh) =>
  mesh.skeleton.bones.slice(1).map((b) => 2 * Math.atan2(b.quaternion.x, b.quaternion.w));

test("Breakpalm's jaws take the angles they are given, and open by mood without them", () => {
  const h = head(new Vector3(10, 14, 10));
  h.draw("walk", 1 / 60, 0, false, { lower: 0.4, upper: -0.2 });
  const [upper, lower] = turns(h.mesh);
  expect(upper).toBeCloseTo(-0.2, 5);
  expect(lower).toBeCloseTo(0.4, 5);

  for (let i = 1; i < 120; i++) h.draw("bite", 1 / 60, i / 60);
  const [up, down] = turns(h.mesh);
  expect(up).toBeCloseTo(-0.38, 1);
  expect(down).toBeCloseTo(0.57, 1);
});
