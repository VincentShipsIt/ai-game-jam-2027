import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "./fighter";
import type { Giant, Plate } from "./giant";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();

/** Hands of a person: seconds until they react, between two actions, and how far the aim is off. */
const HANDS = { react: 0.3, pause: 0.22, off: 0.035 };

/**
 * Cuts Breakpalm the way a person would: hook a plate, fly in, stick and strike, and get away when
 * the hand comes. Tests use it to prove that a hunt can be won, and the game uses it to check itself on
 * other computers. It sees danger late, pauses between two actions and aims a little off.
 */
export function createBot(bait = false) {
  let pause = 0;
  let danger = 0;
  let away = 0;
  let tries = 0;
  let wobble = 0;
  let goal: Plate | null = null;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Giant;
    const dt = 1 / 60;
    eye(me, from);
    pause = Math.max(0, pause - dt);
    away = Math.max(0, away - dt);
    wobble += dt;
    const face = (p: Vector3) => {
      input.look.copy(p).sub(from).normalize();
      input.look.x += Math.sin(wobble * 2.3) * HANDS.off;
      input.look.y += Math.cos(wobble * 3.1) * HANDS.off;
      input.look.normalize();
    };
    const hook = () => {
      if (pause > 0 || me.held.hook) return;
      pause = HANDS.pause;
      input.hook = true;
    };

    if (bait && baitHand(world, g, me, input)) return input;

    if (g.chest.broken) {
      to.copy(g.chest.box.pos);
      face(to);
      // Only the cable into the wound is worth holding.
      if (me.hook)
        input.hook = me.state === "swing" && world.isWound(me.hook.box.toWorld(me.hook.local, to));
      else if (
        me.state === "climb" &&
        !world.isWound(world.aimAt(from, input.look)?.point ?? from)
      ) {
        g.chest.outward(from, input.look);
        input.y = 1;
        input.dodge = !me.held.dodge;
      } else if (from.distanceTo(to) < 62) hook();
      else input.y = 1;
      return input;
    }

    // What to cut: the chest when it gives, else one leg until it breaks.
    if (!goal || goal.broken || (g.low && goal !== g.chest)) {
      const open = g.plates.filter((p) => !p.broken && p.kind === "leg");
      const isReady = g.low || g.legsBroken > 0;
      const next = open.sort(
        (p, q) => q.tear - p.tear || p.box.pos.distanceTo(from) - q.box.pos.distanceTo(from),
      )[0];
      goal = isReady || !next ? g.chest : next;
      tries = 0;
    }
    const aim = goal.box.pos;
    face(aim);

    const isLeg = !!me.on && /thigh|shin|foot/.test(me.on.box.name);
    const isMine =
      me.state === "climb" &&
      ((g.slapIn !== null && g.slapAt.distanceTo(me.pos) < 16) || (g.mood === "stomp" && isLeg));
    danger = isMine ? danger + dt : 0;
    if (danger > HANDS.react && (g.slapIn ?? 0) < 0.7) {
      // Off it, sideways, and back on the cable.
      input.look.copy(from).sub(g.body).setY(0).normalize();
      input.y = 1;
      input.dodge = !me.held.dodge;
      away = 0.55;
      return input;
    }
    if (me.state === "climb") {
      if (g.mood === "shake") input.brace = g.clock > HANDS.react;
      input.strike = true;
      if (isNear(goal, me, me.cutter.reach - 1)) {
        tries = 0;
        return input;
      }
      // The next plate: jump off and hook it from the air.
      if (input.brace || pause > 0) return input;
      input.look.copy(from).sub(g.body).setY(0).normalize();
      input.y = 0.5;
      input.dodge = !me.held.dodge;
      pause = HANDS.pause;
      return input;
    }
    if (me.hook) {
      input.hook = me.hook.plate ? me.state === "tether" || me.hook.flight > 0 : false;
      // A short press first, or the blades would only come out.
      input.strike = me.state === "zip" || (me.state === "tether" && !me.held.strike);
      return input;
    }
    if (me.state === "air") {
      input.strike = true;
      if (away > 0) return input;
      if (from.distanceTo(aim) < me.rig.range - 4) hook();
      return input;
    }
    // On foot.
    const ring = world.rings.find((r) => {
      const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return gap > 0 && gap < 4;
    });
    if (ring) {
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    const gap = from.distanceTo(aim);
    if (gap > me.rig.range - 10) input.y = 1;
    else if (world.aimAt(from, input.look)?.plate === goal) hook();
    else {
      // Something is in the way: walk around it.
      input.x = 1;
      tries += dt;
      if (tries > 3) goal = null;
    }
    return input;
  };
}

function isNear(p: Plate, me: Fighter, reach: number) {
  const at = p.box.toLocal(eye(me, to), to);
  const { half } = p.box;
  at.set(
    Math.max(0, Math.abs(at.x) - half.x),
    Math.max(0, Math.abs(at.y) - half.y),
    Math.max(0, Math.abs(at.z) - half.z),
  );
  return at.length() < reach;
}

/**
 * The horn as bait: blow it in front of the giant, walk away without a sound, run up the hand that
 * comes down there and hook the shoulder. True while there is something to do for that.
 */
function baitHand(world: World, g: Giant, me: Fighter, input: Input) {
  if (g.plates.some((p) => p.kind === "shoulder" && p.broken) || g.mood === "shake") return false;
  const { heard } = g;
  const turn = (p: Vector3) => input.look.copy(p).sub(from).normalize();
  const plate = g.plates[4 + g.attackSide];
  if (me.hook) {
    if (me.hook.plate !== plate) return false;
    turn(me.hook.box.toWorld(me.hook.local, to));
    input.hook = me.strain < 0.9;
    return true;
  }
  if (me.state === "climb" && me.on && g.hand.includes(me.on.box)) {
    turn(plate.box.pos);
    // Ride it up first, then hook on.
    input.hook = (g.mood !== "slam" || g.clock > 5.2) && !me.held.hook;
    return true;
  }
  if (me.state !== "ground") return false;
  const ring = world.rings.some((r) => {
    const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
    return gap > 0 && gap < 4;
  });
  if (ring) {
    turn(g.body);
    input.y = -1;
    input.dodge = me.dodgeWait <= 0;
    return true;
  }
  if (g.mood === "slam" && g.clock > 2.1 && g.clock < 5) {
    turn(g.hands[g.attackSide]).setY(0).normalize();
    input.y = 1;
    return true;
  }
  if (heard.call && heard.loud > 0.1) {
    // Away from the noise, toward the town.
    input.look.set(0, 0, 1);
    input.brace = true;
    input.y = Math.hypot(me.pos.x - heard.at.x, me.pos.z - heard.at.z) < 25 ? 1 : 0;
    return true;
  }
  if (world.callWait > 0 || g.mood !== "walk") return false;
  to.set(g.body.x + (me.pos.x < g.body.x ? -30 : 30), 0, g.body.z + 54);
  if (Math.hypot(to.x - me.pos.x, to.z - me.pos.z) < 5) input.call = true;
  else {
    turn(to).setY(0).normalize();
    input.y = 1;
  }
  return true;
}
