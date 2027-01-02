/**
 * What the moves of `moves.ts` meet in a fight: which move the buttons may ask for, what a move
 * carries the hunter to, how it carries them, and what it takes from what it hits. The fight on
 * the shore and the fight inside both run on these rules. Each only says what there is to cut.
 */
import { Vector3 } from "three";
import type { Box } from "./boxes";
import type { Fighter, Input } from "./fighter";
import type { Act, Footing } from "./moves";
import { type Armour, canWrench, type Feel, feelOf, mark, type Stage, stageOf } from "./stages";
import { T } from "./tuning";
import type { Move } from "./weapons";
import type { Flow, WorldEvent } from "./world";

export type CutEvent = Extract<
  WorldEvent,
  { type: "windup" | "wound" | "begin" | "blow" | "whiff" | "evaded" | "flow" }
>;

/** Where these rules tell what happened. */
interface Told {
  push(e: CutEvent): unknown;
}

/** Something that can be cut. */
export interface Target extends Armour {
  readonly box: Box;
}

/** What a fight tells these rules about its targets. */
export interface Ground<A extends Target> {
  readonly events: Told;
  readonly targets: readonly A[];
  /** The target the hook holds. */
  held(f: Fighter): A | null;
  /** The target to go back to after leaving it. */
  last(f: Fighter): A | null;
  /** Whether a move can carry the hunter to it now. */
  isOpen(t: A): boolean;
  /** The point of it nearest to `p`. */
  edge(t: A, p: Vector3, out: Vector3): Vector3;
  /** Where a move ends that carries the hunter to it from `from`. */
  seat(t: A, from: Vector3, out: Vector3): Vector3;
  isClear(from: Vector3, at: Vector3, t: A): boolean;
  /** Metres of air below the hunter. */
  air(f: Fighter): number;
  /** Whether there is something to rise along. */
  canRise(f: Fighter): boolean;
  threatens(f: Fighter): boolean;
  /** How much of a move gets through. */
  share(f: Fighter, t: A, move: Move): number;
  /** Whether the hook last bit into it. */
  isBitten(f: Fighter, t: A): boolean;
  slice(f: Fighter, t: A, cut: number): void;
  /** Whether the hunter holds on to what carries it. */
  holds(f: Fighter, t: A): boolean;
  /** What else a cut out of flight does to it. */
  struck?(f: Fighter, t: A, move: Move, share: number): void;
  /** Something else in reach of a sweep that gives way to it. */
  yields?(f: Fighter, look: Vector3): boolean;
}

const UP = new Vector3(0, 1, 0);
const a = new Vector3();
const b = new Vector3();
const eyeAt = new Vector3();
const eye = (f: Fighter, out: Vector3) => out.copy(f.pos).setY(f.pos.y + 1.7);

export function flow(events: Told, f: Fighter, part: Flow) {
  events.push({ type: "flow", who: f.id, part, speed: f.vel.length() });
}

export const footingOf = (f: Fighter): Footing =>
  f.state === "zip"
    ? "pulled"
    : f.state === "air"
      ? "air"
      : f.state === "swing" || (f.state === "tether" && f.hook?.hanging)
        ? "cable"
        : "firm";

// ---------------------------------------------------------------- reading the buttons

/**
 * Reads the move the buttons ask for and tells what began. `set` lays out a move that began,
 * `lands` applies one that hit, and `rest` forgets the way once no move is under way. True when
 * the leap was used up.
 */
export function readMoves<A extends Target>(
  g: Ground<A>,
  f: Fighter,
  input: Input,
  leap: boolean,
  dt: number,
  set: (act: Act) => void,
  lands: (act: Act) => void,
  rest: () => void,
) {
  const { moves } = f;
  const w = f.cutter;
  const footing = footingOf(f);
  const held = g.held(f);
  const speed = f.vel.length();
  const isLoose = !!held && f.hook!.flight <= 0 && canWrench(held);
  const isFar = isLoose && g.edge(held!, f.pos, b).distanceTo(f.pos) > w.reach;
  // From far off, the leap first draws you in. The kick that takes the armour comes there.
  if (leap && isFar && !moves.isFetching) {
    if (f.state !== "zip") {
      f.state = "zip";
      f.on = null;
      f.strain = f.taut = 0;
      flow(g.events, f, "launch");
    }
    moves.fetch();
    return true;
  }
  const sweeps = footing === "air" && (!!g.yields?.(f, input.look) || !!sweepAt(g, f, input.look));
  const wasDrawn = moves.isDrawn;
  const passes = moves.passes;
  const landed = moves.step(
    input.strike,
    leap,
    {
      footing,
      speed,
      canDive:
        footing !== "firm" &&
        g.air(f) > T.cut.diveFrom &&
        (f.vel.y < 0 || input.look.y < -0.5) &&
        !(footing === "cable" && !!held && inReach(g, f, input.look) !== null),
      canRise: footing === "air" && g.canRise(f),
      canWrench: isLoose && !isFar,
      canSweep: sweeps,
      isAcross: Math.abs(input.x) > 0.5,
      // A hop from within reach is no flight in: the tap waits and lands as a blow.
      canArrive:
        footing === "pulled" &&
        !!held &&
        moves.run + g.edge(held, f.pos, b).distanceTo(f.pos) > w.reach,
      isComing: moves.isFleeing && g.threatens(f),
    },
    dt,
  );
  const who = f.id;
  const { events } = g;
  if (moves.isSpent) events.push({ type: "whiff", who, move: "pass", at: f.pos.clone() });
  if (moves.isDrawn && !wasDrawn)
    events.push({ type: "begin", who, move: "arrive", index: 0, weight: w.arrive.weight });
  if (moves.passes !== passes && !moves.started)
    events.push({ type: "begin", who, move: "pass", index: 0, weight: w.pass.weight });
  if (moves.isBegun) events.push({ type: "windup", who, move: "heavy" });
  if (moves.isFilled) events.push({ type: "wound", who, move: "heavy" });
  const { started } = moves;
  if (started) {
    const { move, index, weight } = started;
    events.push({ type: "begin", who, move, index, weight });
    set(started);
  }
  if (landed) lands(landed);
  if (!moves.act) rest();
  return started?.move === "wrench";
}

/** A blow missed the hunter. True when that opens the answer. */
export function evade(events: Told, f: Fighter) {
  if (f.moves.isClose) return false;
  f.moves.missed();
  events.push({ type: "evaded", who: f.id });
  return true;
}
/** Whether a missed blow can count for this hunter at all. */
export const canEvade = (f: Fighter) => f.alive && f.sinceHurt >= 0.5 && f.moves.hasLeapt;

// ---------------------------------------------------------------- choosing a target

/** The nearest target a blow would meet. Generous: it only has to be near, not under the crosshair. */
export function inReach<A extends Target>(
  g: Ground<A>,
  f: Fighter,
  look: Vector3,
  reach = f.cutter.reach,
): { target: A; at: Vector3 } | null {
  const from = eye(f, new Vector3());
  let best: { target: A; at: Vector3 } | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const target of g.targets) {
    if (target.broken || !g.isOpen(target)) continue;
    const at = g.edge(target, from, new Vector3());
    const d = at.distanceTo(from);
    if (d > reach) continue;
    // What you look at comes first, and then what you cling to.
    b.copy(target.box.pos).sub(from).normalize();
    const score = d - 6 * b.dot(look) - (g.holds(f, target) ? 3 : 0);
    if (score >= least) continue;
    least = score;
    best = { target, at };
  }
  return best;
}

/** The target nearest the crosshair that a move can carry you to. A dive only goes down. */
export function ahead<A extends Target>(
  g: Ground<A>,
  f: Fighter,
  look: Vector3,
  far: number,
  isDown = false,
  most = 4,
) {
  const from = eye(f, new Vector3());
  let best: A | null = null;
  let least: number = isDown ? T.cut.assist : most;
  for (const t of g.targets) {
    if (t.broken || !g.isOpen(t)) continue;
    if (isDown && g.edge(t, from, a).y > from.y + 4) continue;
    const at = g.seat(t, from, a);
    b.copy(at).sub(from);
    const d = b.length();
    if (d > far) continue;
    // Close by, almost any look will do.
    const angle = b.divideScalar(d || 1).angleTo(look) * Math.min(1, d / 20);
    if (angle >= least || !g.isClear(f.pos, at, t)) continue;
    least = angle;
    best = t;
  }
  return best;
}

const alive = <A extends Target>(t: A | null) => (t && !t.broken ? t : null);

/** What a tap in the air sweeps past: the one just left while it is near, else the one looked at. */
export function sweepAt<A extends Target>(g: Ground<A>, f: Fighter, look: Vector3) {
  const { far } = f.cutter.pass;
  const last = alive(g.last(f));
  if (last && g.isOpen(last)) {
    const at = g.seat(last, f.pos, a);
    if (at.distanceTo(f.pos) < far && g.isClear(f.pos, at, last)) return last;
  }
  return ahead(g, f, look, far, false, T.cut.sweepAssist);
}

/** Where a dive goes: what you look at below, else what you just left behind. */
export function diveAt<A extends Target>(g: Ground<A>, f: Fighter, look: Vector3) {
  const aimed = ahead(g, f, look, f.cutter.dive.far, true);
  if (aimed) return aimed;
  const last = alive(g.last(f));
  if (!last) return null;
  const at = g.seat(last, f.pos, a);
  return at.y < f.pos.y + 4 && at.distanceTo(f.pos) < 40 && g.isClear(f.pos, at, last)
    ? last
    : null;
}

/**
 * Where an answer goes. After a missed blow, back to what you were cutting, if it is near; stone
 * in between ends the flight there. `stays` when the answer lands where you are.
 */
export function counterAt<A extends Target>(g: Ground<A>, f: Fighter, act: Act, look: Vector3) {
  const w = f.cutter;
  const { far } = w.counter;
  let target: A | null;
  if (act.isClose) {
    const last = alive(g.last(f));
    target = last && g.seat(last, f.pos, a).distanceTo(f.pos) < far ? last : ahead(g, f, look, far);
  } else target = inReach(g, f, look, w.reach * 2)?.target ?? null;
  const stays = !target || (f.state !== "air" && !!inReach(g, f, look));
  return { target, stays };
}

/** What a rising cut runs up along. */
export const riseAt = <A extends Target>(g: Ground<A>, f: Fighter, look: Vector3) =>
  inReach(g, f, look, f.cutter.reach + 8)?.target ?? null;

/** How far a move reaches when it lands. */
export const reachOf = (f: Fighter, move: Move) =>
  move === "dive" ? f.cutter.dive.reach : move === "rise" ? f.cutter.reach + 4 : f.cutter.reach;

/** What a landing move hits: what it was aimed at while that is near, else what is in reach. */
export function met<A extends Target>(
  g: Ground<A>,
  f: Fighter,
  move: Move,
  look: Vector3,
  aimed: A | null | undefined,
) {
  const reach = reachOf(f, move);
  const near = inReach(g, f, look, reach);
  if (aimed && !aimed.broken) {
    const from = eye(f, eyeAt);
    const at = g.edge(aimed, from, new Vector3());
    if (move === "wrench" || at.distanceTo(from) <= reach + 4) return { target: aimed, at };
  }
  return near;
}

// ---------------------------------------------------------------- being carried

/** A dive plunges: always steeper down than out. */
export function plunge(look: Vector3, out: Vector3) {
  out.copy(look);
  return out.setY(Math.min(out.y, -1.2 * Math.max(0.3, Math.hypot(out.x, out.z)))).normalize();
}

/** Off whatever held you, for a move that carries you. */
export function letLoose(f: Fighter) {
  f.release();
  f.on = null;
  f.state = "air";
  f.dodge = 0;
}

const paceOf = (f: Fighter, move: Move) =>
  move === "dive" ? f.cutter.dive.speed : f.cutter.counter.speed;

/** One step toward `to`, or along `way` when there is no `to`. Returns the distance left. */
export function carryOn(f: Fighter, move: Move, to: Vector3 | null, way: Vector3, dt: number) {
  const dir = to ? a.copy(to).sub(f.pos) : a.copy(way);
  const d = to ? dir.length() : Number.POSITIVE_INFINITY;
  dir.normalize();
  f.vel.copy(dir).multiplyScalar(paceOf(f, move));
  if (Math.hypot(dir.x, dir.z) > 0.1) f.facing = Math.atan2(dir.x, dir.z);
  f.airTime += dt;
  return d;
}
/** Close enough to the end of a carried move. */
export const isThere = (f: Fighter, move: Move, d: number, dt: number) =>
  d < paceOf(f, move) * dt + 1.2;

export interface Sweep {
  speed: number;
  on: number;
}

/**
 * The way across a target for a sweep, sloping down a little on the way out. `across` is a level
 * unit vector and is turned the way the keys point, else on the way you already fly.
 */
export function sweepWay(
  f: Fighter,
  input: Input,
  across: Vector3,
  keys: Vector3,
  at: Vector3,
  wide: number,
  isBlocked: (p: Vector3) => boolean,
): Sweep {
  const lean =
    keys.lengthSq() > 0.1 ? keys.dot(across) : f.vel.dot(across) + input.look.dot(across) * 5;
  if (lean < 0) across.negate();
  across.y -= 0.25;
  across.normalize();
  if (isBlocked(at.clone().addScaledVector(across, wide + 8)))
    across.set(-across.x, across.y, -across.z);
  return {
    speed: Math.min(T.swing.fast, Math.max(f.cutter.pass.speed, f.vel.length())),
    on: wide + 10,
  };
}

/** One step of a sweep. True in the step in which it passes `to`. */
export function sweepOn(f: Fighter, act: Act, sweep: Sweep, to: Vector3, way: Vector3, dt: number) {
  const dir = a.copy(to).sub(f.pos);
  const d = dir.length();
  const step = sweep.speed * dt;
  let passes = false;
  f.airTime += dt;
  if (!act.hasLanded) {
    f.vel.copy(dir).setLength(sweep.speed);
    if (d < step + 1) {
      act.hasLanded = true;
      passes = true;
    }
  } else {
    f.vel.copy(way).setLength(sweep.speed);
    sweep.on -= step;
  }
  f.facing = Math.atan2(f.vel.x, f.vel.z);
  return passes;
}

/** Whether a sweep that was stopped short still cuts what is `gap` away. */
export const sweepsShort = (f: Fighter, gap: number) => gap < f.cutter.pass.reach * 1.5;

/** The end of a sweep: fly on, braking, ready for the next move. */
export function endSweep(events: Told, f: Fighter, act: Act, isStopped: boolean) {
  if (!act.hasLanded) events.push({ type: "whiff", who: f.id, move: "pass", at: f.pos.clone() });
  f.vel.multiplyScalar(isStopped ? 0.2 : 0.4);
  f.vel.y = Math.max(f.vel.y, 8);
  f.moves.arrive();
}

/** The share of a rising cut spent going up. */
export const RISE = 0.8;
/** How fast a rising cut goes up, and whether it has reached its top. */
export const riseSpeed = (f: Fighter, act: Act) =>
  f.cutter.rise.speed * (1 - (act.age / act.time) * 0.6);
export const isRisen = (act: Act) => act.age > act.time * RISE;

/** Still holding at the top of a rise: the hold becomes a dive from here. */
export function followUp(f: Fighter) {
  f.airTime = 0;
  f.moves.cancel();
  f.moves.follow();
}

/** Kicks off for a wrench along `f.vel`, which points the open way. */
export function kickOff(f: Fighter) {
  f.vel.multiplyScalar(f.cutter.wrench.speed);
  f.vel.y += 8;
  takeOff(f);
}
/** Into the air from a leap. */
export function takeOff(f: Fighter) {
  f.on = null;
  f.state = "air";
  f.airTime = 0;
  f.loose = 0;
}

/** The open way nearest to `want`, as a unit vector. */
export function openWay(f: Fighter, want: Vector3, isBlocked: (p: Vector3) => boolean) {
  want.normalize();
  const start = eye(f, new Vector3());
  const level = Math.atan2(want.x, want.z);
  let best = want.clone();
  let most = -1;
  for (const lift of [want.y, 0, -0.5, 0.5, -1.2])
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const way = new Vector3(Math.sin(level + turn), lift, Math.cos(level + turn)).normalize();
      let room = 0;
      while (room < 18 && !isBlocked(b.copy(start).addScaledVector(way, room + 3))) room += 3;
      if (room >= 18) return want.copy(way);
      if (room > most) {
        most = room;
        best = way;
      }
    }
  return want.copy(best);
}

// ---------------------------------------------------------------- what a cut takes

/** Better barbs: cuts out of flight tear more, and so do blows on what the hook last held. */
export function helped(f: Fighter, move: Move, isBitten: boolean) {
  const more = f.rig.haul - 1;
  if (move === "pass" || move === "arrive" || move === "dive") return 1 + more;
  return isBitten ? 1 + more * T.cut.barbs : 1;
}

const told = (
  events: Told,
  f: Fighter,
  move: Move,
  at: Vector3,
  on: "armour" | "stone",
  weight: number,
  feel: Feel,
  speed: number,
  seam: boolean,
) => events.push({ type: "blow", who: f.id, move, at, on, weight, feel, speed, seam });

/** Tells that a move landed on `t`. Returns the share that gets through. */
export function strike<A extends Target>(g: Ground<A>, f: Fighter, act: Act, t: A, at: Vector3) {
  const share = g.share(f, t, act.move);
  const seam = !!t.seam && act.move !== "quick";
  told(g.events, f, act.move, at, "armour", act.weight, feelOf(share), f.vel.length(), seam);
  return share;
}
/** A move landed on stone, or on nothing. */
export function strikeStone(events: Told, f: Fighter, act: Act, at: Vector3, feel: Feel = "fair") {
  told(events, f, act.move, at, "stone", act.weight, feel, f.vel.length(), false);
}
export function whiff(events: Told, f: Fighter, move: Move, at: Vector3) {
  events.push({ type: "whiff", who: f.id, move, at });
}

/** Takes the cut of a landed move from `t`. True when it opened a seam. */
export function cutInto<A extends Target>(g: Ground<A>, f: Fighter, act: Act, t: A, share: number) {
  const had = t.seam;
  mark(t, act.move, act.isFinish);
  g.slice(f, t, act.cut * share * helped(f, act.move, g.isBitten(f, t)));
  return !!t.seam && !had && !t.broken;
}

/** A cut out of flight: in passing, or on arrival at the end of a pull. */
export function cutPast<A extends Target>(
  g: Ground<A>,
  f: Fighter,
  t: A,
  at: Vector3,
  speed: number,
  arrives: boolean,
) {
  const move = arrives ? "arrive" : "pass";
  const share = g.share(f, t, move);
  told(g.events, f, move, at, "armour", f.cutter[move].weight, feelOf(share), speed, !!t.seam);
  mark(t, move, false);
  const cut = arrives ? f.moves.arriveCut() : f.moves.passCut(speed);
  g.slice(f, t, cut * share * helped(f, move, g.isBitten(f, t)));
  g.struck?.(f, t, move, share);
}

/**
 * In flight with the edge out: what you pass is cut once, and you do not slow down. The same
 * target can be cut again after you have left it, or with a new strike.
 */
export function passing<A extends Target>(g: Ground<A>, f: Fighter, passed: Map<A, number>) {
  const { pass } = f.cutter;
  const { moves } = f;
  if (!moves.isOut && passed.size === 0) return;
  const flies = f.state === "air" || f.state === "swing" || f.state === "tether";
  const body = new Vector3(f.pos.x, f.pos.y + 1, f.pos.z);
  for (const t of g.targets) {
    if (t.broken || g.edge(t, body, a).distanceTo(body) > pass.reach) {
      passed.delete(t);
      continue;
    }
    if (!moves.isOut || !flies || passed.get(t) === moves.passes) continue;
    const at = a.clone();
    t.box.velocityAt(t.box.toLocal(at, b), T.step, b);
    const speed = b.sub(f.vel).length();
    if (speed < pass.from) continue;
    passed.set(t, moves.passes);
    cutPast(g, f, t, at, speed, false);
  }
}

/** Arrived at `t` on the cable. Returns the wrench asked for on the way, or cuts if drawn. */
export function arrived<A extends Target>(g: Ground<A>, f: Fighter, t: A, at: Vector3) {
  const kick = f.moves.kick();
  if (kick) {
    g.events.push({ type: "begin", who: f.id, move: "wrench", index: 0, weight: kick.weight });
    return kick;
  }
  if (f.moves.isDrawn) cutPast(g, f, t, at.clone(), f.vel.length(), true);
  return null;
}

/** Adds wear to armour. Returns its state before, and whether it is through. */
export function wear(t: Armour, amount: number): { was: Stage; now: Stage } {
  const was = stageOf(t);
  t.tear += amount;
  return { was, now: t.tear >= t.toughness ? "gone" : stageOf(t) };
}

// ---------------------------------------------------------------- the hook in a fight with moves

/** Beside loose armour the hook goes into it, unless it was aimed at another target far off. */
export function setsHook<A extends Target>(
  under: A | null | undefined,
  seen: A | null | undefined,
  distance: number,
) {
  const isElsewhere = !!seen && seen !== under && distance > 20;
  return !!under && canWrench(under) && !isElsewhere;
}

/** Off your feet and onto the cable. True when that was a launch. */
export function launch(f: Fighter, at: Vector3) {
  const isLaunch = f.state !== "air";
  if (isLaunch) {
    f.vel.addScaledVector(b.copy(at).sub(f.pos).normalize(), T.swing.launch);
    f.vel.y += T.swing.lift;
  }
  return isLaunch;
}
export function onCable(f: Fighter, at: Vector3) {
  f.hook!.length = f.pos.distanceTo(at);
  f.state = "swing";
  f.airTime = 0;
}

/** A leap out of a straight pull along `dir`. */
export function leapOff(f: Fighter, dir: Vector3) {
  f.vel.copy(dir.multiplyScalar(Math.max(26, f.vel.length() * 0.85))).addScaledVector(UP, 9);
  f.letGo();
  f.airTime = 0;
}
