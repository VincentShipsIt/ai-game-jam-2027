import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import { eye, type World } from "./world";

const from = new Vector3();
const way = new Vector3();

/** After the hunt the computer hooks its way up into the body, or goes to the portal once it is open. */
export function calmBot(world: World, me: Fighter): Input {
  const out = idle();
  const tick = Math.floor(world.time * 60);
  out.y = 1;
  if (world.portalOpen) {
    out.look.copy(world.portal(way)).sub(me.pos).setY(0).normalize();
    // The portal can open while it still climbs. On a wall "forward" is up, so it jumps off first.
    out.dodge = me.state === "climb" && tick % 30 === 0;
    return out;
  }
  out.look.copy(world.mouth(way)).sub(eye(me, from)).normalize();
  out.hook = me.state !== "zip" && tick % 40 === 0;
  return out;
}
