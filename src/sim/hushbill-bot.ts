import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import type { Plate } from "./giant";
import type { Hushbill } from "./hushbill";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();

/** Plays the hunt for the giant that breathes like an average person. */
export function createHushbillBot() {
  let rest = 0;
  /** Seconds it has walked against stone, and seconds left to walk around it. */
  let blocked = 0;
  let around = 0;
  const was = new Vector3();
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Hushbill;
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
      if (far < 3) return far;
      to.divideScalar(far);
      const flat = Math.hypot(input.look.x, input.look.z) || 1;
      const fx = input.look.x / flat;
      const fz = input.look.z / flat;
      input.y = to.x * fx + to.z * fz;
      input.x = to.x * -fz + to.z * fx;
      return far;
    };
    // A giant it spared comes when it blows the horn.
    input.call = !!world.nextFriend && world.time > 12 && world.callWait <= 0 && !me.held.call;
    const { breath } = g;
    const danger = breath === "hush" || (breath === "stab" && g.clock < 0.5);
    const near = Math.hypot(me.pos.x - g.aim.x, me.pos.z - g.aim.z) < 24;

    if (me.state === "climb") {
      if (g.mood === "shake") input.brace = true;
      else {
        input.dodge = !me.held.dodge;
        input.look.set(me.pos.x > g.body.x ? 1 : -1, 0, 0);
        input.y = 1;
      }
      return input;
    }
    if (me.hook) {
      face(me.hook.box.toWorld(me.hook.local, to));
      // It lets go a little late when the whistle stops.
      input.hook = !!me.hook.plate && !(danger && near && g.clock > 7);
      if (me.state !== "tether") return input;
      if (me.strain < 0.45 && rest <= 0) {
        input.strike = true;
        rest = 0.9;
      }
      if (me.strain > 0.5) input.y = 1;
      if (me.strain > 0.9) input.hook = false;
      return input;
    }
    if (danger && near) {
      // Away from the marked spot.
      input.look
        .copy(me.pos)
        .sub(g.aim)
        .setY(0)
        .add(to.set(me.pos.x > g.body.x ? 0.5 : -0.5, 0, 0))
        .normalize();
      input.y = 1;
      input.dodge = breath === "stab" && me.dodgeWait <= 0;
      return input;
    }
    const ring = world.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 4;
    });
    if (ring && me.state === "ground") {
      face(to.copy(ring.at));
      input.dodge = me.dodgeWait <= 0;
      input.y = 1;
      return input;
    }
    if (g.reed.broken || g.low) {
      const goal = g.reed.box.pos;
      // Its speed stays the same against stone, so only the way it really made counts.
      const isStill = me.state === "ground" && me.pos.distanceTo(was) < 0.02;
      was.copy(me.pos);
      blocked = isStill ? blocked + 1 / 60 : 0;
      around = blocked > 1 ? 8 : Math.max(0, around - 1 / 60);
      if (around > 0) {
        // The giant lies in the way: out to the side and past its bill first.
        const out = me.pos.x > g.body.x ? 90 : -90;
        if (stand(g.body.x + out, g.body.z + 130, goal) < 8) around = 0;
        return input;
      }
      const far = stand(g.body.x, g.body.z + 74, goal);
      if (
        far < (g.reed.broken ? 26 : 16) &&
        (g.reed.broken || world.aimAt(from, input.look)?.plate === g.reed)
      )
        throwAt(goal);
      return input;
    }
    const side = me.pos.x > g.body.x ? 1 : 0;
    let goal: Plate | undefined;
    for (const p of g.shutters)
      if (!p.broken && (!goal || score(p, side) > score(goal, side))) goal = p;
    if (!goal) {
      stand(g.body.x + (side ? 40 : -40), g.body.z + 50, g.torso.pos);
      input.brace = breath === "in";
      return input;
    }
    const spot = goal.box.pos;
    const far = stand(g.body.x + (goal.side ? 46 : -46), spot.z, spot);
    input.brace = breath === "in" && g.clock > 2.6;
    if (far < 14 && (breath === "whistle" || breath === "in")) {
      if (world.aimAt(from, face(spot))?.plate === goal) throwAt(spot);
    }
    return input;
  };
}
/** The one that is almost off, or else one on this side. */
const score = (p: Plate, side: number) => p.tear + (p.side === side ? 40 : 0);
