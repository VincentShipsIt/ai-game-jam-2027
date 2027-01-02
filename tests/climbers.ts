/** Plays the salt shaft and notes how it went, for `measure-shaft.ts` and the tests. */
import { Vector3 } from "three";
import { ChaseCamera } from "../src/render/camera";
import { shaftSolid, watchRate, watchShaft } from "../src/render/shaft-camera";
import { rayBox } from "../src/sim/boxes";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import { Inside } from "../src/sim/inside";
import { ROOM } from "../src/sim/shaft";
import { createShaftBot } from "../src/sim/shaft-bot";
import type { Guard } from "../src/sim/shaft-guards";
import { T } from "../src/sim/tuning";
import type { Move } from "../src/sim/weapons";

export type Climber = (hall: Inside, me: Fighter) => Input;
export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/** Straight onto the landing of the shaft. */
export function enterShaft(seed: number, company = 20) {
  const hall = new Inside(seed, 1, company, "salt");
  for (const s of hall.spirits) if (s.area === 0) s.set("gone");
  hall.buds[0].open = true;
  hall.area = 1;
  const me = hall.fighters[0];
  me.pos.copy(hall.starts[1]);
  return { hall, me, fight: hall.salt! };
}

export const good = (): Climber => createShaftBot();

/**
 * Gets to each guard with the hook like anyone, and then knows one button: held down, held and
 * let go again and again, or tapped six times a second.
 */
export function oneButton(how: "hold" | "heave" | "tap"): Climber {
  let step = 0;
  let goal: Guard | null = null;
  const bot = createShaftBot();
  return (hall, me) => {
    const fight = hall.salt!;
    step++;
    const input = idle();
    const from = me.pos.clone().setY(me.pos.y + 1.7);
    const alive = fight.guards.filter((g) => g.alive);
    if (!alive.length) return bot(hall, me);
    const cost = (g: Guard) => g.pos.distanceTo(me.pos) + Math.max(0, g.pos.y - me.pos.y) * 2;
    const next = alive.sort((p, q) => cost(p) - cost(q))[0];
    if (!goal?.alive || (!me.hook && cost(next) < cost(goal) - 15)) goal = next;
    input.look.subVectors(goal.box.pos, from).normalize();
    const d = goal.edge(from, new Vector3()).distanceTo(from);
    const strike = how === "hold" ? true : how === "heave" ? step % 70 < 50 : step % 10 < 4;
    const firm = me.state === "ground" || me.state === "climb";
    if (d < me.cutter.reach) {
      if (firm || how !== "hold") input.strike = strike && (firm || how === "tap");
      return input;
    }
    // On the same ground it walks up, as anyone would.
    if (
      me.state === "ground" &&
      !me.hook &&
      Math.abs(goal.pos.y - me.pos.y) < 0.5 &&
      d < 16 &&
      fight.shaft.floorAt((me.pos.x + goal.pos.x) / 2, (me.pos.z + goal.pos.z) / 2, me.pos.y) ===
        me.pos.y
    ) {
      input.y = 1;
      return input;
    }
    if (me.hook) {
      if (me.state === "zip") input.strike = strike;
      return input;
    }
    if (fight.aimAt(from, input.look, me.rig.range, T.hook.assist)?.box === goal.box) {
      input.hook = step % 15 === 0;
      return input;
    }
    // Only the way there is borrowed.
    const help = bot(hall, me);
    help.strike = false;
    if (firm) help.dodge = false;
    return help;
  };
}

export function climb(seed: number, player: Climber, most = 300, company = 20) {
  const { hall, me, fight } = enterShaft(seed, company);
  const used = new Map<Move, number>();
  let high = 0;
  let steps = 0;
  let idleFor = 0;
  let longest = 0;
  let unseen = 0;
  let blind = 0;
  let quiet = 0;
  let gap = 0;
  let hurts = 0;
  let fallen = 0;
  let cleared = -1;
  let crushed = 0;
  let falls = 0;
  let wasHigh = false;
  const eye = new Vector3();
  while (hall.outcome === "fighting" && hall.area === 1 && hall.time < most) {
    hall.send(me.id, player(hall, me));
    hall.step();
    let hit = false;
    for (const e of hall.events) {
      if (e.type === "hurt") hurts++;
      if (e.type === "fell") fallen++;
      if (e.type === "shatter" && e.crushed) crushed++;
      if (e.type === "bloom") cleared = hall.time;
      if (e.type === "blow" && e.on === "armour") {
        used.set(e.move, (used.get(e.move) ?? 0) + 1);
        hit = true;
      }
    }
    if (!Number.isFinite(me.pos.x + me.pos.y + me.pos.z)) throw new Error("lost the hunter");
    if (cleared >= 0) continue;
    steps++;
    if (me.pos.y > ROOM.floor + 3) high++;
    if (me.state === "ground") {
      if (wasHigh && me.pos.y === ROOM.floor) falls++;
      wasHigh = me.pos.y > ROOM.floor + 3;
    }
    quiet = hit ? 0 : quiet + T.step;
    gap = Math.max(gap, quiet);
    if (steps % 6 === 0) {
      eye.copy(me.pos).setY(me.pos.y + 1.7);
      const fights =
        !me.alive ||
        !!me.hook ||
        !!me.moves.act ||
        fight.guards.some(
          (g) => g.alive && g.pos.distanceTo(me.pos) < me.rig.range && fight.sees(eye, g.box),
        );
      unseen = fights ? 0 : unseen + 6 * T.step;
      blind = Math.max(blind, unseen);
      idleFor = fights || canClimb(hall, eye, me) ? 0 : idleFor + 6 * T.step;
      longest = Math.max(longest, idleFor);
    }
  }
  const left = fight.guards.reduce((s, g) => s + (g.alive ? 1 - g.tear / g.toughness : 0), 0);
  return {
    row: {
      won: hall.area === 2 ? 1 : 0,
      length: hall.time,
      high: high / Math.max(1, steps),
      moves: used.size,
      idle: longest,
      blind,
      gap,
      hurts,
      fallen,
      falls,
      crushed,
      left,
    },
    used,
  };
}

/** Whether another place to go to can be hooked from here. */
function canClimb(hall: Inside, eye: Vector3, me: Fighter) {
  const fight = hall.salt!;
  return fight.shaft.holds(eye, me.rig.range, fight.placeOf(me)).length > 0;
}

/**
 * Share of frames in which the hunter can be seen, as `camera.test.ts` counts it outside, and in
 * which the guard being fought is in the picture with them.
 */
export function watch(seed: number, aim: boolean, most = 120) {
  const { hall, me, fight } = enterShaft(seed);
  const bot = good();
  const chase = new ChaseCamera();
  chase.lens.aspect = 16 / 10;
  const solid = shaftSolid(fight, () => me);
  const look = new Vector3(0, 0, -1);
  const goal = new Vector3();
  const chest = new Vector3();
  const dir = new Vector3();
  const at = new Vector3();
  let frames = 0;
  let seen = 0;
  let fought = 0;
  let both = 0;
  let inStone = 0;
  let down = 0;
  const clearTo = (p: Vector3, skip?: Guard) => {
    const lens = chase.lens.position;
    dir.subVectors(p, lens);
    const far = dir.length();
    dir.divideScalar(far);
    return (
      !fight.shaft.cast(lens, dir, far - 0.7) &&
      !fight.guards.some((g) => g !== skip && g.alive && rayBox(lens, dir, g.core, far - 0.7) >= 0)
    );
  };
  while (hall.area === 1 && !fight.isCarried(me) && hall.time < most) {
    const input = bot(hall, me);
    if (aim) look.lerp(input.look, 0.125).normalize();
    else
      look
        .lerp(watchShaft(hall, me, goal.copy(look)), 1 - Math.exp(-watchRate(hall, me) * T.step))
        .normalize();
    hall.send(me.id, input);
    hall.step();
    chase.follow(solid, me, look, T.step);
    chase.lens.updateMatrixWorld();
    frames++;
    const lens = chase.lens.position;
    if (fight.shaft.touching(lens, 0.1)) inStone++;
    chest.copy(me.pos).setY(me.pos.y + 1.3);
    const far = chest.distanceTo(lens);
    at.copy(chest).project(chase.lens);
    const framed = Math.abs(at.x) < 0.95 && at.y > -0.92 && at.y < 0.95 && at.z < 1;
    const sees = framed && far > 1.5 && !fight.shaft.touching(chest, 0) && clearTo(chest);
    if (sees) seen++;
    if (chase.seen.y < -0.6) down++;
    const g = fight.fighting(me);
    if (!g) continue;
    fought++;
    at.copy(g.box.pos).project(chase.lens);
    if (sees && Math.abs(at.x) < 1 && Math.abs(at.y) < 1 && at.z < 1 && clearTo(g.box.pos, g))
      both++;
  }
  return {
    seen: seen / frames,
    both: both / Math.max(1, fought),
    inStone: inStone / frames,
    down: down / frames,
  };
}
