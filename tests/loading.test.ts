import { expect, test } from "bun:test";
import "../e2e/faults/canvas";
import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  Scene,
  ShaderMaterial,
  Vector3,
  type WebGLRenderer,
} from "three";
import { type Clock, COST, Progress, run, Shaders, type Turn } from "../src/loading";
import { keepScene } from "../src/render/keep";

function fakeClock() {
  const seen = { now: 0, pauses: 0, waits: 0 };
  const clock: Clock = {
    now: () => seen.now,
    pause: async () => {
      seen.pauses++;
    },
    wait: async () => {
      seen.waits++;
    },
  };
  return { seen, clock };
}

test("the percentage follows finished work, never goes back and stays below 100", () => {
  const progress = new Progress(["shaders", "drawShore"]);
  const all = COST.shaders + COST.drawShore;
  expect(progress.percent).toBe(0);
  progress.tell("shaders", { done: 1, all: 2 });
  const half = Math.floor((100 * COST.shaders) / 2 / all);
  expect(progress.percent).toBe(half);
  // More work of the same kind turns up.
  progress.tell("shaders", { done: 1, all: 4 });
  expect(progress.percent).toBe(half);
  progress.tell("build", { done: 1, all: 1 });
  expect(progress.percent).toBe(half);
  progress.end("shaders");
  progress.end("drawShore");
  expect(progress.percent).toBe(99);
});

test("work pauses after about 8 ms, waits when told to, and rests after a heavy piece", async () => {
  const { seen, clock } = fakeClock();
  function* work(): Generator<Turn, void> {
    for (let i = 0; i < 10; i++) {
      seen.now += 4;
      yield "work";
    }
    yield "wait";
    yield "rest";
  }
  await run(work(), clock, () => {});
  expect(seen.pauses).toBe(6);
  expect(seen.waits).toBe(1);
});

test("stopped work cleans up after itself", async () => {
  const { clock } = fakeClock();
  let isClean = false;
  function* work(): Generator<Turn, void> {
    try {
      yield "rest";
    } finally {
      isClean = true;
    }
  }
  const stop = () => {
    throw new Error("stop");
  };
  await expect(run(work(), clock, stop)).rejects.toThrow("stop");
  expect(isClean).toBe(true);
});

function driver(count: number) {
  const used: number[] = [];
  const programs = Array.from({ length: count }, (_, i) => ({
    program: {} as unknown,
    isBuilt: false,
    isReady() {
      return this.isBuilt;
    },
    getUniforms() {
      used.push(i);
    },
  }));
  const renderer = {
    info: { programs },
    debug: { checkShaderErrors: true },
  } as unknown as WebGLRenderer;
  return { programs, used, renderer };
}

test("a shader counts once the driver has built it, and is not used before", () => {
  const { programs, used, renderer } = driver(3);
  const shaders = new Shaders(renderer, true);
  const work = shaders.use();
  expect(work.next().value).toBe("wait");
  programs[2].isBuilt = true;
  shaders.look();
  expect(shaders.tally).toEqual({ done: 1, all: 3 });
  expect(work.next().value).toBe("work");
  expect(used).toEqual([2]);
  expect(work.next().value).toBe("wait");
  // Thrown away meanwhile.
  programs[0].program = undefined;
  programs[1].isBuilt = true;
  expect([...work]).toEqual(["work"]);
  expect(used).toEqual([2, 1]);
  expect(renderer.debug.checkShaderErrors).toBe(true);
});

test("where the driver does not say, each shader is a step of its own", () => {
  const { programs, used, renderer } = driver(3);
  for (const p of programs) p.isBuilt = true;
  const shaders = new Shaders(renderer, false);
  shaders.look();
  expect(shaders.tally).toEqual({ done: 0, all: 3 });
  const work = shaders.use();
  expect(work.next().value).toBe("rest");
  expect(used).toEqual([0]);
  expect(shaders.tally).toEqual({ done: 1, all: 3 });
  expect([...work]).toEqual(["rest", "rest"]);
});

test("a kept scene comes back as it was", () => {
  const scene = new Scene();
  const light = new PointLight("#fff", 2);
  const water = new ShaderMaterial({
    uniforms: { time: { value: 0 }, at: { value: new Vector3() }, all: { value: [new Vector3()] } },
  });
  const mesh = new Mesh(new BoxGeometry(), water);
  const paint = new MeshBasicMaterial({ color: "#336699" });
  const many = new InstancedMesh(new BoxGeometry(), paint, 3);
  const group = new Group().add(mesh, many);
  group.visible = false;
  scene.add(light, group);
  const back = keepScene(scene);

  light.intensity = 0;
  light.visible = false;
  group.visible = true;
  mesh.position.set(1, 2, 3);
  mesh.rotation.y = 1;
  mesh.geometry.setDrawRange(0, 3);
  water.uniforms.time.value = 5;
  water.uniforms.at.value.set(4, 5, 6);
  water.uniforms.all.value[0].set(7, 8, 9);
  paint.color.set("#fff");
  paint.opacity = 0.5;
  many.count = 1;
  many.instanceMatrix.array[12] = 9;
  back();

  expect([light.intensity, light.visible, group.visible]).toEqual([2, true, false]);
  expect(mesh.position.toArray()).toEqual([0, 0, 0]);
  expect(mesh.rotation.y).toBeCloseTo(0);
  expect(mesh.geometry.drawRange.count).toBe(Number.POSITIVE_INFINITY);
  expect(water.uniforms.time.value).toBe(0);
  expect(water.uniforms.at.value.toArray()).toEqual([0, 0, 0]);
  expect(water.uniforms.all.value[0].toArray()).toEqual([0, 0, 0]);
  expect(paint.color.equals(new Color("#336699"))).toBe(true);
  expect(paint.opacity).toBe(1);
  expect(many.count).toBe(3);
  expect(many.instanceMatrix.array[12]).toBe(0);
});
