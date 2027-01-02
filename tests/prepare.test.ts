import { expect, test } from "bun:test";
import {
  BoxGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  Vector4,
  type WebGLRenderer,
} from "three";
import { comesOn, drawAll, goesOut } from "../src/render/prepare";

function stage() {
  const scene = new Scene();
  const material = new MeshStandardMaterial();
  const many = new InstancedMesh(new BoxGeometry(), material, 4);
  many.count = 0;
  const part = new Mesh(new BoxGeometry(), material);
  part.geometry.setDrawRange(3, 0);
  const holder = new Group();
  holder.visible = false;
  const lamp = new PointLight();
  comesOn(lamp, 1);
  holder.add(part, lamp);
  scene.add(new PointLight(), many, holder);
  return { scene, many, part, holder, lamp };
}

const viewport = new Vector4(0, 0, 800, 600);
function fake(render: (scene: Scene) => void) {
  return {
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => null,
    setRenderTarget() {},
    getViewport: (v: Vector4) => v.copy(viewport),
    setViewport(x: number | Vector4, y = 0, w = 0, h = 0) {
      if (x instanceof Vector4) viewport.copy(x);
      else viewport.set(x, y, w, h);
    },
    compile: () => new Set(),
    render,
  } as unknown as WebGLRenderer;
}

const lit = (scene: Scene) => {
  let n = 0;
  scene.traverseVisible((o) => {
    if (o instanceof PointLight) n++;
  });
  return n;
};

test("everything is drawn once for each set of lights, the present one last", () => {
  const { scene, many, part, holder } = stage();
  const seen: number[] = [];
  const renderer = fake((s) => {
    seen.push(lit(s));
    expect(viewport.toArray()).toEqual([0, 0, 1, 1]);
    expect(holder.visible).toBe(true);
    expect(part.frustumCulled).toBe(false);
    expect(many.count).toBe(1);
    expect(part.geometry.drawRange.count).toBeGreaterThan(0);
  });
  drawAll(renderer, scene, new PerspectiveCamera(), true);
  expect(seen).toEqual([2, 1]);
  expect(viewport.toArray()).toEqual([0, 0, 800, 600]);
});

test("of lights that go out briefly, only one is out at a time", () => {
  const scene = new Scene();
  for (let i = 0; i < 3; i++) {
    const light = new PointLight();
    goesOut(light);
    scene.add(light);
  }
  const seen: number[] = [];
  drawAll(
    fake((s) => seen.push(lit(s))),
    scene,
    new PerspectiveCamera(),
    true,
  );
  expect(seen).toEqual([2, 3]);
});

for (const fails of [false, true])
  test(`the scene is put back as it was${fails ? ", also after an error" : ""}`, () => {
    const { scene, many, part, holder, lamp } = stage();
    const renderer = fake(() => {
      part.geometry.computeBoundingSphere();
      many.computeBoundingSphere();
      lamp.layers.enable(1);
      if (fails) throw new Error("no picture");
    });
    const run = () => drawAll(renderer, scene, new PerspectiveCamera(), true);
    if (fails) expect(run).toThrow("no picture");
    else run();
    expect(holder.visible).toBe(false);
    expect(lamp.visible).toBe(true);
    expect(lamp.layers.mask).toBe(1);
    expect(part.frustumCulled).toBe(true);
    expect(many.count).toBe(0);
    expect(many.boundingSphere).toBeNull();
    expect(part.geometry.boundingSphere).toBeNull();
    expect(part.geometry.drawRange).toEqual({ start: 3, count: 0 });
    expect(renderer.shadowMap.autoUpdate).toBe(true);
  });
