import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import type { Keelpicker } from "./keelpicker";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();
const arm = new Vector3();

/** Plays the hunt for the giant with the wheel like an average person. */
export function createKeelpickerBot(jam = false) {
  let rest = 0;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Keelpicker;
    eye(me, from);
    rest = Math.max(0, rest - 1 / 60);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();
    const throwAt = (p: Vector3) => {
      face(p);
      if (rest > 0) return;
      rest = 0.35;
      input.hook = true;
    };
    /** Walk to a spot while looking at something else. */
    const stand = (x: number, z: number, look: Vector3) => {
      face(look);
      to.set(x - me.pos.x, 0, z - me.pos.z);
      const far = to.length();
      if (far < 4) return far;
      to.divideScalar(far);
      const flat = Math.hypot(input.look.x, input.look.z) || 1;
      const fx = input.look.x / flat;
      const fz = input.look.z / flat;
      input.y = to.x * fx + to.z * fz;
      input.x = to.x * -fz + to.z * fx;
      return far;
    };

    if (me.state === "climb" && (g.mood === "shake" || (g.mood === "roll" && g.clock < 1))) {
      input.brace = true;
      return input;
    }
    const hub = g.hubPlate.box.pos;
    const side = me.pos.x > g.hub.x ? 1 : -1;
    if (g.mood === "roll" && me.state !== "climb") {
      // Let go and run out of its way, across the direction it looks.
      if (me.hook) return input;
      const across =
        (me.pos.x - g.hub.x) * Math.cos(g.yaw) - (me.pos.z - g.hub.z) * Math.sin(g.yaw);
      const s = across >= 0 ? 1 : -1;
      input.look.set(Math.cos(g.yaw) * s, 0, -Math.sin(g.yaw) * s);
      input.y = 1;
      input.dodge = g.rolling && me.pos.distanceTo(g.track.pos) < 34 && me.dodgeWait <= 0;
      return input;
    }
    if (me.hook) {
      face(me.hook.box.toWorld(me.hook.local, to));
      input.hook = !!me.hook.plate;
      if (me.state !== "tether") return input;
      // The company takes the other side.
      input.call = jam && g.mood === "brace" && g.clock < 2 && !me.held.call;
      // It hauls about once a second and never times it well.
      if (me.strain < 0.45 && rest <= 0) {
        input.strike = true;
        rest = 0.9;
      }
      if (me.strain > 0.55) input.y = 1;
      if (me.strain > 0.9) input.hook = false;
      return input;
    }
    if (me.state === "climb") {
      input.dodge = !me.held.dodge;
      input.look.set(side, 0, 0);
      input.y = 1;
      return input;
    }
    const ring = world.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 4;
    });
    if (ring && me.state === "ground") {
      face(g.hub);
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    if (g.hubPlate.broken || g.low) {
      const far = stand(g.hub.x + side * 36, g.hub.z, hub);
      if (far < 16 && world.aimAt(from, input.look)?.plate === g.hubPlate) throwAt(hub);
      else if (far < 16 && g.hubPlate.broken) throwAt(hub);
      return input;
    }
    // The plate that will move away the most when the wheel turns back.
    let best: Vector3 | null = null;
    let most = 0.15;
    for (const p of g.rings) {
      if (p.broken) continue;
      arm.copy(p.box.pos).sub(g.hub);
      to.copy(p.box.pos).sub(from).normalize();
      const away = (arm.z * to.y - arm.y * to.z) / 37;
      if (away < most || from.distanceTo(p.box.pos) > 62) continue;
      if (world.aimAt(from, to)?.plate !== p) continue;
      most = away;
      best = p.box.pos;
    }
    const far = stand(g.hub.x + side * 36, g.hub.z + 22, g.hub);
    if (best && far < 14 && g.mood === "brace" && g.clock > 0.6) throwAt(best);
    return input;
  };
}
