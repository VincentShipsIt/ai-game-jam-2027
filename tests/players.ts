/** Plays hunts against Breakpalm and notes how they went, for `measure.ts` and the tests. */
import { Vector3 } from "three";
import { choose, createBot, enter } from "../src/sim/bot";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import type { Giant, Plate } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import type { Move, WeaponId } from "../src/sim/weapons";
import { eye, World } from "../src/sim/world";

export type Player = (world: World, me: Fighter) => Input;
export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** From this close on you could attack. */
const REACHED = 68;

export const good = (): Player => createBot();

/**
 * Gets there with the hook like anyone, and then knows one button: held, or tapped six times a
 * second. With `flees` it also leaps clear of every blow and comes back to go on as before.
 */
export function oneButton(
  how: "hold" | "tap" | "charge",
  only: number | null = null,
  flees = false,
): Player {
  let goal: Plate | null = null;
  let fled = -9;
  let step = 0;
  let tries = 0;
  let isThere = false;
  let charging = false;
  return (world, me) => {
    const input = idle();
    const g = world.giant as Giant;
    const from = eye(me, input.look.clone());
    step++;
    const face = (p: typeof from) => {
      input.look.copy(p).sub(from).normalize();
    };
    const hook = () => {
      input.hook = !me.hook && step % 12 === 0;
    };
    if (g.chest.broken) return enter(world, g, me, input, face, hook);
    if (only !== null) goal = g.plates[only];
    else if (!goal || goal.broken || (g.low && goal !== g.chest && me.state !== "climb"))
      goal = choose(g, me);
    face(goal.box.pos);
    isThere ||= me.state === "climb";
    // "charge" winds up fully, lets go, and winds up again.
    if (how === "charge") charging = charging ? me.moves.charge < 1 : me.moves.busy <= 0;
    const strike = how === "hold" ? isThere : how === "charge" ? charging : step % 10 < 4;
    if (how === "hold") input.strike = strike;
    const far = from.distanceTo(goal.box.pos);
    if (flees) {
      const left = g.slapIn ?? g.stompIn ?? 9;
      if (me.state === "climb" && g.threatens(me) && left < 0.5) {
        input.look.copy(from).sub(g.body).setY(0).normalize();
        input.y = 1;
        input.dodge = !me.held.dodge;
        fled = world.time;
        return input;
      }
      if (me.state === "climb" && g.shaken !== null) input.brace = true;
      if (me.state === "air" && world.time - fled < 0.8) return input;
      // It knows no answer to a dodge, so it lets that moment pass.
      if (me.state === "climb" && me.moves.canCounter) return input;
    }
    if (me.state === "climb") {
      if (world.gap(goal, me) < me.cutter.reach) input.strike = strike;
      else {
        const other = world.plateNear(me, input.look);
        if (other && other.kind !== "hand" && only === null) goal = other;
        else if (world.aimAt(from, input.look)?.plate === goal) hook();
        else {
          input.look.copy(from).sub(g.body).setY(0).normalize();
          input.y = 1;
          input.dodge = step % 12 === 0;
        }
      }
    } else if (me.hook) {
      if (me.state === "zip") input.strike = strike;
    } else if (me.state === "air") {
      if (far < me.rig.range - 4) hook();
    } else if (me.state === "ground") {
      const across = Math.hypot(goal.box.pos.x - me.pos.x, goal.box.pos.z - me.pos.z);
      if (far < me.rig.range - 6 && world.aimAt(from, input.look)?.plate === goal) hook();
      else if (across > 24) input.y = 1;
      else {
        input.x = 1;
        if (++tries > 90 && only === null) {
          tries = 0;
          const look = input.look.clone();
          goal =
            g.plates.find(
              (p) =>
                !p.broken &&
                world.aimAt(from, look.copy(p.box.pos).sub(from).normalize())?.plate === p,
            ) ?? goal;
        }
      }
    }
    return input;
  };
}

/** Seconds between two looks for something to attack. */
const LOOKS = 0.1;

export function hunt(
  seed: number,
  player: Player,
  most = 400,
  weapon: WeaponId = "knives",
  countsIdle = false,
) {
  const world = new World(seed);
  const me = world.join()!;
  if (weapon !== "knives") world.arm(me, weapon);
  const own = world as unknown as {
    stepPerson(...a: unknown[]): void;
    tear(p: Plate, ...a: unknown[]): void;
    tearOff(p: Plate): void;
  };
  // Only what these hands tear counts, not what the company does.
  let isMine = false;
  let mine = 0;
  const step = own.stepPerson.bind(world);
  own.stepPerson = (...a) => {
    isMine = true;
    step(...a);
    isMine = false;
  };
  const tear = own.tear.bind(world);
  own.tear = (p, ...a) => {
    const was = p.tear;
    tear(p, ...a);
    if (isMine && p.tear - was > 0.03) mine += p.tear - was;
    if (isMine) more.biggest = Math.max(more.biggest, p.tear - was);
  };
  const used = new Map<Move, number>();
  let row = 0;
  let taps = 0;
  /** For comparing weapons: the longest row of any one move, when a leg first broke, and more. */
  const more = { run: 0, knees: -1, great: 0, timed: 0, biggest: 0, idle: 0 };
  let idleFor = 0;
  let looks = 0;
  /** The player left armour in reach to climb higher. */
  let climbs = false;
  let climbed = 0;
  let same = 0;
  let before: Move | null = null;
  const use = (m: Move) => {
    same = m === before ? same + 1 : 1;
    before = m;
    more.run = Math.max(more.run, same);
    used.set(m, (used.get(m) ?? 0) + 1);
    row = m === "quick" ? row + 1 : 0;
    taps = Math.max(taps, row);
  };
  const off = own.tearOff.bind(world);
  own.tearOff = (p) => {
    if (isMine) mine += p.toughness - p.tear;
    off(p);
  };
  let reached = -1;
  let first = -1;
  let last = 0;
  let longest = 0;
  let busy = 0;
  let fight = 0;
  let hurts = 0;
  let fallen = 0;
  while (world.outcome === "fighting" && world.time < most) {
    const was = mine;
    const input = player(world, me);
    if (countsIdle && input.hook && !me.hook && input.look.y > 0.6) {
      climbs = !!world.plateNear(me, input.look);
      climbed = 0;
    }
    world.send(me.id, input);
    world.step();
    let swung = false;
    for (const e of world.events) {
      if (e.type === "hurt" && e.who === me.id) hurts++;
      if (e.type === "takeover") fallen++;
      if (e.type === "knees" && more.knees < 0) more.knees = world.time;
      if (e.type !== "blow" || e.who !== me.id) continue;
      // One swing through several plates is one move.
      if (e.form && e.move !== "pass") {
        if (swung) continue;
        swung = true;
        if (e.isTrue && e.form === "fall") more.great++;
        else if (e.isTrue) more.timed++;
      }
      use(e.move);
    }
    const { body } = world.giant;
    if (first < 0 && mine > was) first = world.time;
    if (reached < 0 && (mine > 0 || Math.hypot(me.pos.x - body.x, me.pos.z - body.z) < REACHED))
      reached = last = world.time;
    if (reached < 0 || world.giant.chest.broken) continue;
    fight++;
    if (countsIdle) {
      climbed += T.step;
      // Over once a move carries them to armour, or a moment after they let go up there.
      if (climbs && (me.course?.plate || me.hook?.plate)) climbs = false;
      if (climbs && climbed > 0.5 && !me.hook && (me.state !== "air" || me.airTime > 1.5))
        climbs = false;
      looks += T.step;
      if (looks >= LOOKS) {
        looks = 0;
        if (world.canStrike(me)) idleFor = 0;
        else if (!climbs) {
          idleFor += LOOKS;
          more.idle = Math.max(more.idle, idleFor);
        }
      }
    }
    if (mine > was) {
      longest = Math.max(longest, world.time - last);
      last = world.time;
    }
    if (world.time - last < 0.6) busy++;
  }
  return {
    row: {
      won: world.outcome === "won" ? 1 : 0,
      first,
      gap: longest,
      busy: busy / Math.max(1, fight),
      length: world.time,
      hurts,
      fallen,
      moves: used.size,
      taps,
    },
    used,
    more,
  };
}

/**
 * Seconds one player, put on a thigh plate, needs to take it off a giant that stands still and
 * never strikes. With `until` below 1, only until that share of it is cut.
 */
export function alone(player: Player, most = 240, until = 1, weapon: WeaponId = "knives") {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  if (weapon !== "knives") world.arm(me, weapon);
  const g = world.giant as Giant;
  Object.assign(world, { decide: () => {}, hurt: () => {} });
  g.step = () => {
    g.events = [];
    for (const p of [...g.parts, ...g.plates.map((q) => q.box)]) p.remember();
  };
  const plate = g.plates[0];
  // A scratch on it, so that every player picks the same one.
  plate.tear = 1;
  const local = new Vector3(0, -3, plate.part.half.z);
  me.on = { box: plate.part, face: { axis: 2, sign: 1 }, local };
  me.state = "climb";
  plate.part.toWorld(local, me.pos);
  while (!plate.broken && plate.tear < plate.toughness * until && world.time < most) {
    world.send(me.id, player(world, me));
    world.step();
  }
  return world.time;
}
