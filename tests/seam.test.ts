import { expect, test } from "bun:test";
import "../e2e/faults/canvas";
import { type BufferGeometry, Group, type Mesh, type MeshBasicMaterial, Vector3 } from "three";
import { GASH, gashAt, Wear } from "../src/render/look/wear";
import { Giant } from "../src/sim/giant";

const DT = 1 / 60;
type Lit = Mesh<BufferGeometry, MeshBasicMaterial>;

/** The widest of the bright band, across it. */
function width(mesh: Lit) {
  const p = mesh.geometry.attributes.position;
  let most = 0;
  for (let i = 0; i < p.count; i += 2)
    most = Math.max(
      most,
      new Vector3()
        .fromBufferAttribute(p, i)
        .distanceTo(new Vector3().fromBufferAttribute(p, i + 1)),
    );
  return most;
}

test("an open seam dims in 0.1 s and closes to a narrow line in 0.2 s, but stays in sight", () => {
  const plate = new Giant().plateAt("thigh");
  const wear = new Wear();
  const group = new Group();
  wear.add(plate, group, new Group());
  const draw = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += DT) wear.draw(plate, group, cracks, DT, 0);
  };
  const cracks = group.children[0] as Mesh;
  const seam = group.children[2] as Lit;
  draw(DT);
  expect(seam.visible).toBe(false);
  plate.seam = true;
  draw(DT);
  const wide = width(seam);
  const bright = seam.material.color.b;
  draw(0.12);
  expect(seam.material.color.b).toBeLessThan(bright * 0.6);
  draw(0.1);
  expect(width(seam)).toBeLessThan(wide * 0.6);
  expect(seam.visible).toBe(true);
  expect(seam.material.color.b).toBeGreaterThan(0.8);
  // The next seam opens wide again.
  plate.seam = false;
  draw(DT);
  plate.seam = true;
  draw(DT);
  expect(width(seam)).toBeCloseTo(wide);
});

test("the light on a plate is drawn before the hunter and hides nobody behind it", () => {
  const plate = new Giant().plateAt("thigh");
  const group = new Group();
  new Wear().add(plate, group, new Group());
  for (const mesh of group.children as Lit[]) {
    expect(mesh.material.depthWrite).toBe(false);
    expect(mesh.renderOrder).toBeGreaterThan(0);
    expect(mesh.renderOrder).toBeLessThan(4);
  }
  expect(gashAt(GASH.closes)).toEqual({ bright: GASH.calm, closed: 1 });
});
