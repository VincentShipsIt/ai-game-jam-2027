import { Database } from "bun:sqlite";
import { createHmac, randomBytes } from "node:crypto";
import {
  CARDS,
  DEVICES,
  ENDINGS,
  type HuntReport,
  KILLERS,
  MOST_ERRORS,
  MOVES,
  PLACES,
  PLAYERS,
  type PlaceReport,
  type Report,
  WEAPONS,
} from "../src/numbers/format";
import {
  BROWSERS,
  type Browser,
  BUCKETS,
  canHaveLasted,
  drawn,
  fought,
  LONGEST_VISIT,
  lasted,
  picturesOf,
  SLACK,
  stepsFit,
} from "./numbers-check";
import { dayOf } from "./numbers-days";

// Visit numbers are random. Rows are kept in the order they came (`seq`), so that the rows of one
// day lie together on the disk and reading or writing them touches few pages.
const SCHEMA = `
CREATE TABLE meta (name TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE versions (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE visits (
  seq INTEGER PRIMARY KEY, visit INTEGER NOT NULL UNIQUE, day INTEGER NOT NULL, started INTEGER NOT NULL, seen INTEGER NOT NULL,
  player INTEGER NOT NULL, known INTEGER NOT NULL, fresh INTEGER NOT NULL,
  version INTEGER NOT NULL, kind INTEGER NOT NULL, device INTEGER NOT NULL,
  browser INTEGER NOT NULL, card INTEGER NOT NULL, screen INTEGER NOT NULL,
  pixels INTEGER NOT NULL, site TEXT NOT NULL, tag TEXT NOT NULL,
  steps INTEGER NOT NULL, seconds INTEGER NOT NULL);
CREATE INDEX daily ON visits (day);
CREATE INDEX whose ON visits (player, day, kind, version);
CREATE TABLE hunts (
  seq INTEGER NOT NULL, n INTEGER NOT NULL, map INTEGER NOT NULL, ending INTEGER NOT NULL,
  weapon INTEGER NOT NULL, outside INTEGER NOT NULL, within INTEGER NOT NULL,
  idle INTEGER NOT NULL, plates INTEGER NOT NULL, moves BLOB NOT NULL, deaths BLOB NOT NULL,
  lowered INTEGER NOT NULL, drop_at INTEGER NOT NULL, PRIMARY KEY (seq, n)) WITHOUT ROWID;
CREATE TABLE places (
  seq INTEGER NOT NULL, place INTEGER NOT NULL, map INTEGER NOT NULL,
  pictures INTEGER NOT NULL, gaps BLOB NOT NULL, works BLOB NOT NULL, work INTEGER NOT NULL,
  longest_gap INTEGER NOT NULL, longest_work INTEGER NOT NULL,
  PRIMARY KEY (seq, place, map)) WITHOUT ROWID;
CREATE TABLE errors (seq INTEGER NOT NULL, what TEXT NOT NULL, PRIMARY KEY (seq, what))
  WITHOUT ROWID;
-- seen is the day of the latest visit, so that it is written once a day.
CREATE TABLE players (player INTEGER PRIMARY KEY, first INTEGER NOT NULL, seen INTEGER NOT NULL);
CREATE TABLE totals (
  day INTEGER NOT NULL, kind INTEGER NOT NULL, version TEXT NOT NULL, json TEXT NOT NULL,
  PRIMARY KEY (kind, version, day)) WITHOUT ROWID;`;

/** In a table of its own, so that an earlier version of the server can still use the file. */
const STARTS = `CREATE TABLE IF NOT EXISTS starts (
  seq INTEGER PRIMARY KEY, ready INTEGER NOT NULL, entering INTEGER NOT NULL)`;

/** When a visit first reached a step, in its own seconds. In a table of its own for the same reason. */
const TIMES = `CREATE TABLE IF NOT EXISTS times (
  seq INTEGER NOT NULL, step INTEGER NOT NULL, seconds INTEGER NOT NULL,
  PRIMARY KEY (seq, step)) WITHOUT ROWID`;

export interface TimeRow {
  seq: number;
  step: number;
  seconds: number;
}

/** Links with these tags are for our own hunts by hand, such as `?from=test`. */
const OWN_TAGS = ["test", "check"];
const OURS = `('${OWN_TAGS.join("', '")}')`;
/** Visits on days that are still open from before the server told our own hunts apart. */
const SORT = `UPDATE visits SET kind = 1 WHERE day > ? AND kind = 0 AND (tag IN ${OURS} OR
  known = 1 AND player IN (SELECT player FROM visits WHERE known = 1 AND tag IN ${OURS}))`;

export interface StartRow {
  seq: number;
  ready: number;
  entering: number;
}
export interface VisitRow {
  seq: number;
  visit: number;
  day: number;
  started: number;
  seen: number;
  player: number;
  /** 1 when `player` stands for a town, 0 when it is only the visit. */
  known: number;
  fresh: number;
  version: number;
  kind: number;
  device: number;
  browser: number;
  card: number;
  screen: number;
  pixels: number;
  site: string;
  tag: string;
  steps: number;
  seconds: number;
}
export interface HuntRow {
  seq: number;
  n: number;
  map: number;
  ending: number;
  weapon: number;
  outside: number;
  within: number;
  idle: number;
  plates: number;
  moves: Uint8Array;
  deaths: Uint8Array;
  lowered: number;
  drop_at: number;
}
export interface PlaceRow {
  seq: number;
  place: number;
  map: number;
  pictures: number;
  gaps: Uint8Array;
  works: Uint8Array;
  work: number;
  longest_gap: number;
  longest_work: number;
}

const scratch = new Uint8Array(256);
/**
 * Counts as bytes, seven bits in each, without the zeros at the end. This takes a little over half
 * the room of JSON, which decides whether 90 busy days fit below the ceiling.
 */
export function pack(counts: number[]) {
  let end = counts.length;
  while (end > 0 && counts[end - 1] === 0) end--;
  let at = 0;
  for (let i = 0; i < end; i++) {
    let c = counts[i];
    while (c > 127) {
      scratch[at++] = (c & 127) | 128;
      c >>>= 7;
    }
    scratch[at++] = c;
  }
  return scratch.slice(0, at);
}
export function unpack(bytes: Uint8Array, length: number) {
  const counts = new Array<number>(length).fill(0);
  let i = 0;
  let c = 0;
  let shift = 0;
  for (let at = 0; at < bytes.length; at++) {
    const b = bytes[at];
    c += (b & 127) * 2 ** shift;
    shift += 7;
    if (b > 127) continue;
    if (i < length) counts[i] = c;
    i++;
    c = shift = 0;
  }
  return counts;
}
const larger = (old: Uint8Array, counts: number[], length: number) =>
  pack(unpack(old, length).map((c, i) => Math.max(c, counts[i])));

/** Where two reports disagree on something that is no count, the same one wins in any order. */
const later = (a: string, b: string) => (a > b ? a : b);

export interface Arrival {
  report: Report;
  town: number | undefined;
  browser: Browser;
  machine: boolean;
  t: number;
}
interface Part<T> {
  was: T | null;
  row: T;
}
interface Parts {
  hunts: Part<HuntRow>[];
  places: Part<PlaceRow>[];
}
const added = <T>(parts: Part<T>[], time: (row: T) => number) =>
  parts.reduce((sum, { was, row }) => sum + time(row) - (was ? time(was) : 0), 0);
const shown = (p: PlaceRow) =>
  picturesOf(p.pictures, unpack(p.gaps, BUCKETS), unpack(p.works, BUCKETS));

type MayBegin = (isNew: boolean) => boolean;
export type Outcome = "kept" | "began" | "implausible" | "foreign" | "over" | "busy";

function writer<T extends object>(db: Database, table: string) {
  const info = db.query<{ name: string; pk: number }, []>(`PRAGMA table_info(${table})`).all();
  const names = info.map((c) => c.name);
  const keys = info.filter((c) => c.pk).map((c) => c.name);
  const rest = info
    .filter((c) => !c.pk && c.name !== "visit")
    .map((c) => `${c.name}=excluded.${c.name}`);
  const statement = db.query<unknown, Record<string, number | string | Uint8Array>>(
    `INSERT INTO ${table} (${names.join(",")}) VALUES (${names.map((n) => `$${n}`).join(",")})
     ON CONFLICT (${keys.join(",")}) DO UPDATE SET ${rest.join(",")}`,
  );
  return (row: T) => statement.run(row as Record<string, number | string | Uint8Array>);
}

/** SQLite moves changes from its second file into the main one after this many pages. */
const WAITING = 500;
/** Pages kept free inside the file for closing days. */
const SPARE = 1000;

function open(data: string, pages: number | undefined, ceiling: number) {
  const db = new Database(data, { create: true, strict: true });
  try {
    const tables = db
      .query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((r) => r.name);
    if (tables.length && !(tables.includes("meta") && tables.includes("visits")))
      throw new Foreign();
    db.run("PRAGMA journal_mode = WAL");
    db.run("PRAGMA synchronous = NORMAL");
    // The temporary folder of the server lives in its memory.
    db.run("PRAGMA temp_store = MEMORY");
    db.run("PRAGMA mmap_size = 0");
    db.run("PRAGMA cache_size = -8000");
    const { page_size } = db.query<{ page_size: number }, []>("PRAGMA page_size").get()!;
    db.run(`PRAGMA wal_autocheckpoint = ${WAITING}`);
    db.run(`PRAGMA journal_size_limit = ${WAITING * page_size}`);
    // Room for the second file stays free below the ceiling.
    const most = pages ?? Math.floor(ceiling / page_size) - 2 * WAITING;
    // And a little room inside it, so that a full file can still close and forget old days.
    const spare = pages === undefined ? SPARE : 0;
    db.run(`PRAGMA max_page_count = ${most - spare}`);
    return { db, empty: tables.length === 0, most, spare };
  } catch (error) {
    db.close();
    throw error;
  }
}
/** A database that holds something else, such as towns. */
export class Foreign extends Error {}

export class Store {
  readonly db: Database;
  private readonly room: { most: number; spare: number };
  private readonly secret: Buffer;
  private readonly before: number;
  private readonly versions = new Map<string, number>();
  private readonly names = new Map<number, string>();
  private closed: number;
  private readonly q;
  private readonly whole: (a: Arrival, mayBegin: MayBegin) => [Outcome, number?];
  /** The visit of the report kept last. */
  latest!: VisitRow;

  constructor(data: string, townsBefore: number, ceiling: number, pages?: number, mayWrite = true) {
    const { db, empty, most, spare } = open(data, pages, ceiling);
    this.room = { most, spare };
    this.db = db;
    try {
      if (empty && !mayWrite) throw new Error("No room to begin");
      if (empty)
        db.transaction(() => {
          db.run(SCHEMA);
          const put = db.query("INSERT INTO meta VALUES (?, ?)");
          put.run("secret", randomBytes(32).toString("hex"));
          put.run("before", String(townsBefore));
          put.run("closed", String(-1_000_000));
        })();
      db.run(STARTS);
      db.run(TIMES);
      this.q = this.prepare();
      this.secret = Buffer.from(this.meta("secret"), "hex");
      this.before = Number(this.meta("before"));
      this.closed = Number(this.meta("closed"));
      db.query(SORT).run(this.closed);
      if (this.secret.length !== 32 || !Number.isInteger(this.before))
        throw new Error("The settings of the numbers are damaged");
      for (const { id, name } of db
        .query<{ id: number; name: string }, []>("SELECT id, name FROM versions")
        .all())
        this.remember(id, name);
      this.whole = db.transaction((a: Arrival, may: MayBegin) => this.merge(a, may));
    } catch (error) {
      db.close();
      throw error;
    }
  }

  private prepare() {
    const { db } = this;
    return {
      meta: db.query<{ value: string }, [string]>("SELECT value FROM meta WHERE name = ?"),
      setMeta: db.query("INSERT OR REPLACE INTO meta VALUES (?, ?)"),
      addVersion: db.query<{ id: number }, [string]>(
        "INSERT INTO versions (name) VALUES (?) RETURNING id",
      ),
      visit: db.query<VisitRow, [number]>("SELECT * FROM visits WHERE visit = ?"),
      putVisit: writer<VisitRow>(db, "visits"),
      lastSeq: db.query<{ seq: number }, []>("SELECT COALESCE(MAX(seq), 0) AS seq FROM visits"),
      hunt: db.query<HuntRow, [number, number]>("SELECT * FROM hunts WHERE seq = ? AND n = ?"),
      putHunt: writer<HuntRow>(db, "hunts"),
      fought: db.query<{ sum: number }, [number]>(
        "SELECT COALESCE(SUM(outside + within), 0) AS sum FROM hunts WHERE seq = ?",
      ),
      drawn: db.query<{ sum: number }, [number]>(
        "SELECT COALESCE(SUM(pictures), 0) AS sum FROM places WHERE seq = ?",
      ),
      place: db.query<PlaceRow, [number, number, number]>(
        "SELECT * FROM places WHERE seq = ? AND place = ? AND map = ?",
      ),
      putPlace: writer<PlaceRow>(db, "places"),
      putStart: db.query(
        `INSERT INTO starts VALUES (?, ?, ?) ON CONFLICT (seq) DO UPDATE SET
          ready = MAX(ready, excluded.ready), entering = MAX(entering, excluded.entering)`,
      ),
      // The first time stays.
      putTime: db.query("INSERT OR IGNORE INTO times VALUES (?, ?, ?)"),
      errors: db.query<{ what: string }, [number]>("SELECT what FROM errors WHERE seq = ?"),
      addError: db.query("INSERT OR IGNORE INTO errors VALUES (?, ?)"),
      dropError: db.query("DELETE FROM errors WHERE seq = ? AND what = ?"),
      player: db.query<{ first: number; seen: number }, [number]>(
        "SELECT first, seen FROM players WHERE player = ?",
      ),
      ours: db.query<{ seq: number }, [number]>(
        `SELECT seq FROM visits WHERE player = ? AND known = 1 AND tag IN ${OURS} LIMIT 1`,
      ),
      putPlayer: db.query("INSERT OR REPLACE INTO players VALUES (?, ?, ?)"),
      dropPlayer: db.query("DELETE FROM players WHERE player = ?"),
      unmark: db.query("UPDATE visits SET fresh = 0 WHERE player = ? AND day = ? AND known = 1"),
    };
  }

  meta(name: string) {
    const row = this.q.meta.get(name);
    if (!row) throw new Error("The settings of the numbers are damaged");
    return row.value;
  }
  /** The last day whose totals are written. */
  get closedDay() {
    return this.closed;
  }
  closeDay(day: number, write: () => void) {
    const { most, spare } = this.room;
    if (spare) this.db.run(`PRAGMA max_page_count = ${most}`);
    try {
      this.db.transaction(() => {
        write();
        this.q.setMeta.run("closed", String(day));
      })();
      this.closed = day;
    } finally {
      if (spare) this.db.run(`PRAGMA max_page_count = ${most - spare}`);
    }
  }

  /** Merges a report into what is known, all of it or nothing. */
  keep(a: Arrival, mayBegin: MayBegin) {
    const [outcome, added] = this.whole(a, mayBegin);
    if (added !== undefined) this.remember(added, a.report.version);
    return outcome;
  }

  private remember(id: number, name: string) {
    this.versions.set(name, id);
    this.names.set(id, name);
  }
  knows(version: string) {
    return this.versions.has(version);
  }
  versionId(version: string) {
    return this.versions.get(version);
  }
  versionName(id: number) {
    return this.names.get(id) ?? "unknown";
  }
  versionNames() {
    return [...this.versions.keys()];
  }

  playerOf(town: number) {
    return createHmac("sha256", this.secret).update(String(town)).digest().readUIntBE(0, 6);
  }

  /** Writes down that this player was here on `day`, and says whether that is their first day. */
  private meet(player: number, town: number | undefined, day: number) {
    const old = this.q.player.get(player);
    const first = Math.min(old?.first ?? day, day);
    // A visit of yesterday that shows its town only today moves the first day back.
    if (old && day < old.first) this.q.unmark.run(player, old.first);
    if (!old || day < old.first || day > old.seen)
      this.q.putPlayer.run(player, first, Math.max(old?.seen ?? day, day));
    return first === day && (town === undefined || town > this.before) ? 1 : 0;
  }

  private merge(a: Arrival, mayBegin: MayBegin): [Outcome, number?] {
    const { report: r, town, t } = a;
    const old = this.q.visit.get(r.visit);
    const player = town === undefined ? undefined : this.playerOf(town);
    if (old?.known && player !== undefined && player !== old.player) return ["foreign"];
    if (old && (t - old.started > LONGEST_VISIT * 1000 || old.day <= this.closed)) return ["over"];
    const parts = this.parts(r, old);
    const before = old ? 0 : lasted(r);
    if (old ? !this.fits(r, old, parts, t) : !canHaveLasted(before)) return ["implausible"];
    const isNew = !this.versions.has(r.version);
    if ((!old || isNew) && !mayBegin(isNew)) return ["busy"];

    let version = this.versions.get(r.version);
    if (version === undefined) version = this.q.addVersion.get(r.version)!.id;
    const row = old
      ? this.joined(old, a, version, player)
      : this.first(a, version, player, t - Math.ceil(before) * 1000);
    this.q.putVisit(row);
    this.latest = row;
    for (const h of parts.hunts) this.q.putHunt({ ...h.row, seq: row.seq });
    for (const p of parts.places) this.q.putPlace({ ...p.row, seq: row.seq });
    if (r.ready || r.entering) this.q.putStart.run(row.seq, r.ready, r.entering);
    const news = r.steps & ~(old?.steps ?? 0);
    for (const [step, seconds] of r.times.entries())
      if (seconds >= 0 && news & (1 << step)) this.q.putTime.run(row.seq, step, seconds);
    if (r.errors.length) this.errors(row.seq, r.errors);
    return [old ? "kept" : "began", isNew ? version : undefined];
  }

  private parts(r: Report, old: VisitRow | null): Parts {
    const seq = old?.seq ?? 0;
    return {
      hunts: r.hunts.map((h) => {
        const was = old && this.q.hunt.get(seq, h.n);
        return { was, row: this.hunt(seq, h, was) };
      }),
      places: r.places.map((p) => {
        const was = old && this.q.place.get(seq, PLACES.indexOf(p.place), p.map);
        return { was, row: this.place(seq, p, was) };
      }),
    };
  }

  /**
   * A report may add what fits into the time since the last one. Beyond that it may still use time
   * of the visit that no report claimed, because parts that did not fit come in a later report.
   */
  private fits(r: Report, old: VisitRow, { hunts, places }: Parts, t: number) {
    const room = Math.max(0, t - old.seen) / 1000 + SLACK;
    const whole = Math.max(0, t - old.started) / 1000 + SLACK;
    const fits = (added: number, spare: number, total: () => number) =>
      added <= room + spare || total() <= whole + spare;
    if (r.seconds - old.seconds > room && r.seconds > whole) return false;
    if (!stepsFit(r.steps, whole)) return false;
    if (hunts.some(({ was, row }) => row.idle - (was?.idle ?? 0) > room && row.idle > whole))
      return false;
    const fight = added(hunts, fought);
    const pictures = added(places, (p) => drawn(shown(p)));
    // Each hunt rounds its own seconds.
    return (
      fits(fight, hunts.length, () => this.q.fought.get(old.seq)!.sum + fight) &&
      fits(pictures, 0, () => drawn(this.q.drawn.get(old.seq)!.sum) + pictures)
    );
  }

  /** Whoever came by one of our own links once is one of us, also when they come back without it. */
  private kind({ report, machine }: Arrival, player: number | undefined) {
    const isOurs =
      OWN_TAGS.includes(report.tag) || (player !== undefined && !!this.q.ours.get(player));
    return machine || isOurs ? 1 : PLAYERS.indexOf(report.player);
  }

  private first(
    a: Arrival,
    version: number,
    player: number | undefined,
    started: number,
  ): VisitRow {
    const { report: r, t } = a;
    const day = dayOf(t);
    return {
      seq: this.q.lastSeq.get()!.seq + 1,
      visit: r.visit,
      day,
      started,
      seen: t,
      player: player ?? r.visit,
      known: player === undefined ? 0 : 1,
      fresh: this.meet(player ?? r.visit, a.town, day),
      version,
      kind: this.kind(a, player),
      device: DEVICES.indexOf(r.device),
      browser: BROWSERS.indexOf(a.browser),
      card: CARDS.indexOf(r.card),
      screen: r.screen,
      pixels: r.pixels,
      site: r.site,
      tag: r.tag,
      steps: r.steps,
      seconds: r.seconds,
    };
  }

  private joined(old: VisitRow, a: Arrival, version: number, player: number | undefined) {
    const { report: r, t } = a;
    const row: VisitRow = {
      ...old,
      seen: Math.max(old.seen, t),
      version:
        later(this.versionName(old.version), r.version) === r.version ? version : old.version,
      kind: Math.max(old.kind, this.kind(a, player)),
      device: Math.max(old.device, DEVICES.indexOf(r.device)),
      browser: Math.max(old.browser, BROWSERS.indexOf(a.browser)),
      card: Math.max(old.card, CARDS.indexOf(r.card)),
      screen: Math.max(old.screen, r.screen),
      pixels: Math.max(old.pixels, r.pixels),
      site: later(old.site, r.site),
      tag: later(old.tag, r.tag),
      steps: old.steps | r.steps,
      seconds: Math.max(old.seconds, r.seconds),
    };
    if (!old.known && player !== undefined) {
      this.q.dropPlayer.run(old.player);
      row.player = player;
      row.known = 1;
      row.fresh = this.meet(player, a.town, old.day);
    }
    return row;
  }

  private hunt(seq: number, h: HuntReport, old: HuntRow | null): HuntRow {
    const row: HuntRow = {
      seq,
      n: h.n,
      map: h.map,
      ending: ENDINGS.indexOf(h.ending),
      weapon: WEAPONS.indexOf(h.weapon as (typeof WEAPONS)[number]),
      outside: h.outside,
      within: h.within,
      idle: h.idle,
      plates: h.plates,
      moves: pack(h.moves),
      deaths: pack(h.deaths),
      lowered: h.lowered,
      drop_at: h.firstDrop,
    };
    if (!old) return row;
    return {
      seq,
      n: h.n,
      map: Math.max(old.map, row.map),
      ending: Math.max(old.ending, row.ending),
      weapon: Math.max(old.weapon, row.weapon),
      outside: Math.max(old.outside, row.outside),
      within: Math.max(old.within, row.within),
      idle: Math.max(old.idle, row.idle),
      plates: Math.max(old.plates, row.plates),
      moves: larger(old.moves, h.moves, MOVES.length),
      deaths: larger(old.deaths, h.deaths, KILLERS.length),
      lowered: Math.max(old.lowered, row.lowered),
      drop_at: Math.max(old.drop_at, row.drop_at),
    };
  }

  private place(seq: number, p: PlaceReport, old: PlaceRow | null): PlaceRow {
    const place = PLACES.indexOf(p.place);
    if (!old)
      return {
        seq,
        place,
        map: p.map,
        pictures: p.pictures,
        gaps: pack(p.gaps),
        works: pack(p.works),
        work: p.work,
        longest_gap: p.longestGap,
        longest_work: p.longestWork,
      };
    return {
      seq,
      place,
      map: p.map,
      pictures: Math.max(old.pictures, p.pictures),
      gaps: larger(old.gaps, p.gaps, BUCKETS),
      works: larger(old.works, p.works, BUCKETS),
      work: Math.max(old.work, p.work),
      longest_gap: Math.max(old.longest_gap, p.longestGap),
      longest_work: Math.max(old.longest_work, p.longestWork),
    };
  }

  private errors(seq: number, errors: string[]) {
    const old = this.q.errors.all(seq).map((e) => e.what);
    const all = [...new Set([...old, ...errors])].sort();
    for (const what of all.slice(0, MOST_ERRORS)) this.q.addError.run(seq, what);
    for (const what of all.slice(MOST_ERRORS)) this.q.dropError.run(seq, what);
  }

  /** Bytes in use, without the pages that deleting set free. */
  size() {
    const read = (name: string) =>
      Number(Object.values(this.db.query<object, []>(`PRAGMA ${name}`).get()!)[0]);
    return (read("page_count") - read("freelist_count")) * read("page_size");
  }

  close() {
    this.db.close();
  }
}
