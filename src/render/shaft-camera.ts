import { Vector3 } from "three";
import { nextGuard } from "../shaft-way";
import type { Fighter } from "../sim/fighter";
import type { Inside } from "../sim/inside";
import { BUD, ROOM } from "../sim/shaft";
import type { ShaftFight } from "../sim/shaft-fight";
import type { Solid } from "./camera";

/** What the camera keeps out of in the shaft. It follows a clinging hunter as it does outside. */
export function shaftSolid(fight: ShaftFight, viewer: () => Fighter): Solid {
  // On the way out through the passage the walls are behind you.
  const away = () => fight.isCarried(viewer());
  return {
    aimAt: (from, dir, range = 60) => (away() ? null : fight.sight(from, dir, range)),
    touching: (p, pad) => (away() ? null : (fight.shaft.touching(p, pad)?.box ?? null)),
    giant: { plates: [], isDirect: true },
    outcome: "fighting",
  };
}

const last = new Vector3();
const core = new Vector3();

/** Where the camera looks while the computer climbs the shaft. `out` starts as the last look. */
export function watchShaft(hall: Inside, me: Fighter, out: Vector3) {
  const fight = hall.salt!;
  last.copy(out).setY(0).normalize();
  if (fight.isCarried(me)) {
    out.copy(me.vel).normalize();
    const down = Math.max(-0.6, Math.min(0.2, out.y));
    return out.set(0, down, -Math.sqrt(1 - down * down));
  }
  const g =
    fight.guardOf(me.hook?.box) ?? fight.gripped(me) ?? fight.recent(me) ?? nextGuard(fight, me);
  const target = g ? g.box.pos : BUD;
  out.subVectors(target, me.pos);
  let pitch = Math.atan2(out.y, Math.hypot(out.x, out.z));
  out.setY(0);
  const flat = out.length();
  if (flat < 1.5) out.copy(last);
  out.normalize();
  // On the landing, take in the whole height.
  if (fight.clock < 1.8 && me.pos.y < ROOM.floor + 1) return out.set(0, 0.42, -1).normalize();
  if (me.state === "zip" && !fight.guardOf(me.hook?.box) && Math.hypot(me.vel.x, me.vel.z) > 10) {
    core.copy(me.vel).setY(0).normalize();
    out.lerp(core, 0.6).normalize();
  }
  // Near a wall, look a little across the open middle.
  core.set(-me.pos.x, 0, -125 - me.pos.z);
  if (core.length() > 12 && flat > 10) out.addScaledVector(core.normalize(), 0.3).normalize();
  // Close to a guard, look down over the hunter's shoulder.
  pitch = Math.max(-0.45, Math.min(0.4, pitch - (flat < 10 ? 0.25 : 0.08)));
  return out.multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
}
