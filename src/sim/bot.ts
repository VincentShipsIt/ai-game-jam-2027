import { Vector3 } from "three";
import { faceNormal, random } from "./boxes";
import { type Fighter, type Input, idle } from "./fighter";
import type { Giant, Plate } from "./giant";
import { bite, canWrench, stageOf, within } from "./stages";
import { BEAT, FALL } from "./sword";
import { T } from "./tuning";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();
const way = new Vector3();

/**
 * Hands of a person: seconds until they react, between two actions, how far the aim is off, and how
 * often they stay for one blow too many.
 */
const HANDS = { react: 0.3, pause: 0.22, off: 0.035, greed: 0.25 };

/**
 * Cuts Breakpalm the way a person would: hook a plate, fly in, stick and strike with the move that
 * suits the armour, and get away when a blow comes. Tests use it to prove that a hunt can be won,
 * and the game uses it to check itself on other computers. It sees danger late, pauses between two
 * actions and aims a little off.
 */
export function createBot(bait = false) {
  let pause = 0;
  let danger = 0;
  let tries = 0;
  let wobble = 0;
  let goal: Plate | null = null;
  let shoulder: Plate | null = null;
  let rand: (() => number) | null = null;
  /** Seconds the strike button stays down. */
  let hold = 0;
  /** What it leapt for, and how long ago. */
  let plan: "" | "rise" | "dive" | "flee" | "fly" | "go" | "fall" = "";
  /** With the sword: where up high it climbs to fall from, and how its next press is off. */
  let perch: Vector3 | null = null;
  let isRising = false;
  let climbedAt = -99;
  let off = 0;
  let linger = 0;
  /** Sweeps still to make in this flight, which way, and the one counted last. */
  let sweeps = 0;
  let side = 1;
  let swept = 0;
  /** Quick blows struck in this chain. */
  let chains = 0;
  let since = 9;
  let wait = 0;
  let turn = 0;
  let dives = 0;
  let wasDown = false;
  let flights = 0;
  let isGreedy = false;
  let hasRisen = false;
  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Giant;
    const dt = T.step;
    rand ??= random(Math.floor(me.brain.nerve * 1e6) + 1);
    eye(me, from);
    pause = Math.max(0, pause - dt);
    hold = Math.max(0, hold - dt);
    wobble += dt;
    since += dt;
    const face = (p: Vector3) => {
      input.look.copy(p).sub(from).normalize();
      input.look.x += Math.sin(wobble * 2.3) * HANDS.off;
      input.look.y += Math.cos(wobble * 3.1) * HANDS.off;
      input.look.normalize();
    };
    const hook = () => {
      if (pause > 0 || me.held.hook || me.hook) return;
      pause = HANDS.pause;
      input.hook = true;
    };
    const press = (time = 0.05) => {
      if (pause > 0 || me.held.strike || hold > 0) return;
      hold = time;
      pause = time + HANDS.pause * 0.4;
      input.strike = true;
    };
    const leap = (why: typeof plan, seconds = 0) => {
      input.dodge = !me.held.dodge;
      input.strike = false;
      plan = why;
      since = hold = 0;
      hasRisen = false;
      chains = 0;
      wait = seconds;
    };
    input.strike = hold > 0;
    const { moves } = me;

    if (bait && !shoulder && baitHand(world, g, me, input)) {
      if (me.hook?.plate?.kind === "shoulder") shoulder = goal = me.hook.plate;
      return input;
    }
    if (g.chest.broken) return enter(world, g, me, input, face, hook);

    if (shoulder?.broken) shoulder = null;
    const isDown = g.low && !wasDown;
    wasDown = g.low;
    if (!goal || goal.broken || (isDown && !shoulder)) {
      goal = choose(g, me);
      tries = 0;
    } else if (
      goal.kind !== "leg" &&
      goal !== g.chest &&
      !shoulder &&
      g.low &&
      me.state === "air" &&
      !me.hook &&
      sees(world, me, g.chest)
    )
      goal = g.chest;
    const aim = goal.box.pos;
    face(aim);
    /** Looks at a part of the plate that can be seen from here. */
    const seek = () => {
      if (world.aimAt(from, input.look)?.plate === goal) return true;
      const { box } = goal!;
      for (const [x, y, z] of SPOTS) {
        box.toWorld(to.set(x * box.half.x, y * box.half.y, z * box.half.z), to);
        way.copy(to).sub(from).normalize();
        if (world.aimAt(from, way)?.plate !== goal) continue;
        input.look.copy(way);
        return true;
      }
      return false;
    };
    const stage = stageOf(goal);
    const wrenches = canWrench(goal);

    if (moves.act?.isCarried) {
      if (moves.act.move !== "pass") plan = "";
      else {
        if (swept !== moves.act.id) sweeps--;
        swept = moves.act.id;
        since = 0;
      }
      input.strike = false;
      return input;
    }
    if (me.state === "air" && moves.act?.move === "rise") {
      input.strike = plan === "dive";
      if (plan === "rise") plan = "";
      hasRisen = true;
      return input;
    }

    const isThreatened = me.state === "climb" && g.threatens(me);
    // Badly hurt, nobody stays for one more.
    if (isThreatened && danger === 0) isGreedy = rand() < HANDS.greed && me.health > 50;
    danger = isThreatened ? danger + dt : 0;
    const left = g.slapIn ?? g.stompIn ?? 0;
    if (danger > HANDS.react && left < 0.6 && !isGreedy) {
      // Off it, and back in once the blow has missed.
      outward(g, me, input.look);
      input.y = 1;
      leap("flee", left + 0.3);
      return input;
    }

    const sword = me.wield;
    if (sword && perch) {
      // Up on the cable for a great fall.
      if (me.hook) isRising = true;
      if (
        world.time - climbedAt > 5 ||
        goal.broken ||
        (isRising && !me.hook && me.state !== "climb")
      )
        perch = null;
      else if (me.hook) {
        if (me.state === "zip" && me.pos.y > perch.y - 8) leap("fall");
        if (plan === "fall") perch = null;
        return input;
      } else if (isRising) {
        perch = null;
        leap("fall");
        return input;
      } else {
        face(perch);
        input.strike = false;
        hook();
        return input;
      }
    }
    if (plan === "fall" && me.state === "air") {
      face(aim);
      if (since < 1 || (since < 2 && sword?.foreseen)) {
        // Wait out the moment after a leap in which a strike would heave upward.
        input.strike = since > (moves.hasLeapt ? T.moves.rise + 0.02 : 0.05);
        return input;
      }
    }
    if (plan === "fall") plan = "";
    if (
      me.state === "climb" ||
      (me.state === "ground" && world.gap(goal, me) < me.cutter.reach - 2)
    ) {
      plan = "";
      if (g.shaken !== null && me.state === "climb") input.brace = g.shaken > HANDS.react;
      if (world.gap(goal, me) > me.cutter.reach - 0.5) {
        input.strike = false;
        hold = 0;
        if (sword?.foreseen && !input.brace && !me.hook) {
          input.strike = true;
          return input;
        }
        if (input.brace || pause > 0) return input;
        // Cut what is here while the way to the other is shut.
        const other = world.plateNear(me, input.look);
        if (other && tries > 1 && (other.kind === "leg" || g.legsBroken > 0)) {
          goal = other;
          tries = 0;
          return input;
        }
        if (me.hook?.isSet && me.hook.plate) {
          goal = me.hook.plate;
          input.dodge = !me.held.dodge;
          return input;
        }
        if (me.hook) return input;
        if (from.distanceTo(aim) < me.rig.range && seek()) {
          hook();
          return input;
        }
        if (tries >= 0.5 && tries < 3 && around(world, me, goal, input.look)) {
          tries += 0.5;
          hook();
          return input;
        }
        outward(g, me, input.look);
        input.y = 0.5;
        tries += 0.5;
        leap("go", Math.min(0.8, 0.2 + tries * 0.2));
        return input;
      }
      tries = 0;
      // Judge by the plate the blows really meet.
      const here = world.plateNear(me, input.look) ?? goal;
      const now = stageOf(here);
      const isCalm = !isThreatened && !input.brace && me.state === "climb";
      if (moves.isClose) {
        hold = 0;
        input.strike = !me.held.strike;
        return input;
      }
      if (
        canWrench(here) &&
        me.state === "climb" &&
        (sword || turn % 2 === 1 || !isCalm || within(here) > 0.3)
      ) {
        // Cable in, then kick off.
        input.strike = false;
        hold = 0;
        if (here.kind === "hand")
          input.look.copy(way.set(input.look.x * 0.3, -1, input.look.z * 0.3)).normalize();
        if (me.hook?.plate === here) {
          input.hook = true;
          if (pause <= 0) {
            input.dodge = !me.held.dodge;
            turn++;
            pause = HANDS.pause;
          }
        } else hook();
        return input;
      }
      if (sword) {
        if (hold > 0) {
          // Eyes on the wind-up: let go a moment after it tops out.
          if (moves.charge >= 1) hold = Math.min(hold, linger);
          return input;
        }
        const cleave = () => {
          chains = 0;
          linger = 0.04 + rand!() * 0.3;
          // Now and then too soon.
          press(rand!() < 0.12 ? moves.full * 0.8 : moves.full + 1);
        };
        const beat = () => {
          chains++;
          press();
          off = (rand!() - 0.5) * 2 * (BEAT.early + 0.06);
        };
        const isFull = sword.swing > 0.95 || (chains >= 2 && sword.swing > 0.3);
        if (!isFull && sword.untilBeat > -BEAT.late - BEAT.slack) {
          if (sword.untilBeat <= off && !me.held.strike && pause <= 0) beat();
          return input;
        }
        if (moves.busy > 0.05 || pause > 0) return input;
        if (!isFull) {
          chains = 0;
          beat();
          return input;
        }
        dives++;
        if (isCalm && world.time - climbedAt > 8) {
          climbedAt = world.time;
          perch = perchAbove(world, me, here);
          isRising = false;
          if (perch) {
            goal = here;
            chains = 0;
            return input;
          }
        }
        const room = me.pos.y - (here.box.pos.y - here.box.half.y * 0.7);
        if (isCalm && me.pos.y > 11 && room > -4 && dives % (now === "cracked" ? 2 : 3) === 0)
          leap("dive");
        else cleave();
        return input;
      }
      if (moves.busy > 0.12 || hold > 0 || pause > 0) return input;
      const fly = (count: number) => {
        sweeps = count;
        side = -side;
        input.x = side;
        leap("fly");
      };
      const heavy = () => press(me.cutter.heavy.full * (0.75 + 0.3 * rand!()));
      const quick = () => {
        chains++;
        press();
      };
      const isOpened = here.seam || chains >= me.cutter.chain.length;
      if (now === "loose") {
        if (isCalm) {
          turn++;
          leap("rise");
        } else heavy();
      } else if (now === "cracked") {
        const canDive = isCalm && me.pos.y > 11;
        if (isOpened) {
          // The seam is for the heavy blow. A rise on the way to a dive would waste it.
          chains = 0;
          heavy();
        } else if (chains > 0) quick();
        else {
          dives++;
          // Now and then a short chain first, to open a seam for the next blow.
          if (isCalm && dives % 4 === 1) quick();
          else if (canDive && dives % 2 === 0) leap("dive");
          else if (isCalm && dives % 4 === 3) fly(2);
          else heavy();
        }
      } else if (isOpened) {
        // Through the seam with a sweep, or with a heavy blow.
        chains = 0;
        flights++;
        if (!isCalm || flights % 5 === 0) heavy();
        else fly(2);
      } else if (isCalm && chains === 0 && flights % 3 === 2) {
        flights++;
        fly(2);
      } else quick();
      return input;
    }

    if (me.hook) {
      const isLoose = !!me.hook.plate && canWrench(me.hook.plate) && wrenches;
      if (isLoose) {
        input.hook = true;
        input.dodge = me.state === "tether" && pause <= 0 && !me.held.dodge;
        return input;
      }
      // Cut on the way in, where that opens the armour.
      const to = me.hook.plate;
      if (
        me.state === "zip" &&
        to &&
        !moves.isDrawn &&
        world.gap(to, me) < 30 &&
        bite(to, "arrive", me.cutter.bite) >= 1
      )
        input.strike = !me.held.strike;
      return input;
    }
    if (me.state === "air") {
      if (plan === "fly") {
        if (since < 0.6 && world.gap(goal, me) < me.cutter.pass.far - 6) {
          if (sweeps > 0) {
            input.x = side;
            input.strike = since > 0.1 && since < 0.16;
            return input;
          }
          if (stage === "cracked" || flights % 2 === 0) {
            if (me.pos.y > aim.y - 4) {
              plan = "dive";
              hasRisen = true;
              since = 0;
              return input;
            }
          }
        }
        plan = "";
      }
      if ((plan === "rise" || (plan === "dive" && !hasRisen)) && since < 0.25) {
        input.strike = since > 0.08;
        return input;
      }
      if (plan === "dive" && since < 0.8 && world.gap(goal, me) < 30) {
        input.strike = true;
        return input;
      }
      if (moves.isClose && world.gap(goal, me) < me.cutter.counter.far - 4) {
        input.strike = !me.held.strike;
        return input;
      }
      if (
        since < wait &&
        (plan !== "flee" || g.slapIn !== null || g.stompIn !== null || since < 0.2)
      )
        return input;
      plan = "";
      input.strike = false;
      // Adrift above the body with a fall in sight: take it.
      if (sword?.foreseen?.isGreat && me.airTime > 0.15 && !me.held.strike) {
        plan = "fall";
        since = 0.5;
        input.strike = true;
        return input;
      }
      if (from.distanceTo(aim) < me.rig.range - 4 && seek()) hook();
      else if (me.airTime > 0.35) {
        const isLost = goal !== g.chest || me.airTime > 0.9 || tries > 1;
        const other = shoulder || !isLost ? null : visible(world, g, me, goal);
        if (other) goal = other;
        else if (
          pause <= 0 &&
          ((tries < 3 && around(world, me, goal, input.look)) || me.airTime > 0.8)
        )
          hook();
      }
      return input;
    }
    plan = "";
    // On foot.
    if (ringNear(world, me)) {
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    const far = from.distanceTo(aim);
    const across = Math.hypot(aim.x - me.pos.x, aim.z - me.pos.z);
    if (far < me.rig.range - 6 && seek()) hook();
    else if (goal === g.chest && me.pos.z < aim.z + 12 && across < 70) {
      // Out to the side and around to the front, where the chest can be seen.
      const side = me.pos.x < g.body.x ? -1 : 1;
      to.set(g.body.x + side * (across < 30 && me.pos.z < g.body.z ? 30 : 22), 0, aim.z + 26);
      input.look.copy(to).sub(me.pos).setY(0).normalize();
      input.y = 1;
      tries += dt;
      if (tries > 1.5) {
        const other = visible(world, g, me, goal);
        if (other) goal = other;
        else if (around(world, me, goal, input.look)) hook();
        tries = 0;
      }
    } else if (across > 40 || (across > 18 && tries < 0.5)) {
      input.y = 1;
      if (across < 40) tries += dt * 0.4;
    } else {
      // Something is in the way: walk around it, or take another plate.
      input.x = 1;
      tries += dt;
      if (tries > 1) {
        goal = visible(world, g, me, goal) ?? goal;
        tries = 0;
      }
    }
    return input;
  };
}

/** The highest hold in reach of the hook above `goal`, to fall from. */
function perchAbove(world: World, me: Fighter, goal: Plate) {
  const eyeAt = eye(me, new Vector3());
  const dir = new Vector3();
  let best: Vector3 | null = null;
  for (let i = 0; i < 16; i++)
    for (const lift of [0.7, 1, 1.3]) {
      const turn = (i / 16) * Math.PI * 2;
      dir.set(Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift));
      const seen = me.on
        ? world.aimPast(me.on.box, eyeAt, dir, me.rig.range)
        : world.aimAt(eyeAt, dir, me.rig.range, 0);
      if (!seen || seen.plate || seen.point.y - goal.box.pos.y < FALL.great) continue;
      if (!best || seen.point.y > best.y) best = seen.point;
    }
  return best;
}

/** The chest when it gives, else one leg until it breaks. */
export function choose(g: Giant, me: Fighter) {
  const open = g.plates.filter((p) => !p.broken && p.kind === "leg");
  // Finish a leg that has lost one plate already.
  const worth = (p: Plate) =>
    p.tear + (g.plates.some((q) => q.kind === "leg" && q.side === p.side && q.broken) ? 1e4 : 0);
  const next = open.sort(
    (p, q) => worth(q) - worth(p) || p.box.pos.distanceTo(me.pos) - q.box.pos.distanceTo(me.pos),
  )[0];
  return g.low || g.legsBroken > 0 || !next ? g.chest : next;
}

const SPOTS = [
  [0, -0.7, 0],
  [0, 0.7, 0],
  [0.8, 0, 0],
  [-0.8, 0, 0],
  [0, 0, 0.8],
  [0, 0, -0.8],
] as const;

/** Looks at the place in reach that brings it closest to `goal`. */
function around(world: World, me: Fighter, goal: Plate, look: Vector3) {
  const aim = goal.box.pos;
  let least = from.distanceTo(aim) - 6;
  let found = false;
  for (let i = 0; i < 48; i++) {
    const turn = (i % 12) * (Math.PI / 6);
    const lift = -0.6 + Math.floor(i / 12) * 0.4;
    way.set(Math.sin(turn), lift, Math.cos(turn)).normalize();
    const seen = world.aimAt(from, way, me.rig.range - 4, 0);
    if (!seen || seen.distance < 8 || /hand|fore|upper/.test(seen.box.name)) continue;
    const left = seen.point.distanceTo(aim);
    if (left >= least) continue;
    least = left;
    look.copy(way);
    found = true;
  }
  return found;
}

const sees = (world: World, me: Fighter, p: Plate) =>
  world.aimAt(from, way.copy(p.box.pos).sub(from).normalize(), me.rig.range - 6)?.plate === p;

/** Another plate that can be hooked from here, legs first. */
function visible(world: World, g: Giant, me: Fighter, not: Plate) {
  const open = g.plates.filter(
    (p) => !p.broken && p !== not && !g.strikes(p.part) && sees(world, me, p),
  );
  const leg =
    open.find((p) => p.kind === "leg" && p.side === not.side) ?? open.find((p) => p.kind === "leg");
  if (g.legsBroken === 0) return leg ?? null;
  return open.find((p) => p === g.chest) ?? leg ?? open[0] ?? null;
}

function outward(g: Giant, me: Fighter, out: Vector3) {
  if (me.on) faceNormal(me.on.face, me.on.box, out).setY(0);
  if (!me.on || out.lengthSq() < 0.2) out.copy(me.pos).sub(g.body).setY(0);
  return out.normalize();
}

const ringNear = (world: World, me: Fighter) =>
  world.rings.some((r) => {
    const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
    return gap > 0 && gap < 4;
  });

/** Through the wound, once the chest plate is gone. */
export function enter(
  world: World,
  g: Giant,
  me: Fighter,
  input: Input,
  face: (p: Vector3) => void,
  hook: () => void,
) {
  input.strike = false;
  eye(me, from);
  to.copy(g.chest.box.pos);
  face(to);
  // Only the cable into the wound is worth holding.
  if (me.hook)
    input.hook = me.state === "swing" && world.isWound(me.hook.box.toWorld(me.hook.local, to));
  else if (me.state === "climb" && !world.isWound(world.aimAt(from, input.look)?.point ?? from)) {
    g.chest.outward(from, input.look);
    input.y = 1;
    input.dodge = !me.held.dodge;
  } else if (from.distanceTo(to) < 62) hook();
  else input.y = 1;
  return input;
}

/**
 * The horn as bait: blow it in front of the giant, walk away without a sound, run up the hand that
 * comes down there and hook the shoulder. True while there is something to do for that.
 */
function baitHand(world: World, g: Giant, me: Fighter, input: Input) {
  if (g.plates.some((p) => p.kind === "shoulder" && p.broken) || g.shaken !== null) return false;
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
  if (world.callWait > 0) return false;
  to.set(g.body.x + (me.pos.x < g.body.x ? -30 : 30), 0, g.body.z + 54);
  // It is busy with the company. Wait for it to walk on.
  if (g.mood !== "walk") {
    turn(g.body).setY(0).normalize();
    input.y = g.mood === "sweep" ? -1 : 0;
    return true;
  }
  if (Math.hypot(to.x - me.pos.x, to.z - me.pos.z) < 5) input.call = true;
  else {
    turn(to).setY(0).normalize();
    input.y = 1;
  }
  return true;
}
