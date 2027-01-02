/**
 * Keeps everybody outside every part of a giant, however that part is turned and wherever it
 * comes down. The common rules stop flyers and climbers in the air. This adds what they leave
 * out: people on the ground under any part, the company on its cables and in the air, a climber
 * for whom no hold is left, and whoever hangs against a plate in the moment it springs loose.
 */
import { Vector3 } from "three";
import { faceNormal } from "./boxes";
import { type Contact, contact, Solids } from "./collide";
import type { Colossus } from "./colossus";
import type { Fighter } from "./fighter";
import { addArmour, faceOf } from "./route";
import { T } from "./tuning";

const WAYS = 16;
const DIRS = Array.from({ length: WAYS }, (_, i) => {
  const a = (i / WAYS) * Math.PI * 2;
  return new Vector3(Math.sin(a), 0, Math.cos(a));
});
const AROUND: Vector3[] = [];
for (const x of [-1, 0, 1])
  for (const y of [-1, 0, 1])
    for (const z of [-1, 0, 1]) if (x || y || z) AROUND.push(new Vector3(x, y, z).normalize());
/** A climber whose body is this deep inside another part has been caught between two. */
const CAUGHT = 0.25;

const at = new Vector3();
const from = new Vector3();
const push = new Vector3();
const best = new Vector3();
const hit: Contact = contact();

export class Clearance {
  private readonly solids = new Solids(T.cut.off, T.cut.tall);

  constructor(private readonly giant: Colossus) {}

  /** After everybody has moved in this step. */
  all(fighters: readonly Fighter[], dt: number) {
    const s = this.solids;
    s.clear();
    for (const box of this.giant.parts) s.add(box);
    for (const p of this.giant.plates) if (!p.broken) addArmour(s, p, this.giant.isDirect);
    for (const f of fighters) {
      if (!f.alive) continue;
      const isOwn = f.driver === "computer";
      if (f.state === "ground" || (f.state === "tether" && !f.hook?.hanging)) this.walk(f);
      else if (f.state === "climb") this.unclasp(f);
      else if (isOwn && f.state === "air") {
        from.copy(f.pos).addScaledVector(f.vel, -dt);
        from.y = Math.max(0, from.y);
        s.move(from, f.pos, f.vel, dt, hit);
        if (f.pos.y < 0) f.pos.y = 0;
        if (s.depth(f.pos) > 0) this.walk(f);
      } else if (!isOwn && s.depth(f.pos) > 0.01) {
        // Pressed down onto the ground, or caught by a plate that sprang loose.
        if (f.pos.y < 2.5) this.walk(f);
        else this.spring(f);
      }
    }
  }

  private isFree(p: Vector3) {
    return this.solids.space(p, 0.5) >= -0.01;
  }

  /** A climber squeezed between two parts lets go into the open. */
  private unclasp(f: Fighter) {
    if (!f.on || f.route?.via.length) return;
    const s = this.solids;
    // Armour that springs loose under the hands takes them along at once.
    if (s.depth(f.pos) > 0.01 && s.spaceOn(f.pos, f.on.box, 0.5) < 0) {
      faceNormal(f.on.face, f.on.box, push);
      f.pos.addScaledVector(push, s.exit(f.pos, push, f.on.box));
    }
    if (s.space(f.pos, 0.5, f.on.box) > -T.cut.off) return;
    at.copy(f.pos).y += 1;
    if (s.depth(f.pos) < CAUGHT && s.depth(at) < CAUGHT) return;
    f.left = f.on.box;
    f.on = null;
    f.route = f.course = null;
    f.moves.cancel();
    f.release();
    f.state = "air";
    f.airTime = 0;
    from.copy(f.pos);
    push.set(0, 0, 0);
    this.leave(f.pos, AROUND);
    f.vel.subVectors(f.pos, from).setLength(8);
  }

  /** Out of what sprang into this place, rather away from the body than in behind a plate. */
  private spring(f: Fighter) {
    push.set(0, 0, 0);
    const limb = this.solids.holder(f.pos, 0);
    const plate = this.giant.plates.find((p) => p.part === limb && !p.broken);
    const face = plate && faceOf(plate);
    if (plate && face) {
      faceNormal(face, plate.box, push);
      for (let far = 0.25; far < 8; far += 0.25) {
        at.copy(f.pos).addScaledVector(push, far);
        if (!this.isFree(at)) continue;
        f.pos.copy(at);
        return;
      }
    }
    this.leave(f.pos, AROUND);
  }

  /** Out over the ground to the nearest free place. */
  private walk(f: Fighter) {
    const p = f.pos;
    if (this.isFree(p)) return;
    const limb = this.solids.holder(p, 0);
    // Rather back the way they came, or on the way the part pushes.
    if (limb) limb.velocityAt(at.set(0, 0, 0), T.step, push);
    else push.set(0, 0, 0);
    push.addScaledVector(f.vel, -1).setY(0).normalize();
    from.copy(p);
    this.leave(p, DIRS);
    push.subVectors(p, from).setY(0).normalize();
    const into = f.vel.dot(push);
    if (into < 0) f.vel.addScaledVector(push, -into);
  }

  private leave(p: Vector3, ways: readonly Vector3[]) {
    let least = Number.POSITIVE_INFINITY;
    for (const d of ways) {
      const cost = 1.25 - 0.25 * d.dot(push);
      let far = 0.25;
      let was = 0;
      while (far * cost < least && far < 120) {
        at.copy(p).addScaledVector(d, far);
        if (at.y < 0) break;
        if (this.isFree(at)) {
          for (let i = 0; i < 6; i++) {
            const mid = (was + far) / 2;
            if (this.isFree(at.copy(p).addScaledVector(d, mid))) far = mid;
            else was = mid;
          }
          if (far * cost < least) {
            least = far * cost;
            best.copy(p).addScaledVector(d, far);
          }
          break;
        }
        was = far;
        far = far * 1.4 + 0.1;
      }
    }
    if (least < Number.POSITIVE_INFINITY) p.copy(best);
  }
}
