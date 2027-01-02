import { expect, test } from "bun:test";
import { Vector3 } from "three";
import type { Giant } from "../src/sim/giant";
import { ChaseCamera, near, watchLook } from "../src/render/camera";
import { createBot } from "../src/sim/bot";
import { rayBox } from "../src/sim/boxes";
import { createKeelpickerBot } from "../src/sim/keelpicker-bot";
import { createSwingBot } from "../src/sim/swing-bot";
import { World } from "../src/sim/world";

/**
 * Plays a hunt and looks at every frame: can you see the hunter, and is the lens in the stone?
 * `aim` looks where the player aims, otherwise the camera looks by itself as in `?bot`.
 */
function watch(map: number, bait: boolean, aim: boolean, seed: number, isSwinging = false) {
  const world = new World(seed, map);
  const me = world.join()!;
  const bot = isSwinging ? createSwingBot() : map ? createKeelpickerBot() : createBot(bait);
  const chase = new ChaseCamera();
  chase.lens.aspect = 16 / 9;
  const look = new Vector3(0, 0, -1);
  const goal = new Vector3();
  const chest = new Vector3();
  const dir = new Vector3();
  let frames = 0;
  let seen = 0;
  let inStone = 0;
  let lost = 0;
  let lowest = Number.POSITIVE_INFINITY;
  const tall: number[] = [];
  while (world.outcome === "fighting" && frames < 60 * (isSwinging ? 45 : 90)) {
    const input = bot(world, me);
    if (aim) look.lerp(input.look, 0.125).normalize();
    else look.lerp(watchLook(world, me, goal.copy(look)), 0.04).normalize();
    world.send(me.id, input);
    world.step();
    chase.follow(world, me, look, 1 / 60);
    chase.lens.updateMatrixWorld();
    frames++;
    const lens = chase.lens.position;
    if (near(world, lens, 0.1)) inStone++;
    lowest = Math.min(lowest, lens.y);
    chest.copy(me.pos).setY(me.pos.y + 1.3);
    dir.copy(chest).sub(lens);
    const far = dir.length();
    dir.divideScalar(far);
    const plates = world.giant.plates.filter((p) => !p.broken).map((p) => p.box);
    const hidden =
      !!near(world, chest, 0) ||
      [...world.giant.parts, ...plates].some((b) => rayBox(lens, dir, b, far - 0.7) >= 0);
    if (me.state === "swing" && me.vel.length() > 40)
      tall.push(1.8 / (2 * far * Math.tan((chase.lens.fov * Math.PI) / 360)));
    const at = chest.project(chase.lens);
    const framed = Math.abs(at.x) < 0.95 && at.y > -0.92 && at.y < 0.95 && at.z < 1;
    if (!framed) lost++;
    if (framed && !hidden && far > 1.5) seen++;
  }
  tall.sort((a, b) => a - b);
  // `tall` is the hunter's usual share of the picture's height in a fast swing.
  return {
    lowest,
    lost: lost / frames,
    seen: seen / frames,
    inStone: inStone / frames,
    tall: tall[tall.length >> 1] ?? 0,
  };
}

const hunts = [
  ["Breakpalm", 0, false],
  ["Breakpalm with the horn", 0, true],
  ["Keelpicker", 1, false],
] as const;
for (const [name, map, bait] of hunts)
  for (const aim of [false, true])
    test(`the hunter stays in view: ${name}, ${aim ? "where the player aims" : "the camera alone"}`, () => {
      // One hunt says little: where the hunter stands differs a lot from seed to seed.
      const views = [1, 2, 3, 4].map((seed) => watch(map, bait, aim, seed));
      const view = {
        seen: views.reduce((sum, v) => sum + v.seen, 0) / views.length,
        inStone: views.reduce((sum, v) => sum + v.inStone, 0) / views.length,
      };
      // Never under the sea, not even below a slamming hand.
      expect(Math.min(...views.map((v) => v.lowest))).toBeGreaterThan(0.5);
      expect(view.seen).toBeGreaterThan(aim ? 0.8 : 0.85);
      expect(view.inStone).toBeLessThan(0.01);
    }, 20_000);

for (const [map, name] of ["Breakpalm", "Keelpicker", "Hushbill"].entries())
  test(`the hunter stays in view while swinging around ${name}`, () => {
    // Single flights differ a lot, so it takes more of them than for the hunts above.
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const views = seeds.map((seed) => watch(map, false, false, seed, true));
    const mean = (of: "lost" | "seen" | "inStone" | "tall") =>
      views.reduce((sum, v) => sum + v[of], 0) / views.length;
    // Flying past a corner must not push the hunter out of the picture.
    expect(mean("lost")).toBeLessThan([0.012, 0.03, 0.045][map]);
    expect(mean("seen")).toBeGreaterThan(0.8);
    expect(mean("inStone")).toBeLessThan(0.02);
    expect(mean("tall")).toBeGreaterThan(0.1);
  }, 20_000);

test("clinging to a plate with open air behind, the lens stands well back", () => {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const { part } = (world.giant as Giant).plateAt("thigh");
  const local = new Vector3(0, -3, part.half.z);
  me.on = { box: part, face: { axis: 2, sign: 1 }, local };
  me.state = "climb";
  part.toWorld(local, me.pos);
  const chase = new ChaseCamera();
  const look = new Vector3(0, 0, -1);
  for (let i = 0; i < 180; i++) {
    world.step();
    chase.follow(world, me, look, 1 / 60);
  }
  expect(chase.lens.position.distanceTo(me.pos)).toBeGreaterThan(10);
});
