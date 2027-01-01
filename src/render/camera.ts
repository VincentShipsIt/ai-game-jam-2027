import { PerspectiveCamera, Vector3 } from "three";
import { nearestFace } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { World } from "../sim/world";
import { UP } from "./shapes";

const v = new Vector3();
const w = new Vector3();
const back = new Vector3();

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

/** Follows the player from behind and stays out of the giant. */
export class ChaseCamera {
  readonly lens = new PerspectiveCamera(62, 1, 0.3, 2600);
  private readonly eyeAt = new Vector3();
  private want = 7;
  /** Extra height while you stand on a part, so its edge does not hide you. */
  private lift = 0;
  /** Sideways roll, for when the ground leans. */
  roll = 0;
  /** What is really used: it moves in at once and eases back out, so the view does not jump. */
  private distance = 7;
  private shake = 0;

  bump(amount: number, max = 1.5) {
    this.shake = Math.min(max, this.shake + amount);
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
    let d = this.want;
    // Looking up at a giant: move in instead of sinking into the ground.
    if (look.y > 0) d = Math.min(d, Math.max(3.6, (want.y - 0.9) / look.y));
    const hit = world.aimAt(want, back, d + 1, 0);
    if (hit) d = Math.max(1.6, hit.distance - 0.8);
    this.distance =
      d < this.distance ? d : this.distance + (d - this.distance) * (1 - Math.exp(-5 * dt));
    lens.position.copy(want).addScaledVector(back, this.distance);
    lens.position.y = Math.max(0.7, lens.position.y);
    const inside = world.touching(lens.position, 1);
    if (inside) {
      const local = inside.toLocal(lens.position, w);
      const face = nearestFace(local, inside.half);
      local.setComponent(face.axis, face.sign * (inside.half.getComponent(face.axis) + 1.2));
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
