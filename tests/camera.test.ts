import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { ChaseCamera } from "../src/render/camera";
import { createBot } from "../src/sim/bot";
import { rayBox } from "../src/sim/boxes";
import { World } from "../src/sim/world";

/** Plays one hunt and counts how often the view is spoiled, as a share of all frames. */
function watch(seed: number, bait: boolean) {
  const world = new World(seed);
  const me = world.join()!;
  const bot = createBot(bait);
  const chase = new ChaseCamera();
  const look = new Vector3(0, 0, -1);
  const goal = new Vector3();
  const chest = new Vector3();
  const dir = new Vector3();
  let frames = 0;
  let inStone = 0;
  let hidden = 0;
  while (world.outcome === "fighting" && frames < 60 * 100) {
    goal.copy(me.onGiant ? goal.set(0.95, 0.12, -0.8) : world.giant.torso.pos.clone().sub(me.pos));
    goal.normalize().setY(Math.min(goal.y, 0.34));
    look.lerp(goal, 0.04).normalize();
    world.send(me.id, bot(world, me));
    world.step();
    chase.follow(world, me, look, 1 / 60);
    frames++;
    chest.copy(me.pos).setY(me.pos.y + 1.3);
    // Where two boxes overlap, the hunter itself is in the stone and no camera can help.
    if (world.touching(chest, 0)) continue;
    const lens = chase.lens.position;
    if (world.touching(lens, 0.1)) inStone++;
    dir.copy(chest).sub(lens);
    const far = dir.length();
    dir.divideScalar(far);
    if (world.giant.parts.some((b) => rayBox(lens, dir, b, far - 0.7) >= 0)) hidden++;
  }
  return { inStone: inStone / frames, hidden: hidden / frames };
}

for (const bait of [false, true])
  test(`the camera stays out of the giant and shows the hunter, ${bait ? "with the horn" : "the usual way"}`, () => {
    const seen = watch(1, bait);
    expect(seen.inStone).toBeLessThan(0.002);
    expect(seen.hidden).toBeLessThan(0.006);
  }, 20_000);
