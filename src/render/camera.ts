import { PerspectiveCamera, Vector3 } from "three";
import { faceNormal, nearestFace } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { World } from "../sim/world";
import { UP } from "./shapes";

const v = new Vector3();
const w = new Vector3();
const back = new Vector3();
const chest = new Vector3();
const way = new Vector3();
const probe = new Vector3();
const best = new Vector3();

/** The lens needs this much air around it, or the picture cuts into stone. */
const LENS = 0.55;
/** A hand or foot this close to the view already makes the camera move in, before it arrives. */
const SOON = 2.2;
/** Other ways around the hunter when the view straight from behind is blocked: sideways, upward. */
const WAYS = [
  [0, 0],
  [0.4, 0],
  [-0.4, 0],
  [0.75, 0.1],
  [-0.75, 0.1],
  [0, 0.35],
  [0.4, 0.35],
  [-0.4, 0.35],
] as const;

/**
 * The direction that shows the fight best right now, or null when the player should decide alone.
 * Hanging from a plate: look straight into it, a little from the side, with open air behind you.
 */
export function bestLook(me: Fighter, out: Vector3): Vector3 | null {
  const h = me.hook;
  if (me.state !== "tether" || !h?.hanging || !h.plate) return null;
  h.plate.outward(me.pos, out);
  return out.negate().applyAxisAngle(UP, 0.2).setY(0.16).normalize();
}

/** What the camera must not enter. The battle outside and the hall inside both offer this. */
export type Solid = Pick<World, "aimAt" | "touching">;

/** How far you can go from a point before something solid is closer than `air`. */
export function clear(world: Solid, from: Vector3, dir: Vector3, far: number, air: number) {
  const step = 0.35;
  // Someone who climbs starts against the stone, so the first free spot counts as the start.
  let free = false;
  for (let d = 0; d < far; d += step) {
    const blocked = !!world.touching(probe.copy(from).addScaledVector(dir, d), air);
    if (!blocked) free = true;
    else if (free || d > 2) return Math.max(0, d - step);
  }
  return far;
}

/** Follows the player from behind and stays out of the giant. */
export class ChaseCamera {
  readonly lens = new PerspectiveCamera(62, 1, 0.3, 2600);
  private readonly eyeAt = new Vector3();
  private want = 7;
  /** Extra height while you stand on a part, so its edge does not hide you. */
  private lift = 0;
  /** Sideways roll, for when the ground leans. */
  roll = 0;
  /** The way around the hunter that it is turning to, and where it is now. */
  private readonly goal = { side: 0, up: 0 };
  private side = 0;
  private up = 0;
  /** What is really used. It moves in before something arrives and eases back out after. */
  private distance = 7;
  private shake = 0;

  bump(amount: number, max = 1.5) {
    this.shake = Math.min(max, this.shake + amount);
  }

  /** The way back from the hunter, turned sideways and raised. */
  private turn(side: number, up: number, out: Vector3) {
    out.copy(back).applyAxisAngle(UP, side);
    out.y += up;
    return out.normalize();
  }

  /** How far back the camera wants to go this way, if nothing is in between. */
  private reach(from: Vector3, dir: Vector3) {
    // Looking up at a giant: move in instead of sinking into the ground.
    return dir.y < 0 ? Math.min(this.want, Math.max(3.6, (from.y - 0.9) / -dir.y)) : this.want;
  }

  /** How far back it can really go. */
  private room(world: Solid, from: Vector3, dir: Vector3, air: number) {
    let far = this.reach(from, dir);
    const hit = world.aimAt(from, dir, far + 1, 0);
    if (hit) far = Math.min(far, Math.max(0, hit.distance - 0.8));
    return clear(world, from, dir, far, air);
  }

  follow(world: Solid, me: Fighter, look: Vector3, dt: number) {
    const lens = this.lens;
    const hanging = me.state === "tether" && me.hook?.hanging;
    const far = hanging
      ? 19
      : me.state === "zip" || me.state === "tether"
        ? 11
        : me.onGiant
          ? 11
          : 7.5;
    this.want += (far - this.want) * (1 - Math.exp(-4 * dt));
    const fov = me.state === "zip" ? 78 : me.dodge > 0 ? 68 : 62;
    lens.fov += (fov - lens.fov) * (1 - Math.exp(-7 * dt));
    lens.updateProjectionMatrix();
    const onTop = me.state === "climb" && me.on?.face.axis === 1 && me.on.face.sign > 0;
    this.lift += ((onTop ? 3.6 : 0) - this.lift) * (1 - Math.exp(-4 * dt));
    v.copy(me.pos);
    v.y += 2.3 + this.lift;
    if (this.eyeAt.distanceTo(v) > 30) this.eyeAt.copy(v);
    this.eyeAt.lerp(v, 1 - Math.exp(-20 * dt));
    w.copy(look).cross(UP).normalize();
    const want = v.copy(this.eyeAt).addScaledVector(w, 1.1);
    back.copy(look).negate();
    // The place beside the head can itself be in the stone: come back toward the chest until it is not.
    chest.copy(me.pos).setY(me.pos.y + 1.3);
    if (me.on) chest.addScaledVector(faceNormal(me.on.face, me.on.box, way), 0.9);
    way.copy(want).sub(chest);
    const reach = way.length();
    want
      .copy(chest)
      .addScaledVector(way.divideScalar(reach), clear(world, chest, way, reach, LENS));

    // Straight behind is best for aiming, so turn away only when that view is really short.
    let most = -1;
    let bend = 0;
    let lift = 0;
    const enough = this.reach(want, back) * 0.6;
    for (const [side, up] of WAYS) {
      const room = Math.min(enough, this.room(world, want, this.turn(side, up, way), LENS));
      const same = side === this.goal.side && up === this.goal.up;
      const score = room - Math.abs(side) * 1.5 - up * 3 + (same ? 0.8 : 0);
      if (score <= most) continue;
      most = score;
      bend = side;
      lift = up;
    }
    this.goal.side = bend;
    this.goal.up = lift;
    const ease = 1 - Math.exp(-6 * dt);
    this.side += (bend - this.side) * ease;
    this.up += (lift - this.up) * ease;
    this.turn(this.side, this.up, best);

    const hard = this.room(world, want, best, LENS);
    const soon = Math.max(hard * 0.55, Math.min(hard, 4.5), this.room(world, want, best, SOON));
    const rate = soon < this.distance ? 9 : 5;
    this.distance += (Math.min(hard, soon) - this.distance) * (1 - Math.exp(-rate * dt));
    this.distance = Math.min(this.distance, hard);
    lens.position.copy(want).addScaledVector(best, this.distance);
    lens.position.y = Math.max(0.7, lens.position.y);
    // Pressed against the stone from every side. Any air is better than a view from within.
    const inside = world.touching(lens.position, 0.3);
    if (inside) {
      const local = inside.toLocal(lens.position, w);
      const face = nearestFace(local, inside.half);
      local.setComponent(face.axis, face.sign * (inside.half.getComponent(face.axis) + 0.5));
      inside.toWorld(local, lens.position);
    }
    this.shake = Math.max(0, this.shake - dt * 1.9);
    const s = this.shake * this.shake;
    lens.position.x += (Math.random() - 0.5) * s;
    lens.position.y += (Math.random() - 0.5) * s;
    lens.lookAt(w.copy(want).addScaledVector(look, 60));
    lens.rotateZ(this.roll + (Math.random() - 0.5) * s * 0.03);
  }
}
