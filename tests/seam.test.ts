import { expect, test } from "bun:test";
import "../e2e/faults/canvas";
import {
  type BufferGeometry,
  Group,
  Mesh,
  type MeshBasicMaterial,
  type Object3D,
  Scene,
  Triangle,
  Vector3,
} from "three";
import { GiantLook } from "../src/render/giant";
import { shell } from "../src/render/look/breakpalm-shell";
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
  const plate = new Giant().plates[0];
  const wear = new Wear();
  const group = new Group();
  const { cracks, marks } = shell(plate);
  const { seam } = wear.add(plate, group, new Group(), marks());
  const draw = (seconds: number) => {
    for (let t = 0; t < seconds - 1e-6; t += DT) wear.draw(plate, group, cracks, DT, 0);
  };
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
  const plate = new Giant().plates[0];
  const group = new Group();
  new Wear().add(plate, group, new Group(), shell(plate).marks());
  for (const mesh of group.children as Lit[]) {
    expect(mesh.material.depthWrite).toBe(false);
    expect(mesh.renderOrder).toBeGreaterThan(0);
    expect(mesh.renderOrder).toBeLessThan(4);
  }
  expect(gashAt(GASH.closes)).toEqual({ bright: GASH.calm, closed: 1 });
});

const seen = (root: Object3D) => {
  const all = new Set<Lit>();
  root.traverseVisible((o) => {
    if (o instanceof Mesh) all.add(o);
  });
  return all;
};

/** The faces of a mesh, in the world. */
function facesOf(mesh: Mesh) {
  const { index, attributes } = mesh.geometry;
  const corner = (i: number) =>
    new Vector3()
      .fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
      .applyMatrix4(mesh.matrixWorld);
  const count = index ? index.count : attributes.position.count;
  return Array.from(
    { length: count / 3 },
    (_, i) => new Triangle(corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)),
  );
}

test("the seam of every plate lies on the grown shell while it closes", () => {
  const giant = new Giant();
  const scene = new Scene();
  const look = new GiantLook(scene, giant, () => {}, true);
  const draw = () => look.draw(DT, 0);
  const a = new Vector3();
  const b = new Vector3();
  expect(giant.plates.length).toBe(9);
  for (const plate of giant.plates) {
    draw();
    const before = seen(scene);
    plate.seam = true;
    draw();
    const opened = [...seen(scene)].filter((mesh) => !before.has(mesh));
    expect(opened.length, plate.name).toBe(1);
    const [seam] = opened;
    const wide = width(seam);
    for (let i = 0; i < 29; i++) draw();
    const line = seam.geometry.attributes.position;
    expect([...line.array].every(Number.isFinite), plate.name).toBe(true);
    expect(width(seam), plate.name).toBeLessThan(wide * 0.6);
    expect(width(seam), plate.name).toBeGreaterThan(0);

    scene.updateMatrixWorld();
    const grown = seam.parent!.getObjectByName("shell") as Mesh;
    const faces = facesOf(grown);
    const off: number[] = [];
    for (let i = 0; i < line.count; i++) {
      a.fromBufferAttribute(line, i).applyMatrix4(seam.matrixWorld);
      let nearest = Number.POSITIVE_INFINITY;
      for (const face of faces)
        nearest = Math.min(nearest, a.distanceTo(face.closestPointToPoint(a, b)));
      off.push(nearest);
    }
    // It spans the gaps between the scutes, so it hangs free beside the highest of them.
    off.sort((one, other) => one - other);
    expect(off[off.length >> 1], plate.name).toBeLessThan(0.8);
    expect(off[off.length - 1], plate.name).toBeLessThan(1.9);
    plate.seam = false;
  }
});
