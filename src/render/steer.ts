import { Vector3 } from "three";
import { faceNormal } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Keelpicker } from "../sim/keelpicker";
import type { World } from "../sim/world";
import { UP } from "./shapes";
import { targetOutside } from "./target";

const deg = Math.PI / 180;
/** The fastest the view turns when nobody turns it, and how quickly it gathers that speed. */
const MOST = 50 * deg;
const GAIN = 120 * deg;
/** As steep as it looks up or down by itself. */
const UPWARD = 24 * deg;
const DOWNWARD = -24 * deg;
/** Nearer than this, seen from above, a target gives no direction. */
const OVERHEAD = 9;

const to = new Vector3();
const out = new Vector3();
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** Where a view nobody steers should go in the hunt: to what the fight is about. */
function wish(world: World, me: Fighter, now: Vector3) {
  const g = world.giant;
  const target = targetOutside(world, me, now)?.box.pos;
  to.copy(target ?? (g instanceof Keelpicker ? g.hub : g.torso.pos)).sub(me.pos);
  if (me.state === "climb" && me.on && to.length() < 16) {
    // Cutting: look at the wall a little from the side.
    faceNormal(me.on.face, me.on.box, out);
    if (Math.hypot(out.x, out.z) > 0.5)
      return to.copy(out).setY(0).normalize().negate().applyAxisAngle(UP, 0.35).setY(-0.1);
  }
  const flat = Math.hypot(to.x, to.z);
  // Right under it the direction would spin with every step, so it stays.
  if (flat < OVERHEAD) to.set(now.x, (Math.hypot(now.x, now.z) * to.y) / OVERHEAD, now.z);
  return to;
}

/** Turns the view while the computer plays: slowly, and always to what the fight is about. */
export class Steer {
  private readonly speed = { x: 0, y: 0 };

  /** Turns `look` on toward `goal`. */
  toward(goal: Vector3, look: Vector3, dt: number) {
    const yaw = Math.atan2(look.x, look.z),
      pitch = Math.asin(clamp(look.y, -1, 1));
    const offX = wrap(Math.atan2(goal.x, goal.z) - yaw),
      offY = clamp(Math.atan2(goal.y, Math.hypot(goal.x, goal.z)), DOWNWARD, UPWARD) - pitch;
    const off = Math.hypot(offX, offY) || 1;
    const fast = Math.min(MOST, off * 2.5, Math.sqrt(1.4 * GAIN * off));
    const { speed } = this;
    const x = (offX / off) * fast - speed.x,
      y = (offY / off) * fast - speed.y;
    const k = Math.min(1, (GAIN * dt) / (Math.hypot(x, y) || 1));
    speed.x += x * k;
    speed.y += y * k;
    const h = yaw + speed.x * dt,
      t = pitch + speed.y * dt;
    return look.set(Math.sin(h) * Math.cos(t), Math.sin(t), Math.cos(h) * Math.cos(t));
  }

  watch(world: World, me: Fighter, look: Vector3, dt: number) {
    return this.toward(wish(world, me, look), look, dt);
  }
}
