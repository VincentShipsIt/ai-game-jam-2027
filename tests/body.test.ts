import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { idle } from "../src/sim/fighter";
import { GOODS } from "../src/sim/goods";
import { Hollow } from "../src/sim/hollow";
import { createHollowBot } from "../src/sim/hollow-bot";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

function dead(spared = false, map = 0) {
  const world = new World(3, map);
  const me = world.join()!;
  for (let i = 0; i < 600; i++) world.step();
  world.giant.chest.broken = true;
  world.outcome = "won";
  world.rest(spared);
  return { world, me };
}
const look = (from: Vector3, to: Vector3) => to.clone().sub(from).normalize();

test("the dead giant lies on the shore and never moves again", () => {
  const { world } = dead();
  const before = world.giant.parts.map((p) => p.pos.clone());
  for (let i = 0; i < 600; i++) world.step();
  for (const [i, p] of world.giant.parts.entries()) expect(p.pos.distanceTo(before[i])).toBe(0);
  const chest = world.giant.torso;
  expect(chest.pos.y - chest.half.y).toBeLessThan(5);
  expect(world.mouth(new Vector3()).y).toBeGreaterThan(30);
});

test("every other giant lies still when dead, and only breathes when spared", () => {
  for (const [spared, map] of [
    [false, 1],
    [true, 1],
    [false, 2],
    [true, 2],
  ] as const) {
    const { world } = dead(spared, map);
    const at = world.giant.parts.map((p) => p.pos.clone());
    let moved = 0;
    for (let i = 0; i < 600; i++) {
      world.step();
      for (const [j, p] of world.giant.parts.entries())
        moved = Math.max(moved, p.pos.distanceTo(at[j]));
    }
    if (spared) expect(moved).toBeGreaterThan(0.5);
    else expect(moved).toBe(0);
    expect(moved).toBeLessThan(2);
  }
});

test("a spared giant lies in the same place and breathes", () => {
  const { world } = dead(true);
  const still = dead().world.giant.torso.pos;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < 60 * 9; i++) {
    world.step();
    const { pos } = world.giant.torso;
    low = Math.min(low, pos.y);
    high = Math.max(high, pos.y);
    expect(pos.distanceTo(still)).toBeLessThan(2);
  }
  expect(high - low).toBeGreaterThan(0.5);
  expect(world.giant.body.z).toBe(dead().world.giant.body.z);
});

test("a spared giant holds the same goods, with less of its own", () => {
  const taken = new Hollow(4, 1, 1).deposits;
  for (const [i, d] of new Hollow(4, 1, 1, true).deposits.entries()) {
    expect(d.box.pos.toArray()).toEqual(taken[i].box.pos.toArray());
    expect(d.amount).toBe(
      d.good === "stone" ? Math.round(taken[i].amount * T.hollow.spared) : taken[i].amount,
    );
  }
});

for (const [spared, map] of [
  [false, 0],
  [true, 0],
  [false, 1],
  [true, 1],
  [false, 2],
  [true, 2],
] as const) {
  const giant = `${["first", "second", "third"][map]} ${spared ? "spared" : "dead"}`;
  test(`nobody starts inside the ${giant} giant, and walking cannot take you through it`, () => {
    for (const side of [-40, -16, 0, 16, 40])
      for (const turn of [-0.5, 0, 0.5]) {
        const { world, me } = dead(spared, map);
        for (const f of world.fighters)
          expect(!!world.touching(f.pos.clone().setY(1.2), 0.4)).toBe(false);
        me.pos.x += side;
        for (let i = 0; i < 60 * 15; i++) {
          world.send(me.id, { ...idle(), y: 1, look: new Vector3(turn, 0, -1).normalize() });
          world.step();
          if (world.touching(me.pos.clone().setY(1.2), 0.4))
            throw new Error(`inside the body at ${me.pos.toArray()}`);
        }
        if (side === 0 && turn === 0) expect(me.pos.z).toBeGreaterThan(world.giant.body.z);
      }
  });

  test(`you reach the way into the ${giant} giant by hooking your way up`, () => {
    const { world, me } = dead(spared, map);
    const mouth = world.mouth(new Vector3());
    let entered = 0;
    let seconds = 0;
    for (let i = 0; i < 60 * 60 && !entered; i++) {
      const from = eye(me, new Vector3());
      const input = { ...idle(), look: look(from, mouth), y: 1 };
      input.hook = me.state !== "zip" && i % 40 === 0;
      world.send(me.id, input);
      world.step();
      if (world.events.some((e) => e.type === "enter" && e.who === me.id)) entered++;
      seconds = i / 60;
    }
    expect(entered).toBe(1);
    expect(seconds).toBeGreaterThan(3);
    expect(me.pos.y).toBeGreaterThan(map ? 20 : 25);
  });
}

function dig(seed: number, levels: number) {
  const hall = new Hollow(seed, 1, 1);
  const me = hall.fighters[0];
  const bot = createHollowBot(levels);
  const log: string[] = [];
  for (let i = 0; i < 60 * 600 && hall.outcome === "fighting"; i++) {
    hall.send(me.id, bot(hall, me));
    hall.step();
    for (const e of hall.events)
      if (["area", "loose", "flood", "out", "lost", "fell"].includes(e.type))
        log.push(`${hall.time.toFixed(0)} ${e.type}`);
  }
  if (process.env.LOG)
    console.log(
      seed,
      levels,
      hall.outcome,
      hall.time.toFixed(0),
      "area",
      hall.area,
      "tide",
      hall.tide.toFixed(1),
      JSON.stringify(hall.carried),
      "hp",
      me.health.toFixed(0),
      log.join(" | "),
    );
  return hall;
}
const sum = (h: Hollow) => GOODS.reduce((all, g) => all + h.carried[g], 0);

test("an average player comes out with goods, and deeper is worth more", () => {
  let short = 0;
  let long = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const one = dig(seed, 1);
    const all = dig(seed, 4);
    expect(one.outcome).toBe("out");
    short += sum(one);
    long += sum(all);
  }
  expect(short).toBeGreaterThan(0);
  expect(long).toBeGreaterThan(short * 2);
});

test("the sea ends it: staying forever drowns you and costs half of what you carry", () => {
  const hall = new Hollow(1, 1, 1);
  hall.carried.bronze = 21;
  let time = 0;
  while (hall.outcome === "fighting" && time < 600) {
    for (const s of hall.spirits) s.patience = 99;
    hall.step();
    time += T.step;
  }
  expect(hall.outcome).toBe("lost");
  expect(hall.carried.bronze).toBe(10);
  expect(time).toBeLessThan(300);
});

test("the same seed gives the same dungeon, another seed a different one", () => {
  const where = (seed: number) => new Hollow(seed, 1, 1).deposits.map((d) => d.box.pos.toArray());
  expect(where(7)).toEqual(where(7));
  expect(where(7)).not.toEqual(where(8));
});
