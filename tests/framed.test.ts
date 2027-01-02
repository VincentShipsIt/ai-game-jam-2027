import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { Body } from "../e2e/faults/body";
import { ChaseCamera, watchLook } from "../src/render/camera";
import { Line } from "../src/render/line";
import { createBot } from "../src/sim/bot";
import { createHushbillBot } from "../src/sim/hushbill-bot";
import { createKeelpickerBot } from "../src/sim/keelpicker-bot";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

const SHAPES = [1440 / 900, 390 / 844];
/** In 7, 26 and 57 the giant's head pushes the lens away while the view is turned to the hook. */
const SEEDS = [2, 5, 6, 7, 26, 57];

/**
 * Plays a hunt to its end, with the camera of a film of it, and measures where the middle of the
 * drawn hunter lies: 0 in the middle of the picture, 1 at its edge. `idle` are the seconds since a
 * hand last turned the view.
 */
function film(map: number, seed: number, idle: number) {
  const world = new World(seed, map);
  const me = world.join()!;
  const bot = [() => createBot(false), createKeelpickerBot, createHushbillBot][map]();
  const body = new Body(world);
  const line = new Line();
  const cameras = SHAPES.map((aspect) => {
    const chase = new ChaseCamera();
    chase.lens.aspect = aspect;
    chase.idle = idle;
    return chase;
  });
  const look = new Vector3(0, 0, -1),
    goal = new Vector3(),
    at = new Vector3();
  const seen = { worst: 0, dives: 0 };
  let dive = -1;
  for (let i = 0; i < 60 * 95 && world.outcome === "fighting"; i++) {
    world.send(me.id, bot(world, me));
    world.step();
    watchLook(world, me, goal.copy(look));
    goal.y = Math.min(goal.y, 0.35);
    look.lerp(goal.normalize(), 1 - Math.exp(-2.5 * T.step)).normalize();
    line.step(me, at.copy(me.pos).setY(me.pos.y + 1), T.step);
    body.pose(world, me, look, cameras[0].lens.position, T.step, world.time);
    const { act } = me.moves;
    if (act?.move === "dive" && act.id !== dive) {
      dive = act.id;
      seen.dives++;
    }
    for (const chase of cameras) {
      chase.tether = line.isOut && line.state !== "back" ? line.anchor : null;
      chase.follow(world, me, look, T.step);
      chase.lens.updateMatrixWorld();
      at.copy(body.middle).project(chase.lens);
      seen.worst = Math.max(seen.worst, at.z > 1 ? 9 : Math.abs(at.x), Math.abs(at.y));
    }
  }
  return seen;
}

for (const [map, name] of ["Breakpalm", "Keelpicker", "Hushbill"].entries())
  for (const [idle, who] of [
    [Number.POSITIVE_INFINITY, "the camera alone"],
    [0, "a hand on the view"],
  ] as const)
    test(`the middle of the drawn hunter never leaves the middle 80%: ${name}, ${who}`, () => {
      const films = SEEDS.map((seed) => film(map, seed, idle));
      // Only Breakpalm is fought with the moves that have a dive.
      if (!map) expect(films.reduce((n, f) => n + f.dives, 0)).toBeGreaterThan(30);
      expect(Math.max(...films.map((f) => f.worst))).toBeLessThanOrEqual(0.8);
    }, 30_000);
