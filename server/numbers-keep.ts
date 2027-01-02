import { Database } from "bun:sqlite";
import { PLAYERS } from "../src/numbers/format";
import { LONGEST_VISIT } from "./numbers-check";
import { allTotalsOf, type Kind, playersIn, totalsOf, type Work } from "./numbers-count";
import { dateOf, dayOf, startOf } from "./numbers-days";
import type { Store } from "./numbers-store";
import { gather, noTotals, readTotals, type Totals, trim, writeTotals } from "./numbers-totals";

/** Days for which single visits are kept. */
export const KEPT = 90;
const PIECE = 20;

/** A day is over for good when the day after it has passed and no visit of it can change. */
export const isOver = (day: number, t: number) =>
  t >= startOf(day + 2) && t > startOf(day + 1) + LONGEST_VISIT * 1000;

const nextDay = (store: Store, after: number) =>
  store.db
    .query<{ day: number | null }, [number]>("SELECT MIN(day) AS day FROM visits WHERE day > ?")
    .get(after)!.day;

/** Writes the totals of every finished day, then forgets visits older than `KEPT` days. */
export function* tidy(store: Store, t: number, sweep = true): Work<void> {
  const oldest = dayOf(t) - KEPT + 1;
  yield* forgetBefore(store, oldest);
  const put = store.db.query("INSERT OR REPLACE INTO totals VALUES (?, ?, ?, ?)");
  for (let day = nextDay(store, store.closedDay); day !== null && isOver(day, t); ) {
    const rows: [number, number, string, string][] = [];
    for (const c of yield* allTotalsOf(store, day, t)) {
      rows.push([day, c.kind, c.version, writeTotals(c.totals)]);
      yield;
    }
    const closing = day;
    store.closeDay(closing, () => {
      for (const row of rows) put.run(...row);
    });
    yield;
    day = nextDay(store, closing);
  }
  yield* forgetBefore(store, oldest);
  if (sweep) yield* forgetPlayers(store, oldest);
}

function* forgetBefore(store: Store, oldest: number): Work<void> {
  for (let day = nextDay(store, -1e9); day !== null && day < oldest; ) {
    if (day > store.closedDay) return;
    yield* forget(store, day);
    day = nextDay(store, day);
  }
}

function* forget({ db, flusher }: Store, day: number): Work<void> {
  const some = db.query<{ seq: number }, [number, number]>(
    "SELECT seq FROM visits WHERE day = ? ORDER BY seq LIMIT ?",
  );
  const drops = ["hunts", "places", "errors", "visits"].map((table) =>
    db.query(`DELETE FROM ${table} WHERE seq = ?`),
  );
  const drop = db.transaction((visits: { seq: number }[]) => {
    for (const { seq } of visits) for (const d of drops) d.run(seq);
  });
  for (;;) {
    const visits = some.all(day, PIECE);
    if (!visits.length) return;
    drop(visits);
    flusher.wrote(5);
    yield;
  }
}

function* forgetPlayers({ db, flusher }: Store, before: number): Work<void> {
  const some = db.query<{ player: number; seen: number }, [number]>(
    "SELECT player, seen FROM players WHERE player > ? ORDER BY player LIMIT 500",
  );
  const drop = db.query("DELETE FROM players WHERE player = ? AND seen < ?");
  const dropAll = db.transaction((old: number[]) => {
    for (const player of old) drop.run(player, before);
  });
  let after = -1;
  for (;;) {
    const rows = some.all(after);
    if (!rows.length) return;
    const old = rows.filter((r) => r.seen < before).map((r) => r.player);
    if (old.length) {
      dropAll(old);
      flusher.wrote(5);
    }
    after = rows[rows.length - 1].player;
    yield;
  }
}

export interface Day {
  day: number;
  players: number;
  fresh: number;
  hunts: number;
  seconds: number;
}
export interface Period {
  version: string;
  from: number;
  to: number;
  totals: Totals;
  today: Totals;
  days: Day[];
  /** Different players in the whole period, or undefined when some of its visits are gone. */
  players: number | undefined;
}

function saved(store: Store, day: number, kind: Kind, version: string) {
  const row = store.db
    .query<{ json: string }, [number, string, number]>(
      "SELECT json FROM totals WHERE kind = ? AND version = ? AND day = ?",
    )
    .get(PLAYERS.indexOf(kind), version, day);
  return row ? readTotals(row.json) : noTotals();
}

export function* dayTotals(store: Store, day: number, kind: Kind, version: string, t: number) {
  return day <= store.closedDay
    ? saved(store, day, kind, version)
    : yield* totalsOf(store, day, kind, version, t);
}

function firstDay(store: Store, kind: Kind, version: string) {
  const row = store.db
    .query<{ day: number | null }, [number, string]>(
      "SELECT MIN(day) AS day FROM totals WHERE kind = ? AND version = ?",
    )
    .get(PLAYERS.indexOf(kind), version);
  return row!.day ?? nextDay(store, store.closedDay);
}

/** The last `length` days up to today, or all days there are. */
export function* period(
  store: Store,
  length: number | "all",
  kind: Kind,
  version: string,
  t: number,
): Work<Period> {
  const to = dayOf(t);
  const from =
    length === "all" ? Math.min(firstDay(store, kind, version) ?? to, to) : to - length + 1;
  const totals = noTotals();
  const days: Day[] = [];
  let today = noTotals();
  for (let day = from; day <= to; day++) {
    const one = yield* dayTotals(store, day, kind, version, t);
    if (day === to) today = one;
    const { players, fresh, hunts, seconds } = one;
    days.push({ day, players, fresh, hunts, seconds });
    if (one.visits) gather(totals, one);
    yield;
  }
  trim(totals);
  const whole = from > to - KEPT;
  let players: number | undefined;
  if (from === to) players = totals.players;
  else if (whole) players = totals.players ? yield* playersIn(store, from, to, kind, version) : 0;
  return { version, from, to, totals, today, days, players };
}

/** One line of finished totals, as the backup keeps them. */
export function* exportTotals(data: string): Generator<string> {
  const db = new Database(data, { readonly: true });
  try {
    const rows = db.query<{ day: number; kind: number; version: string; json: string }, []>(
      "SELECT day, kind, version, json FROM totals",
    );
    for (const { day, kind, version, json } of rows.iterate())
      yield `{"day":"${dateOf(day)}","kind":"${PLAYERS[kind]}","version":${JSON.stringify(version)},"totals":${json}}\n`;
  } finally {
    db.close();
  }
}
