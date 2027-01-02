import {
  ENDINGS,
  KILLERS,
  MOVES,
  PLACES,
  PLAYERS,
  ROAD,
  STEPS,
  VISITS,
} from "../src/numbers/format";
import { BUCKETS } from "./numbers-check";
import { MINUTE } from "./numbers-days";
import {
  type HuntRow,
  type PlaceRow,
  type StartRow,
  type Store,
  type TimeRow,
  unpack,
  type VisitRow,
} from "./numbers-store";
import {
  addTo,
  type Counts,
  noLand,
  noSpeed,
  noTotals,
  rateOf,
  spanOf,
  spans,
  startOf,
  type Totals,
  trim,
} from "./numbers-totals";

export type Kind = (typeof PLAYERS)[number];
/** A hunt still going after this long without a report was left. */
const LEFT = 10 * MINUTE;
const PIECE = 100;
const WON = new Set<number>([ENDINGS.indexOf("take"), ENDINGS.indexOf("spare")]);

/** Work that pauses now and then, so that other requests get their turn. */
export type Work<T> = Generator<void, T, void>;
const SLICE = 2;

export async function gently<T>(work: Work<T>, rest?: () => number): Promise<T> {
  let since = performance.now();
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() - since < SLICE) continue;
    const pause = rest?.() ?? 0;
    await new Promise((go) => (pause ? setTimeout(go, pause) : setImmediate(go)));
    since = performance.now();
  }
}
export function atOnce<T>(work: Work<T>): T {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

const bump = (counts: Counts, name: string) => {
  counts[name] = (counts[name] ?? 0) + 1;
};

interface Seen {
  steps: number;
  seconds: number;
  /** Seconds of the visits before the latest one. */
  before: number;
  /** When each step was first reached, by its number. */
  times: Map<number, number>;
  fresh: boolean;
  errors?: Set<string>;
}

class Tally {
  readonly totals = noTotals();
  private readonly seen = new Map<number, Seen>();

  visit(v: VisitRow): Seen {
    const t = this.totals;
    t.visits++;
    t.seconds += v.seconds;
    t.devices[v.device]++;
    t.browsers[v.browser]++;
    t.cards[v.card]++;
    t.screens[rateOf(v.screen)]++;
    bump(t.sites.top, v.site);
    if (v.tag) bump(t.tags.top, v.tag);
    let seen = this.seen.get(v.player);
    if (!seen) {
      seen = { steps: 1, seconds: 0, before: 0, times: new Map(), fresh: false };
      this.seen.set(v.player, seen);
    }
    seen.steps |= v.steps;
    seen.before = seen.seconds;
    seen.seconds += v.seconds;
    if (v.fresh) seen.fresh = true;
    return seen;
  }

  hunt(h: HuntRow, moves: number[], deaths: number[], gone: boolean) {
    const t = this.totals;
    t.hunts++;
    addTo(t.moves, moves);
    t.weapons[h.weapon]++;
    t.outside += h.outside;
    t.within += h.within;
    t.idle += h.idle;
    t.plates += h.plates;
    if (h.lowered > 0) {
      t.lowered++;
      t.drops[spanOf(h.drop_at)]++;
    }
    t.lands[h.map] ??= noLand();
    const land = t.lands[h.map];
    land.started++;
    land.endings[h.ending]++;
    if (h.ending === 0 && gone) land.left++;
    if (WON.has(h.ending)) land.won[spanOf(h.outside + h.within)]++;
    addTo(land.deaths, deaths);
  }

  start({ ready, entering }: StartRow) {
    if (ready) this.totals.ready[startOf(ready)]++;
    if (entering) this.totals.entering[startOf(entering)]++;
  }

  time({ times, before }: Seen, { step, seconds }: TimeRow) {
    if (!times.has(step)) times.set(step, before + seconds);
  }

  place(key: string, p: PlaceRow, gaps: number[], works: number[]) {
    this.totals.places[key] ??= noSpeed();
    const s = this.totals.places[key];
    s.pictures += p.pictures;
    s.work += p.work;
    addTo(s.gaps, gaps);
    addTo(s.works, works);
    s.longestGap = Math.max(s.longestGap, p.longest_gap);
    s.longestWork = Math.max(s.longestWork, p.longest_work);
  }

  error(seen: Seen, key: string) {
    this.totals.errors[key] ??= [0, 0];
    const counts = this.totals.errors[key];
    counts[0]++;
    seen.errors ??= new Set();
    if (seen.errors.has(key)) return;
    seen.errors.add(key);
    counts[1]++;
  }

  done(): Totals {
    const t = this.totals;
    for (const { steps, seconds, times, fresh } of this.seen.values()) {
      t.players++;
      t.played[spanOf(seconds)]++;
      if (!fresh) continue;
      t.fresh++;
      let highest = 0;
      for (let i = 0; i < STEPS.length; i++)
        if (steps & (1 << i)) {
          t.reached[i]++;
          if (i < ROAD) highest = i;
        }
      for (const [step, after] of times) {
        t.reachedAfter[step] ??= spans();
        t.reachedAfter[step][spanOf(after)]++;
      }
      t.stopped[highest]++;
      t.stoppedAfter[highest] ??= spans();
      t.stoppedAfter[highest][spanOf(seconds)]++;
    }
    return trim(t);
  }
}

export interface Counted {
  kind: number;
  version: string;
  totals: Totals;
}

const SPAN = "SELECT seq FROM visits WHERE day = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3";
function readers({ db }: Store) {
  type Args = [number, number, number];
  const of = <T>(table: string) =>
    db.query<T, Args>(
      `SELECT c.* FROM (${SPAN}) v CROSS JOIN ${table} c ON c.seq = v.seq ORDER BY v.seq`,
    );
  return {
    visits: db.query<VisitRow, Args>(
      "SELECT * FROM visits WHERE day = ?1 AND seq > ?2 ORDER BY seq LIMIT ?3",
    ),
    hunts: of<HuntRow>("hunts"),
    places: of<PlaceRow>("places"),
    starts: of<StartRow>("starts"),
    times: of<TimeRow>("times"),
    errors: of<{ seq: number; what: string }>("errors"),
  };
}

/** Hands out the rows that belong to each visit, when both come in the same order. */
function along<T extends { seq: number }>(rows: T[]) {
  let i = 0;
  return (seq: number, each: (row: T) => void) => {
    while (i < rows.length && rows[i].seq <= seq) {
      if (rows[i].seq === seq) each(rows[i]);
      i++;
    }
  };
}

/** Goes through the rows of one day once and fills every tally that `pick` names for a visit. */
function* count(store: Store, day: number, t: number, pick: (v: VisitRow) => Tally[]): Work<void> {
  const read = readers(store);
  let after = 0;
  for (;;) {
    const visits = read.visits.all(day, after, PIECE);
    if (!visits.length) return;
    const hunts = along(read.hunts.all(day, after, PIECE));
    const places = along(read.places.all(day, after, PIECE));
    const starts = along(read.starts.all(day, after, PIECE));
    const times = along(read.times.all(day, after, PIECE));
    const errors = along(read.errors.all(day, after, PIECE));
    for (const v of visits) {
      const tallies = pick(v);
      if (!tallies.length) continue;
      const seen = tallies.map((tally) => tally.visit(v));
      const gone = t - v.seen >= LEFT;
      hunts(v.seq, (h) => {
        const moves = unpack(h.moves, MOVES.length);
        const deaths = unpack(h.deaths, KILLERS.length);
        for (const tally of tallies) tally.hunt(h, moves, deaths, gone);
      });
      places(v.seq, (p) => {
        const key = `${PLACES[p.place]} ${p.map}`;
        const gaps = unpack(p.gaps, BUCKETS);
        const works = unpack(p.works, BUCKETS);
        for (const tally of tallies) tally.place(key, p, gaps, works);
      });
      starts(v.seq, (s) => {
        for (const tally of tallies) tally.start(s);
      });
      times(v.seq, (s) => {
        for (const [i, tally] of tallies.entries()) tally.time(seen[i], s);
      });
      errors(v.seq, ({ what }) => {
        const key = `${store.versionName(v.version)}|${what}`;
        for (const [i, tally] of tallies.entries()) tally.error(seen[i], key);
      });
    }
    if (visits.length < PIECE) return;
    after = visits[visits.length - 1].seq;
    yield;
  }
}

/** The totals of one day from its rows. Version '' stands for all versions together. */
export function* totalsOf(store: Store, day: number, kind: Kind, version: string, t: number) {
  const k = PLAYERS.indexOf(kind);
  const id = store.versionId(version);
  const tally = new Tally();
  const only = [tally];
  if (version === "" || id !== undefined)
    yield* count(store, day, t, (v) =>
      v.kind === k && (version === "" || v.version === id) ? only : [],
    );
  return tally.done();
}

/** The same for every kind and version of a day, in one pass. */
export function* allTotalsOf(store: Store, day: number, t: number): Work<Counted[]> {
  const tallies = new Map<string, { kind: number; version: string; tally: Tally }>();
  const pairs = new Map<string, Tally[]>();
  const get = (kind: number, version: string) => {
    const key = `${kind}|${version}`;
    let found = tallies.get(key);
    if (!found) {
      found = { kind, version, tally: new Tally() };
      tallies.set(key, found);
    }
    return found.tally;
  };
  yield* count(store, day, t, (v) => {
    const key = `${v.kind}|${v.version}`;
    let pair = pairs.get(key);
    if (!pair) {
      pair = [get(v.kind, ""), get(v.kind, store.versionName(v.version))];
      pairs.set(key, pair);
    }
    return pair;
  });
  const all: Counted[] = [];
  for (const { kind, version, tally } of tallies.values()) {
    all.push({ kind, version, totals: tally.done() });
    yield;
  }
  return all;
}

const SLICES = 512;

/** How many different players came on these days. */
export function* playersIn(
  store: Store,
  from: number,
  to: number,
  kind: Kind,
  version: string,
): Work<number> {
  const id = version === "" ? -1 : store.versionId(version);
  if (id === undefined) return 0;
  const k = PLAYERS.indexOf(kind);
  const slice = store.db.query<{ n: number }, number[]>(
    `SELECT COUNT(DISTINCT player) AS n FROM visits INDEXED BY whose
     WHERE player >= ? AND player < ? AND day BETWEEN ? AND ? AND kind = ? AND (? < 0 OR version = ?)`,
  );
  const width = VISITS / SLICES;
  let n = 0;
  for (let i = 0; i < SLICES; i++) {
    n += slice.get(i * width, (i + 1) * width, from, to, k, id, id)!.n;
    yield;
  }
  return n;
}
