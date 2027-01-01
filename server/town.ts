import { Database } from "bun:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { resolve, sep } from "node:path";
import { GOODS, type Goods } from "../src/sim/goods";
import {
  BUILDINGS,
  type BuildingId,
  bringHaul,
  build,
  type Ending,
  finishHunt,
  giveAll,
  newTown,
  readTown,
  setHunter,
  settle,
  type Town,
  walkOn,
} from "../src/sim/town";

interface Options {
  /** A file path, or ":memory:" in tests. */
  data: string;
  /** The built game. Without it the server only answers the API. */
  dist?: string;
  port?: number;
  now?: () => number;
}
interface Row {
  id: number;
  state: string;
  hunt: number | null;
  /** When the giant fell, or when the last goods came out of its body. */
  body: number | null;
}
interface Body {
  id?: unknown;
  name?: unknown;
  dye?: unknown;
  plates?: unknown;
  ending?: unknown;
  goods?: unknown;
}

/** No hunt is this quick, so a shorter one was not played. */
const SHORTEST_WIN = 60_000;
const PER_PLATE = 4_000;
/** Nobody carries goods out of the body faster than this, each second. */
const HAUL_SPEED = 3;
const NEW_TOWNS_PER_HOUR = 30;
const BODY_LIMIT = 2_000;

const secret = (key: string) => createHash("sha256").update(key).digest("hex");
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
export function serveTowns({ data, dist, port = 0, now = Date.now }: Options) {
  const db = new Database(data, { create: true, strict: true });
  db.run("PRAGMA journal_mode = WAL");
  db.run(`CREATE TABLE IF NOT EXISTS towns (
    id INTEGER PRIMARY KEY, secret TEXT NOT NULL UNIQUE, state TEXT NOT NULL,
    hunt INTEGER, body INTEGER, strength INTEGER NOT NULL DEFAULT 0, seen INTEGER NOT NULL)`);
  db.run("CREATE INDEX IF NOT EXISTS strongest ON towns (strength DESC, id)");
  const find = db.query<Row, [string]>("SELECT id, state, hunt, body FROM towns WHERE secret = ?");
  const add = db.query("INSERT INTO towns (secret, state, seen) VALUES (?, ?, ?)");
  const save = db.query(
    "UPDATE towns SET state = ?, hunt = ?, body = ?, strength = ?, seen = ? WHERE id = ?",
  );
  const top = db.query<{ id: number; state: string }, []>(
    "SELECT id, state FROM towns WHERE strength > 0 ORDER BY strength DESC, id LIMIT 12",
  );
  const made = new Map<string, number[]>();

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

  /** Each request reads, changes and saves without a pause in between, so none can be lost. */
  function act(action: string, key: string, body: Body) {
    const row = find.get(secret(key));
    if (!row) return no("Unknown town", 401);
    const t = now();
    const town = settle(readTown(row.state)!, t);
    let { hunt, body: fallen } = row;
    let error = "";
    let won: Town["goods"] | undefined;
    if (action === "build") {
      if (typeof body.id !== "string" || !Object.hasOwn(BUILDINGS, body.id))
        return no("Unknown building");
      error = build(town, body.id as BuildingId, t);
    } else if (action === "hunter") error = setHunter(town, String(body.name), String(body.dye));
    else if (action === "hunt") {
      hunt = t;
      fallen = null;
    } else if (action === "finish") {
      const { plates, ending } = body;
      if (!["take", "spare", "lost"].includes(ending as string)) return no("Unknown ending");
      if (!Number.isInteger(plates) || (plates as number) < 0 || (plates as number) > 7)
        return no("Unknown plates");
      if (hunt === null) return no("No hunt is under way", 409);
      const took = t - hunt;
      if (took < (plates as number) * PER_PLATE || (ending !== "lost" && took < SHORTEST_WIN))
        return no("That hunt was too short", 409);
      won = finishHunt(town, plates as number, ending as Ending, t);
      hunt = null;
      if (ending !== "lost") fallen = t;
    } else if (action === "haul") {
      const goods = body.goods as Goods | undefined;
      if (!goods || !GOODS.every((g) => Number.isInteger(goods[g]) && goods[g] >= 0))
        return no("Unknown goods");
      if (fallen === null) return no("No giant lies on your shore", 409);
      const total = GOODS.reduce((sum, g) => sum + goods[g], 0);
      if (total > ((t - fallen) / 1000) * HAUL_SPEED) return no("That was too quick", 409);
      const { timber, stone, bronze } = goods;
      won = bringHaul(town, { timber, stone, bronze }, t);
      fallen = t;
    } else if (action === "give") ({ given: won, error } = giveAll(town, t));
    else if (action === "onward") error = walkOn(town, t);
    else if (action !== "town") return no("Not found", 404);
    const strength = Object.values(town.levels).reduce((a, b) => a + b, 0) * 10 + town.hunts;
    save.run(JSON.stringify(town), hunt, fallen, strength, t, row.id);
    return error ? json({ error, town, now: t }, 409) : json({ town, won, now: t });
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
    if (!file.endsWith(".html")) return new Response(found);
    // This mark is what tells the pages that their town lives here and not in the browser.
    const html = (await found.text()).replace(
      "<head>",
      '<head><meta name="town-server" content="." />',
    );
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" },
    });
  }

  const server = Bun.serve({
    port,
    async fetch(request, self) {
      const { pathname } = new URL(request.url);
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
      if (request.method === "GET" && action === "health") return json({ ok: true });
      if (request.method === "GET" && action === "shore") return shore();
      if (request.method !== "POST") return no("Not found", 404);
      if (action === "new") return create(self.requestIP(request)?.address ?? "unknown");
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
      db.close();
    },
  };
}

if (import.meta.main) {
  const data = process.env.TOWN_DATA ?? "towns.local";
  const { url } = serveTowns({ data, dist: "dist", port: Number(process.env.PORT ?? 4180) });
  console.log(`Towns are kept at ${url}`);
}
