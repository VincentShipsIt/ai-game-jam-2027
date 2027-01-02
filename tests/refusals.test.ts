import { afterEach, beforeEach, expect, test } from "bun:test";
import { countRefusals } from "../server/refusals";
import { serveTowns } from "../server/town";
import { MOST_PLATES } from "../src/sim/town";

let clock = 0;
let lines: string[] = [];
let server: ReturnType<typeof serveTowns>;
beforeEach(() => {
  clock = 1_000_000;
  lines = [];
  server = serveTowns({ data: ":memory:", now: () => clock, log: (line) => lines.push(line) });
});
afterEach(() => server.stop());
async function post(action: string, key = "", body: unknown = {}) {
  const r = await fetch(`${server.url}/api/${action}`, {
    method: "POST",
    headers: key ? { authorization: `Bearer ${key}` } : {},
    body: JSON.stringify(body),
  });
  return { status: r.status, ...(await r.json()) };
}
/** What the log has once the server has stopped. */
const logged = () => {
  server.stop();
  return lines;
};

test("a refused hunt is in the log, and the browser gets the same answer as ever", async () => {
  const { key } = await post("new");
  await post("hunter", key, { name: "Ren", dye: "moss" });
  await post("hunt", key);
  clock += 5000;
  expect(await post("finish", key, { plates: 5, ending: "take" })).toEqual({
    status: 409,
    error: "That hunt was too short",
  });
  expect(lines).toEqual([]);
  expect(logged()).toEqual(["finish refused: That hunt was too short, land 1, plates 5, 1 time"]);
});

test("the land is the one of the town's own round", async () => {
  const { key } = await post("new");
  await post("hunt", key);
  clock += 120_000;
  await post("finish", key, { plates: 7, ending: "take" });
  const goods = { timber: 9000, stone: 0, bronze: 0 };
  await post("haul", key, { goods });
  clock += 60_000;
  await post("haul", key, { goods: { timber: 1, stone: 0, bronze: 0 } });
  await post("onward", key);
  await post("finish", key, { plates: MOST_PLATES, ending: "take", map: 77 });
  expect(logged()).toEqual([
    "haul refused: That was too quick, land 1, 1 time; " +
      `finish refused: No hunt is under way, land 2, plates ${MOST_PLATES}, 1 time`,
  ]);
});

test("a thousand refusals are one line with their number", async () => {
  const { key } = await post("new");
  await post("hunt", key);
  // Each with another number of plates, which comes from outside and must not make the line grow.
  for (let i = 0; i < 1000; i += 50)
    await Promise.all(
      Array.from({ length: 50 }, (_, j) =>
        post("finish", key, { plates: MOST_PLATES + 1 + i + j, ending: "take" }),
      ),
    );
  expect(logged()).toEqual([
    `finish refused: Unknown plates, land 1, plates over ${MOST_PLATES}, 1000 times`,
  ]);
});

test("nothing a browser makes up gets into the log", async () => {
  const { key } = await post("new");
  await post("hunter", key, { name: "Ren", dye: "moss" });
  await post("hunt", key);
  const odd = "odd\nvalue";
  for (const plates of [odd, 2.5, null, [3], { odd }, "4", -3, -99, 1e300])
    await post("finish", key, { plates, ending: "take" });
  await post("finish", key, { ending: odd, plates: odd });
  await post("finish", key, { ending: "take", plates: 1, felled: { [odd]: 1 } });
  await post("haul", key, { goods: { timber: odd, [odd]: 1 } });
  const text = logged().join();
  expect(text.split("; ")).toEqual([
    "finish refused: Unknown plates, land 1, plates not a number, 6 times",
    "finish refused: Unknown plates, land 1, plates below 0, 2 times",
    `finish refused: Unknown plates, land 1, plates over ${MOST_PLATES}, 1 time`,
    "finish refused: Unknown ending, land 1, plates not a number, 1 time",
    "finish refused: Unknown monsters, land 1, plates 1, 1 time",
    "haul refused: Unknown goods, land 1, 1 time",
  ]);
  for (const secret of ["odd", "\n", key, "Ren", "127.0.0.1", "::1"])
    expect(text).not.toContain(secret);
});

test("what is accepted writes nothing, and neither do other refusals", async () => {
  const { key } = await post("new");
  await post("hunt", key);
  clock += 120_000;
  expect((await post("finish", key, { plates: 9, ending: "take" })).status).toBe(200);
  clock += 60_000;
  const goods = { timber: 1, stone: 2, bronze: 3, hide: 0, oil: 4 };
  expect((await post("haul", key, { goods })).status).toBe(200);
  expect((await post("build", key, { id: "castle" })).status).toBe(400);
  expect((await post("finish", "no-key")).status).toBe(401);
  expect(logged()).toEqual([]);
});

test("one line at the end of each while with refusals, and none in quiet ones", async () => {
  const log = countRefusals((line) => lines.push(line), 40);
  const short = { action: "haul", reason: "That was too quick", map: 1 } as const;
  for (let i = 0; i < 3; i++) log.note(short);
  expect(lines).toEqual([]);
  await Bun.sleep(120);
  expect(lines).toEqual(["haul refused: That was too quick, land 2, 3 times"]);
  log.note(short);
  log.stop();
  expect(lines[1]).toBe("haul refused: That was too quick, land 2, 1 time");
  await Bun.sleep(80);
  expect(lines).toHaveLength(2);
});
