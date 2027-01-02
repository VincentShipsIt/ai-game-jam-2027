import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { ChaseCamera, watchLook } from "../src/render/camera";
import { createBot } from "../src/sim/bot";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

/** The middle of the hunter, in metres over the feet. */
const MIDDLE = 0.9;
/** Nearer than this the body covers the picture, however wide that gets. */
const NEAREST = 2.6;

/** How near the lens comes to the hunter in each state, over whole hunts with the view turned by `turn`. */
function nearest(aspect: number, turn: (time: number) => number, idle: number) {
  const least: Record<string, number> = {};
  const steps: Record<string, number> = {};
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const world = new World(seed, 0);
    const me = world.join()!;
    const bot = createBot(false);
    const chase = new ChaseCamera();
    chase.lens.aspect = aspect;
    chase.idle = idle;
    const look = new Vector3(0, 0, -1),
      goal = new Vector3(),
      seen = new Vector3(),
      up = new Vector3(0, 1, 0);
    for (let i = 0; i < 60 * 60 && world.outcome === "fighting"; i++) {
      // Now and then the hunter does nothing, so that they are hit, and then any blow throws them down.
      const input = bot(world, me);
      if (i % 900 < 600) world.send(me.id, input);
      else me.health = Math.min(me.health, 1);
      world.step();
      look.lerp(watchLook(world, me, goal.copy(look)), 0.05).normalize();
      seen.copy(look).applyAxisAngle(up, turn(world.time));
      chase.follow(world, me, seen, T.step);
      if (i < 60) continue;
      const far = chase.lens.position.distanceTo(goal.copy(me.pos).setY(me.pos.y + MIDDLE));
      least[me.state] = Math.min(least[me.state] ?? 99, far);
      steps[me.state] = (steps[me.state] ?? 0) + 1;
    }
  }
  return { least, steps };
}

for (const [shape, aspect] of [
  ["a wide picture", 16 / 9],
  ["an upright phone", 390 / 844],
] as const)
  for (const [who, turn, idle] of [
    ["the camera alone", () => 0, Number.POSITIVE_INFINITY],
    ["a player who looks around", (time: number) => 2.2 * Math.sin(time * 0.9), 0],
  ] as const)
    test(`the lens never comes onto the hunter's back: ${shape}, ${who}`, () => {
      const { least, steps } = nearest(aspect, turn, idle);
      if (process.env.SHOW) console.log(shape, who, least, steps);
      for (const state of ["ground", "air", "climb", "down"]) {
        expect(steps[state] ?? 0).toBeGreaterThan(20);
        expect(least[state]).toBeGreaterThanOrEqual(NEAREST);
      }
    }, 30_000);
