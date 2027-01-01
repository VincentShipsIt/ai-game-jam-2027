import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import { HEART, type Inside } from "./inside";
import { T } from "./tuning";
import { eye } from "./world";

const from = new Vector3();
const to = new Vector3();

/** Plays the way to the heart like an average person: late dodges, no perfect timing. */
export function createInsideBot(choice: "take" | "spare" = "take", skill = 0.7) {
  let wait = 0;
  let seen = -1;
  let willDodge = false;
  let salt = 1;
  return (hall: Inside, me: Fighter): Input => {
    const input = idle();
    wait = Math.max(0, wait - T.step);
    eye(me, from);
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();
    if (hall.swayIn < 0.15) input.brace = true;
    if (hall.choosing) {
      input.brace = false;
      face(to.copy(HEART).setY(from.y));
      if (Math.hypot(me.pos.x - HEART.x, me.pos.z - HEART.z) > 9) input.y = 1;
      else if (choice === "spare") input.brace = true;
      else input.strike = !me.held.strike;
      return input;
    }
    // When the street is about to turn, hang from a lamp until it is done. Not every time.
    const { street } = hall;
    const held = me.hook?.box.name === "lamp";
    if (street && hall.area === 1 && (held || street.turns % 3 < 2)) {
      const lamp = [...street.lamps].sort(
        (p, q) => p.pos.distanceTo(me.pos) - q.pos.distanceTo(me.pos),
      )[0];
      if (held || (street.isWarning && me.state === "ground" && !me.hook && wait <= 0)) {
        if (held && me.state === "swing") input.look.set(0, 0, -1);
        else face(lamp.pos);
        input.hook = street.isWarning || street.isTurning;
        input.brace = false;
        wait = 0.4;
        return input;
      }
    }
    const near = hall.spirits
      .filter((s) => s.alive && s.area === hall.area)
      .sort((p, q) => p.pos.distanceTo(me.pos) - q.pos.distanceTo(me.pos));
    const s = near[0];
    if (!s) {
      const bud = hall.buds.find((x) => x.area === hall.area && x.open);
      if (me.state === "air") {
        input.look.set(0, 0, -1);
        input.y = 1;
      } else if (bud) {
        face(bud.box.pos);
        input.brace = false;
        if (bud.box.pos.distanceTo(from) > 40) input.y = 1;
        else if (wait <= 0) {
          input.hook = true;
          wait = 0.4;
        }
      } else {
        input.look.set(0, 0, -1);
        input.y = 1;
      }
      return input;
    }
    // Ride a fish to the next fight, and wait while a wall stands in between.
    const { lung } = hall;
    if (lung && hall.area === 1) {
      const isRiding = me.hook?.box.name === "fish";
      const fish = lung.fish.find((x) => x.flies && x.box.pos.distanceTo(me.pos) < 24);
      const far = s.pos.distanceTo(me.pos);
      if (isRiding || (fish && far > 12 && me.state === "ground" && !me.hook && wait <= 0)) {
        face(isRiding ? s.box.pos : fish!.box.pos);
        input.hook = me.state !== "swing" || me.pos.z - s.pos.z > 3;
        wait = 0.5;
        return input;
      }
      if (lung.hides(from, s.box.pos) && !hall.shots.length) {
        input.brace = true;
        return input;
      }
    }
    face(s.box.pos);
    // Answer the nearest threat, sometimes too late.
    const threat = near.find(
      (x) => (x.mood === "windup" || x.mood === "attack") && x.pos.distanceTo(me.pos) < 13,
    );
    if (threat && threat.id * 100 + threat.clock < seen) seen = -1;
    if (threat && seen < 0) {
      salt = (salt * 16807) % 2147483647;
      willDodge = salt / 2147483647 < skill;
    }
    seen = threat ? threat.id * 100 + threat.clock : -1;
    const ring = hall.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 3;
    });
    const shot = hall.shots.find((x) => x.pos.distanceTo(from) < 4);
    if (
      willDodge &&
      me.dodgeWait <= 0 &&
      (ring ||
        shot ||
        (threat?.mood === "attack" &&
          (threat.move !== "leap" || threat.clock > T.inside.guardian.leap - 0.15)))
    ) {
      input.dodge = !me.held.dodge;
      input.x = 1;
      input.brace = false;
      return input;
    }
    const d = s.pos.distanceTo(me.pos);
    if (me.state === "tether" && me.hook?.plate) {
      input.hook = me.strain < 0.9;
      if (me.strain > 0.5) input.y = 1;
      if (me.strain < 0.45 && wait <= 0) {
        input.strike = true;
        wait = 0.9;
      }
      return input;
    }
    const plate = s.plates.find((p) => !p.broken);
    if (me.hook) {
      input.hook = !!me.hook.plate;
      return input;
    }
    if (plate && d < 22 && wait <= 0) {
      face(plate.box.pos);
      input.hook = true;
      wait = 0.5;
      return input;
    }
    if (!plate && s.kind !== "guardian" && d > 7 && d < 26 && wait <= 0) {
      input.hook = true;
      wait = 1.6;
      return input;
    }
    if (d > 4) input.y = 1;
    else input.strike = !me.held.strike;
    // Nobody runs over the edge with open eyes.
    const way = to.copy(input.look).setY(0).normalize().multiplyScalar(2.5).add(me.pos);
    if (me.state === "ground" && hall.floorAt(way.x, way.z, me.pos.y) === -Infinity) input.y = 0;
    // Look where the next step lands: around a hole, and softly over cracked salt.
    if (hall.salt && hall.area === 1 && input.y > 0) {
      const ahead = (x: number) =>
        hall.salt!.at(
          me.pos.x + (input.look.x - input.look.z * x) * 3,
          me.pos.z + (input.look.z + input.look.x * x) * 3,
        );
      const under = hall.salt.at(me.pos.x, me.pos.z);
      if (ahead(0)?.gone) {
        input.y = 0;
        input.x = ahead(1)?.gone ? -1 : 1;
      }
      if (under && under.giving === 0 && under.crack > 0.7) input.brace = true;
    }
    return input;
  };
}
