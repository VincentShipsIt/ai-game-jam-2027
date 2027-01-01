/**
 * Plays twelve hunts against Breakpalm with the human-handed computer player and prints how the
 * fight feels in numbers. Not a test: run it with `bun tests/measure.ts`, before and after a change.
 */
import { createBot } from "../src/sim/bot";
import type { Plate } from "../src/sim/giant";
import { World } from "../src/sim/world";

const HUNTS = 12;
/** From this close on you could attack. */
const REACHED = 68;

const rows: Record<string, number>[] = [];
for (let seed = 1; seed <= HUNTS; seed++) {
  const world = new World(seed);
  const me = world.join()!;
  const bot = createBot();
  const own = world as unknown as {
    stepPerson(...a: unknown[]): void;
    tear(p: Plate, ...a: unknown[]): void;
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
  };
  let reached = -1;
  let first = -1;
  let last = 0;
  let gap = 0;
  let busy = 0;
  let fight = 0;
  let hurts = 0;
  let fallen = 0;
  while (world.outcome === "fighting" && world.time < 400) {
    const was = mine;
    world.send(me.id, bot(world, me));
    world.step();
    for (const e of world.events) {
      if (e.type === "hurt" && e.who === me.id) hurts++;
      if (e.type === "takeover") fallen++;
    }
    const { body } = world.giant;
    if (reached < 0 && Math.hypot(me.pos.x - body.x, me.pos.z - body.z) < REACHED)
      reached = last = world.time;
    if (reached < 0 || world.giant.chest.broken) continue;
    fight++;
    if (mine > was) {
      if (first < 0) first = world.time - reached;
      gap = Math.max(gap, world.time - last);
      last = world.time;
    }
    if (world.time - last < 0.6) busy++;
  }
  const won = world.outcome === "won" ? 1 : 0;
  rows.push({ won, first, gap, busy: busy / fight, length: world.time, hurts, fallen });
}
for (const key of Object.keys(rows[0])) {
  const all = rows.map((r) => r[key]).sort((p, q) => p - q);
  const [low, middle, high] = [0, all.length >> 1, all.length - 1].map((i) => all[i].toFixed(2));
  console.log(key.padEnd(8), "middle", middle, " from", low, "to", high);
}
