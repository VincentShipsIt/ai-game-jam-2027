import { createBot } from "./bot";
import { type Fighter, type Input, idle } from "./fighter";
import { RUNTS } from "./runts";
import type { World } from "./world";

/** Plays the opening the way a person would: the small ones first, then the giant. */
export function createOpeningBot(bait = false) {
  const hunt = createBot(bait);
  let hold = 0;
  let rest = 0;
  let blows = 0;
  return (world: World, me: Fighter): Input => {
    const { opening } = world;
    if (opening?.phase !== "run" || me.state !== "ground") return hunt(world, me);
    const input = idle();
    input.look.set(0, 0, -1);
    const near = opening.runts.standing
      .map((r) => ({ r, far: r.pos.distanceTo(me.pos) }))
      .sort((p, q) => p.far - q.far)[0];
    hold = Math.max(0, hold - 1 / 60);
    rest = Math.max(0, rest - 1 / 60);
    input.strike = hold > 0;
    if (!near) {
      input.y = 1;
      return input;
    }
    input.look.copy(near.r.pos).sub(me.pos).setY(0).normalize().setY(-0.12).normalize();
    input.y = near.far > RUNTS.reach * 0.6 ? 1 : 0;
    if (near.far < RUNTS.reach && rest <= 0 && !me.held.strike) {
      // Every fourth blow is a long one.
      hold = ++blows % 4 === 0 ? 0.45 : 0.05;
      rest = hold + 0.2;
      input.strike = true;
    }
    return input;
  };
}
