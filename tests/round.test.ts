import { expect, test } from "bun:test";
import { giantFell, give, goal, newRound, progress, stepThrough } from "../src/sim/round";
import { type Goods, newTown } from "../src/sim/town";

const rich = (n = 100_000) => {
  const t = newTown(0);
  t.goods = { timber: n, stone: n, bronze: n };
  return t;
};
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
  const before = towns.reduce((sum, t) => sum + t.goods.timber, 0);
  for (const t of towns) give(r, t, all);
  expect(r.given).toEqual(goal(r));
  expect(towns.reduce((sum, t) => sum + t.goods.timber, 0) + r.given.timber).toBe(before);
  expect(give(r, towns[2], all).error).toBe("The portal is open");
});

test("a dishonest offer changes nothing", () => {
  const r = newRound();
  giantFell(r, 1);
  const t = rich(50);
  for (const n of [-500, Number.NaN, Number.POSITIVE_INFINITY])
    expect(give(r, t, { timber: n, stone: n, bronze: n }).error).not.toBe("");
  expect(t.goods).toEqual({ timber: 50, stone: 50, bronze: 50 });
  expect(progress(r)).toBe(0);
});
