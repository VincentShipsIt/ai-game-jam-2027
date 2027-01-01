import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import type { Serpent } from "./serpent";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();

/** Plays the second hunt like an average person: two coils first, then it baits the bite. */
export function createSerpentBot(coils = 2) {
  let rest = 0;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Serpent;
    eye(me, from);
    rest = Math.max(0, rest - 1 / 60);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();
    const throwAt = (p: Vector3) => {
      face(p);
      if (rest > 0) return;
      rest = 0.35;
      input.hook = true;
    };

    if (me.state === "climb" && g.mood === "shake") {
      input.brace = true;
      return input;
    }
    if (me.hook) {
      face(me.hook.box.toWorld(me.hook.local, to));
      input.hook = !!me.hook.plate;
      if (me.state !== "tether") return input;
      // It hauls about once a second and never times it well.
      if (me.strain < 0.45 && rest <= 0) {
        input.strike = true;
        rest = 0.9;
      }
      if (me.strain > 0.55) input.y = 1;
      if (me.strain > 0.9) input.hook = false;
      return input;
    }
    const collar = g.chest.box.pos;
    if (g.chest.broken) {
      if (collar.distanceTo(from) < 60) throwAt(collar);
      else {
        face(collar);
        input.y = 1;
      }
      return input;
    }
    if (me.state === "climb") {
      input.dodge = !me.held.dodge;
      return input;
    }
    const ring = world.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 4;
    });
    if (ring && me.state === "ground") {
      face(g.body);
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    /** Walk to a spot while looking at something else. */
    const stand = (x: number, z: number, look: Vector3) => {
      face(look);
      to.set(x - me.pos.x, 0, z - me.pos.z);
      const far = to.length();
      if (far < 4) return far;
      to.divideScalar(far);
      const fx = input.look.x / Math.hypot(input.look.x, input.look.z);
      const fz = input.look.z / Math.hypot(input.look.x, input.look.z);
      input.y = to.x * fx + to.z * fz;
      input.x = to.x * -fz + to.z * fx;
      return far;
    };
    if (g.crippled >= coils) {
      // Stand where it can bite. Hook the collar while its head is stuck.
      if (g.gives && collar.distanceTo(from) < 50 && me.state === "ground") {
        throwAt(collar);
        return input;
      }
      const side = me.pos.x > g.body.x ? 1 : -1;
      if (g.gives) stand(collar.x + side * 24, collar.z, collar);
      else stand(g.body.x + side * 24, g.body.z + 44, g.head.pos);
      return input;
    }
    const plate = g.plates
      .filter((p) => p.kind === "coil" && !p.broken)
      .sort(
        (p, q) => q.tear - p.tear || p.box.pos.distanceTo(from) - q.box.pos.distanceTo(from),
      )[0];
    const at = plate.box.pos;
    const side = me.pos.x > at.x ? 1 : -1;
    const far = stand(at.x + side * 27, at.z, at);
    if (far < 14 && me.state === "ground") throwAt(at);
    return input;
  };
}
