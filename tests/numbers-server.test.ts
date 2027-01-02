import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type NumbersOptions, numbersBeside, openNumbers } from "../server/numbers";
import { type Browser, browserOf, isMachine } from "../server/numbers-check";
import { atOnce, totalsOf } from "../server/numbers-count";
import { DAY, dateOf, dayOf, HOUR, MINUTE, startOf } from "../server/numbers-days";
import { isOver, tidy } from "../server/numbers-keep";
import { LIMITS } from "../server/numbers-limits";
import { pack, Store, unpack } from "../server/numbers-store";
import { grow, merge, noTotals, spanOf, sum, type Totals } from "../server/numbers-totals";
import { serveTowns } from "../server/town";
import {
  EDGES,
  type HuntReport,
  KILLERS,
  LONGEST_START,
  MOVES,
  type PlaceReport,
  REPORT_LIMIT,
  type Report,
  STEPS,
  type StepName,
} from "../src/numbers/format";
import { newTown } from "../src/sim/town";
import { dice, madeUp } from "./numbers-load";

const KEY = "a-long-random-key-for-the-page";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const CHROME =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const V1 = "2027-01-02 a42c944";
const V2 = "2027-01-05 b98de45";
const NOON = Date.UTC(2027, 0, 10, 11);
const WIDE = { minute: 1e9, hour: 1e9, day: 1e9, versions: 1e9 };

let clock = NOON;
let folder = "";
let file = "";
const stops: (() => void)[] = [];
let quiet: ReturnType<typeof spyOn>;

beforeEach(() => {
  clock = NOON;
  folder = mkdtempSync(join(tmpdir(), "numbers-"));
  file = join(folder, "numbers.sqlite");
  quiet = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  quiet.mockRestore();
  rmSync(folder, { recursive: true, force: true });
});

const options = (more: Partial<NumbersOptions> = {}): NumbersOptions => ({
  data: file,
  townsBefore: 0,
  townOf: (key) => (/^t\d+$/.test(key) ? Number(key.slice(1)) : undefined),
  keyHash: sha(KEY),
  now: () => clock,
  freeDisk: () => 50e9,
  limits: WIDE,
  ...more,
});
function open(more: Partial<NumbersOptions> = {}) {
  const numbers = openNumbers(options(more));
  let on = true;
  const stop = () => {
    if (on) numbers.stop();
    on = false;
  };
  stops.push(stop);
  return { ...numbers, stop };
}
type Numbers = ReturnType<typeof open>;

function serve(more: Partial<NumbersOptions> = {}) {
  const server = serveTowns({
    data: join(folder, "towns.sqlite"),
    now: () => clock,
    numbers: { freeDisk: () => 50e9, keyHash: sha(KEY), limits: WIDE, ...more },
  });
  let on = true;
  const stop = () => {
    if (on) server.stop();
    on = false;
  };
  stops.push(stop);
  return { url: server.url, stop };
}

const zeros = (n: number) => new Array<number>(n).fill(0);
const bits = (...steps: StepName[]) => steps.reduce((b, s) => b | (1 << STEPS.indexOf(s)), 0);
const at = (length: number, values: Record<number, number>) =>
  zeros(length).map((_, i) => values[i] ?? 0);

const hunt = (more: Partial<HuntReport> = {}): HuntReport => ({
  n: 0,
  map: 0,
  ending: "going",
  weapon: "hook",
  outside: 20,
  within: 0,
  idle: 5,
  plates: 1,
  moves: at(MOVES.length, { 2: 10 }),
  deaths: zeros(KILLERS.length),
  lowered: 0,
  firstDrop: 0,
  ...more,
});
const place = (more: Partial<PlaceReport> = {}): PlaceReport => ({
  place: "shore",
  map: 0,
  pictures: 600,
  gaps: at(EDGES.length + 1, { 8: 600 }),
  works: at(EDGES.length + 1, { 1: 600 }),
  work: 900,
  longestGap: 40,
  longestWork: 12,
  ...more,
});
const report = (more: Partial<Report> = {}): Report => ({
  format: 1,
  visit: 1,
  version: V1,
  player: "person",
  device: "desktop",
  card: "nvidia",
  screen: 60,
  pixels: 4,
  site: "x.com",
  tag: "",
  steps: 1,
  times: [],
  seconds: 30,
  ready: 0,
  entering: 0,
  hunts: [],
  places: [],
  errors: [],
  ...more,
});

const headersFor = (key?: string, more: Record<string, string> = {}) => ({
  "user-agent": CHROME,
  ...(key ? { authorization: `Bearer ${key}` } : {}),
  ...more,
});
async function send(
  n: Numbers,
  body: unknown,
  key?: string,
  more: Record<string, string> = {},
  who = "1.2.3.4",
) {
  const r = await n.take(
    new Request("http://localhost/api/numbers", {
      method: "POST",
      headers: headersFor(key, more),
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    who,
  );
  return r.status;
}

function rows<T = Record<string, unknown>>(sql: string, data = file): T[] {
  const db = new Database(data);
  try {
    return db.query<T, []>(sql).all();
  } finally {
    db.close();
  }
}
function change(sql: string, data = file) {
  const db = new Database(data);
  db.run(sql);
  db.close();
}
const everything = (data = file) =>
  ["visits", "hunts", "places", "errors", "players"].map((t) =>
    rows(`SELECT * FROM ${t} ORDER BY 1, 2`, data),
  );
const count = (table: string) => rows<{ n: number }>(`SELECT COUNT(*) n FROM ${table}`)[0].n;
const today = () => dayOf(clock);
const totals = async (n: Numbers, day = today(), version = "") =>
  (await n.totalsOf(day, "person", version))!;

async function get(n: Numbers, path = "/numbers", cookie = "", init: RequestInit = {}) {
  return n.page(
    new Request(`http://localhost${path}`, { ...init, headers: { cookie } }),
    "1.2.3.4",
  );
}
const login = (n: Numbers, key = KEY, who = "1.2.3.4", host = "http://localhost") =>
  n.page(
    new Request(`${host}/numbers`, {
      method: "POST",
      body: new URLSearchParams({ username: "owner", key }).toString(),
    }),
    who,
  );
async function enter(n: Numbers) {
  return (await login(n)).headers.get("set-cookie")!.split(";")[0];
}
const read = async (n: Numbers, query = "") =>
  (await get(n, `/numbers${query}`, await enter(n))).text();

/** Many made-up visits on the current day. */
function crowd(
  n: Numbers,
  size: number,
  seed = 1,
  version = V1,
  kind: Report["player"] = "person",
) {
  const d = dice(seed);
  for (let i = 0; i < size; i++) {
    const outcome = n.keep(
      {
        report: madeUp(d, 1 + (i % 3), version, kind),
        town: seed * 1000 + i,
        browser: i % 2 ? "chrome" : "firefox",
        machine: false,
        t: clock,
      },
      "crowd",
    );
    expect(outcome).toBe("began");
  }
}

// ---------------------------------------------------------------- keeping

test("a report is kept and answered without a body, with the headers of the other routes", async () => {
  const { url } = serve();
  const r = await fetch(`${url}/api/numbers`, {
    method: "POST",
    headers: headersFor(),
    body: JSON.stringify(report()),
  });
  expect(r.status).toBe(204);
  expect(await r.text()).toBe("");
  const health = await fetch(`${url}/api/health`);
  expect(await health.json()).toMatchObject({ ok: true });
  for (const h of ["access-control-allow-origin", "access-control-allow-headers", "cache-control"])
    expect(r.headers.get(h)).toBe(health.headers.get(h));
  const bad = await fetch(`${url}/api/numbers`, { method: "POST", body: "{}" });
  expect(bad.status).toBe(400);
  expect(bad.headers.get("access-control-allow-origin")).toBe("*");
  expect((await fetch(`${url}/api/numbers`, { method: "OPTIONS" })).status).toBe(204);
  expect(count("visits")).toBe(1);
  expect(rows("PRAGMA journal_mode")).toEqual([{ journal_mode: "wal" }]);
});

test("reports give the same rows in any order, twice, or late", async () => {
  const a = report({
    card: "unknown",
    screen: 0,
    steps: bits("opened", "hunt"),
    seconds: 300,
    hunts: [hunt({ outside: 240 })],
    places: [place()],
  });
  const b = report({
    steps: bits("opened", "hunt", "hook"),
    seconds: 330,
    hunts: [hunt({ outside: 250, moves: at(MOVES.length, { 2: 30, 3: 4 }) }), hunt({ n: 1 })],
    places: [place({ pictures: 900, gaps: at(14, { 8: 880, 12: 20 }), work: 1500 })],
    errors: ["TypeError index-Bx1.js:12:80"],
  });
  const c = report({
    ...b,
    steps: b.steps | bits("cut"),
    seconds: 350,
    hunts: [hunt({ outside: 260, ending: "company", deaths: at(KILLERS.length, { 8: 2 }) })],
    places: [place({ place: "fall" })],
  });
  const orders = [
    [a, b, c],
    [c, b, a],
    [b, a, c, c, a],
    [a, c, b, b],
  ];
  const results = [];
  for (const [i, order] of orders.entries()) {
    const data = join(folder, `${i}.sqlite`);
    const n = open({ data });
    for (const r of order) expect(await send(n, r)).toBe(204);
    n.stop();
    const all = everything(data);
    // Only the moment the visit is thought to have begun depends on which report came first.
    for (const v of all[0]) delete v.started;
    results.push(all);
  }
  for (const r of results) expect(r).toEqual(results[0]);
  const [visits, hunts] = results[0];
  expect(visits[0]).toMatchObject({ seconds: 350, steps: c.steps, screen: 60 });
  expect(hunts[0]).toMatchObject({ outside: 260, ending: 4 });
  expect(unpack(hunts[0].moves as Uint8Array, MOVES.length).slice(2, 4)).toEqual([30, 4]);
  expect(unpack(hunts[0].deaths as Uint8Array, KILLERS.length)[8]).toBe(2);
});

test("counts of any size come back from the file as they went in", () => {
  const counts = [0, 1, 127, 128, 16_383, 16_384, 86_460_000, 0];
  expect(unpack(pack(counts), counts.length)).toEqual(counts);
  expect(unpack(pack([5]), 3)).toEqual([5, 0, 0]);
});

test("wrong data in any shape is refused and nothing of it is kept", async () => {
  const n = open();
  const good = report({ hunts: [hunt()], places: [place()] });
  const { tag: _, ...missing } = good;
  const h = (more: object) => ({ ...good, hunts: [{ ...hunt(), ...more }] });
  const p = (more: object) => ({ ...good, places: [{ ...place(), ...more }] });
  const r = (more: object) => ({ ...good, ...more });
  const wrong: unknown[] = [
    "",
    "{",
    "null",
    "[]",
    "7",
    '"text"',
    missing,
    r({ extra: 1 }),
    JSON.stringify(good).replace("{", '{"__proto__":{"x":1},'),
    r({ format: 2 }),
    r({ format: "1" }),
    r({ visit: -1 }),
    r({ visit: 1.5 }),
    r({ visit: 2 ** 48 }),
    r({ visit: "12" }),
    r({ version: "latest" }),
    r({ version: `${V1}\n` }),
    r({ player: "robot" }),
    r({ device: "tv" }),
    r({ card: "NVIDIA GeForce RTX 4090" }),
    r({ screen: 60.5 }),
    r({ screen: 1e9 }),
    r({ pixels: null }),
    r({ site: "x.com/some/path" }),
    r({ site: "https://x.com" }),
    r({ site: "X.com" }),
    r({ tag: "<script>" }),
    r({ tag: "a".repeat(33) }),
    r({ steps: 2 ** STEPS.length }),
    r({ times: [31] }),
    r({ times: [-2] }),
    r({ times: [1.5] }),
    r({ times: zeros(STEPS.length + 1) }),
    r({ seconds: 12.5 }),
    r({ seconds: 1e7 }),
    r({ ready: 2.5 }),
    r({ entering: LONGEST_START + 1 }),
    r({ hunts: {} }),
    r({ hunts: [null] }),
    r({ hunts: [hunt(), hunt()] }),
    h({ n: 200 }),
    h({ map: 9 }),
    h({ ending: "won" }),
    h({ weapon: "sword" }),
    h({ weapon: "hook-lance" }),
    h({ outside: 1.2 }),
    h({ moves: [] }),
    h({ moves: [...zeros(MOVES.length), 0] }),
    h({ deaths: [...zeros(KILLERS.length), 0] }),
    h({ deaths: at(KILLERS.length, { 0: -1 }) }),
    h({ name: "Ren" }),
    p({ place: "moon" }),
    p({ gaps: zeros(EDGES.length) }),
    p({ work: 10.5 }),
    p({ longestGap: "4" }),
    r({ places: [place(), place()] }),
    r({ errors: ["Cannot read properties of undefined"] }),
    r({ errors: Array.from({ length: 6 }, (_, i) => `TypeError a.js:${i}:1`) }),
    r({ errors: [5] }),
    `${JSON.stringify(good)}${" ".repeat(REPORT_LIMIT)}`,
  ];
  for (const body of wrong) expect([body, await send(n, body)]).toEqual([body, 400]);
  expect(everything()).toEqual([[], [], [], [], []]);
  expect(await send(n, good)).toBe(204);
});

test("a first report may come late, and lost reports do no harm", async () => {
  const n = open();
  const played = (s: number) =>
    report({
      seconds: s,
      steps: bits("opened", "hunt", "hook", "cut", "plate", "open", "inside"),
      hunts: [hunt({ outside: s - 100, within: 60 })],
      places: [place({ pictures: s * 60, gaps: at(14, { 8: s * 60 }) })],
    });
  expect(await send(n, played(600))).toBe(204);
  expect(rows("SELECT started, seen, day FROM visits")).toEqual([
    { started: NOON - 600_000, seen: NOON, day: today() },
  ]);
  // Two reports are lost on the way.
  clock += 90_000;
  expect(await send(n, played(690))).toBe(204);
  clock += 30_000;
  expect(await send(n, played(720))).toBe(204);
  expect(rows("SELECT seconds FROM visits")).toEqual([{ seconds: 720 }]);
});

test("what cannot have happened in the time is refused", async () => {
  const n = open();
  expect(await send(n, report({ seconds: 21 * 3600 }))).toBe(400);
  expect(await send(n, report({ seconds: 20 * 3600, visit: 2 }))).toBe(204);
  const base = report({ seconds: 100, hunts: [hunt({ outside: 100 })], places: [place()] });
  expect(await send(n, base)).toBe(204);
  const kept = everything();
  clock += 10_000;
  for (const more of [
    { seconds: 100 + 71 },
    { hunts: [hunt({ outside: 150, within: 30 })] },
    { hunts: [hunt({ n: 1, outside: 500 })] },
    { places: [place({ pictures: 500_000 })] },
    { places: [place({ gaps: at(14, { 3: 500_000 }) })] },
  ])
    expect(await send(n, { ...base, ...more })).toBe(400);
  expect(everything()).toEqual(kept);
  expect(await send(n, { ...base, seconds: 170 })).toBe(204);
  // A hunt that did not fit into the first report follows in the next.
  expect(await send(n, report({ visit: 3, seconds: 3000 }))).toBe(204);
  expect(await send(n, report({ visit: 3, seconds: 3000, hunts: [hunt({ outside: 900 })] }))).toBe(
    204,
  );
});

test("a visit of another town, or older than a day, is over", async () => {
  const n = open();
  expect(await send(n, report(), "t1")).toBe(204);
  expect(await send(n, report({ seconds: 40 }), "t2")).toBe(410);
  expect(await send(n, report(), "t1")).toBe(204);
  clock += DAY + 1;
  expect(await send(n, report(), "t1")).toBe(410);
  expect(rows("SELECT seconds FROM visits")).toEqual([{ seconds: 30 }]);
});

// ---------------------------------------------------------------- players

test("towns from before the numbers count as returning, later ones as new on their first day", async () => {
  let n = open({ townsBefore: 100 });
  await send(n, report({ visit: 1 }), "t100");
  await send(n, report({ visit: 2 }), "t101");
  await send(n, report({ visit: 3 }), "t101");
  expect(await totals(n)).toMatchObject({ players: 2, fresh: 1, visits: 3 });
  n.stop();
  // The border stays where it was when the file was made.
  n = open({ townsBefore: 500 });
  await send(n, report({ visit: 4 }), "t102");
  expect(await totals(n)).toMatchObject({ players: 3, fresh: 2 });
  clock += DAY;
  await send(n, report({ visit: 5 }), "t101");
  expect(await totals(n)).toMatchObject({ players: 1, fresh: 0 });

  const [{ value }] = rows<{ value: string }>("SELECT value FROM meta WHERE name = 'secret'");
  const code = createHmac("sha256", Buffer.from(value, "hex")).update("101").digest();
  expect(rows("SELECT player FROM visits WHERE visit = 5")).toEqual([
    { player: code.readUIntBE(0, 6) },
  ]);
});

test("a visit without a town belongs to the town that a later report shows", async () => {
  const n = open({ townsBefore: 100 });
  await send(n, report({ visit: 77 }), "unknown key");
  expect(rows("SELECT player FROM visits")).toEqual([{ player: 77 }]);
  await send(n, report({ visit: 77 }), "t50");
  await send(n, report({ visit: 77 }));
  await send(n, report({ visit: 78 }), "t50");
  const [a, b] = rows<{ player: number; fresh: number }>("SELECT player, fresh FROM visits");
  expect(a.player).not.toBe(77);
  expect(a).toEqual(b);
  expect(a.fresh).toBe(0);
  expect(count("players")).toBe(1);
  expect(n.playing("person")).toBe(1);
  clock += 3 * MINUTE;
  expect(n.playing("person")).toBe(0);
});

test("only the family of the browser is kept, and machines never count as people", async () => {
  const agents: [string, Browser][] = [
    [CHROME, "chrome"],
    [`${CHROME} Edg/141.0.0.0`, "edge"],
    [`${CHROME} OPR/120.0.0.0`, "opera"],
    [CHROME.replace("Chrome/", "SamsungBrowser/28.0 Chrome/"), "samsung"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "firefox"],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "safari",
    ],
    [
      "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36",
      "chrome",
    ],
    ["Something else", "other"],
  ];
  for (const [agent, family] of agents) {
    expect(browserOf(agent)).toBe(family);
    expect(isMachine(agent)).toBe(false);
  }
  for (const agent of [
    CHROME.replace("Chrome/", "HeadlessChrome/"),
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 (compatible; bingbot/2.0)",
    "SomeCrawler/1.0",
    "Baiduspider/2.0",
    "curl/8.4.0",
    "python-requests/2.31",
  ])
    expect(isMachine(agent)).toBe(true);

  const n = open();
  await send(n, report(), "t5", { "user-agent": "curl/8.4.0" }, "203.0.113.9");
  await send(n, report(), "t5");
  expect((await totals(n)).players).toBe(0);
  expect((await n.totalsOf(today(), "computer", ""))!.players).toBe(1);
  n.stop();
  const bytes = readFileSync(file).toString("latin1");
  for (const secret of ["curl", "203.0.113.9", "Mozilla", "Windows"])
    expect(bytes).not.toContain(secret);
});

test("hunts from our own links never count as players, also when we come back without the link", async () => {
  const n = open();
  const seen = async (n: Numbers) => [
    (await totals(n)).visits,
    (await n.totalsOf(today(), "computer", ""))!.visits,
  ];
  await send(n, report({ visit: 1, tag: "test" }), "t5");
  await send(n, report({ visit: 2 }), "t5");
  await send(n, report({ visit: 3, tag: "check" }));
  await send(n, report({ visit: 4, tag: "x1" }), "t6");
  await send(n, report({ visit: 5 }));
  expect(await seen(n)).toEqual([2, 3]);
  n.stop();
  // A file from before this rule is sorted as the server opens it.
  change("UPDATE visits SET kind = 0");
  const later = open();
  expect(await seen(later)).toEqual([2, 3]);
});

test("browsers that ask not to be tracked are answered and forgotten", async () => {
  const n = open();
  expect(await send(n, report(), "t1", { "sec-gpc": "1" })).toBe(204);
  expect(await send(n, report(), "t1", { dnt: "1" })).toBe(204);
  expect(count("visits")).toBe(0);
  expect(count("players")).toBe(0);
});

// ---------------------------------------------------------------- limits

test("one address may send 30 reports a minute and begin 60 visits an hour", async () => {
  const n = open({ limits: LIMITS });
  for (let i = 0; i < 30; i++) expect(await send(n, report({ visit: i }))).toBe(204);
  expect(await send(n, report({ visit: 99 }))).toBe(429);
  expect(await send(n, report({ visit: 99 }), undefined, {}, "5.6.7.8")).toBe(204);
  clock += MINUTE;
  for (let i = 30; i < 60; i++) expect(await send(n, report({ visit: i }))).toBe(204);
  clock += MINUTE;
  expect(await send(n, report({ visit: 60 }))).toBe(429);
  expect(await send(n, report({ visit: 59 }))).toBe(204);
  clock += HOUR;
  expect(await send(n, report({ visit: 60 }))).toBe(204);
});

test("all addresses together begin only so many visits and versions a day", async () => {
  expect(LIMITS).toEqual({ minute: 30, hour: 60, day: 200_000, versions: 40 });
  const n = open({ limits: { ...WIDE, day: 50, versions: 40 } });
  const version = (i: number) => `2027-01-02 ${i.toString(16).padStart(7, "0")}`;
  for (let i = 0; i < 40; i++)
    expect(await send(n, report({ visit: i, version: version(i) }))).toBe(204);
  expect(await send(n, report({ visit: 40, version: version(40) }))).toBe(429);
  expect(await send(n, report({ visit: 0, version: version(41) }))).toBe(429);
  for (let i = 40; i < 50; i++)
    expect(await send(n, report({ visit: i, version: version(0) }))).toBe(204);
  expect(await send(n, report({ visit: 50, version: version(0) }))).toBe(429);
  clock += DAY;
  expect(await send(n, report({ visit: 50, version: version(40) }))).toBe(204);
});

test("totals keep the 50 largest sites and tags, and the page shows 30", async () => {
  const n = open();
  let visit = 0;
  for (let i = 0; i < 60; i++)
    for (let k = 0; k < (i < 55 ? 2 : 1); k++)
      n.keep(
        {
          report: report({ visit: visit++, site: `s${i}.com`, tag: i ? `tag${i}` : "other" }),
          town: undefined,
          browser: "chrome",
          machine: false,
          t: clock,
        },
        "x",
      );
  const t = await totals(n);
  expect(Object.keys(t.sites.top)).toHaveLength(50);
  expect(t.sites.other).toBe(15);
  expect(t.tags.other).toBe(15);
  const both = merge(merge(noTotals(), t), t);
  expect(both.sites.other).toBe(30);
  const page = await read(n);
  expect(page.match(/>s\d+\.com</g)).toHaveLength(30);
  expect(page).toContain(">Other<");
});

// ---------------------------------------------------------------- days

test("days begin at midnight in Paris, also when the clocks change", async () => {
  expect(dateOf(dayOf(Date.UTC(2027, 0, 10, 22, 59, 59)))).toBe("2027-01-10");
  expect(dateOf(dayOf(Date.UTC(2027, 0, 10, 23)))).toBe("2027-01-11");
  expect(dateOf(dayOf(Date.UTC(2027, 6, 10, 21, 59)))).toBe("2027-07-10");
  expect(dateOf(dayOf(Date.UTC(2027, 6, 10, 22)))).toBe("2027-07-11");
  const spring = dayOf(Date.UTC(2027, 2, 28, 12));
  const autumn = dayOf(Date.UTC(2027, 9, 31, 12));
  expect(startOf(spring)).toBe(Date.UTC(2027, 2, 27, 23));
  expect(startOf(spring + 1) - startOf(spring)).toBe(23 * HOUR);
  expect(startOf(autumn)).toBe(Date.UTC(2027, 9, 30, 22));
  expect(startOf(autumn + 1) - startOf(autumn)).toBe(25 * HOUR);
  for (let d = spring - 400; d < spring + 400; d += 1) {
    expect(dayOf(startOf(d))).toBe(d);
    expect(dayOf(startOf(d) - 1)).toBe(d - 1);
  }

  clock = Date.UTC(2027, 2, 27, 22, 50);
  const n = open();
  await send(n, report({ visit: 1 }));
  clock = Date.UTC(2027, 2, 27, 23, 5);
  await send(n, report({ visit: 1, seconds: 600 }));
  // This one began before midnight, but arrived after it.
  await send(n, report({ visit: 2, seconds: 1200 }));
  expect(rows("SELECT day FROM visits ORDER BY visit")).toEqual([
    { day: spring - 1 },
    { day: spring },
  ]);
});

test("a day is closed only when none of its visits can change any more", async () => {
  const eve = dayOf(Date.UTC(2027, 2, 27, 12));
  // The short day after it leaves less than 24 hours.
  expect(isOver(eve, startOf(eve + 2) + 30 * MINUTE)).toBe(false);
  expect(isOver(eve, startOf(eve + 1) + DAY + 1)).toBe(true);

  const n = open();
  const day = today();
  await send(n, report());
  clock = startOf(day + 2) - 1;
  await n.maintain();
  expect(count("totals")).toBe(0);
  clock = startOf(day + 2) + 1;
  await send(n, report({ visit: 2 }));
  expect(count("totals")).toBe(0);
  await n.maintain();
  expect(rows("SELECT day, kind, version FROM totals ORDER BY version")).toEqual([
    { day, kind: 0, version: "" },
    { day, kind: 0, version: V1 },
  ]);
});

test("closing a day keeps exactly the totals that its rows gave", async () => {
  const n = open();
  const day = today();
  crowd(n, 150, 1, V1);
  crowd(n, 80, 2, V2);
  crowd(n, 20, 3, V1, "computer");
  clock += HOUR;
  const asks = [
    ["person", ""],
    ["person", V1],
    ["person", V2],
    ["computer", ""],
    ["computer", V1],
  ] as const;
  const before: Totals[] = [];
  for (const [kind, v] of asks) before.push((await n.totalsOf(day, kind, v))!);
  expect(before[0].players).toBe(230);
  expect(Object.keys(before[0].errors).length).toBeGreaterThan(0);
  clock += 3 * DAY;
  await n.maintain();
  expect(count("totals")).toBe(5);
  clock += 100 * DAY;
  await n.maintain();
  expect(everything()).toEqual([[], [], [], [], []]);
  for (const [i, [kind, v]] of asks.entries())
    expect(await n.totalsOf(day, kind, v)).toEqual(before[i]);
});

test("single visits go after 90 days, a little at a time, and daily totals stay", async () => {
  const n = open();
  const day = today();
  crowd(n, 400);
  await send(n, report({ visit: 1 }), "t7");
  clock = startOf(day + 89) + HOUR;
  await send(n, report({ visit: 2 }), "t7");
  await n.maintain();
  expect(count("visits")).toBe(402);
  clock = startOf(day + 90) + HOUR;
  const store = new Store(file, 0, 1e9);
  const work = tidy(store, clock, false);
  work.next();
  expect(count("visits")).toBe(402 - 20);
  work.return();
  store.close();
  await n.maintain();
  expect(rows("SELECT visit FROM visits")).toEqual([{ visit: 2 }]);
  expect(count("hunts") + count("places") + count("errors")).toBe(0);
  expect(rows("SELECT first FROM players")).toEqual([{ first: day }]);
  expect((await totals(n, day)).players).toBe(401);
});

test("the timer closes days by itself", async () => {
  const n = open({ every: 10 });
  await send(n, report());
  clock += 3 * DAY;
  for (let i = 0; i < 200 && count("totals") === 0; i++) await Bun.sleep(10);
  expect(count("totals")).toBe(2);
});

test("hunts, moves and steps are added up as the page needs them", async () => {
  const n = open();
  const far = bits("opened", "hunt", "hook", "cut");
  await send(
    n,
    report({
      visit: 1,
      steps: far,
      seconds: 900,
      hunts: [
        hunt({ ending: "take", outside: 500, within: 200, lowered: 2, firstDrop: 40 }),
        hunt({ n: 1, map: 1, deaths: at(KILLERS.length, { [KILLERS.indexOf("roll")]: 2 }) }),
      ],
    }),
    "t1",
  );
  await send(n, report({ visit: 2, steps: far | bits("plate") }), "t1");
  let t = await totals(n);
  expect(t.reached.slice(0, 6)).toEqual([1, 1, 1, 1, 1, 0]);
  expect(t.stopped[4]).toBe(1);
  expect(t.lands[1].left).toBe(0);
  clock += 10 * MINUTE;
  t = await totals(n);
  expect(t).toMatchObject({ hunts: 2, lowered: 1, outside: 520, within: 200, plates: 2 });
  expect(t.lands[1].left).toBe(1);
  expect(t.lands[1].deaths[KILLERS.indexOf("roll")]).toBe(2);
  expect(t.moves[MOVES.indexOf("quick")]).toBe(20);
});

test("the page says how long the start took, and a tab from before it was timed still counts", async () => {
  const n = open();
  expect(await read(n)).toContain("No start measured yet.");
  const { ready: _, entering: __, ...old } = report({ visit: 50 });
  expect(await send(n, old, "t50")).toBe(204);
  for (let i = 1; i <= 9; i++)
    await send(n, report({ visit: i, ready: 1800, entering: i === 9 ? 9000 : 120 }), `t${i}`);
  await send(n, report({ visit: 10, ready: 70_000 }), "t10");
  // A late report from before the picture takes nothing away.
  await send(n, report({ visit: 10 }), "t10");
  const t = await totals(n);
  expect([sum(t.ready), sum(t.entering)]).toEqual([10, 9]);
  const text = await read(n);
  expect(text).toContain("within 2 seconds");
  expect(text).toContain("within 0.3 seconds");
  expect(text).toContain("within 10 seconds");
  n.stop();
  // An earlier version of the server never knew this table.
  change("DROP TABLE starts");
  const again = open();
  expect((await totals(again)).visits).toBe(11);
  expect(await send(again, report({ visit: 11, ready: 900 }), "t11")).toBe(204);
  expect(sum((await totals(again)).ready)).toBe(1);
});

test("the page says after how long people stopped, and how often a picture was late", async () => {
  const n = open();
  const hooked = bits("opened", "hunt", "hook");
  for (const [i, seconds] of [25, 28, 200].entries())
    await send(n, report({ visit: i + 1, steps: hooked, seconds }), `t${i + 1}`);
  const gaps = at(EDGES.length + 1, {
    [EDGES.indexOf(16.8)]: 90,
    [EDGES.indexOf(50)]: 4,
    [EDGES.indexOf(100)]: 5,
    [EDGES.length]: 1,
  });
  await send(n, report({ visit: 9, seconds: 100, places: [place({ pictures: 100, gaps })] }), "t9");
  const t = await totals(n);
  expect(t.stoppedAfter[2][spanOf(25)]).toBe(2);
  expect(t.stoppedAfter[2][spanOf(200)]).toBe(1);
  const text = await read(n);
  expect(text).toContain("within 30 seconds");
  expect(text).toContain("6 (6%)");
  // A day closed before this was counted has nothing to say about it.
  expect(merge(t, grow({ stopped: [0, 0, 2] })).stoppedAfter[2][spanOf(25)]).toBe(2);
});

test("the page says after how long new players reached each step, and who named a hunter", async () => {
  const n = open();
  const times = (values: Partial<Record<StepName, number>>) => STEPS.map((s) => values[s] ?? -1);
  const hooked = {
    steps: bits("opened", "hunt", "hook"),
    times: times({ opened: 0, hunt: 8, hook: 25 }),
  };
  await send(n, report({ visit: 1, seconds: 30, ...hooked }), "t1");
  // A later report cannot move a step that was reached before.
  clock += 60_000;
  await send(
    n,
    report({ visit: 1, seconds: 60, steps: hooked.steps, times: times({ hook: 50 }) }),
    "t1",
  );
  // The second visit of a day goes on where the first one ended.
  const later = {
    steps: bits("opened", "cut", "hunter"),
    times: times({ opened: 0, cut: 5, hunter: 40 }),
  };
  await send(n, report({ visit: 2, seconds: 50, ...later }), "t1");
  // A tab from before steps were timed still counts.
  const { times: _, ...old } = report({ visit: 3, steps: bits("opened", "hunt") });
  expect(await send(n, old, "t3")).toBe(204);

  const t = await totals(n);
  const step = (name: StepName) => STEPS.indexOf(name);
  expect(t.reachedAfter[step("hook")][spanOf(25)]).toBe(1);
  expect(t.reachedAfter[step("cut")][spanOf(65)]).toBe(1);
  expect(t.reachedAfter[step("hunter")][spanOf(100)]).toBe(1);
  expect(sum(t.reachedAfter[step("hunt")])).toBe(1);
  // A name says nothing about how far somebody got.
  expect([t.stopped[step("cut")], t.stopped[step("hunter")]]).toEqual([1, 0]);
  const text = await read(n);
  expect(text).toContain("1 new player named a hunter");
  expect(text).toContain("Half there");
  // A day closed before this was counted has nothing to say about it.
  expect(sum(merge(t, grow({ reached: [1] })).reachedAfter[step("hook")])).toBe(1);
  n.stop();
  // An earlier version of the server never knew this table.
  change("DROP TABLE times");
  expect((await totals(open())).visits).toBe(3);
});

test("totals written before a list grew can still be added", () => {
  const old = grow({ players: 2, moves: [1, 2], lands: { 0: { started: 3, deaths: [1] } } });
  expect(old.moves).toHaveLength(MOVES.length);
  expect(old.lands[0].deaths).toHaveLength(KILLERS.length);
  const sum = merge(merge(noTotals(), old), grow({ tags: { top: { longestGap: 2 } } }));
  merge(sum, grow({ tags: { top: { longestGap: 2 } } }));
  expect(sum.tags.top.longestGap).toBe(4);
});

// ---------------------------------------------------------------- the page

test("without a proper hash of the key there is no page, but counting goes on", async () => {
  for (const keyHash of [undefined, "", "abc", sha(KEY).toUpperCase(), `${sha(KEY)}0`]) {
    const n = open({ data: ":memory:", keyHash });
    expect((await get(n)).status).toBe(404);
    expect((await get(n, "/numbers/out")).status).toBe(404);
    expect((await login(n)).status).toBe(404);
    expect(await send(n, report())).toBe(204);
    expect((await totals(n)).visits).toBe(1);
  }
  const { url } = serve({ keyHash: undefined });
  expect((await fetch(`${url}/numbers`)).status).toBe(404);
});

test("the right key opens the page for 180 days, and signing out closes it", async () => {
  const n = open();
  const gate = await get(n);
  const form = await gate.text();
  expect(form).toContain('type="password"');
  expect(form).toContain('autocomplete="current-password"');
  expect(form).toContain('autocomplete="username"');
  expect(form).not.toContain("Playing right now");

  const wrong = await login(n, "guess-1234");
  expect(wrong.status).toBe(403);
  const again = await wrong.text();
  expect(again).toContain("That key is not right");
  expect(again).not.toContain("guess-1234");

  const right = await login(n);
  expect(right.status).toBe(303);
  expect(right.headers.get("location")).toBe("/numbers");
  const cookie = right.headers.get("set-cookie")!;
  for (const part of ["Path=/numbers", "HttpOnly", "SameSite=Strict", "Max-Age=15552000"])
    expect(cookie).toContain(part);
  expect(cookie).not.toContain("Secure");
  const online = await login(n, KEY, "x", "http://play.example.com");
  expect(online.headers.get("set-cookie")).toContain("; Secure");

  const pass = cookie.split(";")[0];
  const page = await get(n, "/numbers", `other=1; ${pass}`);
  for (const r of [gate, wrong, right, page]) {
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
    expect(r.headers.get("referrer-policy")).toBe("no-referrer");
    const csp = r.headers.get("content-security-policy")!;
    for (const part of ["default-src 'none'", "form-action 'self'", "frame-ancestors 'none'"])
      expect(csp).toContain(part);
    expect(csp).not.toContain("script-src");
  }
  const body = await page.text();
  expect(body).toContain('<meta http-equiv="refresh" content="60">');
  expect(body).toContain("Sign out");
  expect(body).not.toContain("<script");
  const style = /<style>([\s\S]*)<\/style>/.exec(body)![1];
  expect(page.headers.get("content-security-policy")).toContain(
    createHash("sha256").update(style).digest("base64"),
  );

  expect(await (await get(n, "/numbers", "numbers=forged")).text()).toContain("private");
  expect(await (await get(n, `/numbers?key=${KEY}`)).text()).not.toContain("Playing right now");
  // Whoever reads the hash in the log of an update must not get in with it.
  const hash = createHash("sha256").update(KEY).digest("hex");
  const made = createHmac("sha256", Buffer.from(hash, "hex")).update("numbers page");
  for (const forged of [hash, made.digest("base64url")])
    expect(await (await get(n, "/numbers", `numbers=${forged}`)).text()).toContain("private");
  const out = await get(n, "/numbers/out", pass, { method: "POST" });
  expect(out.status).toBe(303);
  expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
});

test("a tab from before an update, which knows fewer moves, still counts", async () => {
  const n = open();
  const old = hunt({ moves: [0, 0, 7], deaths: [3] });
  expect(await send(n, report({ hunts: [old] }))).toBe(204);
  const totals = (await n.totalsOf(today(), "person", ""))!;
  expect(totals.moves[2]).toBe(7);
  expect(totals.moves).toHaveLength(MOVES.length);
  expect(JSON.stringify(totals)).not.toContain("null");
});

test("the share of quick taps leaves cable pulls out", async () => {
  const n = open();
  const moves = MOVES.map((m) => ({ quick: 30, heavy: 10, haul: 60 })[m as string] ?? 0);
  await send(n, report({ hunts: [hunt({ moves })] }));
  const page = await read(n, "?days=1");
  expect(page).toContain("75% of all blows are quick taps");
  expect(page).toContain("out of 40 blows");
});

test("ten tries a minute are all one address gets", async () => {
  const n = open();
  for (let i = 0; i < 10; i++) expect((await login(n, "nope")).status).toBe(403);
  expect((await login(n)).status).toBe(429);
  expect((await login(n, KEY, "9.9.9.9")).status).toBe(303);
  clock += MINUTE;
  expect((await login(n)).status).toBe(303);
  expect(quiet).not.toHaveBeenCalled();
});

test("an empty page and a nearly empty one show no broken numbers", async () => {
  const n = open();
  for (const q of ["", "?days=1", "?days=all", "?who=computer", "?days=zzz&v=nope"]) {
    const page = await read(n, q);
    expect(page).not.toMatch(/NaN|Infinity|undefined|<svg/);
  }
  await send(
    n,
    report({
      hunts: [hunt({ moves: at(MOVES.length, { 2: 3 }) })],
      places: [place({ pictures: 3, gaps: at(14, { 1: 3 }), works: at(14, { 1: 3 }) })],
    }),
  );
  const page = await read(n);
  expect(page).toContain("not enough yet");
  expect(page.match(/NaN|Infinity|undefined|\d%</)).toBeNull();
});

test("the page tells in plain words how people play", async () => {
  const n = open();
  for (let i = 0; i < 10; i++)
    await send(
      n,
      report({
        visit: i,
        site: i < 5 ? "" : "x.com",
        tag: "trailer",
        seconds: 1000,
        steps: i < 6 ? bits("opened", "hunt") : 2 ** STEPS.length - 1,
        hunts: [
          hunt({
            map: 1,
            ending: i < 6 ? "spare" : "town",
            outside: 500,
            within: 100,
            idle: 60,
            plates: 5,
            moves: at(MOVES.length, { 0: 2, 2: 6, 3: 2 }),
            deaths: at(KILLERS.length, { [KILLERS.indexOf("roll")]: 1 }),
            lowered: 1,
            firstDrop: 25,
          }),
        ],
        places: [
          place({
            pictures: 1000,
            gaps: at(14, { 8: 600, 10: 395, 13: 5 }),
            works: at(14, { 1: 700, 4: 300 }),
            work: 2500,
          }),
        ],
        errors: ["TypeError index-Bx1.js:12:80"],
      }),
      `t${i + 1}`,
    );
  const page = await read(n, "?days=1");
  for (const words of [
    "Playing right now",
    "10 new, 0 returning",
    "<strong>15 minutes</strong><span>half of the players play at least this long",
    "80% of all blows are quick taps",
    "Largest loss:",
    "Started a second hunt",
    "Keelpicker",
    "Half of the won hunts took at most 10 minutes.",
    "Rolled over",
    "The giant reached the town",
    "Came directly or unknown",
    'Half of all pictures come within 16.8 ms, <span class="nw">99 of 100 within 33.4 ms',
    "2.5 ms",
    "<strong>70%</strong>",
    "TypeError index-Bx1.js:12:80",
    "downloaded ZIP",
    "Paris time",
  ])
    expect(page).toContain(words);
  expect(page).not.toContain("TEST DATA");
  const order = [
    "At a glance",
    "Per day",
    "The journey",
    "How they fight",
    "Each giant",
    "Where they come from",
    "How it runs",
    "Good to know",
  ];
  const places = order.map((o) => page.indexOf(o));
  expect(places).toEqual([...places].sort((a, b) => a - b));
  expect(await read(n, "?who=computer")).toContain(
    "TEST DATA: computer players and our own hunts, not players",
  );
});

test("two versions stand side by side", async () => {
  const n = open();
  crowd(n, 30, 1, V1);
  crowd(n, 30, 2, V2);
  const q = new URLSearchParams({ days: "7", v: V1, vs: V2 });
  const page = await read(n, `?${q}`);
  expect(page).toContain(`Version ${V1}`);
  expect(page).toContain(`Version ${V2}`);
  expect(page).not.toMatch(/NaN|Infinity|undefined/);
});

test("players over several days are counted once while visits exist, and as player days after", async () => {
  const n = open();
  for (let d = 0; d < 3; d++) {
    await send(n, report({ visit: d }), "t1");
    clock += DAY;
  }
  await n.maintain();
  const week = (await n.period(7, "person", ""))!;
  expect(week.players).toBe(1);
  expect(week.totals.players).toBe(3);
  expect((await n.period(7, "person", V1))!.players).toBe(1);
  expect(await read(n)).toContain("each counted once");
  clock += 100 * DAY;
  await n.maintain();
  const all = (await n.period("all", "person", ""))!;
  expect(all.players).toBeUndefined();
  expect(await read(n, "?days=all")).toContain("Player days");
});

test("whatever reaches the page is escaped", async () => {
  const n = open();
  const evil = `<img src=x onerror="alert('x')">`;
  await send(n, report({ errors: ["TypeError a.js:1:1"] }));
  const sql = evil.replaceAll("'", "''");
  change(`UPDATE visits SET site = '${sql}', tag = '${sql}'; UPDATE errors SET what = '${sql}'`);
  const page = await read(n, `?v=${encodeURIComponent(evil)}&days=${encodeURIComponent(evil)}`);
  expect(page).not.toContain("<img");
  expect(page).toContain("&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;");
});

// ---------------------------------------------------------------- faults

async function post(url: string, action: string, key = "", body: unknown = {}) {
  const r = await fetch(`${url}/api/${action}`, {
    method: "POST",
    headers: headersFor(key),
    body: JSON.stringify(body),
  });
  return { status: r.status, text: await r.text() };
}

/** Towns are made, built in and hunted from as if nothing had happened. */
async function townsWork(url: string) {
  const { key } = JSON.parse((await post(url, "new")).text) as { key: string };
  expect((await post(url, "build", key, { id: "sawmill" })).status).toBe(200);
  expect((await post(url, "hunt", key)).status).toBe(200);
  clock += 120_000;
  expect((await post(url, "finish", key, { plates: 3, ending: "take" })).status).toBe(200);
  return key;
}
async function pageOf(url: string) {
  const r = await fetch(`${url}/numbers`, {
    method: "POST",
    body: `key=${KEY}`,
    redirect: "manual",
  });
  const cookie = r.headers.get("set-cookie")!.split(";")[0];
  return (await fetch(`${url}/numbers`, { headers: { cookie } })).text();
}
const full = (visit: number) =>
  report({ visit, hunts: [0, 1, 2, 3].map((n) => hunt({ n, outside: 5 })), places: [place()] });
async function broken(url: string, words: string) {
  const key = await townsWork(url);
  expect((await post(url, "numbers", key, full(999_999))).status).toBe(503);
  expect(await pageOf(url)).toContain(words);
  await townsWork(url);
}

test("a numbers file that is garbage stays as it is and harms no town", async () => {
  const garbage = "this is no database at all ".repeat(400);
  writeFileSync(file, garbage);
  const { url, stop } = serve();
  await broken(url, "is damaged");
  stop();
  expect(readFileSync(file, "utf8")).toBe(garbage);
});

test("a numbers file that cannot be opened harms no town", async () => {
  const { url } = serve({ data: join(folder, "missing", "numbers.sqlite") });
  await broken(url, "cannot be");
});

test("the towns are never taken for the numbers file", async () => {
  const towns = join(folder, "towns.sqlite");
  const { url } = serve({ data: towns });
  await broken(url, "holds something else");
  expect(rows("SELECT name FROM sqlite_master WHERE name = 'visits'", towns)).toEqual([]);
});

test("a full numbers file refuses reports and harms no town", async () => {
  const { url } = serve({ pages: 40 });
  let status = 204;
  for (let i = 0; i < 5000 && status === 204; i++)
    status = (await post(url, "numbers", "", full(i))).status;
  expect(status).toBe(503);
  await broken(url, "is full");
});

test("damage found while running, or any other fault, harms no town", async () => {
  const { url } = serve();
  expect((await post(url, "numbers", "", report())).status).toBe(204);
  change("DROP TABLE hunts");
  expect((await post(url, "numbers", "", report({ visit: 5, hunts: [hunt()] }))).status).toBe(503);
  expect(count("visits")).toBe(1);
  await broken(url, "Something in the counting broke");

  const n = open({
    data: ":memory:",
    townOf: () => {
      throw new Error("boom");
    },
  });
  expect(await send(n, report(), "t1")).toBe(503);
  expect(await read(n)).toContain("Something in the counting broke");
});

test("pages overwritten inside the file are found out without harm", async () => {
  const n = open();
  crowd(n, 300);
  n.stop();
  const bytes = readFileSync(file);
  bytes.fill(0xff, 4096 * 12, bytes.length - 4096);
  writeFileSync(file, bytes);
  const { url } = serve();
  await townsWork(url);
  const codes = new Set<number>();
  for (let i = 0; i < 20; i++)
    codes.add((await post(url, "numbers", "", report({ visit: i, hunts: [hunt()] }))).status);
  const page = await pageOf(url);
  expect(codes.has(503) || page.includes("Something is wrong")).toBe(true);
  await townsWork(url);
});

test("below 5 GB of free disk nothing is written, and the disk is asked once a minute", async () => {
  let free = 4e9;
  let asked = 0;
  const freeDisk = () => {
    asked++;
    return free;
  };
  const { url, stop } = serve({ freeDisk });
  expect(existsSync(file)).toBe(false);
  await broken(url, "less than 5 GB free");
  stop();

  free = 6e9;
  const n = open({ freeDisk });
  expect(await send(n, report())).toBe(204);
  free = 4.9e9;
  const before = asked;
  expect(await send(n, report({ visit: 2 }))).toBe(204);
  expect(asked).toBe(before);
  clock += MINUTE;
  expect(await send(n, report({ visit: 3 }))).toBe(503);
  clock += 3 * DAY;
  await n.maintain();
  expect(count("totals")).toBe(0);
  expect(await read(n)).toContain("less than 5 GB free");
  free = 6e9;
  clock += MINUTE;
  expect(await send(n, report({ visit: 3 }))).toBe(204);
  expect(n.state().faults).toEqual([]);
});

test("towns from before the numbers stay byte for byte the same", async () => {
  const towns = join(folder, "towns.sqlite");
  const db = new Database(towns);
  db.run("PRAGMA journal_mode = WAL");
  db.run(`CREATE TABLE IF NOT EXISTS towns (
    id INTEGER PRIMARY KEY, secret TEXT NOT NULL UNIQUE, state TEXT NOT NULL,
    hunt INTEGER, body INTEGER, strength INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL)`);
  db.run("CREATE INDEX IF NOT EXISTS strongest ON towns (strength DESC, id)");
  db.run(`CREATE TABLE IF NOT EXISTS camps (
    id INTEGER PRIMARY KEY, map INTEGER NOT NULL, given TEXT NOT NULL,
    open INTEGER NOT NULL DEFAULT 0)`);
  db.run("CREATE TABLE IF NOT EXISTS gatherers (town INTEGER PRIMARY KEY, camp INTEGER NOT NULL)");
  db.run("CREATE INDEX IF NOT EXISTS together ON gatherers (camp)");
  for (let i = 1; i <= 5; i++)
    db.run("INSERT INTO towns VALUES (?, ?, ?, NULL, NULL, 10, 123)", [
      i,
      sha(`old${i}`),
      JSON.stringify(newTown(NOON)),
    ]);
  db.run(`INSERT INTO camps VALUES (1, 0, '{"timber":1,"stone":2,"bronze":3}', 0)`);
  db.run("INSERT INTO gatherers VALUES (1, 1)");
  db.close();
  const dump = () =>
    JSON.stringify(
      ["sqlite_master", "towns", "camps", "gatherers"].map((t) =>
        rows(`SELECT * FROM ${t}`, towns),
      ),
    );
  const before = dump();

  const { url, stop } = serve();
  for (let i = 1; i <= 5; i++)
    expect((await post(url, "numbers", `old${i}`, report({ visit: i }))).status).toBe(204);
  expect(await pageOf(url)).toContain("0 new, 5 returning");
  stop();
  expect(dump()).toBe(before);
  expect(before).not.toContain("visits");
});

// ---------------------------------------------------------------- commands

const command = (...args: string[]) =>
  Bun.spawnSync([process.execPath, join(import.meta.dir, "../server/town.ts"), ...args], {
    env: { ...process.env, TOWN_DATA: join(folder, "towns.sqlite"), NUMBERS_DATA: "" },
  });

test("the numbers file lies beside the towns unless another place is named", () => {
  const was = process.env.NUMBERS_DATA;
  delete process.env.NUMBERS_DATA;
  expect(numbersBeside(join("data", "towns.sqlite"))).toBe(join("data", "numbers.sqlite"));
  expect(numbersBeside(":memory:")).toBe(":memory:");
  process.env.NUMBERS_DATA = "elsewhere";
  expect(numbersBeside("towns.sqlite")).toBe("elsewhere");
  if (was === undefined) delete process.env.NUMBERS_DATA;
  else process.env.NUMBERS_DATA = was;
});

test("finished totals can be written out while the server runs and read back", async () => {
  const n = open();
  const day = today();
  crowd(n, 40);
  crowd(n, 5, 2, V2, "computer");
  clock += 2 * DAY;
  await n.maintain();
  crowd(n, 5, 3);
  const out = command("totals");
  expect(out.exitCode).toBe(0);
  const lines = out.stdout
    .toString()
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l) as { day: string; kind: "person"; version: string; totals: object });
  expect(lines).toHaveLength(4);
  for (const l of lines) {
    expect(l.day).toBe(dateOf(day));
    expect(grow(l.totals)).toEqual((await n.totalsOf(day, l.kind, l.version))!);
  }
});

test("checking and copying towns works whatever became of the numbers file", async () => {
  const { url, stop } = serve({ data: ":memory:" });
  await townsWork(url);
  stop();
  const works = () => {
    expect(command("check").exitCode).toBe(0);
    const copy = command("copy");
    expect(copy.exitCode).toBe(0);
    expect(Bun.gunzipSync(new Uint8Array(copy.stdout)).length).toBeGreaterThan(0);
  };
  works();
  expect(existsSync(file)).toBe(false);
  writeFileSync(file, "garbage".repeat(1000));
  works();
  chmodSync(file, 0);
  works();
  chmodSync(file, 0o600);
});

test("the store counts one version alone as it counts all together", () => {
  const store = new Store(":memory:", 0, 1e9);
  store.keep(
    { report: report(), town: 1, browser: "chrome", machine: false, t: clock },
    () => true,
  );
  expect(atOnce(totalsOf(store, today(), "person", V1, clock))).toEqual(
    atOnce(totalsOf(store, today(), "person", "", clock)),
  );
  store.close();
});
