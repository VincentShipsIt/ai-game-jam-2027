import { Vector3 } from "three";
import { faceNormal, random } from "./boxes";
import { type Fighter, type Input, idle } from "./fighter";
import type { Plate } from "./giant";
import { faceOf } from "./route";
import { bite, canWrench, stageOf, within } from "./stages";
import type { PlateRole, Shell, Tidecrown } from "./tidecrown";
import { T } from "./tuning";
import { eye, type World } from "./world";

const from = new Vector3();
const to = new Vector3();
const way = new Vector3();
const own = new Vector3();
const spot = new Vector3();

/** Hands of a person: seconds between two actions, and how far the aim is off. */
const HANDS = { pause: 0.22, off: 0.03 };

/** What it goes for first. The second player starts at the top. */
const FIRST: readonly PlateRole[] = ["leg", "hump", "collar", "hip"];
const SECOND: readonly PlateRole[] = ["collar", "hump", "hip", "leg"];
/** After this many other plates it goes for the breast even while the beast stands. */
const ENOUGH = 6;

/** The breast while it is open, else the next plate in its order. */
export function chooseOn(g: Tidecrown, me: Fighter, isOther = false): Shell {
  if (g.gives) return g.chest;
  const order = isOther ? SECOND : FIRST;
  const open = g.plates.filter((p) => !p.broken && p !== g.chest);
  if (!open.length || g.plates.length - 1 - open.length >= ENOUGH) return g.chest;
  const cost = (p: Shell) =>
    order.indexOf(p.role) * 60 + p.box.pos.distanceTo(me.pos) - (p.tear / p.toughness) * 150;
  return open.sort((p, q) => cost(p) - cost(q))[0];
}

const SPOTS: [number, number][] = [[0, 0]];
for (const a of [0.75, 0.4, -0.4, -0.75])
  for (const b of [0, -0.75, 0.75, -0.4, 0.4]) SPOTS.push([a, b]);

/** Looks at a part of the plate that can be hooked from here. */
function seek(world: World, me: Fighter, p: Plate, look: Vector3, range = me.rig.range - 4) {
  const face = faceOf(p)!;
  const u = (face.axis + 1) % 3,
    w = (face.axis + 2) % 3;
  const { half } = p.box;
  if (from.distanceTo(p.box.pos) > range + 15) return false;
  for (const [a, b] of SPOTS) {
    spot
      .setComponent(face.axis, face.sign * half.getComponent(face.axis))
      .setComponent(u, a * half.getComponent(u))
      .setComponent(w, b * half.getComponent(w));
    way.subVectors(p.box.toWorld(spot, spot), from).normalize();
    if (world.aimAt(from, way, range)?.plate !== p) continue;
    look.copy(way);
    return true;
  }
  return false;
}

/** Where to stand on the ground to hook this plate. */
function standFor(g: Tidecrown, p: Shell, out: Vector3) {
  g.into(p.box.pos, out);
  const side = p.side ? 1 : -1;
  if (p.role === "breast") out.set(0, 0, out.z + 28);
  else if (p.role === "collar") out.set(side * 34, 0, out.z + 6);
  else if (p.role === "hip") out.set(side * 50, 0, out.z - 14);
  else out.set(side * 54, 0, out.z);
  return g.out(out);
}

/** The next point on the way round the body to `goal`. */
const round = (g: Tidecrown, me: Fighter, goal: Vector3, out: Vector3) =>
  g.out(g.round(g.into(me.pos, own), g.into(goal, out)));

/** Looks at the place in reach that brings it closest to `goal`. */
function nearer(world: World, g: Tidecrown, me: Fighter, goal: Vector3, look: Vector3) {
  let least = from.distanceTo(goal) - 8;
  let found = false;
  for (let i = 0; i < 60; i++) {
    const turn = (i % 12) * (Math.PI / 6);
    way.set(Math.sin(turn), -0.5 + Math.floor(i / 12) * 0.4, Math.cos(turn)).normalize();
    const seen = world.aimAt(from, way, me.rig.range - 4, 0);
    if (!seen || seen.distance < 10 || !g.bears(seen.box)) continue;
    const left = seen.point.distanceTo(goal);
    if (left >= least) continue;
    least = left;
    look.copy(way);
    found = true;
  }
  return found;
}

function away(g: Tidecrown, me: Fighter, out: Vector3) {
  if (me.on) faceNormal(me.on.face, me.on.box, out).setY(0);
  if (!me.on || out.lengthSq() < 0.2) out.subVectors(me.pos, g.torso.pos).setY(0);
  return out.normalize();
}

/**
 * Cuts Tidecrown the way a person would: runs to where a plate can be seen, flies in and uses the
 * move that suits the armour. `isOther` takes the plates in another order.
 */
export function createTidecrownBot(isOther = false) {
  let goal: Shell | null = null;
  let rand: (() => number) | null = null;
  let pause = 0;
  let hold = 0;
  let clock = 0;
  let plan: "" | "rise" | "dive" | "fly" | "go" = "";
  let since = 9;
  let hasRisen = false;
  let sweeps = 0;
  let swept = 0;
  let side = 1;
  let chains = 0;
  let turn = 0;
  let tries = 0;
  let gave = false;
  /** Seconds without cutting anything, and the tear seen last. */
  let idleFor = 0;
  let seenTear = 0;
  let shunned: Shell | null = null;

  return (world: World, me: Fighter): Input => {
    const input = idle();
    const g = world.giant as Tidecrown;
    const dt = T.step;
    rand ??= random(Math.floor(me.brain.nerve * 1e6) + 1);
    eye(me, from);
    pause = Math.max(0, pause - dt);
    hold = Math.max(0, hold - dt);
    clock += dt;
    since += dt;
    const { moves } = me;
    const face = (p: Vector3) => {
      input.look.subVectors(p, from).normalize();
      input.look.x += Math.sin(clock * 2.3) * HANDS.off;
      input.look.y += Math.cos(clock * 3.1) * HANDS.off;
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
    const leap = (why: typeof plan) => {
      input.dodge = !me.held.dodge;
      input.strike = false;
      plan = why;
      since = hold = chains = 0;
      hasRisen = false;
    };
    const run = (p: Vector3) => {
      input.look
        .subVectors(round(g, me, p, to), me.pos)
        .setY(0)
        .normalize();
      input.y = 1;
    };
    input.strike = hold > 0;

    if (g.chest.broken) {
      input.strike = false;
      const wound = g.chest.box.pos;
      face(wound);
      if (me.hook) {
        input.hook = me.state === "swing" && world.isWound(me.hook.box.toWorld(me.hook.local, to));
        return input;
      }
      const aim = world.aimAt(from, input.look, me.rig.range - 4);
      if (aim && world.isWound(aim.point)) hook();
      else if (me.state === "climb") {
        away(g, me, input.look);
        input.y = 1;
        input.dodge = !me.held.dodge;
      } else if (me.state === "ground") {
        if (Math.floor(clock * 60) % 20 === 0 && nearer(world, g, me, wound, input.look)) hook();
        else run(standFor(g, g.chest, new Vector3()));
      } else if (me.airTime > 0.4 && nearer(world, g, me, wound, input.look)) hook();
      return input;
    }

    const gives = g.gives;
    if (goal && goal.tear > seenTear + 0.5) {
      seenTear = goal.tear;
      idleFor = 0;
    } else idleFor += dt;
    const pick = (p: Shell) => {
      goal = p;
      seenTear = p.tear;
      idleFor = tries = chains = 0;
    };
    if (!goal || goal.broken || gives !== gave) {
      shunned = null;
      pick(chooseOn(g, me, isOther));
    } else if (idleFor > 14 && !me.hook) {
      // No way to this one for now: another.
      shunned = goal;
      const others = g.plates
        .filter((p) => !p.broken && p !== shunned)
        .sort((p, q) => p.box.pos.distanceTo(me.pos) - q.box.pos.distanceTo(me.pos));
      pick(others[0] ?? goal);
    }
    gave = gives;
    const target = goal!;
    const aim = target.box.pos;
    face(aim);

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

    if (me.state === "climb") {
      plan = "";
      if (world.gap(target, me) > me.cutter.reach - 0.5) {
        input.strike = false;
        hold = 0;
        if (me.hook?.isSet && me.hook.plate) {
          pick(me.hook.plate as Shell);
          input.dodge = !me.held.dodge;
          return input;
        }
        if (pause > 0 || me.hook) return input;
        const other = world.plateNear(me, input.look) as Shell | null;
        if (
          other &&
          other !== shunned &&
          (other === g.chest ? tries > 4 : tries > 1 || target !== g.chest)
        ) {
          pick(other);
          return input;
        }
        if (seek(world, me, target, input.look)) {
          tries += 0.5;
          if (tries < 4) {
            hook();
            return input;
          }
        }
        if (tries < 3 && nearer(world, g, me, aim, input.look)) {
          tries += 0.75;
          hook();
          return input;
        }
        away(g, me, input.look);
        input.y = 0.5;
        tries += 0.5;
        if (tries > 5) tries = 0;
        leap("go");
        return input;
      }
      tries = 0;
      const here = world.plateNear(me, input.look) ?? target;
      const now = stageOf(here);
      if (moves.isClose) {
        hold = 0;
        input.strike = !me.held.strike;
        return input;
      }
      if (canWrench(here) && (turn % 2 === 1 || within(here) > 0.3)) {
        input.strike = false;
        hold = 0;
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
      if (moves.busy > 0.12 || hold > 0 || pause > 0) return input;
      const heavy = () => press(me.cutter.heavy.full * (0.75 + 0.3 * rand!()));
      const quick = () => {
        chains++;
        press();
      };
      const fly = () => {
        sweeps = 2;
        side = -side;
        input.x = side;
        leap("fly");
      };
      const isOpened = here.seam || chains >= me.cutter.chain.length;
      if (isOpened) chains = 0;
      if (now === "loose") {
        turn++;
        leap("rise");
      } else if (now === "cracked") {
        if (isOpened) heavy();
        else if (chains > 0) quick();
        else {
          turn++;
          if (turn % 4 === 1) quick();
          else if (turn % 2 === 0 && me.pos.y > 11) leap("dive");
          else if (turn % 4 === 3) fly();
          else heavy();
        }
      } else if (isOpened) {
        turn++;
        if (turn % 4 === 0) heavy();
        else fly();
      } else quick();
      return input;
    }

    if (me.hook) {
      const on = me.hook.plate;
      if (on && canWrench(on)) {
        input.hook = true;
        input.dodge = me.state === "tether" && pause <= 0 && !me.held.dodge;
        return input;
      }
      if (
        me.state === "zip" &&
        on &&
        !moves.isDrawn &&
        world.gap(on, me) < 30 &&
        bite(on, "arrive", me.cutter.bite) >= 1
      )
        input.strike = !me.held.strike;
      return input;
    }

    if (me.state === "air") {
      const gap = world.gap(target, me);
      if (plan === "fly") {
        if (since < 0.6 && gap < me.cutter.pass.far - 6) {
          if (sweeps > 0) {
            input.x = side;
            input.strike = since > 0.1 && since < 0.16;
            return input;
          }
          if (me.pos.y > aim.y - 4 && (stageOf(target) === "cracked" || turn % 2 === 0)) {
            plan = "dive";
            hasRisen = true;
            since = 0;
            return input;
          }
        }
        plan = "";
      }
      if ((plan === "rise" || (plan === "dive" && !hasRisen)) && since < 0.25) {
        input.strike = since > 0.08;
        return input;
      }
      if (plan === "dive" && since < 0.8 && gap < 30) {
        input.strike = true;
        return input;
      }
      if (moves.isClose && gap < me.cutter.counter.far - 4) {
        input.strike = !me.held.strike;
        return input;
      }
      input.strike = false;
      if (plan === "go" && since < 0.35) return input;
      plan = "";
      if (pause > 0) return input;
      if (seek(world, me, target, input.look)) hook();
      else if (me.airTime > 0.4) {
        const other = g.plates.find(
          (p) =>
            !p.broken &&
            p !== target &&
            p !== shunned &&
            (p !== g.chest || g.gives) &&
            seek(world, me, p, input.look),
        );
        if (other && (target !== g.chest || me.airTime > 1)) {
          pick(other);
          hook();
        } else if (nearer(world, g, me, aim, input.look)) hook();
      }
      return input;
    }

    plan = "";
    const ring = world.rings.some((r) => {
      const d = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
      return d > 0 && d < 4;
    });
    if (ring) {
      input.dodge = me.dodgeWait <= 0;
      input.y = -1;
      return input;
    }
    if (seek(world, me, target, input.look, me.rig.range - 6)) {
      hook();
      return input;
    }
    // On the way, whatever else offers itself will do.
    if (target !== g.chest || !g.gives) {
      const other = g.plates.find(
        (p) =>
          !p.broken &&
          p !== g.chest &&
          p !== shunned &&
          (idleFor > 3 || (isOther ? p.role === target.role : p.role === "leg")) &&
          seek(world, me, p, input.look, me.rig.range - 6),
      );
      if (other) {
        pick(other);
        hook();
        return input;
      }
    }
    const stand = standFor(g, target, new Vector3());
    const far = Math.hypot(stand.x - me.pos.x, stand.z - me.pos.z);
    if (far > 60 && Math.floor(clock * 60) % 20 === 0 && nearer(world, g, me, aim, input.look)) {
      hook();
      return input;
    }
    if (far > 5) run(stand);
    else {
      idleFor += dt * 2;
      if (nearer(world, g, me, aim, input.look)) hook();
    }
    return input;
  };
}
