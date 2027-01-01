import { expect, test } from "bun:test";
import { DoubleSide, MeshStandardMaterial, Raycaster, Texture, Vector3 } from "three";
import { bell } from "../src/render/look/bell";
import { coastline } from "../src/render/look/coast";
import { Giant } from "../src/sim/giant";

test("the nape and crown both enclose the hinge as the jaw rises and turns", () => {
  const g = new Giant();
  const material = new MeshStandardMaterial({ side: DoubleSide });
  const { group: head } = bell(material, new Texture(), g.head.half);
  const neck = coastline(g.torso, g, material);
  for (const mood of ["walk", "kneel"] as const) {
    g.setMood(mood);
    for (const side of [-1, 1]) {
      g.heard.loud = 1;
      g.heard.at.copy(g.body).add(new Vector3(side * 60, 0, 18));
      for (let frame = 0; frame < 120; frame++) g.step(1 / 60);
      const hinge = g.torso.toWorld(new Vector3(0, 14, 28), new Vector3());
      for (const [part, mesh] of [
        [g.torso, neck],
        [g.head, head],
      ] as const) {
        mesh.position.copy(part.pos);
        mesh.quaternion.copy(part.quat);
        mesh.updateMatrixWorld();
        for (const axis of [0, 1, 2]) {
          for (const sign of [-1, 1]) {
            const direction = new Vector3().setComponent(axis, sign);
            const ray = new Raycaster(hinge, direction, 0, 40);
            const hit = ray.intersectObject(mesh)[0];
            expect(hit?.distance).toBeGreaterThan(0.5);
          }
        }
      }
    }
  }
});
