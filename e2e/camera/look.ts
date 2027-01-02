/**
 * What one picture shows: where the hunter is, what the target is and whether both can be seen.
 *
 * The target outside, first that applies:
 *  1. the plate the hook holds or flies to, or a carried move goes to
 *  2. the limb about to strike this hunter, in its last second
 *  3. the plate cut in the last two seconds, or in reach while clinging
 *  4. the plate the screen points at: the chest when it gives, else the leg worth most
 * Inside: the plate on the hook, else the nearest defender that is awake, within 30 m.
 */
import { type PerspectiveCamera, Vector3 } from "three";
import { type Box, rayBox } from "../../src/sim/boxes";
import type { Fighter } from "../../src/sim/fighter";
import { Giant } from "../../src/sim/giant";
import type { Page } from "./page";

export interface Target {
  what: string;
  box: Box;
}
const a = new Vector3();
const b = new Vector3();
const d = new Vector3();

export function targetOf(page: Page): Target | null {
  const { me, hall, world } = page;
  const held = me.hook?.plate ?? me.course?.plate;
  if (hall) {
    if (held) return { what: "plate on the hook", box: held.box };
    const near = hall.spirits
      .filter((s) => s.alive && s.area === hall.area && s.pos.distanceTo(me.pos) < 30)
      .sort((p, q) => p.pos.distanceTo(me.pos) - q.pos.distanceTo(me.pos))[0];
    return near ? { what: near.kind, box: near.box } : null;
  }
  const g = world.giant;
  if (world.outcome !== "fighting" || !(g instanceof Giant) || g.chest.broken) return null;
  if (held && !held.broken) return { what: "plate flown to", box: held.box };
  if (g.threatens(me)) {
    const side = g.attackSide;
    if (g.slapIn !== null && g.slapIn < 1) return { what: "hand that strikes", box: g.hand[side] };
    const arm = g.arms.findIndex((x) => x.left !== null);
    if (g.wipeIn !== null && g.wipeIn < 1 && arm >= 0)
      return { what: "hand that wipes", box: g.hand[arm] };
  }
  if (me.cut && !me.cut.plate.broken && world.time - me.cut.time < 2)
    return { what: "plate being cut", box: me.cut.plate.box };
  const near = me.state === "climb" ? world.plateNear(me, page.look) : null;
  if (near) return { what: "plate in reach", box: near.box };
  const next =
    g.low || g.crippled > 0 || g.guarding !== null || g.bareFor > 0
      ? g.chest
      : g.plates
          .filter((p) => p.kind === "leg" && !p.broken)
          .sort(
            (p, q) =>
              q.tear - p.tear || p.box.pos.distanceTo(me.pos) - q.box.pos.distanceTo(me.pos),
          )[0];
  return next ? { what: "plate pointed at", box: next.box } : null;
}

/** Is there stone between the lens and a point? `own` and what lies within `slack` of it is not. */
function isBlocked(page: Page, from: Vector3, to: Vector3, own: Box | null, slack: number) {
  const { hall, world } = page;
  d.subVectors(to, from);
  const far = d.length();
  d.divideScalar(far || 1);
  if (hall) {
    for (let s = 0.4; s < far - slack; s += 0.5) {
      b.copy(from).addScaledVector(d, s);
      const box = hall.touching(b, 0);
      if (box && box !== own) return true;
      if (hall.floorAt(b.x, b.z, Number.POSITIVE_INFINITY) > b.y + 0.05) return true;
    }
    return false;
  }
  const meets = (box: Box) => {
    const t = box === own ? -1 : rayBox(from, d, box, far);
    return t >= 0 && t < far - slack;
  };
  const g = world.giant;
  return (
    g.parts.some(meets) ||
    g.plates.some((p) => !p.broken && meets(p.box)) ||
    world.friends.some((f) => f.parts.some(meets))
  );
}

/** Inside the picture, where `edge` 1 is its border. */
function isIn(lens: PerspectiveCamera, p: Vector3, edge = 1) {
  a.copy(p).applyMatrix4(lens.matrixWorldInverse);
  if (a.z >= 0) return false;
  a.applyMatrix4(lens.projectionMatrix);
  return Math.abs(a.x) <= edge && Math.abs(a.y) <= edge;
}

const CORNERS = [
  [0, 0, 0],
  [0.7, 0, 0],
  [-0.7, 0, 0],
  [0, 0.7, 0],
  [0, -0.7, 0],
  [0, 0, 0.7],
  [0, 0, -0.7],
];
const spot = new Vector3();

export interface Seen {
  /** In the picture, and not hidden by stone. */
  hunterIn: boolean;
  hunterSeen: boolean;
  target: Target | null;
  targetIn: boolean;
  targetSeen: boolean;
  /** Others of the company that stand before the hunter, and that are right at the lens. */
  covers: number;
  close: number;
  /** Across the picture from its left edge, 0 to 1, and how tall the hunter is in it. */
  hunterAt: number;
  targetAt: number;
  tall: number;
}
const across = (lens: PerspectiveCamera, p: Vector3) => (a.copy(p).project(lens).x + 1) / 2;

export function see(page: Page): Seen {
  const { lens, body, me, world, hall } = page;
  const eye = lens.position;
  const hunterIn = isIn(lens, body.middle);
  let blocked = 0;
  for (const p of [body.high, body.middle, body.low])
    if (isBlocked(page, eye, p, null, 0.7)) blocked++;
  const target = targetOf(page);
  let targetIn = false,
    targetSeen = false;
  if (target) {
    const { box } = target;
    // A plate lies on its stone: what is this close to the point belongs to it.
    const slack = Math.min(box.half.x, box.half.y, box.half.z) + 1.2;
    for (const [x, y, z] of CORNERS) {
      box.toWorld(spot.set(x * box.half.x, y * box.half.y, z * box.half.z), spot);
      if (!isIn(lens, spot, 0.97)) continue;
      targetIn = true;
      if (isBlocked(page, eye, spot.clone(), box, slack)) continue;
      targetSeen = true;
      break;
    }
  }
  let covers = 0,
    close = 0;
  const others: readonly Fighter[] = hall ? [] : world.fighters;
  const toMe = d.subVectors(body.middle, eye).clone();
  const far = toMe.length();
  toMe.divideScalar(far || 1);
  for (const f of others) {
    if (f === me || !f.alive) continue;
    b.copy(f.pos).setY(f.pos.y + 0.95);
    const isShown = isIn(lens, b, 1.1);
    const away = b.sub(eye).length();
    if (isShown && away < 4) close++;
    if (away < far - 0.5 && b.angleTo(toMe) < Math.atan(0.8 / Math.max(0.5, away))) covers++;
  }
  return {
    hunterIn,
    hunterSeen: hunterIn && blocked < 2,
    target,
    targetIn,
    targetSeen,
    covers,
    close,
    hunterAt: across(lens, body.middle),
    targetAt: target ? across(lens, target.box.pos) : 0,
    tall: 1.9 / (2 * far * Math.tan((lens.fov * Math.PI) / 360)),
  };
}
