/**
 * Measures what the numbers cost on a busy server: bun tests/numbers-load.ts [days] [folder]
 * One day of 10,000 players goes through the same door as real reports. The days before it are
 * copies of that day, written straight into the file, because sending them all would take long.
 */
import { Database } from "bun:sqlite";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openNumbers } from "../server/numbers";
import type { Work } from "../server/numbers-count";
import { DAY, dayOf, HOUR, startOf } from "../server/numbers-days";
import { exportTotals, period, tidy } from "../server/numbers-keep";
import { Store } from "../server/numbers-store";
import { serveTowns } from "../server/town";
import {
  CARDS,
  EDGES,
  type EndingName,
  type HuntReport,
  KILLERS,
  MOVES,
  type PlaceName,
  type PlaceReport,
  type Report,
  STEPS,
  VISITS,
} from "../src/numbers/format";

export function dice(seed: number) {
  let s = seed;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
  const int = (a: number, b: number) => a + Math.floor(next() * (b - a + 1));
  const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)];
  /** Earlier entries come more often. */
  const often = <T>(list: readonly T[]) => list[Math.floor(next() ** 2.2 * list.length)];
  return { next, int, pick, often };
}
type Dice = ReturnType<typeof dice>;

const SITES = [
  "",
  "",
  "x.com",
  "youtube.com",
  "twitch.tv",
  "reddit.com",
  "google.com",
  "itch.io",
  "discord.com",
  "news.ycombinator.com",
  "bsky.app",
];
const TAGS = ["", "", "", "trailer", "discord", "newsletter", "launch-day"];

function spread(d: Dice, total: number, middle: number) {
  const counts = new Array<number>(EDGES.length + 1).fill(0);
  let left = total;
  for (const [off, share] of [
    [0, 0.7],
    [-1, 0.12],
    [1, 0.1],
    [2, 0.04],
    [-2, 0.02],
    [3, 0.012],
    [4, 0.005],
    [5, 0.002],
  ]) {
    const i = Math.min(EDGES.length, Math.max(0, middle + off));
    const c = Math.floor(total * share * (0.8 + d.next() * 0.2));
    counts[i] += c;
    left -= c;
  }
  counts[middle] += left;
  return counts;
}

function place(d: Dice, name: PlaceName, map: number, seconds: number, rate: number): PlaceReport {
  const pictures = Math.max(10, Math.floor(seconds * rate));
  const gap = EDGES.findIndex((e) => e >= 1000 / rate);
  const work = d.int(0, 4);
  return {
    place: name,
    map,
    pictures,
    gaps: spread(d, pictures, gap),
    works: spread(d, pictures, work),
    work: Math.round(pictures * (EDGES[work] * 0.8)),
    longestGap: d.int(40, 900),
    longestWork: d.int(10, 200),
  };
}

function hunt(d: Dice, n: number, map: number, reach: number): HuntReport {
  const won = reach >= STEPS.indexOf("fell");
  const inside = reach >= STEPS.indexOf("inside");
  const outside = d.int(40, 200) + reach * 40;
  const within = inside ? d.int(60, 400) : 0;
  const ending: EndingName = won
    ? d.pick(["take", "take", "spare"] as const)
    : d.pick(["going", "going", "town", "company", inside ? "inside" : "going"] as const);
  const scale = outside / 10;
  const moves = MOVES.map((m) => {
    if (map > 0)
      return m === "strike"
        ? Math.round(scale * d.next() * 2)
        : m === "haul"
          ? Math.round(scale * d.next())
          : 0;
    const weight = {
      quick: 3,
      heavy: 0.8,
      arrive: 0.4,
      pass: 0.3,
      dive: 0.2,
      rise: 0.15,
      counter: 0.3,
      wrench: 0.1,
      strike: 0,
      haul: 0,
    }[m];
    return Math.round(scale * weight * d.next());
  });
  const deaths = KILLERS.map((k) =>
    (k === "inside" && !inside) || (k === "roll" && map !== 1)
      ? 0
      : d.next() < 0.25
        ? d.int(1, 3)
        : 0,
  );
  const lowered = d.next() < 0.15 ? d.int(1, 3) : 0;
  return {
    n,
    map,
    ending,
    weapon: map === 0 ? "knives" : "hook",
    outside,
    within,
    idle: Math.round((outside + within) * d.next() * 0.3),
    plates: reach >= 4 ? d.int(1, 7) : 0,
    moves,
    deaths,
    lowered,
    firstDrop: lowered ? d.int(5, outside) : 0,
  };
}

/** A made-up visit with `hunts` hunts. */
export function madeUp(
  d: Dice,
  hunts: number,
  version: string,
  player: Report["player"] = "person",
): Report {
  const touch = d.next() < 0.25;
  const rate = touch ? d.often([60, 120, 90]) : d.often([60, 144, 120, 75, 165, 240]);
  const list: HuntReport[] = [];
  const places = new Map<string, PlaceReport>();
  let steps = 1;
  let map = d.often([0, 0, 1, 2]);
  let seconds = d.int(5, 90);
  for (let i = 0; i < hunts; i++) {
    const reach = d.next() < 0.25 ? 11 : d.int(1, 8);
    const h = hunt(d, i, map, reach);
    list.push(h);
    for (let s = 1; s <= Math.min(reach, 10); s++) steps |= 1 << s;
    if (i > 0) steps |= 1 << 11;
    seconds += h.outside + h.within + d.int(10, 60);
    const add = (name: PlaceName, time: number) =>
      places.set(`${name}${map}`, place(d, name, map, time, rate));
    add("shore", h.outside);
    if (reach >= 5) add("fall", 8);
    if (h.within) add("inside", h.within);
    if (reach >= 9) {
      add("calm", 60);
      add("hollow", 120);
      seconds += 200;
      map = (map + 1) % 3;
    }
  }
  return {
    format: 1,
    visit: Math.floor(d.next() * 2 ** 24) * 2 ** 24 + Math.floor(d.next() * 2 ** 24),
    version,
    player,
    device: touch ? "touch" : "desktop",
    card: touch
      ? d.often(["apple", "adreno", "mali"] as const)
      : d.often(["nvidia", "amd", "intel", "apple", ...CARDS] as const),
    screen: hunts ? rate : 0,
    pixels: d.int(2, 10),
    site: d.often(SITES),
    tag: d.often(TAGS),
    steps,
    times: STEPS.map((_, i) => (steps & (1 << i) ? Math.min(seconds, 9 * i) : -1)),
    seconds,
    ready: 800 + 10 * rate,
    entering: hunts ? 5 * rate : 0,
    hunts: list,
    places: [...places.values()],
    errors:
      d.next() < 0.01
        ? [d.pick(["TypeError index-Bx1a2.js:12:8041", "RangeError town-Cq9.js:3:120"])]
        : [],
  };
}

const AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";
const KEY = "load";
const keyHash = createHash("sha256").update(KEY).digest("hex");
const WIDE = { minute: 1e12, hour: 1e12, day: 1e12, versions: 40 };
const mb = (b: number) => `${(b / 1e6).toFixed(1)} MB`;
const ms = (x: number) => `${x.toFixed(x < 10 ? 2 : 0)} ms`;
const sizeOf = (f: string) => {
  try {
    return statSync(f).size;
  } catch {
    return 0;
  }
};

function open(data: string, clock: { t: number }) {
  return openNumbers({
    data,
    townsBefore: 0,
    townOf: (k) => Number(k),
    keyHash,
    now: () => clock.t,
    freeDisk: () => 50e9,
    limits: WIDE,
    every: 1e9,
  });
}
type Numbers = ReturnType<typeof open>;

/** Sends one day: 10,000 players, 15,000 visits, 25,000 hunts, three reports a visit. */
async function fillDay(
  numbers: Numbers,
  clock: { t: number },
  day: number,
  d: Dice,
  town0: number,
) {
  const times: number[] = [];
  const start = startOf(day);
  for (let i = 0; i < 15000; i++) {
    // A fifth only look around. Together 25,000 hunts.
    const hunts = [0, 2, 2, 2, 3, 0, 2, 2, 2, 0, 3, 2, 2, 2, 1][i % 15];
    const version = i < 9000 ? "2027-01-10 a1b2c3d" : "2027-01-11 e4f5a6b";
    const r = madeUp(d, hunts, version);
    const town = town0 + (i % 10000);
    const began = start + Math.floor((i / 15000) * 21 * HOUR);
    const early = { ...r, steps: 1, seconds: 20, hunts: [], places: [], errors: [] };
    const half = {
      ...r,
      seconds: Math.floor(r.seconds / 2),
      hunts: r.hunts.slice(0, 1),
      places: r.places.slice(0, 1),
    };
    for (const [part, at] of [
      [early, 0],
      [half, r.seconds],
      [r, r.seconds + 30],
    ] as const) {
      clock.t = began + at * 1000;
      const body = JSON.stringify(part);
      const request = new Request("http://x/api/numbers", {
        method: "POST",
        body,
        headers: { authorization: `Bearer ${town}`, "user-agent": AGENT },
      });
      const before = performance.now();
      const answer = await numbers.take(request, "load");
      times.push(performance.now() - before);
      if (answer.status !== 204)
        throw new Error(`Refused: ${answer.status} ${await answer.text()}`);
    }
    if (i % 20 === 0) await Bun.sleep(1);
  }
  return times.sort((a, b) => a - b);
}

/** Copies the rows of `from` to earlier days, with other visits and partly other players. */
function copyBack(data: string, from: number, days: number) {
  const db = new Database(data);
  db.run("PRAGMA journal_mode = WAL");
  db.run("PRAGMA synchronous = OFF");
  const mask = VISITS - 1;
  const { lo, hi } = db
    .query<{ lo: number; hi: number }, []>(
      `SELECT MIN(seq) lo, MAX(seq) hi FROM visits WHERE day = ${from}`,
    )
    .get()!;
  const width = hi - lo + 1;
  const cols = (table: string) =>
    db
      .query<{ name: string }, []>(`PRAGMA table_info(${table})`)
      .all()
      .map((c) => c.name)
      .slice(1)
      .join(",");
  for (let k = days; k >= 1; k--) {
    const shift = Math.floor(Math.random() * mask);
    const move = (days - k + 1) * width;
    const back = k * DAY;
    // A third of the players of each day never come again.
    const p = `(CASE WHEN player % 3 = 0 THEN (player + ${shift}) & ${mask} ELSE player END)`;
    db.transaction(() => {
      db.run(`INSERT OR IGNORE INTO visits SELECT seq + ${move}, (visit + ${shift}) & ${mask}, day - ${k}, started - ${back}, seen - ${back}, ${p}, known,
        CASE WHEN player % 3 = 0 THEN 1 ELSE 0 END, version, kind, device, browser, card, screen, pixels, site, tag, steps, seconds
        FROM visits WHERE seq BETWEEN ${lo} AND ${hi}`);
      for (const table of ["hunts", "places", "errors", "starts"])
        db.run(
          `INSERT INTO ${table} SELECT seq + ${move}, ${cols(table)} FROM ${table} WHERE seq BETWEEN ${lo} AND ${hi}`,
        );
      db.run(
        `INSERT OR IGNORE INTO players SELECT (player + ${shift}) & ${mask}, ${from - k}, ${from - k} FROM players WHERE player % 3 = 0 AND first = ${from}`,
      );
      db.run(
        `INSERT OR REPLACE INTO totals SELECT ${from - k}, kind, version, json FROM totals WHERE day = ${from}`,
      );
    })();
  }
  db.run("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
}

async function login(numbers: Numbers) {
  const r = await numbers.page(
    new Request("http://localhost/numbers", { method: "POST", body: `key=${KEY}` }),
    "load",
  );
  return r.headers.get("set-cookie")!.split(";")[0];
}

/** Runs `work` while a town server in the same process answers requests, and notes the longest wait. */
async function meanwhile<T>(work: () => Promise<T>) {
  const towns = serveTowns({ data: ":memory:" });
  const made = await fetch(`${towns.url}/api/new`, { method: "POST" });
  const { key } = (await made.json()) as { key: string };
  const ask = () =>
    fetch(`${towns.url}/api/town`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: "{}",
    });
  let waits: number[] = [];
  let on = true;
  const asking = (async () => {
    while (on) {
      const before = performance.now();
      await (await ask()).text();
      waits.push(performance.now() - before);
      await Bun.sleep(2);
    }
  })();
  await Bun.sleep(50);
  waits = [];
  const before = performance.now();
  const result = await work();
  const took = performance.now() - before;
  await Bun.sleep(10);
  on = false;
  await asking;
  towns.stop();
  waits.sort((a, b) => a - b);
  const p99 = waits[Math.floor(waits.length * 0.99)] ?? 0;
  return {
    result,
    took,
    wait: `town requests ${ms(p99)} (slowest 1%), ${ms(waits.at(-1) ?? 0)} (worst)`,
  };
}

/** Processor time of the costliest piece of work between two pauses. */
function costliest(work: Work<unknown>) {
  const cpu = () => {
    const { user, system } = process.threadCpuUsage?.() ?? process.cpuUsage();
    return (user + system) / 1000;
  };
  let most = 0;
  let all = 0;
  for (let done = false; !done; ) {
    const before = cpu();
    done = !!work.next().done;
    const spent = cpu() - before;
    most = Math.max(most, spent);
    all += spent;
  }
  return `${ms(all)} of processor time, costliest piece ${ms(most)}`;
}

const today = dayOf(Date.UTC(2027, 5, 1, 12));
const quantiles = (times: number[]) =>
  `median ${ms(times[times.length >> 1])}, slowest 1% ${ms(times[Math.floor(times.length * 0.99)])}, slowest ${ms(times.at(-1)!)}`;

async function fill(data: string, days: number) {
  const d = dice(7);
  const first = today - 2;
  const clock = { t: startOf(first) };
  let numbers = open(data, clock);
  console.log(`report: ${quantiles(await fillDay(numbers, clock, first, d, 1))}`);
  const one = numbers.state().size!;
  console.log(`one day: ${mb(one)}, 90 such days: ${mb(one * 90)}`);
  clock.t = startOf(today) + HOUR;
  const closing = await meanwhile(() => numbers.maintain());
  console.log(`closing a day: ${ms(closing.took)}, ${closing.wait}`);
  numbers.stop();
  copyBack(data, first, Math.max(0, days - 3));
  numbers = open(data, clock);
  await fillDay(numbers, clock, today - 1, d, 5000);
  await fillDay(numbers, clock, today, d, 8000);
  numbers.stop();
}

async function measure(data: string) {
  const clock = { t: startOf(today) + 23.5 * HOUR };
  const d = dice(99);
  let peak = 0;
  const sample = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage.rss());
  }, 10);
  const t0 = performance.now();
  const numbers = open(data, clock);
  console.log(`full file: ${mb(sizeOf(data))}, opened in ${ms(performance.now() - t0)}`);

  const idle = await meanwhile(() => Bun.sleep(1000));
  console.log(`while nothing else runs: ${idle.wait}`);
  const cookie = await login(numbers);
  const both = "days=90&v=2027-01-10+a1b2c3d&vs=2027-01-11+e4f5a6b";
  for (const q of ["days=1", "days=7", "days=30", "days=90", "days=all", both]) {
    const run = await meanwhile(async () => {
      const r = await numbers.page(
        new Request(`http://localhost/numbers?${q}`, { headers: { cookie } }),
        "load",
      );
      if (r.status !== 200) throw new Error(`Page ${r.status}`);
      return (await r.text()).length;
    });
    console.log(`page ${q}: ${ms(run.took)}, ${run.wait}, ${(run.result / 1000).toFixed(0)} KB`);
  }

  const reports = Array.from({ length: 1500 }, () => madeUp(d, 2, "2027-01-11 e4f5a6b"));
  const times: number[] = [];
  const send = (report: Report, i: number, t: number) => {
    const before = performance.now();
    const outcome = numbers.keep(
      { report, town: 20000 + i, browser: "chrome", machine: false, t },
      "load",
    );
    times.push(performance.now() - before);
    if (outcome !== "kept" && outcome !== "began") throw new Error(outcome);
  };
  const start = clock.t - 2 * HOUR;
  const busy = await meanwhile(async () => {
    for (const [i, r] of reports.entries()) {
      send({ ...r, steps: 1, seconds: 10, hunts: [], places: [], errors: [] }, i, start);
      send(r, i, clock.t);
      // About a thousand reports a second, far more than 10,000 players send.
      await Bun.sleep(2);
    }
  });
  times.sort((a, b) => a - b);
  console.log(`report into the full file: ${quantiles(times)}, ${busy.wait}`);

  const store = new Store(data, 0, 1e9);
  console.log(`reading 90 days: ${costliest(period(store, 90, "person", "", clock.t))}`);
  store.close();

  clock.t = startOf(today + 2) + HOUR;
  const later = await meanwhile(() => numbers.maintain());
  console.log(
    `closing two days and forgetting the oldest in the full file: ${ms(later.took)}, ${later.wait}`,
  );
  console.log(`second file (WAL): ${mb(sizeOf(`${data}-wal`))}`);
  clearInterval(sample);
  peak = Math.max(peak, process.memoryUsage.rss(), process.resourceUsage().maxRSS * 1024);
  console.log(`memory of this process: at most ${mb(peak)}`);
  const faults = numbers.state().faults;
  if (faults.length) console.log(faults.join(" "));
  numbers.stop();
  const again = new Store(data, 0, 1e9);
  console.log(`forgetting one more day: ${costliest(tidy(again, clock.t + DAY))}`);
  again.close();

  let out = 0;
  const seen = new Set<string>();
  for (const line of exportTotals(data)) {
    out += line.length;
    seen.add(line.slice(8, 18));
  }
  console.log(`exported totals: ${(out / seen.size / 1000).toFixed(1)} KB a day`);
}

async function main() {
  if (process.argv[2] === "measure") return measure(process.argv[3]);
  const days = Number(process.argv[2] ?? 90);
  const given = process.argv[3];
  const folder = given ?? mkdtempSync(join(tmpdir(), "numbers-load-"));
  const data = join(folder, "numbers.sqlite");
  try {
    if (!existsSync(data)) await fill(data, days);
    // A fresh process, so that filling the file does not count toward the memory.
    const child = Bun.spawn([process.execPath, import.meta.path, "measure", data], {
      stdout: "inherit",
      stderr: "inherit",
    });
    process.exitCode = await child.exited;
  } finally {
    if (!given) rmSync(folder, { recursive: true, force: true });
  }
}

if (import.meta.main) await main();
