import { Vector3 } from "three";
import { nextGuard } from "../shaft-way";
import type { Fighter } from "../sim/fighter";
import type { Inside } from "../sim/inside";
import { BUD, CORE, ROOM } from "../sim/shaft";
import type { ShaftFight } from "../sim/shaft-fight";
import type { Solid } from "./camera";

/**
 * What the camera keeps out of in the shaft: stone and the bodies of guards. It follows a
 * clinging hunter as it does outside.
 */
export function shaftSolid(fight: ShaftFight, viewer: () => Fighter): Solid {
  // On the way out through the passage the walls are behind you.
  const away = () => fight.isCarried(viewer());
  return {
    aimAt: (from, dir, range = 60) => (away() ? null : fight.sight(from, dir, range)),
    touching: (p, pad) =>
      away() ? null : (fight.shaft.touching(p, pad)?.box ?? fight.bodyAt(p, pad, viewer())),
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
  const foe = fight.fighting(me);
  const g = foe ?? nextGuard(fight, me);
  const target = g ? g.box.pos : BUD;
  out.subVectors(target, me.pos);
  let pitch = Math.atan2(out.y, Math.hypot(out.x, out.z));
  out.setY(0);
  const flat = out.length();
  if (flat < 1.5) out.copy(last);
  out.normalize();
  // On the landing, take in the whole height.
  if (fight.clock < 1.8 && me.pos.y < ROOM.floor + 1) return out.set(0, 0.42, -1).normalize();
  if (!foe) {
    if (me.state === "zip" && Math.hypot(me.vel.x, me.vel.z) > 10) {
      core.copy(me.vel).setY(0).normalize();
      out.lerp(core, 0.6).normalize();
    }
    // Near a wall, look a little across the open middle.
    core.set(-me.pos.x, 0, CORE - me.pos.z);
    if (core.length() > 12 && flat > 10) out.addScaledVector(core.normalize(), 0.3).normalize();
  }
  // Close to a guard, look down over the hunter's shoulder.
  pitch = Math.max(-0.75, Math.min(0.55, pitch - (flat < 10 ? 0.12 : 0.06)));
  return out.multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
}

/** How quickly the watching camera turns: quicker while a guard is fought. */
export const watchRate = (hall: Inside, me: Fighter) => (hall.salt!.fighting(me) ? 6 : 2.5);
