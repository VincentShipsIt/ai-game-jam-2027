import { expect, test } from "bun:test";
import type { Goods } from "../src/sim/goods";
import { giantFell, give, goal, newRound, progress, stepThrough } from "../src/sim/round";
import { bringHaul, finishHunt, giveAll, newTown, readTown, walkOn } from "../src/sim/town";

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
  expect(t.round).toEqual(newRound(1));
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
  // One run as measured with the computer player: 91 bronze, or 46 when the giant was spared.
  expect([0, 1, 2].map((map) => runs(map, "take", 91))).toEqual([2, 3, 5]);
  expect([0, 1, 2].map((map) => runs(map, "spare", 46))).toEqual([7, 10, 13]);
});
