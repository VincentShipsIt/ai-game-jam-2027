import { expect, test } from "bun:test";
import { createBot } from "../src/sim/bot";
import type { Input } from "../src/sim/fighter";
import { idle } from "../src/sim/fighter";
import { MAX_PART, newGear, PART_IDS, PLAIN_RIG, partPrice, rig } from "../src/sim/gear";
import type { Giant } from "../src/sim/giant";
import { improve, newTown, partRefusal, readTown } from "../src/sim/town";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

const rich = () => {
  const t = newTown(0);
  Object.assign(t.goods, { timber: 5000, stone: 5000, bronze: 5000 });
  // The forge below is a gift, and a town always counts for what stands in it.
  Object.assign(t.ever, { timber: 9000, stone: 9000, bronze: 9000 });
  t.levels.forge = 1;
  return t;
};
const best = () => {
  const gear = newGear();
  for (const p of PART_IDS) gear.hook[p] = MAX_PART;
  return rig(gear);
};

test("a new hook is the plain one", () => {
  expect(rig(newGear())).toEqual(PLAIN_RIG);
});

test("a part needs a forge and goods, costs them once and stops at its last level", () => {
  const t = rich();
  t.levels.forge = 0;
  expect(improve(t, "barbs", 0)).toBe("Needs a forge in your town");
  expect(t.goods.bronze).toBe(5000);
  t.levels.forge = 1;
  for (let i = 0; i < MAX_PART; i++) {
    const had = t.goods.bronze;
    expect(improve(t, "barbs", 0)).toBe("");
    expect(had - t.goods.bronze).toBe(partPrice(i).bronze);
  }
  expect(improve(t, "barbs", 0)).toBe("Fully improved");
  expect(t.gear.hook).toEqual({ barbs: 3, cable: 0, reel: 0 });
  t.goods.bronze = 0;
  expect(partRefusal(t, "reel")).toBe("Needs more bronze");
});

test("gear survives the save, older saves get a plain hook and broken gear is refused", () => {
  const t = rich();
  improve(t, "reel", 0);
  expect(readTown(JSON.stringify(t))).toEqual(t);
  const { gear: _, ...old } = t;
  expect(readTown(JSON.stringify(old))?.gear).toEqual(newGear());
  const hook = { barbs: 0, cable: 0, reel: 0 };
  const knives = { id: "knives" };
  for (const gear of [
    { hook, weapons: [] },
    { hook, weapons: [null, null] },
    { hook, weapons: [{ id: "toString" }, null] },
    { weapons: [knives, null] },
    { hook: { ...hook, reel: 99 }, weapons: [knives, null] },
    { hook: { ...hook, reel: 0.5 }, weapons: [knives, null] },
    { hook, weapons: [knives] },
    { weapons: [{ id: "hook-lance" }, null] },
    { weapons: [{ id: "hook-lance", hook: { ...hook, reel: 99 } }, null] },
  ])
    expect(readTown(JSON.stringify({ ...t, gear }))).toBeNull();
});

test("hook levels paid for on the old lance move to the hook of its own", () => {
  const t = rich();
  const hook = { barbs: 2, cable: 1, reel: 3 };
  const old = { ...t, gear: { weapons: [{ id: "hook-lance", hook }, null] } };
  const now = readTown(JSON.stringify(old));
  expect(now?.gear).toEqual({ hook, weapons: [{ id: "knives" }, null] });
  expect(now?.goods).toEqual(t.goods);
  // Read a second time nothing moves any more.
  expect(readTown(JSON.stringify(now))).toEqual(now);
  // Every level of every part comes across.
  for (const part of PART_IDS)
    for (let level = 0; level <= MAX_PART; level++) {
      const paid = { barbs: 0, cable: 0, reel: 0, [part]: level };
      const save = { ...t, gear: { weapons: [{ id: "hook-lance", hook: paid }, null] } };
      expect(readTown(JSON.stringify(save))?.gear.hook).toEqual(paid);
    }
});

/** Holds a plate of a giant that is still torn by cable, and hauls once. */
function haulOnce(better: boolean) {
  const world = new World(1, 2, 1);
  const me = world.join()!;
  if (better) me.rig = best();
  const plate = world.giant.plates[0];
  const local = plate.box.half.clone().multiplyScalar(0);
  const at = plate.box.toWorld(local, plate.box.pos.clone());
  me.pos.set(at.x, 0, at.z + 30);
  me.state = "tether";
  const length = me.pos.distanceTo(at);
  me.hook = { flight: 0, box: plate.box, plate, local, length, hanging: false };
  me.held.hook = true;
  const input: Input = { ...idle(), hook: true, strike: true };
  world.send(me.id, input);
  world.step();
  return { tear: plate.tear, strain: me.strain };
}

test("barbs tear more with each haul and the cable builds up less tension", () => {
  const plain = haulOnce(false);
  const better = haulOnce(true);
  expect(plain.tear).toBeGreaterThan(T.hook.haulTear * 0.9);
  expect(better.tear).toBeGreaterThan(plain.tear * 1.3);
  expect(better.strain).toBeLessThan(plain.strain * 0.8);
});

test("the reel reaches a plate that the plain hook misses", () => {
  const thrown = (reach: number) => {
    const world = new World(1, 0, 1);
    const me = world.join()!;
    me.rig = { ...PLAIN_RIG, range: reach };
    const plate = (world.giant as Giant).plateAt("thigh").box.pos;
    me.pos.set(plate.x, 0, plate.z + T.hook.range + 8);
    const input = { ...idle(), hook: true };
    input.look.copy(plate).sub(eye(me, plate.clone())).normalize();
    world.send(me.id, input);
    world.step();
    return !!me.hook;
  };
  expect(thrown(PLAIN_RIG.range)).toBe(false);
  expect(thrown(best().range)).toBe(true);
});

test("the best hook makes the first hunt quicker, not trivial", () => {
  const hunt = (better: boolean, seed: number) => {
    const world = new World(seed);
    const me = world.join()!;
    if (better) me.rig = best();
    const bot = createBot(false);
    while (world.outcome === "fighting" && world.time < 600) {
      world.send(me.id, bot(world, me));
      world.step();
    }
    return world.time;
  };
  const mean = (better: boolean) =>
    [1, 2, 3, 4, 5, 6].reduce((sum, s) => sum + hunt(better, s), 0) / 6;
  const plain = mean(false);
  const quick = mean(true);
  console.log(`First hunt: ${plain.toFixed(0)} s plain, ${quick.toFixed(0)} s with the best hook`);
  expect(quick).toBeLessThan(plain);
  expect(quick).toBeGreaterThan(plain * 0.5);
});
