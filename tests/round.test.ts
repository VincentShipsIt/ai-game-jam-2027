import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { farewell } from "../src/guide";
import { idle } from "../src/sim/fighter";
import type { Goods } from "../src/sim/goods";
import {
  giantFell,
  give,
  goal,
  isDone,
  LANDS,
  newRound,
  progress,
  stepThrough,
} from "../src/sim/round";
import { bringHaul, finishHunt, giveAll, newTown, readTown, setOut, walkOn } from "../src/sim/town";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

const rich = (n = 100_000): Goods => ({ timber: n, stone: n, bronze: n });
const all: Goods = { timber: 1e9, stone: 1e9, bronze: 1e9 };

test("one person alone gets from map to map", () => {
  let r = newRound();
  const t = rich();
  for (let map = 0; map < 3; map++) {
    expect(r.map).toBe(map);
    expect(stepThrough(r)).toBeNull();
    expect(give(r, t, all).error).toBe("The giant still stands");
    expect(giantFell(r, 1)).toBe("");
    expect(stepThrough(r)).toBeNull();
    expect(give(r, t, all)).toEqual({ given: goal(r), error: "" });
    expect(progress(r)).toBe(1);
    r = stepThrough(r)!;
  }
});

test("the goal grows with the people who fought, and is then fixed", () => {
  const [one, ten] = [newRound(), newRound()];
  giantFell(one, 1);
  giantFell(ten, 10);
  expect(goal(ten).bronze).toBe(goal(one).bronze * 10);
  expect(giantFell(ten, 500)).toBe("This giant has already fallen");
  expect(goal(ten).bronze).toBe(goal(one).bronze * 10);
});

test("no goods appear or vanish, and none are taken beyond the goal", () => {
  const r = newRound();
  giantFell(r, 2);
  const towns = [rich(300), rich(700), rich(5000)];
  const before = towns.reduce((sum, t) => sum + t.timber, 0);
  for (const t of towns) give(r, t, all);
  expect(r.given).toEqual(goal(r));
  expect(towns.reduce((sum, t) => sum + t.timber, 0) + r.given.timber).toBe(before);
  expect(give(r, towns[2], all).error).toBe("The portal is open");
});

test("a dishonest offer changes nothing", () => {
  const r = newRound();
  giantFell(r, 1);
  const t = rich(50);
  for (const n of [-500, Number.NaN, Number.POSITIVE_INFINITY])
    expect(give(r, t, { timber: n, stone: n, bronze: n }).error).not.toBe("");
  expect(t).toEqual({ timber: 50, stone: 50, bronze: 50 });
  expect(progress(r)).toBe(0);
});

test("a town goes from a fallen giant to the next map", () => {
  const t = newTown(0);
  finishHunt(t, 7, "lost", 0);
  expect(t.round.phase).toBe("hunt");
  expect(giveAll(t, 0).error).toBe("The giant still stands");
  finishHunt(t, 7, "spare", 0);
  expect(t.round.phase).toBe("gather");
  expect(walkOn(t, 0)).toBe("The portal is not open yet");
  for (let i = 0; i < 20 && t.round.phase === "gather"; i++) {
    bringHaul(t, { timber: 50, stone: 30, bronze: 90 }, 0);
    giveAll(t, 0);
  }
  expect(t.round.phase).toBe("portal");
  expect(walkOn(t, 0)).toBe("");
  // It was spared, so the town will meet it again.
  expect(t.round).toEqual({ ...newRound(1), friends: [0] });
});

test("a town saved before there were maps starts on the first one", () => {
  const { round, ...old } = newTown(0);
  expect(readTown(JSON.stringify(old))?.round).toEqual(round);
  expect(readTown(JSON.stringify({ ...old, round: { ...round, map: -1 } }))).toBeNull();
});

test("even the best hunt does not open a portal without a few runs through the body", () => {
  const runs = (map: number, ending: "take" | "spare", bronze: number) => {
    const t = newTown(0);
    t.round = newRound(map);
    finishHunt(t, 7, ending, 0);
    // Timber and stone also come in by themselves, so bronze decides.
    let n = 0;
    for (; n < 50; n++) {
      t.goods.timber = t.goods.stone = 1e6;
      giveAll(t, 0);
      if (t.round.phase === "portal") break;
      bringHaul(t, { timber: 49, stone: 30, bronze }, 0);
    }
    return n;
  };
  // One run as measured with the computer player: 91 bronze, or 68 when the giant was spared.
  expect([0, 1, 2].map((map) => runs(map, "take", 91))).toEqual([2, 3, 5]);
  expect([0, 1, 2].map((map) => runs(map, "spare", 68))).toEqual([5, 7, 9]);
});

for (const map of [0, 1, 2])
  for (const spared of [false, true])
    for (const seed of [1, 2])
      test(`the portal can be walked to, ${spared ? "spared" : "dead"} giant, side ${seed}, map ${map + 1}`, () => {
        const world = new World(seed, map);
        const me = world.join()!;
        world.rest(spared);
        const walk = () => {
          for (let i = 0; i < 40 / T.step; i++) {
            const input = idle();
            input.look.copy(world.portal(new Vector3())).sub(me.pos).setY(0).normalize();
            input.y = 1;
            world.send(me.id, input);
            world.step();
            if (world.events.some((e) => e.type === "onward" && e.who === me.id)) return true;
          }
          return false;
        };
        expect(walk()).toBe(false);
        world.portalOpen = true;
        expect(walk()).toBe(true);
      });

test("after the last land a town begins again with all that it built", () => {
  const t = newTown(0);
  t.levels.forge = 2;
  for (const map of LANDS.keys()) {
    expect(isDone(t.round)).toBe(false);
    expect(t.round.map).toBe(map);
    setOut(t, 0);
    expect(t.round.map).toBe(map);
    giantFell(t.round, 1, map === 1);
    t.round.phase = "portal";
    expect(walkOn(t, 0)).toBe("");
  }
  expect(isDone(t.round)).toBe(true);
  // It is saved like that, so a land added later is simply the next one.
  expect(readTown(JSON.stringify(t))?.round).toMatchObject({ map: LANDS.length, friends: [1] });
  setOut(t, 0);
  expect(t.round).toEqual(newRound());
  expect(t.levels.forge).toBe(2);
});

test("the farewell names every giant once, whatever you chose", () => {
  for (let choice = 0; choice < 2 ** LANDS.length; choice++) {
    const spared = [...LANDS.keys()].filter((map) => choice & (1 << map));
    const text = farewell(spared);
    for (const [map, name] of LANDS.entries()) {
      expect(text.split(name).length).toBe(2);
      const mine = text.split(". ").find((part) => part.includes(name))!;
      expect(mine.startsWith("You spared")).toBe(spared.includes(map));
    }
  }
  expect(farewell([0])).toBe(
    "You spared Breakpalm, and the land grows around it. You took the hearts of Keelpicker and Hushbill, and new land was born.",
  );
});
