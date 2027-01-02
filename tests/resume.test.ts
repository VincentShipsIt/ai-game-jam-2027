import { afterEach, beforeEach, expect, test } from "bun:test";
import { serveTowns } from "../server/town";
import { claim, goOn, keep, keptFor } from "../src/resume";
import { Inside } from "../src/sim/inside";
import { finishHunt, newTown, settle, type Town } from "../src/sim/town";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => kept.set(k, v),
    },
  });
});
afterEach(() => {
  if (before) Object.defineProperty(globalThis, "localStorage", before);
  else Reflect.deleteProperty(globalThis, "localStorage");
});

const DAY = 86_400_000;
const SEED = 7;
/** What a page holds once the giant is down. */
function page(town: Town) {
  const back = keptFor(town);
  const world = new World(back?.seed ?? SEED, 0, T.company.size, true);
  world.join();
  const country = new Inside(back?.seed ?? SEED, 1, 1);
  if (back) goOn(back, world, country);
  return { back, world, country };
}
/** A hunt that went in after 200 seconds with two plates off and 30 hunters. */
function first(town: Town) {
  const p = page(town);
  p.world.time = 200;
  for (const i of [0, 3]) p.world.giant.plates[i].broken = true;
  p.country.company = 30;
  return p;
}
const play = (country: Inside, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) country.step();
};
const guards = (country: Inside) =>
  country.spirits.map((s) => `${s.area} ${s.alive} ${s.pos.x.toFixed(2)} ${s.pos.z.toFixed(2)}`);

for (const area of [0, 1, 2])
  test(`a reload in part ${area + 1} goes on at the first part, with fewer hunters and the same clock`, () => {
    const town = newTown(0);
    const { world, country } = first(town);
    const fresh = guards(new Inside(SEED, 1, 1));
    play(country, 3);
    for (const s of country.spirits) if (s.area < area) s.health = 0;
    country.area = area;
    country.company = 21;
    keep(world, country, { seed: SEED, hunts: town.hunts, wood: 4, unheard: 0 });

    const then = page(town);
    expect(then.back).toMatchObject({ seed: SEED, company: 21, torn: [0, 3], wood: 4 });
    expect(then.country.area).toBe(0);
    expect(guards(then.country)).toEqual(fresh);
    expect(then.country.company).toBe(21);
    expect(then.world.time + then.country.time).toBeCloseTo(203, 1);
    expect(then.world.giant.plates.flatMap((p, i) => (p.broken ? [i] : []))).toEqual([0, 3]);
  });

test("twice in a row nothing comes back and the clock never stops", () => {
  const town = newTown(0);
  let { world, country } = first(town);
  let [company, time] = [country.company, 200];
  for (let again = 0; again < 2; again++) {
    play(country, 2);
    country.company -= 5;
    keep(world, country, { seed: SEED, hunts: town.hunts, wood: 0, unheard: 0 });
    ({ world, country } = page(town));
    expect(country.company).toBe(company - 5);
    expect(world.time).toBeCloseTo(time + 2, 1);
    [company, time] = [country.company, world.time];
  }
});

test("who lies on the ground when the page closes does not stand up again for it", () => {
  const town = newTown(0);
  const { world, country } = first(town);
  country.fighters[0].state = "down";
  keep(world, country, { seed: SEED, hunts: town.hunts, wood: 0, unheard: 0 });
  expect(page(town).country.company).toBe(29);
  // The last one: that hunt is lost.
  country.company = 1;
  keep(world, country, { seed: SEED, hunts: town.hunts, wood: 0, unheard: 0 });
  expect(keptFor(town)).toBeNull();
});

test("a reload while the giant still falls goes on too", () => {
  const town = newTown(0);
  const { world } = first(town);
  keep(world, null, { seed: SEED, hunts: town.hunts, wood: 0, unheard: 0 });
  const standing = world.fighters.filter((f) => f.alive).length;
  expect(page(town).country.company).toBe(standing + world.reserves);
});

test("a hunt is paid once, in one tab and in two, and then there is nothing to go on with", () => {
  const town = newTown(0);
  const { world, country } = first(town);
  keep(world, country, { seed: SEED, hunts: town.hunts, wood: 0, unheard: 0 });
  const { hunts } = town;
  // Both tabs hold the same hunt, and both get to the heart.
  expect(claim(SEED, hunts)).toBe(true);
  finishHunt(town, 2, "take", 400_000);
  expect(claim(SEED, hunts)).toBe(false);
  expect(keptFor(town)).toBeNull();
  // The slower tab still writes down where it is, and the next land has come.
  keep(world, country, { seed: SEED, hunts: hunts, wood: 0, unheard: 0 });
  Object.assign(town.round, { phase: "hunt", map: 1 });
  expect(keptFor(town)).toBeNull();
  // Before the town knows of the end, the mark alone is enough.
  expect(keptFor(newTown(0))).toBeNull();
  // Another hunt with the same seed is another hunt.
  expect(claim(SEED, town.hunts)).toBe(true);
});

test("broken or foreign records are no hunt", () => {
  const town = newTown(0);
  for (const text of ["", "{", "null", "3", "[]", "{}", '{"seed":7,"map":0,"hunts":0}']) {
    kept.set("hunt-inside", text);
    expect(keptFor(town)).toBeNull();
  }
  const { world, country } = first(town);
  keep(world, country, { seed: SEED, hunts: 3, wood: 0, unheard: 0 });
  expect(keptFor(town)).toBeNull();
});

test("after a day the village server still pays this hunt, and only once", async () => {
  let clock = 1_000_000;
  const server = serveTowns({ data: ":memory:", now: () => clock, log: () => {} });
  const post = async (action: string, key = "", body: unknown = {}) => {
    const r = await fetch(`${server.url}/api/${action}`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    return {
      status: r.status,
      ...((await r.json()) as { key: string; town: Town; won?: unknown }),
    };
  };
  try {
    const { key } = await post("new");
    const { town } = await post("hunt", key, { number: 5 });
    const { world, country } = first(town);
    keep(world, country, { seed: SEED, hunts: town.hunts, wood: 0, unheard: 0 });
    clock += DAY;
    const later = (await post("town", key)).town;
    expect(keptFor(later)?.company).toBe(30);
    // The same town in a browser without a server.
    expect(keptFor(settle(town, clock))?.company).toBe(30);
    const end = { plates: 2, ending: "take" };
    const paid = await post("finish", key, end);
    expect(paid.status).toBe(200);
    expect(paid.town.hunts).toBe(1);
    expect(keptFor(paid.town)).toBeNull();
    expect((await post("finish", key, end)).status).toBe(409);
  } finally {
    server.stop();
  }
});
