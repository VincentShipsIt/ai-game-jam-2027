import { afterAll, beforeAll, expect, test } from "bun:test";
import { serveTowns } from "../server/town";
import { GOODS } from "../src/sim/goods";
import { Hollow } from "../src/sim/hollow";
import { createHollowBot } from "../src/sim/hollow-bot";
import { bodyGood, bulkOf, LANDS } from "../src/sim/round";
import { HAUL_SPEED, MOST_HAUL, MOST_PLATES } from "../src/sim/town";
import { World } from "../src/sim/world";

/** The server believes no number a browser sends. It must still believe everything the game can do. */
let clock = 1_000_000;
let server: ReturnType<typeof serveTowns>;
beforeAll(() => {
  server = serveTowns({ data: ":memory:", now: () => clock });
});
afterAll(() => server.stop());
async function post(action: string, key = "", body: unknown = {}) {
  const r = await fetch(`${server.url}/api/${action}`, {
    method: "POST",
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: JSON.stringify(body),
  });
  return { status: r.status, ...(await r.json()) };
}

for (const [map, name] of LANDS.entries())
  test(`the server pays for every plate of ${name}`, async () => {
    const plates = new World(1, map).giant.plates.length;
    expect(plates).toBeLessThanOrEqual(MOST_PLATES);
    const { key } = await post("new");
    await post("hunt", key);
    clock += 120_000;
    const { status, won, town } = await post("finish", key, { plates, ending: "take" });
    expect(status).toBe(200);
    expect(won.bronze).toBe(plates * 30 + 150 + (bulkOf(0).bronze ?? 0));
    expect(town.round.phase).toBe("gather");
  });

test("no trip into the body holds more than the server lets through", () => {
  for (const map of LANDS.keys())
    for (let seed = 1; seed <= 200; seed++) {
      const { deposits } = new Hollow(seed, 1, 1, false, bodyGood(map));
      for (const good of GOODS) {
        const all = deposits.filter((d) => d.good === good).reduce((sum, d) => sum + d.amount, 0);
        expect(all).toBeLessThanOrEqual(MOST_HAUL);
      }
    }
});

test("nobody comes out of the body sooner than the server believes", () => {
  for (const levels of [1, 2, 3, 4])
    for (let seed = 1; seed <= 4; seed++) {
      const hall = new Hollow(seed, 1, 1);
      const me = hall.fighters[0];
      const bot = createHollowBot(levels);
      while (hall.outcome === "fighting" && hall.time < 600) {
        hall.send(me.id, bot(hall, me));
        hall.step();
      }
      expect(hall.outcome).not.toBe("fighting");
      const carried = GOODS.reduce((sum, g) => sum + hall.carried[g], 0);
      expect(carried).toBeGreaterThan(0);
      // With room to spare: a person may be half as quick again as the computer.
      expect(carried * 1.5).toBeLessThan(hall.time * HAUL_SPEED);
      if (process.env.LOG) console.log(levels, seed, carried, hall.time.toFixed(0));
    }
});
