import { Database } from "bun:sqlite";
import { afterEach, expect, spyOn, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { copyTowns, serveTowns } from "../server/town";
import { openVotes, type Totals } from "../server/votes";
import { newTown } from "../src/sim/town";

const GIANTS = ["one", "two", "three"];
const on = { open: true, giants: GIANTS };
const folders: string[] = [];
const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
});
function folder() {
  const path = mkdtempSync(join(tmpdir(), "votes-"));
  folders.push(path);
  return path;
}

type Options = Parameters<typeof openVotes>[0];
type Answer = Totals & { error?: string; mine?: string | null; may?: boolean; needsWin?: boolean };
/** Key "5" opens village 5, which beat Breakpalm. Key "-5" opens village 5 before that. */
function hall(options: Partial<Options> = {}) {
  const votes = openVotes({
    data: ":memory:",
    ...on,
    villageOf: (key) => {
      const id = Number(key);
      if (!id) return undefined;
      const town = newTown(0);
      if (id > 0) town.fallen = { breakpalm: 1 };
      town.hunts = id > 0 || id < -100 ? 1 : 0;
      return { id: Math.abs(id), town };
    },
    ...options,
  });
  stops.push(votes.stop);
  async function ask(method: string, key = "", body?: unknown, from = "here", agent = "Mozilla") {
    const r = await votes.take(
      new Request("http://localhost/api/votes", {
        method,
        headers: { "user-agent": agent, ...(key && { authorization: `Bearer ${key}` }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      from,
    );
    return { status: r.status, ...((await r.json()) as Answer) };
  }
  return {
    ...votes,
    read: (key?: string) => ask("GET", key),
    vote: (key: string, giant: unknown, player = "person", from?: string, agent?: string) =>
      ask("POST", key, { giant, player }, from, agent),
  };
}

test("a village votes once in a round", async () => {
  const h = hall();
  expect((await h.read("1")).may).toBe(true);
  expect(await h.vote("1", "two")).toMatchObject({ status: 200, mine: "two", may: false });
  // The same vote again is a lost answer, another one is a second vote.
  expect((await h.vote("1", "two")).status).toBe(200);
  expect(await h.vote("1", "one")).toMatchObject({ status: 409, mine: "two" });
  expect((await h.read()).votes).toEqual({ one: 0, two: 1, three: 0 });
});

test("only whoever beat Breakpalm may vote, and one setting changes that", async () => {
  const h = hall();
  expect((await h.read("-101")).may).toBe(false);
  expect(await h.vote("-101", "one")).toMatchObject({
    status: 403,
    error: "Bring down Breakpalm first",
  });
  expect((await h.vote("nobody", "one")).status).toBe(401);
  const wide = hall({ who: "hunt" });
  expect((await wide.vote("-101", "one")).status).toBe(200);
  expect((await wide.vote("-5", "one")).status).toBe(403);
});

test("totals are public and single votes are not", async () => {
  const h = hall();
  await h.vote("1", "one");
  const { status, ...all } = await h.read();
  expect(status).toBe(200);
  expect(all).toEqual({
    round: 1,
    ends: null,
    closed: false,
    provisional: true,
    votes: { one: 1, two: 0, three: 0 },
  });
  expect((await h.read("2")).mine).toBeNull();
});

test("votes of computer players and of our own villages are not counted", async () => {
  const h = hall({ ours: [7] });
  await h.vote("1", "one", "computer");
  await h.vote("2", "one", "person", "here", "HeadlessChrome/140");
  expect((await h.vote("7", "one")).mine).toBe("one");
  await h.vote("3", "one");
  expect((await h.read()).votes.one).toBe(1);
});

test("what is no vote is refused", async () => {
  const h = hall();
  for (const giant of ["four", "", 1, null, "__proto__", ["one"]])
    expect((await h.vote("1", giant)).status).toBe(400);
  expect((await h.vote("1", "one", "ghost")).status).toBe(400);
  expect((await h.vote("1", "x".repeat(300))).status).toBe(413);
  expect((await h.read()).votes).toEqual({ one: 0, two: 0, three: 0 });
});

test("one address cannot send votes without end", async () => {
  let clock = 1_000_000;
  const h = hall({ most: 2, now: () => clock });
  await h.vote("1", "one");
  await h.vote("1", "one");
  await h.vote("2", "one");
  expect((await h.vote("3", "one")).status).toBe(429);
  expect((await h.vote("3", "one", "person", "elsewhere")).status).toBe(200);
  clock += 3_600_000;
  expect((await h.vote("4", "one")).status).toBe(200);
});

test("one address cannot ask without end", async () => {
  let clock = 1_000_000;
  const h = hall({ now: () => clock });
  for (let i = 0; i < 30; i++) expect((await h.vote("1", "four")).status).toBe(400);
  expect((await h.vote("1", "one")).status).toBe(429);
  expect((await h.vote("2", "one", "person", "elsewhere")).status).toBe(200);
  clock += 60_000;
  expect((await h.vote("1", "one")).status).toBe(200);
});

test("no round closes before counting starts", async () => {
  const h = hall();
  await h.vote("1", "one");
  expect(h.close).toThrow("Counting starts later");
  expect(await h.read()).toMatchObject({ closed: false, provisional: true });
});

test("closing drops votes without a proven win and freezes the round", async () => {
  const data = join(folder(), "votes.sqlite");
  const wins = new Set([1]);
  let clock = 1_000;
  const time = { ends: 2_000, now: () => clock };
  const before = hall({ data, ...time });
  for (const key of ["1", "2", "3"]) await before.vote(key, "one");
  before.stop();
  const h = hall({ data, ...time, proof: (village) => wins.has(village) });
  expect(await h.read("2")).toMatchObject({ needsWin: true, provisional: true });
  wins.add(2);
  expect(await h.read("2")).toMatchObject({ needsWin: false, mine: "one" });
  expect(h.close).toThrow("Voting has not ended");
  clock = 2_000;
  expect(h.close()).toEqual({
    round: 1,
    ends: 2_000,
    closed: true,
    provisional: false,
    votes: { one: 2, two: 0, three: 0 },
  });
  // Nothing changes it any more: no vote, no late proof, no setting, and not even the file.
  wins.add(3);
  expect(await h.vote("4", "two")).toMatchObject({ status: 409, error: "This round is closed" });
  expect((await h.read("3")).votes.one).toBe(2);
  expect(h.close).toThrow("closed");
  h.stop();
  expect((await hall({ data, ours: [1] }).read()).votes.one).toBe(2);
  const db = new Database(data);
  for (const change of [
    "UPDATE votes SET giant = 'two'",
    "DELETE FROM votes",
    "INSERT INTO votes VALUES (1, 9, 'two', 0, 'proven', 0)",
    "UPDATE rounds SET votes = '{}'",
    "DELETE FROM rounds",
    "INSERT OR REPLACE INTO rounds VALUES (1, 0, '{}')",
  ])
    expect(() => db.run(change)).toThrow("This round is closed");
  db.close();
  expect((await hall({ data, round: 2 }).vote("1", "two")).votes.two).toBe(1);
});

test("a win just before the end still counts when its answer comes later", async () => {
  let clock = 1_999;
  let waiting = true;
  let asked = 0;
  const h = hall({
    ends: 2_000,
    now: () => clock,
    proof: () => !waiting,
    settled: (before) => {
      asked = before;
      return !waiting;
    },
  });
  expect((await h.vote("1", "one")).status).toBe(200);
  clock = 2_000;
  // Voting is over, but nothing is counted or dropped yet.
  expect((await h.read("2")).may).toBe(false);
  expect(await h.vote("2", "two")).toMatchObject({ status: 409, error: "This round is closed" });
  clock = 9_000;
  expect(h.close).toThrow("Some hunts are still waiting");
  expect(asked).toBe(2_000);
  expect(await h.read()).toMatchObject({ closed: false, votes: { one: 1 } });
  waiting = false;
  expect(h.close()).toMatchObject({ closed: true, votes: { one: 1, two: 0 } });
});

test("the totals stop being provisional when every counted vote is proven", async () => {
  const h = hall({ proof: (village) => village === 1 });
  await h.vote("1", "one");
  expect((await h.read("1")).provisional).toBe(false);
  await h.vote("2", "one");
  expect((await h.read()).provisional).toBe(true);
});

test("the server hands votes over, and a broken file does not stop the towns", async () => {
  const data = join(folder(), "towns.sqlite");
  const beside = join(data, "../votes.sqlite");
  const start = (votes?: Partial<Options>) => {
    const server = serveTowns({ data, votes, numbers: { data: ":memory:" } });
    stops.push(server.stop);
    return server;
  };
  // Without the hall the address is as unknown as any other, and there is no file.
  const off = start();
  const answers = await Promise.all(
    ["votes", "nothing"].map(async (path) => {
      const r = await fetch(`${off.url}/api/${path}`);
      return [r.status, await r.text()];
    }),
  );
  expect(answers[0]).toEqual(answers[1]);
  const { key } = (await (await fetch(`${off.url}/api/new`, { method: "POST" })).json()) as {
    key: string;
  };
  stops.pop()!();
  expect(existsSync(beside)).toBe(false);

  const db = new Database(data);
  db.run("UPDATE towns SET state = json_set(state, '$.fallen.breakpalm', 1, '$.hunts', 1)");
  db.close();
  const init = {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "user-agent": "Mozilla" },
    body: JSON.stringify({ giant: "two", player: "person" }),
  };
  const server = start(on);
  expect((await fetch(`${server.url}/api/votes`, init)).status).toBe(200);
  const totals = (await (await fetch(`${server.url}/api/votes`)).json()) as Totals;
  expect(totals.votes.two).toBe(1);
  // The command that copies the towns copies this file too, while the server runs.
  const copy = Database.deserialize(Bun.gunzipSync(await copyTowns(beside)));
  expect(copy.query("SELECT giant FROM votes").all()).toEqual([{ giant: "two" }]);
  copy.close();
  stops.pop()!();

  for (const end of ["", "-wal", "-shm"]) rmSync(beside + end, { force: true });
  await Bun.write(beside, "damaged ".repeat(200));
  const told = spyOn(console, "error").mockImplementation(() => {});
  const hurt = start(on);
  for (let i = 0; i < 2; i++) expect((await fetch(`${hurt.url}/api/votes`)).status).toBe(503);
  expect(told).toHaveBeenCalledTimes(1);
  told.mockRestore();
  expect((await fetch(`${hurt.url}/api/town`, init)).status).toBe(200);
  expect(await Bun.file(beside).text()).toStartWith("damaged");
  stops.pop()!();

  // A fault after the file was opened stays with the votes too.
  for (const end of ["", "-wal", "-shm"]) rmSync(beside + end, { force: true });
  const later = start({
    ...on,
    proof: () => {
      throw new Error("broken");
    },
  });
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  expect((await fetch(`${later.url}/api/votes`, init)).status).toBe(503);
  quiet.mockRestore();
  expect((await fetch(`${later.url}/api/town`, init)).status).toBe(200);
  expect((await fetch(`${later.url}/api/votes`)).status).toBe(200);
});
