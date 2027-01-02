/**
 * What the fight is about right now, for the camera. The first line that applies counts.
 *
 * | Where   | What happens                                            | Target                       |
 * |---------|---------------------------------------------------------|------------------------------|
 * | Outside | the hook holds or flies to a plate, or a move goes to it | that plate                   |
 * |         | a hand or the head strikes at this hunter in a second    | that limb                    |
 * |         | a plate was cut in the last two seconds                  | that plate                   |
 * |         | the hunter clings and a plate is in reach                | that plate                   |
 * |         | the chest gives way or is bare                           | the chest                    |
 * |         | nothing of that                                          | the plate most worth cutting |
 * | Inside  | the hook holds a plate                                   | that plate                   |
 * |         | a defender is awake within 30 m                          | the nearest one              |
 * | Else    | calm, on the way, or after the fall                      | none                         |
 *
 * Nothing here counts plates or knows where on a giant they sit.
 */
import { Vector3 } from "three";
import { type Box, rayBox } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Giant, type Plate } from "../sim/giant";
import type { Inside } from "../sim/inside";
import type { World } from "../sim/world";

export interface Target {
  what: string;
  box: Box;
}

const way = new Vector3();

const WARNED = 1;
const FRESH = 2;
const AWAKE = 30;

/** The hand, or the head, that comes at this hunter. */
function limb(g: Giant, me: Fighter): Target | null {
  if (!g.threatens(me)) return null;
  if (g.slapIn !== null && g.slapIn < WARNED) {
    const box = g.hand.find((h) => g.strikes(h)) ?? (g.strikes(g.head) ? g.head : null);
    return box && { what: "limb that strikes", box };
  }
  const arm = g.arms.findIndex((a) => a.left !== null);
  if (g.wipeIn !== null && g.wipeIn < WARNED && arm >= 0)
    return { what: "hand that wipes", box: g.hand[arm] };
  return null;
}

/**
 * How far a plate is, for the choice between two of them. One behind the body of the giant cannot
 * be flown to from here, so it only counts when there is no other.
 */
function away(p: Plate, torso: Box, from: Vector3) {
  const far = way.subVectors(p.box.pos, from).length();
  const isBehind = p.part !== torso && rayBox(from, way.divideScalar(far || 1), torso, far) >= 0;
  return far + (isBehind ? 1000 : 0);
}

/** The plate the hunter should go to next. */
function next({ giant: g }: World, me: Fighter): Plate | null {
  if (g.gives || g.low || g.crippled > 0) return g.chest;
  if (g instanceof Giant && (g.guarding !== null || g.bareFor > 0)) return g.chest;
  let best: Plate | null = null;
  for (const p of g.plates) {
    if (p.broken || p === g.chest || (g instanceof Giant && p.kind !== "leg")) continue;
    const nearer =
      !best ||
      p.tear > best.tear ||
      (p.tear === best.tear && away(p, g.torso, me.pos) < away(best, g.torso, me.pos));
    if (nearer) best = p;
  }
  return best;
}

export function targetOutside(world: World, me: Fighter, look: Vector3): Target | null {
  const g = world.giant;
  if (world.outcome !== "fighting" || g.chest.broken) return null;
  const held = me.hook?.plate ?? me.course?.plate;
  if (held && !held.broken) return { what: "plate flown to", box: held.box };
  const coming = g instanceof Giant ? limb(g, me) : null;
  if (coming) return coming;
  if (me.cut && !me.cut.plate.broken && world.time - me.cut.time < FRESH)
    return { what: "plate being cut", box: me.cut.plate.box };
  const near = me.state === "climb" ? world.plateNear(me, look) : null;
  if (near) return { what: "plate in reach", box: near.box };
  const plate = next(world, me);
  return plate ? { what: "plate pointed at", box: plate.box } : null;
}

export function targetInside(hall: Inside, me: Fighter): Target | null {
  const held = me.hook?.plate;
  if (held) return { what: "plate on the hook", box: held.box };
  let best: Inside["spirits"][number] | null = null;
  let least = AWAKE;
  for (const s of hall.spirits) {
    const far = s.pos.distanceTo(me.pos);
    if (!s.alive || s.area !== hall.area || far >= least) continue;
    least = far;
    best = s;
  }
  return best ? { what: best.kind, box: best.box } : null;
}
