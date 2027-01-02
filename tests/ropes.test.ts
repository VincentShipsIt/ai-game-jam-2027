import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import "../e2e/faults/canvas";
import {
  type Mesh,
  PerspectiveCamera,
  Scene,
  type ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { HunterLook } from "../src/render/hunter";
import * as cord from "../src/render/look/cord";
import { onScreen, ROPES } from "../src/render/look/ropes";
import { World } from "../src/sim/world";

function drawn() {
  const world = new World(1, 0, 20);
  const me = world.join()!;
  const scene = new Scene();
  const look = new HunterLook(scene, world);
  look.company.follow(world);
  return { world, me, scene, look };
}

test("the company's ropes are thinner than the player's cable and gone beyond 60 m", () => {
  expect(ROPES.most).toBeLessThan(cord.leastWidth(390, 844));
  expect(ROPES.alpha).toBeGreaterThan(0.25);
  expect(ROPES.alpha).toBeLessThan(0.7);
  expect(ROPES.gone).toBeLessThanOrEqual(60);
  expect(ROPES.fade).toBeGreaterThanOrEqual(20);
  expect(ROPES.fade).toBeLessThan(ROPES.gone);
  const { fragmentShader } = drawn().look.company.ropes.material;
  expect(fragmentShader).toContain(
    `smoothstep(${ROPES.fade.toFixed(3)},${ROPES.gone.toFixed(3)},far)`,
  );
});

test("the ropes are drawn before the player's cable and keep clear of it", () => {
  const { scene, look } = drawn();
  const { ropes } = look.company;
  const cables = scene.children.filter(
    (o) => (o as Mesh<never, ShaderMaterial>).material?.uniforms?.ends !== undefined,
  );
  expect(cables.length).toBe(2);
  for (const c of cables) expect(ropes.renderOrder).toBeLessThan(c.renderOrder);

  const camera = new PerspectiveCamera(60, 16 / 9, 0.3, 2000);
  camera.updateMatrixWorld();
  const renderer = { getSize: (v: Vector2) => v.set(1600, 900) };
  const show = () =>
    (ropes.onBeforeRender as unknown as (r: unknown, s: unknown, c: unknown) => void)(
      renderer,
      scene,
      camera,
    );
  const u = ropes.material.uniforms;
  look.company.watch(camera.position, look.line);
  show();
  expect(u.kept.value).toBe(0);
  look.line.state = "tight";
  look.line.from.set(0, 0, -10);
  look.line.to.set(0, 10, -10);
  show();
  expect(u.kept.value).toBe(1);
  const at = u.cable.value as Vector4;
  expect(at.x).toBeCloseTo(0);
  expect(at.y).toBeCloseTo(0);
  expect(at.w).toBeGreaterThan(450);
  expect(ROPES.clear).toBeGreaterThan(cord.leastWidth(1440, 900) / 2 + cord.RIM);
});

test("a cable that passes behind the lens is cut off in front of it", () => {
  const camera = new PerspectiveCamera(60, 1, 0.3, 2000);
  camera.updateMatrixWorld();
  const out = new Vector4();
  const screen = new Vector2(800, 800);
  expect(onScreen(camera, new Vector3(0, 0, 5), new Vector3(0, 0, 9), screen, out)).toBe(false);
  expect(onScreen(camera, new Vector3(1, 0, 5), new Vector3(1, 0, -20), screen, out)).toBe(true);
  expect(out.x).toBeGreaterThan(out.z);
  expect(out.z).toBeGreaterThan(0);
});

test("only one piece of code draws the company's ropes", () => {
  expect("Cords" in cord).toBe(false);
  const scene = readFileSync(new URL("../src/render/scene.ts", import.meta.url), "utf8");
  expect(scene).not.toContain(".hook");
});
