import { Vector3 } from "three";
import { random } from "./boxes";
import { type Fighter, type Input, idle } from "./fighter";
import type { Inside } from "./inside";
import { type Place, ROOM } from "./shaft";
import type { ShaftFight } from "./shaft-fight";
import { BITES, type Guard, middle, spotOn } from "./shaft-guards";
import { bite, canWrench } from "./stages";
import { T } from "./tuning";
import type { Move } from "./weapons";

/** Hands of a person: seconds until they react, between two actions, and how far the aim is off. */
const HANDS = { react: 0.28, pause: 0.25, off: 0.03 };

const from = new Vector3();
const to = new Vector3();
const way = new Vector3();
const UP = new Vector3(0, 1, 0);

type Plan = "" | "rise" | "dive" | "flee" | "over" | "go";

/** Climbs the salt shaft and fights its guards the way a person would, with late hands. */
export function createShaftBot(skill = 0.7) {
  let rand: (() => number) | null = null;
  let pause = 0;
  let hold = 0;
  let wobble = 0;
  let danger = 0;
  let heeds = true;
  let goal: Guard | null = null;
  let plan: Plan = "";
  let since = 9;
  let wait = 0;
  let turn = 0;
  let lost = 0;
  let flights = 0;
  let bored = 0;
  let stuck = 0;
  let chain = 0;
  const via = new Vector3();
  let hasVia = false;
  const side = new Vector3();

  return (hall: Inside, me: Fighter): Input => {
    const input = idle();
    const fight = hall.salt!;
    const { shaft } = fight;
    const dt = T.step;
    rand ??= random(Math.floor(fight.guards[0].orbit * 1e5) + me.id + 1);
    from.copy(me.pos).setY(me.pos.y + 1.7);
    pause = Math.max(0, pause - dt);
    hold = Math.max(0, hold - dt);
    wobble += dt;
    since += dt;
    const { moves } = me;
    if (!fight.isOn || fight.isCarried(me) || !me.alive) {
      input.look.set(0, 0, -1);
      return input;
    }
    const face = (p: Vector3, off = HANDS.off) => {
      input.look.subVectors(p, from).normalize();
      input.look.x += Math.sin(wobble * 2.3) * off;
      input.look.y += Math.cos(wobble * 3.1) * off;
      input.look.normalize();
    };
    const hook = () => {
      if (pause > 0 || me.held.hook || me.hook) return false;
      pause = HANDS.pause + 0.15;
      input.hook = true;
      return true;
    };
    const press = (time = 0.05) => {
      if (pause > 0 || me.held.strike || hold > 0) return;
      hold = time;
      pause = time + HANDS.pause * (0.5 + rand!() * 0.6);
      input.strike = true;
    };
    const leap = (why: Plan, seconds = 0) => {
      input.dodge = !me.held.dodge;
      input.strike = false;
      plan = why;
      since = hold = 0;
      wait = seconds;
    };
    /** Steers toward a level direction, whatever way it looks. */
    const steer = (dir: Vector3) => {
      const f = to.copy(input.look).setY(0).normalize();
      const fx = f.x;
      const fz = f.z;
      input.y = Math.round(dir.x * fx + dir.z * fz);
      input.x = Math.round(dir.x * -fz + dir.z * fx);
    };
    input.strike = hold > 0;

    // Just in: look up at the height of it.
    if (fight.clock < 1.6) {
      face(hall.buds[1].box.pos, 0);
      return input;
    }
    const alive = fight.guards.filter((g) => g.alive);
    if (!alive.length) {
      const bud = hall.buds[1];
      face(bud.box.pos, 0.01);
      if (!bud.open || me.hook) return input;
      if (
        from.distanceTo(bud.box.pos) < me.rig.range - 4 &&
        fight.aimAt(from, input.look, me.rig.range, T.hook.assist)?.box === bud.box
      )
        hook();
      else travel(fight, me, bud.box.pos, input, face, hook);
      return input;
    }

    if (!goal?.alive || bored > 6) {
      goal = choose(fight, me, goal);
      bored = lost = 0;
      hasVia = false;
    }
    const g = goal;
    const d = g.edge(from, way).distanceTo(from);
    bored += g.sinceCut < 0.1 ? -bored : dt;
    face(g.box.pos);

    if (moves.act?.isCarried) {
      plan = "";
      input.strike = false;
      hold = 0;
      return input;
    }
    if (me.state === "air" && moves.act?.move === "rise") {
      input.strike = plan === "dive";
      hold = 0;
      return input;
    }

    // Danger, seen late and not always heeded.
    const foe = fight.threat(me);
    if (foe && danger === 0) heeds = rand() < skill + 0.1 || me.health < 35;
    danger = foe ? danger + dt : 0;
    const firm = me.state === "ground" || me.state === "climb";
    if (foe && heeds && danger > HANDS.react && firm && !moves.isClose && isSoon(fight, foe, me)) {
      away(fight, foe, me, side);
      steer(side);
      leap("flee", 1.3);
      return input;
    }

    if (me.hook && !me.hook.isSet) {
      input.strike = false;
      hold = 0;
      if (me.state === "zip") {
        const target = fight.guardOf(me.hook.box);
        const speed = me.vel.length();
        if (hasVia && !target && d < 14 && speed > me.cutter.pass.from + 2 && !moves.isOut) {
          input.strike = !me.held.strike;
          hasVia = false;
        }
      }
      return input;
    }

    if (me.state === "air") {
      if ((plan === "rise" || plan === "dive" || plan === "go") && since < 0.3) {
        input.strike = since > 0.1;
        if (plan === "go") face(via, 0);
        return input;
      }
      if (plan === "dive" && since < 1.5) {
        input.strike = true;
        return input;
      }
      if (plan === "over" && since < 0.9) {
        steer(side);
        if (since > 0.4 && me.vel.y < 2) input.strike = true;
        return input;
      }
      if (moves.isClose && since > HANDS.react * 0.6) {
        input.strike = !me.held.strike;
        return input;
      }
      if (plan === "flee" && since < wait && (foe || since < 0.3)) {
        steer(side);
        return input;
      }
      plan = "";
      input.strike = false;
      hold = 0;
      if (me.airTime < 0.3 && me.vel.y > 0) return input;
      if (d < S_REACH && Math.abs(g.pos.y - me.pos.y) < 3 && !g.flies) return input;
      if (
        g.pos.y < me.pos.y - 6 &&
        d < 30 &&
        worth(g, "dive") >= 1 &&
        me.vel.y < 0 &&
        fight.ahead(me, input.look, 30, true) === g
      ) {
        plan = "dive";
        since = 0.5;
        input.strike = true;
        return input;
      }
      approach(fight, me, g, input, face, hook);
      return input;
    }

    plan = "";
    if (moves.isClose) {
      hold = 0;
      input.strike = !me.held.strike;
      return input;
    }

    const near = fight.inReach(me, input.look, T.shaft.reach - 0.6);
    if (near && near !== g && (near.isOpen || d > 12) && !near.blocks(from, "quick")) goal = near;
    if (d > T.shaft.reach - 0.4 || (me.state === "climb" && !fight.gripped(me))) {
      input.strike = false;
      hold = 0;
      // A pillar hangs over it: cut that.
      const pillar = shaft.pillars.find(
        (p) =>
          p.state === "hangs" &&
          Math.hypot(p.home.x - g.pos.x, p.home.z - g.pos.z) < 3.5 &&
          p.tip > g.pos.y &&
          !g.isAirborne,
      );
      if (pillar && pillar.solid.box.pos.distanceTo(from) < 40) {
        face(pillar.solid.box.pos, 0.005);
        if (fight.aimAt(from, input.look, me.rig.range, T.hook.assist)?.box === pillar.solid.box) {
          if (hook()) hasVia = true;
          return input;
        }
      }
      // On the same ground, walk.
      if (
        me.state === "ground" &&
        !g.isAirborne &&
        Math.abs(g.pos.y - me.pos.y) < 0.5 &&
        d < 14 &&
        g.breed !== "spitter"
      ) {
        way.set((me.pos.x + g.pos.x) / 2, me.pos.y, (me.pos.z + g.pos.z) / 2);
        if (shaft.floorAt(way.x, way.z, way.y, 0.1) === me.pos.y) {
          input.y = 1;
          return input;
        }
      }
      // Sometimes climb by a rising cut.
      if (me.state === "ground" && g.pos.y > me.pos.y + 5 && turn % 4 === 2 && pause <= 0) {
        const ledge = fight.ledgeAbove(me, input.look);
        turn++;
        if (ledge && ledge.at.distanceTo(g.pos) < me.pos.distanceTo(g.pos)) {
          via.copy(ledge.at);
          leap("go");
          return input;
        }
      }
      approach(fight, me, g, input, face, hook);
      return input;
    }
    lost = 0;

    if (canWrench(g) && turn % 3 !== 2) {
      input.strike = false;
      hold = 0;
      if (me.hook?.isSet) {
        if (pause <= 0) {
          input.dodge = !me.held.dodge;
          turn++;
          pause = HANDS.pause;
        }
      } else hook();
      return input;
    }
    if (moves.busy > 0.1 || hold > 0 || pause > 0) return input;
    if (foe && heeds && danger > HANDS.react && foe.breed !== "spitter") return input;

    // In front of the great shell: over it, or under its rim.
    if (g.blocks(from, "quick") || g.blocks(from, "heavy")) {
      turn++;
      side.subVectors(g.pos, me.pos).setY(0).normalize();
      leap(turn % 2 ? "over" : "rise");
      return input;
    }
    const pick = choose2(g, turn, me);
    turn++;
    if (pick === "quick") {
      chain++;
      if (chain < 3) turn--;
      else chain = 0;
      press();
    } else if (pick === "heavy") press(me.cutter.heavy.full * (0.8 + 0.25 * rand()));
    else if (pick === "rise") leap("rise");
    else if (pick === "dive") leap("dive");
    return input;
  };

  function approach(
    fight: ShaftFight,
    me: Fighter,
    g: Guard,
    input: Input,
    face: (p: Vector3, off?: number) => void,
    hook: () => boolean,
  ) {
    if (pause > 0) return;
    face(g.box.pos);
    const far = from.distanceTo(g.box.pos);
    // Fly past what is weak to it, to stone beyond.
    if (
      (g.flies ? flights % 3 !== 2 : flights % 2 === 0) &&
      far > 12 &&
      far < 40 &&
      worth(g, "pass") >= 1.1 &&
      !g.isOpen &&
      (g.flies || !g.isAirborne)
    ) {
      const line = past(fight, me, g);
      if (line) {
        input.look.copy(line);
        if (hook()) {
          hasVia = true;
          flights++;
        }
        return;
      }
    }
    for (const lift of [0, 0.8]) {
      if (lift) face(way.copy(g.box.pos).setY(g.box.pos.y + g.box.half.y * lift), 0.01);
      if (
        far < me.rig.range - 3 &&
        fight.aimAt(from, input.look, me.rig.range, T.hook.assist)?.box === g.box
      ) {
        // It is in the middle of a leap: give it a moment.
        if (
          g.isAirborne &&
          !g.flies &&
          me.state === "ground" &&
          (g.doing !== "fall" || g.clock < 1.5)
        )
          return;
        hasVia = false;
        if (hook()) flights++;
        return;
      }
    }
    lost += T.step;
    if (lost > 1.5) {
      const other = fight.guards.find((o) => o.alive && o !== g && fight.sees(from, o.box));
      if (other) {
        goal = other;
        lost = 0;
        return;
      }
    }
    travel(fight, me, g.box.pos, input, face, hook);
  }

  /** Toward a point that cannot be hooked from here: by another ledge, or on foot. */
  function travel(
    fight: ShaftFight,
    me: Fighter,
    target: Vector3,
    input: Input,
    face: (p: Vector3, off?: number) => void,
    hook: () => boolean,
  ) {
    if (pause > 0) return;
    const here = fight.placeOf(me);
    let best: Vector3 | null = null;
    // Any ledge with a view of the target is worth a detour.
    let least = from.distanceTo(target) + 12;
    const at = new Vector3();
    for (const p of fight.shaft.places) {
      if (p === here || p.stuff === "floor") continue;
      for (const spot of spots(p, me.pos)) {
        at.copy(spot).setY(p.top - 0.8);
        const dir = at.clone().sub(from);
        const far = dir.length();
        if (far > me.rig.range - 6 || far < 5) continue;
        const seen = fight.aimAt(from, dir.normalize(), me.rig.range, T.hook.assist);
        if (!seen || fight.shaft.of(seen.box)?.place !== p) continue;
        const left =
          spot.distanceTo(target) +
          (fight.shaft.clear(spot.clone().setY(spot.y + 1.7), target) ? 0 : 18);
        if (left < least) {
          least = left;
          best = at.clone();
        }
      }
    }
    if (best) {
      face(best, 0);
      hasVia = false;
      hook();
      stuck = 0;
      return;
    }
    stuck += T.step;
    // Out into the open middle.
    const mid = new Vector3(0, me.pos.y + 1.7, -124);
    if (me.state === "ground") {
      face(stuck % 4 < 2.5 ? mid : target, 0);
      input.look.y = 0;
      input.look.normalize();
      input.y = 1;
      if (stuck > 3 && stuck % 3 < 0.05) input.dodge = true;
    } else {
      face(new Vector3(Math.sign(-me.pos.x || 1) * ROOM.half, me.pos.y + 14, -124), 0);
      hook();
    }
  }
}

const S_REACH = 4;

function spots(p: Place, me: Vector3) {
  return [
    spotOn(p, me, new Vector3(), 0.5),
    middle(p, new Vector3()),
    spotOn(p, new Vector3(0, 0, -124), new Vector3(), 1),
  ];
}

const worth = (g: Guard, m: Move) => bite(g, m, BITES[g.breed]);

function choose(fight: ShaftFight, me: Fighter, old: Guard | null) {
  let best: Guard | null = null;
  let least = Infinity;
  const eye = me.pos.clone().setY(me.pos.y + 1.7);
  for (const g of fight.guards) {
    if (!g.alive) continue;
    let s = g.pos.distanceTo(me.pos) - (g.tear / g.toughness) * 20;
    if (!fight.sees(eye, g.box)) s += 15;
    if (g.isOpen) s -= 10;
    if (g === old) s += 25;
    // Upward, one height after another.
    s += Math.max(0, g.pos.y - me.pos.y - 14) * 1.5;
    if (s < least) {
      least = s;
      best = g;
    }
  }
  return best!;
}

/** The move that suits, with some change in it. */
function choose2(g: Guard, turn: number, me: Fighter): Move {
  const options: [Move, number][] = [
    ["quick", worth(g, "quick") * 8],
    ["heavy", worth(g, "heavy") * 8.5],
    ["rise", worth(g, "rise") * 6.5],
    ["dive", worth(g, "dive") * 8],
  ];
  if (me.state === "climb") options[2][1] *= 0.7;
  options.sort((p, q) => q[1] - p[1]);
  const k = [0, 1, 0, 2][turn % 4];
  return options[k][1] > options[0][1] * 0.55 ? options[k][0] : options[0][0];
}

function isSoon(fight: ShaftFight, g: Guard, me: Fighter) {
  // Wait until its aim stands still.
  if (g.mood === "windup") return g.isSet && g.span - g.clock < (g.breed === "leaper" ? 0.1 : 0.35);
  if (g.mood === "attack") return true;
  return fight.spits.some(
    (s) => s.by === g && (s.isLob ? s.life < 0.45 : s.pos.distanceTo(me.pos) < 14),
  );
}

/** A way out of the blow that stays over ground where it can. */
function away(fight: ShaftFight, g: Guard, me: Fighter, out: Vector3) {
  const base = new Vector3().subVectors(me.pos, g.pos).setY(0);
  if (base.lengthSq() < 0.1) base.set(1, 0, 0);
  base.normalize();
  let best = -Infinity;
  for (const t of [1.57, -1.57, 0.8, -0.8, 2.3, -2.3, 0]) {
    const dir = base.clone().applyAxisAngle(UP, t);
    const at = me.pos.clone().addScaledVector(dir, 6);
    let s = -Math.abs(Math.abs(t) - 1.57);
    if (fight.shaft.floorAt(at.x, at.z, me.pos.y, 0.1) === me.pos.y) s += 3;
    if (Math.abs(at.x) > ROOM.half - 1 || at.z > ROOM.front - 1 || at.z < ROOM.back + 1) s -= 5;
    if (s > best) {
      best = s;
      out.copy(dir);
    }
  }
  return out;
}

/** A line to stone beyond a guard that passes close by it. */
function past(fight: ShaftFight, me: Fighter, g: Guard) {
  const dir = new Vector3().subVectors(g.box.pos, from);
  const far = dir.length();
  dir.normalize();
  const across = new Vector3().crossVectors(dir, UP).normalize();
  for (const [x, y] of [
    [0, 1],
    [1, 0.5],
    [-1, 0.5],
    [0.7, 1],
    [-0.7, 1],
    [1, 0],
    [-1, 0],
  ]) {
    for (const r of [3.5, 5]) {
      const off = r + Math.max(0, far * 0.14 - 3);
      const at = g.box.pos
        .clone()
        .addScaledVector(across, x * off)
        .addScaledVector(UP, y * off);
      const line = at.sub(from).normalize();
      const seen = fight.aimAt(from, line, me.rig.range, T.hook.assist);
      if (!seen || seen.distance < far + 4 || seen.distance > far + 40) continue;
      const s = fight.shaft.of(seen.box);
      if (!s || s.stuff === "floor" || s.stuff === "pillar") continue;
      const seat = fight.seatOn(s, seen.point, me.pos, new Vector3());
      if (seat.y < ROOM.floor + 8 || !fight.shaft.open(me.pos, seat, 0.38)) continue;
      // How near the flight passes.
      const seg = seat.clone().sub(me.pos);
      const len = seg.length();
      seg.divideScalar(len);
      const body = g.box.pos
        .clone()
        .sub(me.pos)
        .setY(g.box.pos.y - me.pos.y - 1.1);
      const along = body.dot(seg);
      if (body.addScaledVector(seg, -along).length() < T.shaft.pass + 0.3) return line;
    }
  }
  return null;
}
