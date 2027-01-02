import { existsSync, statfsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { PLAYERS } from "../src/numbers/format";
import { browserOf, isMachine, readReport } from "./numbers-check";
import { gently, type Kind, type Work } from "./numbers-count";
import { dayOf, MINUTE } from "./numbers-days";
import { dayTotals, exportTotals, type Period, period, tidy } from "./numbers-keep";
import { type LIMITS, Limits } from "./numbers-limits";
import { numbersPage } from "./numbers-page";
import { type Arrival, Foreign, type Outcome, Store } from "./numbers-store";

export interface NumbersOptions {
  /** A file path, or ":memory:". */
  data: string;
  /** The largest town id there is now. Only read when the file is made. */
  townsBefore: number;
  /** The id of the town this key opens. */
  townOf: (key: string) => number | undefined;
  /** Lower-case hex SHA-256 of the key to the page. Without it there is no page. */
  keyHash?: string;
  now?: () => number;
  headers?: Record<string, string>;
  /** Bytes free on the disk of the file. */
  freeDisk?: () => number;
  /** For tests and measurements. */
  pages?: number;
  limits?: typeof LIMITS;
  every?: number;
}

const GB = 1e9;
const CEILING = GB;
const LEAST_FREE = 5 * GB;
/** Reports come every half minute, so whoever sent none for this long has stopped. */
const PLAYING = 2 * MINUTE;

export const numbersBeside = (towns: string) =>
  towns === ":memory:" ? towns : process.env.NUMBERS_DATA || join(dirname(towns), "numbers.sqlite");

function diskOf(data: string) {
  if (data === ":memory:") return () => Number.POSITIVE_INFINITY;
  return () => {
    const { bavail, bsize } = statfsSync(dirname(resolve(data)));
    return bavail * bsize;
  };
}

/** What went wrong, in words for the owner. */
export function explain(error: unknown) {
  if (error instanceof Foreign) return "The file meant for the numbers holds something else.";
  const code = String((error as { code?: unknown } | null)?.code ?? "");
  if (code.startsWith("SQLITE_FULL"))
    return "The file for the numbers is full (1 GB at most). New visits are not counted until old days make room.";
  if (code.startsWith("SQLITE_NOTADB") || code.startsWith("SQLITE_CORRUPT"))
    return "The file for the numbers is damaged. It was left as it is.";
  if (code.startsWith("SQLITE_CANTOPEN") || code === "ENOENT" || code === "EACCES")
    return "The file for the numbers cannot be opened.";
  if (code.startsWith("SQLITE_READONLY") || code.startsWith("SQLITE_PERM"))
    return "The server may not write to the file for the numbers.";
  if (code.startsWith("SQLITE_IOERR")) return "The disk failed while the numbers were used.";
  if (code.startsWith("SQLITE_BUSY") || code.startsWith("SQLITE_LOCKED"))
    return "Another program holds the file for the numbers.";
  return `Something in the counting broke${code ? ` (${code})` : ""}.`;
}

const ANSWERS: Record<Outcome, [number, string]> = {
  kept: [204, ""],
  began: [204, ""],
  implausible: [400, "Too much for the time"],
  foreign: [410, "Another town's visit"],
  over: [410, "This visit is over"],
  busy: [429, "Too many visits"],
};

type Where = "open" | "disk" | "write" | "tidy" | "read";

export interface State {
  now: number;
  size: number | undefined;
  free: number | undefined;
  last: number | undefined;
  faults: string[];
}

/** Counts how the game is played. Whatever breaks here stays here, so the towns go on. */
export function openNumbers(options: NumbersOptions) {
  const { data, townOf, now = Date.now, headers = {}, every = MINUTE } = options;
  const freeDisk = options.freeDisk ?? diskOf(data);
  const limits = new Limits(options.limits);
  const playing = [new Map<number, number>(), new Map<number, number>()];
  const faults = new Map<Where, string>();
  let store: Store | undefined;
  let free: number | undefined;
  let looked = Number.NEGATIVE_INFINITY;
  let last: number | undefined;
  let swept = Number.NaN;
  let tidying: Promise<void> | undefined;
  let stopped = false;

  function fail(where: Where, error: unknown) {
    const words = typeof error === "string" ? error : explain(error);
    if (faults.get(where) !== words) console.error(`Numbers: ${words}`);
    faults.set(where, words);
  }

  function hasRoom(t: number) {
    if (t - looked >= MINUTE || t < looked) {
      looked = t;
      try {
        free = freeDisk();
        if (free < LEAST_FREE)
          fail("disk", "The disk has less than 5 GB free, so nothing is counted for now.");
        else faults.delete("disk");
      } catch (error) {
        free = undefined;
        fail("disk", error);
      }
    }
    return !faults.has("disk");
  }

  function open() {
    if (store || stopped) return;
    // A file that is there may still be read when the disk is short.
    const room = hasRoom(now());
    if (!room && (data === ":memory:" || !existsSync(data))) return;
    try {
      store = new Store(data, options.townsBefore, CEILING, options.pages, room);
      last = recall(store);
      faults.delete("open");
    } catch (error) {
      shut();
      fail("open", error);
    }
  }
  function shut() {
    try {
      store?.close();
    } catch {
      // It is of no use any more either way.
    }
    store = undefined;
  }

  /** Who was playing before the server started again. */
  function recall(s: Store) {
    const t = now();
    const rows = s.db
      .query<{ player: number; kind: number; seen: number }, [number, number]>(
        "SELECT player, kind, seen FROM visits WHERE day >= ? AND seen > ?",
      )
      .all(dayOf(t) - 1, t - PLAYING);
    for (const r of rows) playing[r.kind]?.set(r.player, r.seen);
    return (
      s.db
        .query<{ seen: number | null }, []>(
          "SELECT MAX(seen) AS seen FROM visits WHERE day >= (SELECT MAX(day) - 1 FROM visits)",
        )
        .get()!.seen ?? undefined
    );
  }

  function keep(a: Arrival, who: string): Outcome | "broken" {
    if (!hasRoom(a.t) || !store) return "broken";
    try {
      const day = dayOf(a.t);
      const isNew = !store.knows(a.report.version);
      const outcome = store.keep(a, (unknown) => limits.allows(who, a.t, day, unknown));
      if (outcome === "began" || (outcome === "kept" && isNew)) limits.began(who, a.t, day, isNew);
      if (outcome === "began" || outcome === "kept") {
        last = a.t;
        faults.delete("write");
        const { player, kind, visit } = store.latest;
        playing[0].delete(visit);
        playing[1].delete(visit);
        if (kind === 1) playing[0].delete(player);
        playing[kind].set(player, a.t);
      }
      return outcome;
    } catch (error) {
      fail("write", error);
      return "broken";
    }
  }

  const answer = (status: number, error = "") =>
    status === 204
      ? new Response(null, { status, headers })
      : Response.json({ error }, { status, headers });

  async function take(request: Request, who: string) {
    try {
      const h = request.headers;
      if (h.get("sec-gpc")?.trim() === "1" || h.get("dnt")?.trim() === "1") return answer(204);
      if (!limits.reports.take(who, now())) return answer(429, "Too many reports");
      if (!store || !hasRoom(now())) return answer(503, "Not counting now");
      const text = await request.text().catch(() => "");
      const report = readReport(text);
      if (!report) return answer(400, "Not a report");
      const key = /^Bearer (.+)$/.exec(h.get("authorization") ?? "")?.[1];
      const agent = h.get("user-agent") ?? "";
      const outcome = keep(
        {
          report,
          town: key ? townOf(key) : undefined,
          browser: browserOf(agent),
          machine: isMachine(agent),
          t: now(),
        },
        who,
      );
      return outcome === "broken" ? answer(503, "Not counting now") : answer(...ANSWERS[outcome]);
    } catch (error) {
      fail("write", error);
      return answer(503, "Not counting now");
    }
  }

  function here(kind: number) {
    const t = now();
    for (const [player, seen] of playing[kind])
      if (t - seen > PLAYING) playing[kind].delete(player);
    return playing[kind].size;
  }

  async function work() {
    const t = now();
    limits.forget(t);
    here(0);
    here(1);
    open();
    if (!store || !hasRoom(t)) return;
    try {
      const today = dayOf(t);
      const { flusher } = store;
      // Nobody waits for this work, so it leaves most of the time to the towns.
      await gently(guard(tidy(store, t, swept !== today)), () => (flusher.busy ? 20 : 4));
      swept = today;
      store.flusher.flush();
      faults.delete("tidy");
    } catch (error) {
      if (!stopped) fail("tidy", error);
    }
  }
  function* guard<T>(inner: Work<T>): Work<T> {
    for (;;) {
      if (stopped) throw new Error("stopped");
      const step = inner.next();
      if (step.done) return step.value;
      yield;
    }
  }
  const maintain = () => {
    tidying ??= work()
      .catch((error) => fail("tidy", error))
      .finally(() => {
        tidying = undefined;
      });
    return tidying;
  };

  /** Reads for the page. Undefined when the numbers cannot be read. */
  async function read<T>(ask: (s: Store) => Work<T>): Promise<T | undefined> {
    if (!store) return undefined;
    try {
      const result = await gently(guard(ask(store)));
      faults.delete("read");
      return result;
    } catch (error) {
      if (!stopped) fail("read", error);
      return undefined;
    }
  }

  function state(): State {
    let size: number | undefined;
    try {
      size = store?.size();
    } catch (error) {
      fail("read", error);
    }
    return { now: now(), size, free, last, faults: [...new Set(faults.values())] };
  }

  const source = {
    now,
    state,
    versions: () => store?.versionNames() ?? [],
    playing: (kind: Kind) => here(PLAYERS.indexOf(kind)),
    period: (length: number | "all", kind: Kind, version: string): Promise<Period | undefined> =>
      read((s) => period(s, length, kind, version, now())),
  };
  const page = numbersPage(options.keyHash, source);

  open();
  const timer = setInterval(maintain, every);
  timer.unref();
  // Days that ended while the server was off are closed soon after it starts.
  const soon = setTimeout(maintain, Math.min(every, 5000));
  soon.unref();

  return {
    take,
    page,
    keep,
    maintain,
    ...source,
    totalsOf: (day: number, kind: Kind, version: string) =>
      read((s) => dayTotals(s, day, kind, version, now())),
    stop() {
      stopped = true;
      clearInterval(timer);
      clearTimeout(soon);
      shut();
    },
  };
}
export type Source = Pick<
  ReturnType<typeof openNumbers>,
  "now" | "state" | "versions" | "playing" | "period"
>;

/** Writes the finished daily totals, one line each, without changing the file. */
export async function writeTotals(data: string, out: (line: string) => unknown) {
  for (const line of exportTotals(data)) await out(line);
}
