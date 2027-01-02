import "./canvas";
import { Object3D, Scene, Vector3 } from "three";
import { HunterLook } from "../../src/render/hunter";
import type { Fighter } from "../../src/sim/fighter";
import type { World } from "../../src/sim/world";

/**
 * The hunter's body as a capsule. The drawn hunter stands 1.9 m tall, 0.55 m across the shoulders
 * and 0.36 m from chest to back.
 */
export const BODY = { height: 1.9, radius: 0.3 };

const field = (o: unknown, key: string): unknown =>
  o && typeof o === "object" ? Reflect.get(o, key) : undefined;
const node = (o: unknown, key: string) => {
  const v = field(o, key);
  return v instanceof Object3D ? v : null;
};

/** Follows the drawn hunter, which leans, tilts and stands a little off the wall it clings to. */
export class Body {
  readonly look: HunterLook;
  /** The two ends of the capsule's axis. */
  readonly low = new Vector3();
  readonly high = new Vector3();
  readonly middle = new Vector3();
  /** Where the cable leaves the belt. */
  readonly belt = new Vector3();
  /** Hands and feet, which touch what the hunter clings to. */
  readonly limbs = [0, 1, 2, 3].map(() => new Vector3());
  private readonly hips: Object3D | null;
  private readonly head: Object3D | null;
  private readonly ring: Object3D | null;
  private readonly ends: Vector3[];

  constructor(world: World) {
    this.look = new HunterLook(new Scene(), world);
    this.hips = node(this.look, "hero");
    this.head = node(this.look, "hair");
    this.ring = node(field(this.look, "belt"), "ring");
    const sides = field(this.look, "sides");
    this.ends = (Array.isArray(sides) ? sides : [])
      .flatMap((s: unknown) => [field(s, "foot"), field(s, "hand")])
      .filter((v): v is Vector3 => v instanceof Vector3);
  }

  pose(world: World, me: Fighter, look: Vector3, camera: Vector3, dt: number, time: number) {
    this.look.draw(world, me, look, camera, dt, time);
    const { hips, head } = this;
    const R = BODY.radius;
    if (!hips || !head || this.ends.length !== 4) {
      this.low.copy(me.pos).y += R;
      this.high.copy(me.pos).y += BODY.height - R;
      this.belt.copy(me.pos).y += 1;
      for (const l of this.limbs) l.copy(me.pos);
    } else {
      this.ends.forEach((e, i) => {
        hips.localToWorld(this.limbs[i].copy(e));
      });
      // From the crown down through the hips toward the feet.
      head.localToWorld(this.high.set(0, 0.37, 0));
      const feet = this.low.addVectors(this.limbs[0], this.limbs[2]).multiplyScalar(0.5);
      const axis = new Vector3().subVectors(feet, hips.position);
      const legs = Math.max(0, axis.length() + 0.12 - R);
      this.low.copy(hips.position).addScaledVector(axis.normalize(), legs);
      axis.subVectors(hips.position, this.high).normalize();
      this.high.addScaledVector(axis, R);
      if (this.ring) this.ring.getWorldPosition(this.belt);
      else this.belt.copy(hips.position);
    }
    this.middle.addVectors(this.low, this.high).multiplyScalar(0.5);
  }
}
