import { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { PARTS, type PartId } from "../src/sim/gear";
import { GOODS, type Goods } from "../src/sim/goods";
import { fellSeconds, isFelled } from "../src/sim/monsters";
import { openIfFull } from "../src/sim/round";
import {
  BUILDINGS,
  type BuildingId,
  bringHaul,
  build,
  type Ending,
  finishHunt,
  giveAll,
  HAUL_SPEED,
  improve,
  MOST_PLATES,
  newTown,
  readTown,
  setHunter,
  setOut,
  settle,
  type Town,
  walkOn,
} from "../src/sim/town";
import { type NumbersOptions, numbersBeside, openNumbers, writeTotals } from "./numbers";
import { countRefusals, type Reason } from "./refusals";
import { openVotes, votesBeside } from "./votes";

interface Options {
  /** A file path, or ":memory:" in tests. */
  data: string;
  /** The built game. Without it the server only answers the API. */
  dist?: string;
  port?: number;
  /** True behind a gateway that sets X-Forwarded-For. Without one, anybody could write that header. */
  proxy?: boolean;
  now?: () => number;
  numbers?: Partial<NumbersOptions>;
  votes?: Partial<Parameters<typeof openVotes>[0]>;
  /** Where refused results are written. */
  log?: (line: string) => void;
}
interface Row {
  id: number;
  state: string;
  hunt: number | null;
  /** When the giant fell, or when the last goods came out of its body. */
  body: number | null;
}
interface Camp {
  id: number;
  map: number;
  given: string;
  open: number;
}
interface Body {
  id?: unknown;
  name?: unknown;
  dye?: unknown;
  /** Which hunt a page tells about. Pages from before this do not say. */
  number?: unknown;
  plates?: unknown;
  ending?: unknown;
  /** How many small monsters of each kind fell, by id. */
  felled?: unknown;
  goods?: unknown;
}

/** No hunt is this quick, so a shorter one was not played. */
const SHORTEST_WIN = 60_000;
const PER_PLATE = 4_000;
/** How many towns fill one goal together. The next one starts a new camp. */
const CAMP_SIZE = 8;
/** Whoever was not seen for this long no longer counts, so nobody has to wait for someone who left. */
const GONE = 600_000;
const NEW_TOWNS_PER_HOUR = 30;
const BODY_LIMIT = 2_000;

const secret = (key: string) => createHash("sha256").update(key).digest("hex");
/** What runs here. deploy/pack.sh writes both in. */
const running = {
  version: process.env.TOWN_VERSION ?? "unreleased",
  commit: process.env.TOWN_COMMIT ?? "",
};
const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "cache-control": "no-store",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const no = (error: string, status = 400) => json({ error }, status);

/**
 * Keeps towns online. The browser sends wishes ("build this"), never results: goods, times and
 * rewards are always worked out here. The key is the only way into a town, so only its hash is kept.
 */
export function serveTowns({
  data,
  dist,
  port = 0,
  proxy = false,
  now = Date.now,
  numbers: extra,
  votes: voting,
  log = console.log,
}: Options) {
  const refusals = countRefusals(log);
  const db = new Database(data, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run(`CREATE TABLE IF NOT EXISTS towns (
    id INTEGER PRIMARY KEY, secret TEXT NOT NULL UNIQUE, state TEXT NOT NULL,
    hunt INTEGER, body INTEGER, strength INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL)`);
  db.run("CREATE INDEX IF NOT EXISTS strongest ON towns (strength DESC, id)");
  // Towns on the same map whose giant has fallen gather in one camp and fill its goal together.
  db.run(`CREATE TABLE IF NOT EXISTS camps (
    id INTEGER PRIMARY KEY, map INTEGER NOT NULL, given TEXT NOT NULL,
    open INTEGER NOT NULL DEFAULT 0)`);
  db.run("CREATE TABLE IF NOT EXISTS gatherers (town INTEGER PRIMARY KEY, camp INTEGER NOT NULL)");
  db.run("CREATE INDEX IF NOT EXISTS together ON gatherers (camp)");
  const find = db.query<Row, [string]>("SELECT id, state, hunt, body FROM towns WHERE secret = ?");
  const add = db.query("INSERT INTO towns (secret, state, seen) VALUES (?, ?, ?)");
  const save = db.query(
    "UPDATE towns SET state = ?, hunt = ?, body = ?, strength = ?, seen = ? WHERE id = ?",
  );
  const top = db.query<{ id: number; state: string }, []>(
    "SELECT id, state FROM towns WHERE strength > 0 ORDER BY strength DESC, id LIMIT 12",
  );
  const campOf = db.query<Camp, [number]>(
    "SELECT camps.* FROM camps JOIN gatherers ON camp = camps.id WHERE town = ?",
  );
  /** The camp with the most people in it now, as long as there is room. */
  const room = db.query<{ id: number }, [number, number, number]>(
    `SELECT id, (SELECT COUNT(*) FROM gatherers JOIN towns ON towns.id = town
      WHERE camp = camps.id AND seen > ?) AS here
      FROM camps WHERE map = ? AND open = 0 AND here < ? ORDER BY here DESC, id LIMIT 1`,
  );
  const pitch = db.query<{ id: number }, [number, string]>(
    "INSERT INTO camps (map, given) VALUES (?, ?) RETURNING id",
  );
  const enter = db.query("INSERT OR REPLACE INTO gatherers (town, camp) VALUES (?, ?)");
  const leave = db.query("DELETE FROM gatherers WHERE town = ?");
  const fill = db.query("UPDATE camps SET given = ?, open = ? WHERE id = ?");
  const others = db.query<{ state: string }, [number, number, number]>(
    `SELECT state FROM gatherers JOIN towns ON towns.id = town
      WHERE camp = ? AND town <> ? AND seen > ? ORDER BY town`,
  );
  const made = new Map<string, number[]>();
  /** The number of each town's last hunt. */
  const setOuts = new Map<number, number>();

  function create(who: string) {
    const t = now();
    for (const [ip, times] of made) if (t - times.at(-1)! > 3_600_000) made.delete(ip);
    const recent = (made.get(who) ?? []).filter((x) => t - x < 3_600_000);
    if (recent.length >= NEW_TOWNS_PER_HOUR) return no("Too many new towns. Try again later", 429);
    made.set(who, [...recent, t]);
    const key = randomBytes(24).toString("base64url");
    const town = newTown(t);
    add.run(secret(key), JSON.stringify(town), t);
    return json({ key, town, now: t }, 201);
  }

  /** Puts what the camp has reached into the town, and says who else gathers there now. */
  function gather(town: Town, id: number, t: number): string[] {
    if (town.round.phase === "hunt") return [];
    let camp = campOf.get(id);
    if (!camp) {
      const { map, given } = town.round;
      const spot = room.get(t - GONE, map, CAMP_SIZE) ?? pitch.get(map, JSON.stringify(given))!;
      enter.run(id, spot.id);
      camp = campOf.get(id)!;
    }
    const mates = others.all(camp.id, id, t - GONE);
    town.round.given = JSON.parse(camp.given);
    town.round.people = mates.length + 1;
    town.round.phase = camp.open ? "portal" : "gather";
    openIfFull(town.round);
    keep(town, camp.id);
    return mates.map(({ state }) => readTown(state)!.hunter?.name ?? "Someone");
  }
  const keep = ({ round }: Town, camp: number) =>
    fill.run(JSON.stringify(round.given), round.phase === "portal" ? 1 : 0, camp);

  /** Each request reads, changes and saves without a pause in between, so none can be lost. */
  function act(action: string, key: string, body: Body) {
    const row = find.get(secret(key));
    if (!row) return no("Unknown town", 401);
    const t = now();
    const town = settle(readTown(row.state)!, t);
    let { hunt, body: fallen } = row;
    let mates = gather(town, row.id, t);
    let error = "";
    let won: Partial<Goods> | undefined;
    /** Says no to a result, and counts it for the log. */
    const refuse = (reason: Reason, status?: number) => {
      const { map } = town.round;
      const { plates } = body;
      refusals.note({ action: action === "finish" ? "finish" : "haul", reason, map, plates });
      return no(reason, status);
    };
    if (action === "build") {
      if (typeof body.id !== "string" || !Object.hasOwn(BUILDINGS, body.id))
        return no("Unknown building");
      error = build(town, body.id as BuildingId, t);
    } else if (action === "improve") {
      if (typeof body.id !== "string" || !Object.hasOwn(PARTS, body.id)) return no("Unknown part");
      error = improve(town, body.id as PartId, t);
    } else if (action === "hunter") error = setHunter(town, String(body.name), String(body.dye));
    else if (action === "hunt") {
      // A page repeats this until it gets an answer. A repeated one must not start the hunt again.
      const { number } = body;
      if (!number || setOuts.get(row.id) !== number) {
        error = setOut(town, t);
        hunt = t;
        fallen = null;
        if (typeof number === "number") setOuts.set(row.id, number);
      }
    } else if (action === "finish") {
      // A page from before there were small monsters says nothing about them.
      const { plates, ending, felled = {} } = body;
      if (!["take", "spare", "lost"].includes(ending as string)) return refuse("Unknown ending");
      if (!Number.isInteger(plates) || (plates as number) < 0 || (plates as number) > MOST_PLATES)
        return refuse("Unknown plates");
      if (!isFelled(felled)) return refuse("Unknown monsters");
      if (hunt === null) return refuse("No hunt is under way", 409);
      const took = t - hunt;
      const least = (plates as number) * PER_PLATE + fellSeconds(felled) * 1000;
      if (took < least || (ending !== "lost" && took < SHORTEST_WIN))
        return refuse("That hunt was too short", 409);
      won = finishHunt(town, plates as number, ending as Ending, t, felled);
      hunt = null;
      if (ending !== "lost") {
        fallen = t;
        mates = gather(town, row.id, t);
      }
    } else if (action === "haul") {
      // A page from before there were five goods only knows the first three.
      const goods = Object.assign({ hide: 0, oil: 0 }, body.goods as Goods | null);
      if (!GOODS.every((g) => Number.isInteger(goods[g]) && goods[g] >= 0))
        return refuse("Unknown goods");
      if (fallen === null) return refuse("No giant lies on your shore", 409);
      const total = GOODS.reduce((sum, g) => sum + goods[g], 0);
      if (total > ((t - fallen) / 1000) * HAUL_SPEED) return refuse("That was too quick", 409);
      won = bringHaul(town, goods, t);
      fallen = t;
      const camp = campOf.get(row.id);
      if (camp) keep(town, camp.id);
    } else if (action === "give") {
      ({ given: won, error } = giveAll(town, t));
      const camp = campOf.get(row.id);
      if (camp) keep(town, camp.id);
    } else if (action === "onward") {
      error = walkOn(town, t);
      if (!error) {
        leave.run(row.id);
        mates = [];
      }
    } else if (action !== "town") return no("Not found", 404);
    const strength = Object.values(town.levels).reduce((a, b) => a + b, 0) * 10 + town.hunts;
    save.run(JSON.stringify(town), hunt, fallen, strength, t, row.id);
    return error ? json({ error, town, mates, now: t }, 409) : json({ town, won, mates, now: t });
  }

  /** The other towns on the shore. Nothing here leads back to a key. */
  function shore() {
    const t = now();
    return json({
      towns: top.all().map(({ id, state }) => {
        const { hunter, levels, hunts, taken, spared } = settle(readTown(state)!, t);
        return { id, name: hunter?.name ?? "No one yet", levels, hunts, taken, spared };
      }),
    });
  }

  async function page(path: string) {
    if (!dist) return new Response("Not found", { status: 404 });
    const root = resolve(dist);
    const file = resolve(root, `.${path === "/" ? "/index.html" : path}`);
    if (!file.startsWith(root + sep)) return new Response("Not found", { status: 404 });
    const found = Bun.file(file);
    if (!(await found.exists())) return new Response("Not found", { status: 404 });
    if (!file.endsWith(".html")) {
      // The name of a built file changes with what is in it, so a browser never has to ask again.
      const isBuilt = path.startsWith("/assets/");
      return new Response(found, {
        headers: { "cache-control": isBuilt ? "public, max-age=31536000, immutable" : "no-cache" },
      });
    }
    // This mark is what tells the pages that their town lives here and not in the browser.
    const html = (await found.text()).replace(
      "<head>",
      '<head><meta name="town-server" content="." />',
    );
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
    });
  }

  /** The gateway adds the address it saw at the end. Everything before it came from the visitor. */
  const visitor = (request: Request, direct?: string) =>
    (proxy && request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim()) ||
    direct ||
    "unknown";

  const numbers = openNumbers({
    data: numbersBeside(data),
    townsBefore: db.query<{ id: number }, []>("SELECT COALESCE(MAX(id), 0) AS id FROM towns").get()!
      .id,
    townOf: (key) => find.get(secret(key))?.id,
    keyHash: process.env.NUMBERS_KEY_HASH,
    now,
    headers,
    ...extra,
  });
  const votes = openVotes({
    data: votesBeside(data),
    villageOf: (key) => {
      const row = find.get(secret(key));
      return row ? { id: row.id, town: readTown(row.state)! } : undefined;
    },
    now,
    headers,
    ...voting,
  });

  const server = Bun.serve({
    port,
    maxRequestBodySize: 16_000,
    async fetch(request, self) {
      const { pathname } = new URL(request.url);
      if (pathname === "/numbers" || pathname.startsWith("/numbers/"))
        return numbers.page(request, visitor(request, self.requestIP(request)?.address));
      if (!pathname.startsWith("/api/")) {
        let path: string;
        try {
          path = decodeURIComponent(pathname);
        } catch {
          return new Response("Not found", { status: 404 });
        }
        return page(path);
      }
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
      const action = pathname.slice(5);
      if (action === "votes")
        return votes.take(request, visitor(request, self.requestIP(request)?.address));
      if (request.method === "GET" && action === "health") return json({ ok: true, ...running });
      if (request.method === "GET" && action === "shore") return shore();
      if (request.method !== "POST") return no("Not found", 404);
      if (action === "numbers")
        return numbers.take(request, visitor(request, self.requestIP(request)?.address));
      if (action === "new") return create(visitor(request, self.requestIP(request)?.address));
      const key = request.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
      if (!key) return no("Unknown town", 401);
      const text = await request.text();
      if (text.length > BODY_LIMIT) return no("Too long", 413);
      let body: unknown;
      try {
        body = JSON.parse(text || "{}");
      } catch {
        return no("Not JSON");
      }
      if (typeof body !== "object" || !body) return no("Not JSON");
      return act(action, key, body as Body);
    },
  });
  return {
    url: server.url.href.replace(/\/$/, ""),
    stop() {
      server.stop(true);
      refusals.stop();
      numbers.stop();
      votes.stop();
      db.close();
    },
  };
}

/** How many towns this version cannot read. An update that finds one must not go online. */
export function unreadable(data: string) {
  const db = new Database(data, { readonly: true });
  const towns = db.query<{ state: string }, []>("SELECT state FROM towns").all();
  db.close();
  return towns.filter(({ state }) => !readTown(state)).length;
}

/** All towns in one file, packed. The newest changes wait in a second file next to the database, so
 * copying the file itself would miss them. This is safe while the server runs. */
export async function copyTowns(data: string) {
  const folder = mkdtempSync(join(tmpdir(), "towns-"));
  try {
    const db = new Database(data, { readonly: true });
    db.query("VACUUM INTO ?").run(join(folder, "copy"));
    db.close();
    return Bun.gzipSync(await Bun.file(join(folder, "copy")).bytes());
  } finally {
    rmSync(folder, { recursive: true });
  }
}

const data = process.env.TOWN_DATA ?? "towns.local";
if (import.meta.main && process.argv[2] === "check") {
  const count = unreadable(data);
  if (count) {
    console.error(`This version cannot read ${count} of the towns`);
    process.exit(1);
  }
} else if (import.meta.main && process.argv[2] === "copy") {
  await Bun.write(Bun.stdout, await copyTowns(data));
} else if (import.meta.main && process.argv[2] === "totals") {
  await writeTotals(numbersBeside(data), (line) => Bun.write(Bun.stdout, line));
} else if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4180);
  const towns = serveTowns({ data, dist: "dist", port, proxy: process.env.TOWN_PROXY === "1" });
  console.log(`Towns are kept at ${towns.url}`);
  // An update stops the server like this. Without it, refusals still counted would be lost.
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    process.once(signal, () => {
      towns.stop();
      process.exit(0);
    });
}
