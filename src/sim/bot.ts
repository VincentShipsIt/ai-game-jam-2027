import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import { Giant } from "./giant";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();

/**
 * Plays the hunt like an average person would. Tests use it to prove that a hunt can be won, and
 * the game uses it to check itself on other computers.
 */
export function createBot(bait = false) {
  let hold = 0;
  let rest = 0;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant;
    eye(me, from);
    hold = Math.max(0, hold - 1 / 60);
    rest = Math.max(0, rest - 1 / 60);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();

    if (bait && g instanceof Giant && baitHand(world, g, me, input)) return input;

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
      // Up close, where it sees what it pulls.
      input.dodge = me.hook.hanging && me.hook.length > 13;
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
      if (
        me.state === "climb" &&
        !world.isWound(world.aimAt(from, face(g.chest.box.pos))?.point ?? from)
      ) {
        // The stone it stands on is in the way. Off the front, and hook the light from the air.
        g.chest.outward(from, input.look);
        input.y = 1;
        input.dodge = !me.held.dodge;
        return input;
      }
      to.copy(g.chest.box.pos);
      if (to.distanceTo(from) < 62) throwAt(to);
      else {
        face(to);
        input.y = 1;
      }
      return input;
    }
    if (g.low || (!bait && g.chest.tear > g.chest.toughness * 0.25)) {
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
      if (bait && me.pos.y > 40) {
        // Off over the front, or it lands on the back again.
        input.look.set(0, 0, 1);
        input.y = 1;
      }
      return input;
    }
    if (gap > 46) input.y = 1;
    else if (gap < 24) input.y = -1;
    if (plate && gap < 52 && me.state === "ground") {
      // Something else is in the way: walk around the leg instead of hooking bare stone.
      if (world.aimAt(from, input.look)?.plate === plate) throwAt(goal);
      else input.x = 1;
    }
    return input;
  };
}

/**
 * The horn as bait: blow it in front of the giant, walk away without a sound, run up the hand that
 * comes down there and hook the shoulder. True while there is something to do for that.
 */
function baitHand(world: World, g: Giant, me: Fighter, input: Input) {
  if (g.plates.some((p) => p.kind === "shoulder" && p.broken) || g.mood === "shake") return false;
  const { heard } = g;
  const turn = (p: Vector3) => input.look.copy(p).sub(from).normalize();
  const plate = g.plates[4 + g.attackSide];
  if (me.hook) {
    if (me.hook.plate !== plate) return false;
    turn(me.hook.box.toWorld(me.hook.local, to));
    input.hook = me.strain < 0.9;
    return true;
  }
  if (me.state === "climb" && me.on && g.hand.includes(me.on.box)) {
    turn(plate.box.pos);
    // Ride it up first, then hook on.
    input.hook = (g.mood !== "slam" || g.clock > 5.2) && !me.held.hook;
    return true;
  }
  if (me.state !== "ground") return false;
  const ring = world.rings.some((r) => {
    const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
    return gap > 0 && gap < 4;
  });
  if (ring) {
    turn(g.body);
    input.y = -1;
    input.dodge = me.dodgeWait <= 0;
    return true;
  }
  if (g.mood === "slam" && g.clock > 2.1 && g.clock < 5) {
    turn(g.hands[g.attackSide]).setY(0).normalize();
    input.y = 1;
    return true;
  }
  if (heard.call && heard.loud > 0.1) {
    // Away from the noise, toward the town.
    input.look.set(0, 0, 1);
    input.brace = true;
    input.y = Math.hypot(me.pos.x - heard.at.x, me.pos.z - heard.at.z) < 25 ? 1 : 0;
    return true;
  }
  if (world.callWait > 0 || g.mood !== "walk") return false;
  to.set(g.body.x + (me.pos.x < g.body.x ? -30 : 30), 0, g.body.z + 54);
  if (Math.hypot(to.x - me.pos.x, to.z - me.pos.z) < 5) input.call = true;
  else {
    turn(to).setY(0).normalize();
    input.y = 1;
  }
  return true;
}
