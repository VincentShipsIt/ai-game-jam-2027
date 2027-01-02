import { Vector3 } from "three";
import { random } from "./boxes";
import { isOpen } from "./brawl";
import { type Fighter, type Input, idle } from "./fighter";
import type { Critter, Group } from "./pack";
import { T } from "./tuning";
import { eye, type World } from "./world";

type Player = (world: World, me: Fighter) => Input;
const P = T.pack;
/** As late as the hands that fight the giant. */
const REACT = 0.25;
const from = new Vector3();
const to = new Vector3();
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);

/** Walks toward `p` while looking where `input.look` points. */
export function walkTo(me: Fighter, p: Vector3, input: Input) {
  to.set(p.x - me.pos.x, 0, p.z - me.pos.z).normalize();
  const l = Math.hypot(input.look.x, input.look.z) || 1;
  const x = input.look.x / l;
  const z = input.look.z / l;
  input.y = to.x * x + to.z * z;
  input.x = to.x * -z + to.z * x;
}

const isBraced = (m: Critter) => m.mood === "windup" || m.mood === "attack";

/**
 * Fights the first group on the shore the way a person would, then goes on with `next`: dodges
 * rushes and answers them, throws one into the others, hooks stragglers in and sweeps the rest.
 */
export function createPackBot(next: Player, groups = 1): Player {
  let rand: (() => number) | null = null;
  let pause = 0;
  let hold = 0;
  let wait = 0;
  let group: Group | null = null;
  let fought = 0;
  let spent = 0;
  let heave = 0;
  return (world, me) => {
    const { pack } = world;
    rand ??= random(Math.floor(me.brain.nerve * 1e6) + 7);
    if (group?.isDone) {
      group = null;
      fought++;
    }
    if (!group && fought < groups) group = pack.groups.find((g) => g.hasCome && !g.isDone) ?? null;
    if (!group || spent > 40 || (me.onGiant && !pack.fights(me))) return next(world, me);
    const dt = T.step;
    spent += dt;
    pause -= dt;
    hold -= dt;
    wait -= dt;
    heave -= dt;
    const input = idle();
    eye(me, from);
    input.strike = hold > 0;
    const press = (time = 0.05) => {
      if (pause > 0 || me.held.strike || hold > 0) return;
      hold = time;
      pause = time + 0.06;
      input.strike = true;
    };
    const face = (p: Vector3) => input.look.copy(p).sub(from).normalize();
    const all = group.standing;
    const worth = (m: Critter) =>
      flat(m.pos, me.pos) - (isOpen(m) ? 4 : 0) + (isBraced(m) ? 6 : 0) - (m.full - m.health) * 0.3;
    all.sort((p, q) => worth(p) - worth(q));
    const goal = all[0];
    face(goal.box.pos);
    const { moves } = me;
    if (moves.act?.isCarried || me.state !== "ground") return input;

    // A rush is coming: out of its way just before it arrives.
    let soon = Number.POSITIVE_INFINITY;
    let threat: Critter | null = null;
    for (const m of all) {
      if (!isBraced(m) || m.hasHit || m.wasDodged || flat(m.pos, me.pos) > 12) continue;
      const left = m.mood === "windup" ? m.build.windup - m.clock : 0;
      if (m.mood === "windup" && m.clock < REACT) continue;
      if (left < soon) {
        soon = left;
        threat = m;
      }
    }
    if (threat && soon < 0.1 && me.dodgeWait <= 0 && !me.held.dodge) {
      face(threat.box.pos);
      input.strike = false;
      hold = 0;
      input.dodge = true;
      input.x = threat.turn;
      return input;
    }
    if (moves.isClose && me.dodge <= 0.25) {
      pause = hold = 0;
      press();
      return input;
    }
    if (me.dodge > 0 || me.hook) return input;

    const d = flat(goal.pos, me.pos);
    if (hold > 0) {
      if (d > P.reach - 1.5) walkTo(me, goal.pos, input);
      return input;
    }
    const behind = all.filter((m) => m !== goal && flat(m.pos, goal.pos) < 10).length;
    // Wind up on the way in, and throw one into those behind it.
    if (heave <= 0 && behind >= 2 && d < P.reach + 3 && soon > 0.5 && !moves.canCounter) {
      if (pause <= 0 && !me.held.strike && moves.busy <= 0.1) {
        heave = 3;
        press(0.42 + rand() * 0.1);
        if (d > P.reach - 1.6) walkTo(me, goal.pos, input);
        return input;
      }
    }
    if (d > 8 && d < P.hook - 8 && wait <= 0 && pack.fights(me) && !isBraced(goal)) {
      input.hook = !me.held.hook;
      wait = 1.5;
      return input;
    }
    if (d > P.reach - 1.6) walkTo(me, goal.pos, input);
    if (d > P.reach - 0.4 || moves.busy > 0.1) return input;
    if (isBraced(goal) && soon < 0.3) return input;
    press();
    return input;
  };
}
