import { Matrix4, type Object3D, Quaternion, Vector3 } from "three";
import { type Box, faceNormal, nearestFace } from "../../../sim/boxes";
import type { Fighter } from "../../../sim/fighter";
import { T } from "../../../sim/tuning";
import { Pin } from "./contact";
import { smooth } from "./motion";

const duration = 0.2;

// The rules launch the fighter as soon as the winch reaches loose armour.
// Start bracing during the approach, when the last cable length is reeling in.
export class Brace {
  private boots = [new Pin(), new Pin()];
  private frame = new Quaternion();
  private start = new Quaternion();
  private from = new Vector3();
  private returning = 1;
  private support?: Box;
  private stance = new Quaternion();
  private offset = new Vector3();
  upright = false;
  age = 0;
  weight = 0;
  lean = 0;
  // Capture the stance relative to both boots before the rules kick us away.
  stand(box: Box, body: Object3D, soles: Vector3[], wall: boolean) {
    this.support = box;
    this.upright = !wall;
    this.stance.copy(box.quat).invert().multiply(body.quaternion);
    this.offset
      .copy(body.position)
      .addScaledVector(soles[0], -0.5)
      .addScaledVector(soles[1], -0.5)
      .applyQuaternion(body.quaternion.clone().invert());
  }
  draw(me: Fighter, body: Object3D, dt: number, feet: Pin[]) {
    const { moves, hook } = me;
    const plate = hook?.plate;
    const wrench = moves.act?.move === "wrench" && !moves.act.hasLanded;
    if (!wrench || this.support !== plate?.part) {
      this.support = undefined;
      this.upright = false;
    }
    const previous = this.weight;
    this.weight = 0;
    if (hook && plate && !plate.broken && (moves.isFetching || wrench)) {
      const at = hook.box.toWorld(hook.local, new Vector3());
      const eta = wrench
        ? 0
        : Math.max(0, at.distanceTo(me.pos) - 1.5) / Math.max(1, me.vel.length());
      // Allow for the arrival step before the wrench timer first advances.
      const lead = duration - me.cutter.wrench.lands - T.step;
      this.weight = smooth(1 + (lead - eta) / 0.045);
      if (this.weight > 0) {
        this.age = previous === 1 ? this.age + dt : 0;
        this.lean = smooth((this.age + dt) / duration);
        this.returning = 1;
        // A direct wrench is already planted. The hook can be on another
        // face, so finding new footholds there could put us through stone.
        if (this.support) {
          const points = feet.map((foot) => foot.follow());
          this.lean = smooth((this.age + dt) / me.cutter.wrench.lands);
          body.quaternion.copy(this.support.quat).multiply(this.stance);
          body.position.copy(this.offset);
          body.position.z -= (this.upright ? 0.1 : 0.22) * this.lean;
          body.position
            .applyQuaternion(body.quaternion)
            .addScaledVector(points[0], 0.5)
            .addScaledVector(points[1], 0.5);
          this.from.copy(body.position);
          this.start.copy(body.quaternion);
          return points;
        }
        const face = nearestFace(hook.local, hook.box.half);
        const normal = faceNormal(face, hook.box, new Vector3());
        const z = normal.clone().negate();
        const y = new Vector3(0, 1, 0).projectOnPlane(z);
        if (y.lengthSq() < 0.01) y.set(0, 0, 1).projectOnPlane(z);
        y.normalize();
        const x = new Vector3().crossVectors(y, z);
        this.frame.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
        // The hook can bite the rolled lip. Kick from the flatter section
        // inside it, leaving the cable and the cutting edge clear of the legs.
        const inward = plate.box.pos.clone().sub(at).dot(x);
        at.addScaledVector(x, Math.max(-2.05, Math.min(2.05, inward * 0.45)));
        const on = { box: plate.part, face, local: plate.part.toLocal(at, new Vector3()) };
        const points = this.boots.map((boot, i) => {
          const s = i ? 1 : -1;
          const foot = at
            .clone()
            .addScaledVector(y, 0.46 + s * 0.09)
            .addScaledVector(x, s * 0.28);
          return boot.hold(on, foot, normal, 0.15, 4, 0.1);
        });
        const hips = points[0]
          .clone()
          .lerp(points[1], 0.5)
          .addScaledVector(normal, 0.34 + 0.34 * this.lean)
          .addScaledVector(y, -0.54 - 0.25 * this.lean);
        body.position.lerp(hips, this.weight);
        body.quaternion.slerp(this.frame, this.weight);
        this.from.copy(body.position);
        this.start.copy(body.quaternion);
        return points;
      }
    }
    if (previous) {
      this.returning = 0;
      for (const pin of this.boots) pin.release();
    }
    if (this.returning < 0.13) {
      this.returning += dt;
      const weight = 1 - smooth(this.returning / 0.13);
      body.position.lerp(this.from, weight);
      body.quaternion.slerp(this.start, weight);
    }
    return null;
  }
}
