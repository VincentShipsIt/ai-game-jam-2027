import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import type { Hauler } from "./hauler";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();

/** Plays the last hunt like an average person: wrist, ride the fist, then the gate. */
export function createHaulerBot(arms = 2) {
  let rest = 0;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Hauler;
    eye(me, from);
    rest = Math.max(0, rest - 1 / 60);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();
    const throwAt = (p: Vector3) => {
      face(p);
      if (rest > 0) return;
      rest = 0.35;
      input.hook = true;
    };
    const stand = (x: number, z: number, look: Vector3, near = 4) => {
      face(look);
      to.set(x - me.pos.x, 0, z - me.pos.z);
      const far = to.length();
      if (far < near) return far;
      to.divideScalar(far);
      const flat = Math.hypot(input.look.x, input.look.z) || 1;
      const fx = input.look.x / flat;
      const fz = input.look.z / flat;
      input.y = to.x * fx + to.z * fz;
      input.x = to.x * -fz + to.z * fx;
      return far;
    };

    const arm = me.on ? g.hand.indexOf(me.on.box) : -1;
    if (me.hook) {
      face(me.hook.box.toWorld(me.hook.local, to));
      input.hook = !!me.hook.plate;
      if (me.state !== "tether") return input;
      if (me.hook.anchored) input.brace = true;
      // It hauls about once a second and never times it well.
      if (me.strain < 0.45 && rest <= 0) {
        input.strike = true;
        rest = 0.9;
      }
      if (me.strain > 0.55) input.y = 1;
      if (me.strain > 0.9) input.hook = false;
      return input;
    }
    const gate = g.hatch.box.pos;
    if (g.hatch.broken) {
      if (me.state === "climb" && me.on?.box === g.torso && me.on.face.axis === 2) {
        // Already on the wall beside it: climb across.
        face(gate);
        input.y = Math.sign(gate.y - me.pos.y);
      } else if (gate.distanceTo(from) < 60) throwAt(gate);
      else {
        face(gate);
        input.y = 1;
      }
      return input;
    }
    if (me.state === "climb") {
      const riding = arm >= 0 && g.bands[arm].broken && !g.limp(arm);
      if (!riding || g.crippled >= arms) {
        if (g.mood === "shake") input.brace = true;
        else input.dodge = !me.held.dodge;
        return input;
      }
      // Keep to the inside of the hand, hang on, and hook the shoulder once the fist is up.
      const cap = g.caps[arm].box.pos;
      const up = g.mood === "hammer" && g.arm === arm && g.hands[arm].y > 72;
      me.on!.box.toWorld(to.set(arm ? -7 : 7, 4, 5), to);
      if (stand(to.x, to.z, cap, 2) < 2 || g.hands[arm].y < 12) {
        input.x = input.y = 0;
        input.brace = true;
      }
      if (up) throwAt(cap);
      return input;
    }
    const ring = world.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 4;
    });
    if (ring && me.state === "ground") {
      face(g.torso.pos);
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    if (g.crippled >= arms) {
      stand(g.body.x, g.body.z + 52, gate);
      if (g.gives && gate.distanceTo(from) < 55 && me.state === "ground") throwAt(gate);
      return input;
    }
    const next = ([0, 1] as const)
      .filter((i) => !g.limp(i))
      .sort(
        (i, j) =>
          Number(g.bands[j].broken) - Number(g.bands[i].broken) ||
          g.hands[i].distanceTo(from) - g.hands[j].distanceTo(from),
      )[0];
    const hand = g.hands[next];
    if (g.bands[next].broken) {
      // Wait beside the hand, and run up it while it lies still.
      const still = hand.y < 6;
      stand(hand.x, hand.z + (still ? 0 : 30), to.copy(hand).setY(6).clone(), 1);
      return input;
    }
    const wrist = g.bands[next].box.pos;
    const far = stand(hand.x + (next ? 20 : -20), hand.z + 16, wrist);
    if (far < 14 && me.state === "ground") throwAt(wrist);
    return input;
  };
}
