import { afterEach, beforeEach, expect, test } from "bun:test";
import { serveTowns } from "../server/town";
import type { Town } from "../src/sim/town";

let clock = 0;
let server: ReturnType<typeof serveTowns>;
beforeEach(() => {
  clock = 1_000_000;
  server = serveTowns({ data: ":memory:", dist: "src", now: () => clock });
});
afterEach(() => server.stop());

interface Answer {
  key: string;
  town: Town;
  error?: string;
  won?: Town["goods"];
}
async function post(action: string, key = "", body: unknown = {}) {
  const r = await fetch(`${server.url}/api/${action}`, {
    method: "POST",
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: r.status, ...((await r.json()) as Answer) };
}

test("a town is kept, grows while nobody looks and answers only to its key", async () => {
  const { key } = await post("new");
  expect((await post("hunter", key, { name: "Ren", dye: "moss" })).town.hunter?.name).toBe("Ren");
  expect((await post("build", key, { id: "sawmill" })).status).toBe(200);
  clock += 20_000;
  const later = await post("town", key);
  expect(later.town.levels.sawmill).toBe(1);
  expect((await post("town", "wrong")).status).toBe(401);
  expect((await post("town")).status).toBe(401);
});

test("the server decides what a hunt brings home", async () => {
  const { key } = await post("new");
  const won = { plates: 5, ending: "take" };
  expect((await post("finish", key, won)).error).toBe("No hunt is under way");
  await post("hunt", key);
  clock += 5_000;
  expect((await post("finish", key, won)).error).toBe("That hunt was too short");
  clock += 120_000;
  expect((await post("finish", key, { ...won, plates: 700 })).status).toBe(400);
  expect((await post("finish", key, won)).won?.bronze).toBe(300);
  // The same hunt does not pay twice.
  const again = await post("finish", key, won);
  expect(again.status).toBe(409);
  expect((await post("town", key)).town.goods.bronze).toBe(300);
});

test("goods come out of a fallen giant only, and not faster than people can carry", async () => {
  const { key } = await post("new");
  const goods = { timber: 60, stone: 50, bronze: 40 };
  expect((await post("haul", key, { goods })).error).toBe("No giant lies on your shore");
  await post("hunt", key);
  clock += 120_000;
  expect((await post("haul", key, { goods })).status).toBe(409);
  await post("finish", key, { plates: 2, ending: "take" });
  expect((await post("haul", key, { goods })).error).toBe("That was too quick");
  clock += 110_000;
  for (const bad of [{ ...goods, bronze: -5 }, { ...goods, bronze: 0.5 }, { timber: 5 }, null])
    expect((await post("haul", key, { goods: bad })).status).toBe(400);
  expect((await post("haul", key, { goods })).won).toEqual(goods);
  // The same goods cannot be sent twice.
  expect((await post("haul", key, { goods })).status).toBe(409);
  expect((await post("town", key)).town.goods.bronze).toBe(60 + 150 + 40);
  await post("hunt", key);
  clock += 110_000;
  expect((await post("haul", key, { goods })).error).toBe("No giant lies on your shore");
});

test("orders sent at the same moment are paid for one by one", async () => {
  const { key } = await post("new");
  const all = await Promise.all(
    Array.from({ length: 8 }, () => post("build", key, { id: "sawmill" })),
  );
  expect(all.filter((r) => r.status === 200)).toHaveLength(2);
  const { town } = await post("town", key);
  // The stock pays for two levels: 40 and then 70 timber out of 120.
  expect(town.goods.timber).toBe(10);
  expect(town.queue).toHaveLength(2);
});

test("bad requests are refused without harm", async () => {
  const { key } = await post("new");
  expect((await post("build", key, { id: "constructor" })).status).toBe(400);
  expect((await post("build", key, "{")).status).toBe(400);
  expect((await post("build", key, "null")).status).toBe(400);
  expect((await post("build", key, { id: "x".repeat(5000) })).status).toBe(413);
  expect((await post("nothing", key)).status).toBe(404);
  for (const path of ["/..%2fpackage.json", "/%2e%2e/package.json", "/%", "/town.sqlite"])
    expect((await fetch(server.url + path)).status).toBe(404);
});

test("the shore shows other towns without their keys", async () => {
  const { key } = await post("new");
  await post("hunter", key, { name: "Ren", dye: "ash" });
  await post("build", key, { id: "sawmill" });
  clock += 20_000;
  await post("town", key);
  const text = await (await fetch(`${server.url}/api/shore`)).text();
  expect(JSON.parse(text).towns).toMatchObject([{ name: "Ren", levels: { sawmill: 1 } }]);
  expect(text).not.toContain(key);
});

test("the portal opens with real goods only, and leads on once", async () => {
  const { key } = await post("new");
  expect((await post("give", key)).error).toBe("The giant still stands");
  expect((await post("onward", key)).status).toBe(409);
  await post("hunt", key);
  clock += 120_000;
  await post("finish", key, { plates: 7, ending: "take" });
  expect((await post("onward", key)).error).toBe("The portal is not open yet");
  for (let i = 0; i < 4; i++) {
    clock += 600_000;
    await post("haul", key, { goods: { timber: 49, stone: 30, bronze: 91 } });
    await post("give", key);
  }
  const { town } = await post("town", key);
  expect(town.round.phase).toBe("portal");
  expect((await post("onward", key)).town.round).toMatchObject({ map: 1, phase: "hunt" });
  expect((await post("onward", key)).status).toBe(409);
});
