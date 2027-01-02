import { afterEach, beforeEach, expect, test } from "bun:test";
import { serveTowns } from "../server/town";
import { isGiantId, SOURCES, sourceOf } from "../src/sim/monsters";
import { GIANTS, newRound } from "../src/sim/round";
import {
  finishHunt,
  giantsFallen,
  newTown,
  readTown,
  type Town,
  villageStage,
} from "../src/sim/town";

const again = (t: unknown) => readTown(JSON.stringify(t))!;
/** The first source that gives this and little else. Names would tie these tests to today's monsters. */
const giving = (good: "timber" | "stone" | "bronze" | "hide" | "oil") =>
  SOURCES.find((s) => s.gives[good])!.id;
const withFallen = (fallen: Record<string, number>): Town => ({ ...newTown(0), fallen });

test("an id says by itself whether it is a giant's", () => {
  for (const s of SOURCES) expect(isGiantId(s.id)).toBe(s.isGiant);
});

test("the best that ever fell decides the stage", () => {
  expect(villageStage(newTown(0))).toBe(0);
  const [wood, stone, bronze] = [giving("timber"), giving("stone"), giving("bronze")];
  expect(villageStage(withFallen({ [wood]: 1 }))).toBe(1);
  expect(villageStage(withFallen({ [stone]: 1 }))).toBe(2);
  expect(villageStage(withFallen({ [bronze]: 1 }))).toBe(3);
  expect(villageStage(withFallen({ [bronze]: 1, [stone]: 9, [wood]: 400 }))).toBe(3);
  // Neither builds a village, and what never fell counts for nothing.
  expect(villageStage(withFallen({ [giving("hide")]: 40, [giving("oil")]: 2 }))).toBe(0);
  expect(villageStage(withFallen({ [bronze]: 0, [wood]: 1 }))).toBe(1);
});

test("amounts of goods never change the stage", () => {
  const t = newTown(0);
  finishHunt(t, 9, "lost", 0);
  expect(t.ever.bronze).toBeGreaterThan(0);
  t.ever = { timber: 1e6, stone: 1e6, bronze: 1e6, hide: 1e6, oil: 1e6 };
  expect(villageStage(t)).toBe(0);
});

test("the stage never goes down, whatever falls and however often the town is read", () => {
  let seed = 11;
  const pick = (n: number) => {
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  };
  const small = SOURCES.filter((s) => !s.isGiant);
  for (let n = 0; n < 200; n++) {
    let t = newTown(0);
    let stage = 0;
    let giants = 0;
    for (let i = 0; i < 12; i++) {
      t.round = newRound(pick(GIANTS.length));
      const ending = (["take", "spare", "lost"] as const)[pick(3)];
      finishHunt(t, pick(9), ending, 0, { [small[pick(small.length)].id]: pick(3) });
      t = again(t);
      expect(villageStage(t)).toBeGreaterThanOrEqual(stage);
      expect(giantsFallen(t)).toBeGreaterThanOrEqual(giants);
      stage = villageStage(t);
      giants = giantsFallen(t);
      const won = Object.keys(t.fallen).filter(isGiantId);
      expect(won.reduce((sum, id) => sum + t.fallen[id], 0)).toBe(t.taken + t.spared);
    }
  }
});

test("ids of a later version are kept: its giants count as giants, and no stage is guessed", () => {
  const later = { "giant-of-later": 2, "small-of-later": 30 };
  const t = again({ ...newTown(0), fallen: later, taken: 2 });
  expect(t.fallen).toEqual(later);
  expect(villageStage(t)).toBe(0);
  expect(giantsFallen(t)).toBe(1);
  const many = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`later-${i}`, 1]));
  expect(giantsFallen(withFallen({ ...many, [GIANTS[0]]: 3, [giving("timber")]: 5 }))).toBe(8);
});

test("a lost hunt counts its small monsters, and no giant", () => {
  const wood = giving("timber");
  const t = newTown(0);
  finishHunt(t, 0, "lost", 0, { [wood]: 7, [giving("hide")]: 0 });
  finishHunt(t, 0, "lost", 0, { [wood]: 2 });
  expect(t.fallen).toEqual({ [wood]: 9 });
  expect([villageStage(t), giantsFallen(t)]).toEqual([1, 0]);
  expect(again(t)).toEqual(t);
});

test("small monsters do not hide a giant that fell on an older version", () => {
  const t = newTown(0);
  finishHunt(t, 0, "lost", 0, { [giving("timber")]: 40 });
  // The older version wins on the first land and writes down only its own fields.
  const older = JSON.parse(JSON.stringify(t)) as Town;
  older.taken++;
  older.hunts++;
  older.round.phase = "gather";
  const back = again(older);
  expect(back.fallen).toEqual({ [giving("timber")]: 40, [GIANTS[0]]: 1 });
  expect(giantsFallen(back)).toBe(1);
});

test("a town from before the list gets the stage its won hunts prove", () => {
  const { fallen: _, ever: __, ...bare } = newTown(0);
  for (let won = 0; won <= GIANTS.length + 1; won++)
    for (let map = 0; map <= GIANTS.length; map++) {
      const t = again({ ...bare, hunts: won, taken: won, round: newRound(map) });
      const proved = Object.keys(t.fallen).map((id) => sourceOf(id)!.gives);
      const best = proved.some((g) => g.bronze) ? 3 : proved.some((g) => g.stone) ? 2 : 0;
      expect(villageStage(t)).toBe(best);
      // Every land behind a town fell, and a hunt won at all fells at least the first.
      expect(giantsFallen(t)).toBeGreaterThanOrEqual(Math.max(map, won ? 1 : 0));
    }
});

let clock = 1_000_000;
let server: ReturnType<typeof serveTowns>;
beforeEach(() => {
  clock = 1_000_000;
  server = serveTowns({ data: ":memory:", now: () => clock });
});
afterEach(() => server.stop());

test("server and browser agree on what fell", async () => {
  const post = async (action: string, key = "", body: unknown = {}) => {
    const r = await fetch(`${server.url}/api/${action}`, {
      method: "POST",
      headers: key ? { authorization: `Bearer ${key}` } : {},
      body: JSON.stringify(body),
    });
    return r.json();
  };
  const { key } = await post("new");
  const here = newTown(clock);
  for (const [ending, felled, stage] of [
    ["lost", { [giving("timber")]: 6 }, 1],
    ["take", { [giving("timber")]: 3, [giving("hide")]: 2 }, 2],
  ] as const) {
    await post("hunt", key);
    clock += 120_000;
    const { town } = await post("finish", key, { plates: 1, ending, felled });
    finishHunt(here, 1, ending, clock, felled);
    expect(town.fallen).toEqual(here.fallen);
    expect([villageStage(town), villageStage(here)]).toEqual([stage, stage]);
    expect(giantsFallen(town)).toBe(giantsFallen(here));
  }
});
