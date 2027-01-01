import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import type { Hollow } from "./hollow";
import { createInsideBot } from "./inside-bot";
import { T } from "./tuning";
import { eye } from "./world";

const from = new Vector3();
const to = new Vector3();

/** Clears each level, takes what is there and leaves after `levels`, or when the sea is close. */
export function createHollowBot(levels = 4, skill = 0.7) {
  const fight = createInsideBot("take", skill);
  let wait = 0;
  return (hall: Hollow, me: Fighter): Input => {
    wait = Math.max(0, wait - T.step);
    if (me.state !== "ground") return fight(hall, me);
    const late = hall.dry < 9;
    const guarded = hall.spirits.some((s) => s.alive && s.area === hall.area);
    if (guarded && !late) return fight(hall, me);
    const input = idle();
    eye(me, from);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();
    const left = hall.deposits
      .filter((d) => d.health > 0 && d.area === hall.area)
      .sort((p, q) => p.box.pos.distanceTo(me.pos) - q.box.pos.distanceTo(me.pos))[0];
    if (left && !late) {
      face(left.box.pos);
      const far = Math.hypot(left.box.pos.x - me.pos.x, left.box.pos.z - me.pos.z);
      if (left.high) {
        if (far > 30) input.y = 1;
        else if (!me.hook && wait <= 0) {
          input.hook = true;
          wait = 0.5;
        }
      } else if (far > 3.5) input.y = 1;
      else input.strike = !me.held.strike;
      return input;
    }
    const last = hall.area >= Math.min(levels, hall.starts.length) - 1;
    const shaft = hall.shafts.find((s) => s.area === hall.area)!;
    if (!last && !(late && hall.area > 0) && !guarded) return fight(hall, me);
    face(to.copy(shaft.at).setY(from.y));
    if (Math.hypot(shaft.at.x - me.pos.x, shaft.at.z - me.pos.z) > 2) input.y = 1;
    else input.brace = true;
    return input;
  };
}
