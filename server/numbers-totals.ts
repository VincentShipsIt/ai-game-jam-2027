import { CARDS, DEVICES, ENDINGS, KILLERS, MOVES, STEPS, WEAPONS } from "../src/numbers/format";
import { BROWSERS, BUCKETS } from "./numbers-check";

/** Edges of the spans of time, in seconds. One more count holds everything longer. */
export const SPANS = [
  10, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 420, 480, 600, 720, 900, 1200, 1500, 1800, 2400,
  3000, 3600, 5400, 7200, 10800, 14400, 21600,
];
/** Edges for the start of the game, in milliseconds. */
export const STARTS = [
  250, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10_000, 15_000, 20_000, 30_000, 60_000,
];
/** Pictures a second of common screens. 0 is unknown. */
export const RATES = [0, 30, 50, 60, 75, 90, 100, 120, 144, 165, 180, 200, 240, 300, 360, 480];
export const MOST_NAMED = 50;

export type Counts = Record<string, number>;
/** The largest names and the sum of all others. */
export interface Named {
  top: Counts;
  other: number;
}
export interface Land {
  started: number;
  endings: number[];
  /** Hunts still going whose visit was not heard of for a while. */
  left: number;
  won: number[];
  deaths: number[];
}
export interface Speed {
  pictures: number;
  gaps: number[];
  works: number[];
  work: number;
  longestGap: number;
  longestWork: number;
}

/**
 * Everything counted on one day or on many. All of it adds up, except the two longest times, of
 * which the longer stays. `players` of several days are player days.
 */
export interface Totals {
  players: number;
  fresh: number;
  visits: number;
  seconds: number;
  hunts: number;
  /** How long each player played on a day. */
  played: number[];
  reached: number[];
  stopped: number[];
  /** How long new players had played when they got no further, by the number of their last step. */
  stoppedAfter: Record<string, number[]>;
  /** How long new players had played when they first reached a step, by its number. */
  reachedAfter: Record<string, number[]>;
  moves: number[];
  weapons: number[];
  outside: number;
  within: number;
  idle: number;
  plates: number;
  lands: Record<string, Land>;
  sites: Named;
  tags: Named;
  devices: number[];
  browsers: number[];
  cards: number[];
  screens: number[];
  places: Record<string, Speed>;
  lowered: number;
  drops: number[];
  /** Visits by how long the first picture took, and the first one after pressing play. */
  ready: number[];
  entering: number[];
  /** By version and error: in how many visits, and of how many players. */
  errors: Record<string, number[]>;
}

export const zeros = (n: number) => new Array<number>(n).fill(0);
export const sum = (counts: readonly number[]) => {
  let s = 0;
  for (const c of counts) s += c;
  return s;
};
const none = <T>(): Record<string, T> => Object.create(null);
export const spans = () => zeros(SPANS.length + 1);

export const noLand = (): Land => ({
  started: 0,
  endings: zeros(ENDINGS.length),
  left: 0,
  won: spans(),
  deaths: zeros(KILLERS.length),
});
export const noSpeed = (): Speed => ({
  pictures: 0,
  gaps: zeros(BUCKETS),
  works: zeros(BUCKETS),
  work: 0,
  longestGap: 0,
  longestWork: 0,
});
export const noTotals = (): Totals => ({
  players: 0,
  fresh: 0,
  visits: 0,
  seconds: 0,
  hunts: 0,
  played: spans(),
  reached: zeros(STEPS.length),
  stopped: zeros(STEPS.length),
  stoppedAfter: none(),
  reachedAfter: none(),
  moves: zeros(MOVES.length),
  weapons: zeros(WEAPONS.length),
  outside: 0,
  within: 0,
  idle: 0,
  plates: 0,
  lands: none(),
  sites: { top: none(), other: 0 },
  tags: { top: none(), other: 0 },
  devices: zeros(DEVICES.length),
  browsers: zeros(BROWSERS.length),
  cards: zeros(CARDS.length),
  screens: zeros(RATES.length),
  places: none(),
  lowered: 0,
  drops: spans(),
  ready: zeros(STARTS.length + 1),
  entering: zeros(STARTS.length + 1),
  errors: none(),
});

function below(edges: readonly number[], value: number) {
  let i = 0;
  while (i < edges.length && value > edges[i]) i++;
  return i;
}
export const spanOf = (seconds: number) => below(SPANS, seconds);
export const startOf = (ms: number) => below(STARTS, ms);
export function rateOf(rate: number) {
  if (rate === 0) return 0;
  let best = 1;
  for (let i = 2; i < RATES.length; i++)
    if (Math.abs(RATES[i] - rate) < Math.abs(RATES[best] - rate)) best = i;
  return best;
}

/** The count in which this share of all is reached, or -1 without any. */
export function shareAt(counts: readonly number[], share: number) {
  const all = sum(counts);
  if (all === 0) return -1;
  const goal = Math.ceil(all * share - 1e-9);
  let seen = 0;
  for (let i = 0; i < counts.length; i++) {
    seen += counts[i];
    if (seen >= goal) return i;
  }
  return counts.length - 1;
}

export function addTo(into: number[], from: readonly number[]) {
  for (let i = 0; i < from.length; i++) into[i] = (into[i] ?? 0) + from[i];
}

type Tree = { [key: string]: Tree | number | number[] };
function add(into: Tree, from: Tree) {
  for (const key of Object.keys(from)) {
    const value = from[key];
    const mine = into[key];
    if (typeof value === "number") {
      const old = typeof mine === "number" ? mine : 0;
      into[key] = old + value;
    } else if (Array.isArray(value)) {
      if (Array.isArray(mine)) addTo(mine, value);
      else into[key] = value.slice();
    } else if (value && typeof value === "object") {
      const branch = (mine as Tree | undefined) ?? none<Tree>();
      into[key] = branch;
      add(branch, value);
    }
  }
}

/** Largest first. Equal ones keep the order of their names. */
export const ranked = <T>(all: Record<string, T>, size: (v: T) => number) =>
  Object.entries(all).sort(([a, x], [b, y]) => size(y) - size(x) || (a < b ? -1 : a > b ? 1 : 0));

export function largest({ top, other }: Named, most = MOST_NAMED): Named {
  const kept: Named = { top: none(), other };
  for (const [i, [name, count]] of ranked(top, (c) => c).entries())
    if (i < most) kept.top[name] = count;
    else kept.other += count;
  return kept;
}

/** Adds `from` to `into` and gives `into` back. */
export function merge(into: Totals, from: Totals): Totals {
  return trim(gather(into, from));
}

/** Like `merge`, but keeps every name, so that the order of many days does not matter. */
export function gather(into: Totals, from: Totals): Totals {
  const longest = Object.entries(from.places ?? {}).map(([key, p]) => {
    const mine = into.places[key];
    return [
      key,
      Math.max(mine?.longestGap ?? 0, p.longestGap ?? 0),
      Math.max(mine?.longestWork ?? 0, p.longestWork ?? 0),
    ] as const;
  });
  add(into as unknown as Tree, from as unknown as Tree);
  for (const [key, gap, work] of longest)
    Object.assign(into.places[key], { longestGap: gap, longestWork: work });
  for (const land of Object.values(into.lands)) fill(land, noLand());
  for (const speed of Object.values(into.places)) fill(speed, noSpeed());
  for (const list of [into.stoppedAfter, into.reachedAfter])
    for (const after of Object.values(list)) while (after.length <= SPANS.length) after.push(0);
  return into;
}

export function trim(t: Totals): Totals {
  t.sites = largest(t.sites);
  t.tags = largest(t.tags);
  const errors = ranked(t.errors, (e) => e[0]);
  if (errors.length > MOST_NAMED) {
    t.errors = none();
    for (const [name, counts] of errors.slice(0, MOST_NAMED)) t.errors[name] = counts;
  }
  return t;
}

function fill<T extends object>(into: T, shape: T) {
  const target = into as Record<string, unknown>;
  for (const [key, value] of Object.entries(shape)) {
    const mine = target[key];
    if (mine === undefined) target[key] = value;
    else if (Array.isArray(mine) && Array.isArray(value))
      while (mine.length < value.length) mine.push(0);
  }
}

/** Without zeros, which are most of it on a quiet day. */
function sparse(value: unknown): unknown {
  if (typeof value === "number") return value || undefined;
  if (Array.isArray(value)) {
    let end = value.length;
    while (end > 0 && value[end - 1] === 0) end--;
    return end ? value.slice(0, end) : undefined;
  }
  const out: Record<string, unknown> = none();
  let any = false;
  for (const [key, inner] of Object.entries(value as object)) {
    const kept = sparse(inner);
    if (kept === undefined) continue;
    out[key] = kept;
    any = true;
  }
  return any ? out : undefined;
}

export const writeTotals = (t: Totals) => JSON.stringify(sparse(t) ?? {});
export const grow = (saved: unknown) => merge(noTotals(), saved as Totals);
export const readTotals = (json: string) => grow(JSON.parse(json));
