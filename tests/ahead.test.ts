import { afterAll, beforeAll, expect, test } from "bun:test";
import "../e2e/faults/canvas";
import type { Object3D, PointLight, Scene, Vector2, Vector4, WebGLRenderer } from "three";
import { Ahead } from "../src/render/ahead";
import type { Quality } from "../src/render/quality";
import { Hollow } from "../src/sim/hollow";
import { Inside } from "../src/sim/inside";

const page = {
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener() {},
  removeEventListener() {},
};
const before = new Map<string, PropertyDescriptor | undefined>();
beforeAll(() => {
  for (const [key, value] of Object.entries({ ...page, window: page })) {
    before.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
});
afterAll(() => {
  for (const [key, was] of before)
    if (was) Object.defineProperty(globalThis, key, was);
    else Reflect.deleteProperty(globalThis, key);
});

/** Counts the pictures of each scene and draws nothing. */
function stage() {
  const drawn = new Map<Scene, number>();
  const renderer = {
    shadowMap: { autoUpdate: true },
    debug: { checkShaderErrors: true },
    info: { programs: [], autoReset: true, reset() {} },
    extensions: { has: () => false },
    domElement: { width: 1280, height: 720 },
    getContext: () => ({}),
    getDrawingBufferSize: (v: Vector2) => v.set(1280, 720),
    getRenderTarget: () => null,
    setRenderTarget() {},
    getViewport: (v: Vector4) => v.set(0, 0, 1280, 720),
    setViewport() {},
    compile: () => new Set(),
    render: (scene: Scene) => drawn.set(scene, (drawn.get(scene) ?? 0) + 1),
  } as unknown as WebGLRenderer;
  const quality = { shadows: true, hdr: true, smooth: true };
  return { renderer, quality: quality as typeof quality & Quality, drawn };
}
const open = () =>
  new Worker(new URL("../src/render/forge.worker.ts", import.meta.url).href) as Worker;
const refuse = () => {
  throw new Error("no worker here");
};
const shapes = (scene: Scene) => {
  let things = 0;
  scene.traverse(() => things++);
  return things;
};
async function wait(ahead: Ahead) {
  for (let i = 0; i < 60000 && !ahead.isReady; i++) {
    ahead.step();
    if (i % 50 === 0) await Bun.sleep(1);
  }
  expect(ahead.isReady).toBe(true);
}

test("with a worker or without one, the hall is ready before you enter, and is the same", async () => {
  const counts: number[] = [];
  for (const hire of [open, refuse]) {
    const { renderer, quality, drawn } = stage();
    const ahead = new Ahead(renderer, quality, hire);
    const hall = new Inside(1, 1, 1);
    ahead.start(hall);
    await wait(ahead);
    const view = ahead.take(hall);
    counts.push(shapes(view.scene));
    expect(drawn.get(view.scene)).toBeGreaterThan(100);
    view.leave();
  }
  expect(counts[0]).toBe(counts[1]);
}, 30000);

test("whoever enters early gets a whole hall", () => {
  const whole = (steps: number) => {
    const { renderer, quality } = stage();
    const ahead = new Ahead(renderer, quality, refuse);
    const hall = new Inside(1, 1, 1);
    ahead.start(hall);
    for (let i = 0; i < steps; i++) ahead.step();
    return shapes(ahead.take(hall).scene);
  };
  expect(whole(40)).toBe(whole(0));
}, 30000);

test("a hall for another picture is made again", async () => {
  const { renderer, quality } = stage();
  const ahead = new Ahead(renderer, quality, refuse);
  ahead.start(new Inside(1, 1, 1, "salt"));
  await wait(ahead);
  quality.shadows = false;
  ahead.step();
  expect(ahead.isReady).toBe(false);
  await wait(ahead);
}, 30000);

test("a small dungeon is made ready with the one light shaft that shines when you enter", async () => {
  const { renderer, quality } = stage();
  const ahead = new Ahead(renderer, quality, refuse);
  const den = new Hollow(1, 1, 1);
  ahead.start(den);
  await wait(ahead);
  let hidden = 0;
  ahead.take(den).scene.traverse((o) => {
    if (!(o as PointLight).isPointLight) return;
    for (let up: Object3D | null = o; up; up = up.parent)
      if (!up.visible) {
        hidden++;
        return;
      }
  });
  expect(hidden).toBe(den.shafts.length - 1);
}, 30000);
