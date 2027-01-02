/** Computer players for the small monsters on the shore, for `measure-pack.ts` and the tests. */
import { createBot } from "../src/sim/bot";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import { createHushbillBot } from "../src/sim/hushbill-bot";
import { createKeelpickerBot } from "../src/sim/keelpicker-bot";
import { createPackBot, walkTo } from "../src/sim/pack-bot";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

export type Player = (world: World, me: Fighter) => Input;

/** Goes for the giant and ignores them. */
export const runsPast = (map: number): Player =>
  map === 2 ? createHushbillBot() : map === 1 ? createKeelpickerBot() : createBot();
export const takesWood = (map: number): Player => createPackBot(runsPast(map));

/** Walks up to the nearest and taps six times a second. It never dodges and knows no other move. */
export function onlyTaps(stands = false): Player {
  let step = 0;
  let isThere = false;
  return (world, me) => {
    const input = idle();
    step++;
    const m = world.pack.nearest(me.pos, 500);
    if (!m) return input;
    input.look.copy(m.box.pos).sub(eye(me, input.look.clone())).normalize();
    const d = Math.hypot(m.pos.x - me.pos.x, m.pos.z - me.pos.z);
    isThere ||= d < 3;
    if (d > T.pack.reach - 1.4 && !(stands && isThere)) walkTo(me, m.pos, input);
    input.strike = d < T.pack.reach + 1 && step % 10 < 4;
    return input;
  };
}

/** The fight with the first group alone. */
export function skirmish(seed: number, map: number, player: Player, most = 60) {
  const world = new World(seed, map, 1);
  const me = world.join()!;
  world.step();
  const group = world.pack.groups[0];
  let hurts = 0;
  let damage = 0;
  let attackers = 0;
  const used = new Map<string, number>();
  while (!group.isDone && world.time < most) {
    world.send(me.id, player(world, me));
    world.step();
    for (const e of world.events) {
      if (e.type === "hurt" && e.who === me.id) {
        hurts++;
        damage += e.damage;
      }
    }
    for (const e of world.pack.events)
      if (e.type === "hit") used.set(e.move, (used.get(e.move) ?? 0) + 1);
    attackers = Math.max(
      attackers,
      world.pack.members.filter((m) => m.mood === "windup" || m.mood === "attack").length,
    );
  }
  const felled = Object.values(world.pack.felled).reduce((s, n) => s + n, 0);
  return { time: world.time, felled, size: group.count, hurts, damage, attackers: attackers, used };
}

/** A whole hunt. */
export function wholeHunt(seed: number, map: number, player: Player, crowded = true, most = 900) {
  const world = new World(seed, map);
  if (!crowded) world.pack.clear();
  const me = world.join()!;
  let woke = false;
  while (world.outcome === "fighting" && world.time < most) {
    world.send(me.id, player(world, me));
    world.step();
    woke ||= world.pack.fights(me);
  }
  const felled = Object.values(world.pack.felled).reduce((s, n) => s + n, 0);
  return { won: world.outcome === "won", time: world.time, felled, woke };
}
