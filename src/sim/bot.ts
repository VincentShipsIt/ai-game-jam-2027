import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();

/**
 * Plays the hunt like an average person would. Tests use it to prove that a hunt can be won, and
 * the game uses it to check itself on other computers.
 */
export function createBot() {
  let hold = 0;
  let rest = 0;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant;
    eye(me, from);
    hold = Math.max(0, hold - 1 / 60);
    rest = Math.max(0, rest - 1 / 60);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();

    const shaking = g.mood === "shake";
    if (me.state === "climb" && shaking) {
      input.brace = true;
      return input;
    }
    if (me.state === "tether" && me.hook) {
      face(me.hook.box.toWorld(me.hook.local, to));
      input.hook = true;
      // It hauls about once a second and never times it well.
      if (me.strain < 0.45 && rest <= 0) {
        input.strike = true;
        rest = 0.9;
      }
      if (me.strain > 0.55) input.y = 1;
      if (me.strain > 0.9) input.hook = false;
      return input;
    }
    if (me.hook) {
      input.hook = !!me.hook.plate;
      input.look.copy(me.hook.box.toWorld(me.hook.local, to)).sub(from).normalize();
      return input;
    }

    const throwAt = (p: Vector3) => {
      face(p);
      if (rest > 0) return;
      rest = 0.35;
      input.hook = true;
    };

    if (g.chest.broken) {
      to.copy(g.chest.box.pos);
      if (to.distanceTo(from) < 62) throwAt(to);
      else {
        face(to);
        input.y = 1;
      }
      return input;
    }
    if (g.low || g.chest.tear > g.chest.toughness * 0.25) {
      // Up the front of the body, then hang from the chest plate.
      const chest = g.chest.box.pos;
      if (from.distanceTo(chest) < 50) throwAt(chest);
      else {
        face(chest);
        input.y = 1;
      }
      return input;
    }
    const legs = g.plates
      .filter((p) => p.kind === "leg" && !p.broken)
      .sort((p, q) => q.tear - p.tear || p.box.pos.distanceTo(from) - q.box.pos.distanceTo(from));
    const plate = legs[0];
    const ring = world.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 4;
    });
    const goal = plate?.box.pos ?? g.chest.box.pos;
    face(goal);
    if (ring && me.state === "ground") {
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    const gap = Math.hypot(goal.x - me.pos.x, goal.z - me.pos.z);
    if (me.state === "climb") {
      input.dodge = !me.held.dodge;
      return input;
    }
    if (gap > 46) input.y = 1;
    else if (gap < 24) input.y = -1;
    if (plate && gap < 52 && me.state === "ground") throwAt(goal);
    return input;
  };
}
