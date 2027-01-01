import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();
const out = new Vector3();
const way = new Vector3();

/**
 * Circles the giant on the cable and tears nothing. It shows that a chain of hooks can go on
 * without touching the ground, on every giant.
 */
export function createSwingBot(turn: 1 | -1 = 1) {
  let rest = 0;
  let ran = 0;
  const anchor = new Vector3();
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const { body } = world.giant;
    eye(me, from);
    rest = Math.max(0, rest - 1 / 60);
    out.copy(me.pos).sub(body).setY(0);
    const far = out.length();
    out.divideScalar(far || 1);
    // Around the giant, and back toward it when it gets far.
    way.set(out.z * turn, 0, -out.x * turn).addScaledVector(out, (62 - far) / 40);
    way.normalize();
    const go = (dir: Vector3) => {
      const flat = Math.hypot(input.look.x, input.look.z) || 1;
      const x = input.look.x / flat;
      const z = input.look.z / flat;
      input.y = dir.x * x + dir.z * z;
      input.x = dir.x * -z + dir.z * x;
    };
    if (me.state === "climb") {
      // Run on around it, then kick off.
      input.look.copy(way);
      go(way);
      ran++;
      input.dodge = ran > 32 && !me.held.dodge;
      return input;
    }
    ran = 0;
    if (me.hook) {
      input.look.copy(me.hook.box.toWorld(me.hook.local, to)).sub(from).normalize();
      go(way);
      const isRising = me.vel.y > 9 && me.airTime > 0.5;
      input.hook = me.state !== "swing" || !(isRising || me.airTime > 2.6);
      // Short of speed or low over the water: reel in.
      input.dodge = me.pos.y < 9 || me.vel.length() < 34;
      return input;
    }
    input.look.copy(way);
    go(way);
    if (me.state === "ground" && far > 78) {
      input.look.copy(out).negate();
      input.y = 1;
      input.x = 0;
      return input;
    }
    if (rest > 0 || (me.state === "air" && me.vel.y > 6)) return input;
    // The best stone is high, ahead on the circle and not too close.
    let best = -Infinity;
    for (let i = 0; i < 24; i++) {
      const angle = 0.25 + (i % 6) * 0.22;
      to.copy(out)
        .negate()
        .applyAxisAngle(UP, -turn * angle)
        .setY(0.15 + Math.floor(i / 6) * 0.3)
        .normalize();
      const aim = world.aimAt(from, to, undefined, 0);
      if (!aim || aim.plate || aim.distance < 14) continue;
      const score = aim.point.y * 0.5 + to.dot(way) * 25 - Math.abs(aim.distance - 40) * 0.4;
      if (score <= best) continue;
      best = score;
      anchor.copy(aim.point);
    }
    if (best === -Infinity) return input;
    input.look.copy(anchor).sub(from).normalize();
    go(way);
    input.hook = true;
    rest = 0.3;
    return input;
  };
}
const UP = new Vector3(0, 1, 0);
