import {
  CARDS,
  DEVICES,
  EDGES,
  ENDINGS,
  ERROR,
  type HuntReport,
  KILLERS,
  MOST_ERRORS,
  MOST_HUNTS,
  LONGEST_START as MOST_START,
  MOVES,
  PLACES,
  PLAYERS,
  type PlaceReport,
  REPORT_LIMIT,
  type Report,
  SITE,
  STEPS,
  type StepName,
  TAG,
  VERSION,
  VISITS,
  WEAPONS,
} from "../src/numbers/format";
import { LANDS } from "../src/sim/round";

/** Seconds of leeway for clocks and for reports on their way. */
export const SLACK = 60;
/** The browser begins a new visit after this many seconds. */
export const LONGEST_START = 20 * 3600;
export const LONGEST_VISIT = 24 * 3600;
const MOST_SECONDS = LONGEST_VISIT + SLACK;
const MOST_MS = MOST_SECONDS * 1000;
/** Faster than any screen, so more pictures than this a second were not drawn. */
const MOST_RATE = 1000;
const MOST_PICTURES = MOST_SECONDS * MOST_RATE;
const MAPS = LANDS.length;
export const BUCKETS = EDGES.length + 1;

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

type Fields = Record<string, unknown>;

const REPORT_KEYS = [
  "format",
  "visit",
  "version",
  "player",
  "device",
  "card",
  "screen",
  "pixels",
  "site",
  "tag",
  "steps",
  "times",
  "seconds",
  "ready",
  "entering",
  "hunts",
  "places",
  "errors",
] satisfies (keyof Report)[];
const HUNT_KEYS = [
  "n",
  "map",
  "ending",
  "weapon",
  "outside",
  "within",
  "idle",
  "plates",
  "moves",
  "deaths",
  "lowered",
  "firstDrop",
] satisfies (keyof HuntReport)[];
const PLACE_KEYS = [
  "place",
  "map",
  "pictures",
  "gaps",
  "works",
  "work",
  "longestGap",
  "longestWork",
] satisfies (keyof PlaceReport)[];

function exactly(value: unknown, keys: readonly string[]): value is Fields {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}
const whole = (value: unknown, most: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most;
const oneOf = (list: readonly string[], value: unknown) =>
  typeof value === "string" && list.includes(value);
const fits = (shape: RegExp, value: unknown) => typeof value === "string" && shape.test(value);
const fitsOrEmpty = (shape: RegExp, value: unknown) => value === "" || fits(shape, value);
/** Names are only ever added at the end, so a tab from before an update sends a shorter list. */
const counts = (value: unknown, length: number, most: number, least = length) =>
  Array.isArray(value) &&
  value.length >= least &&
  value.length <= length &&
  value.every((v) => whole(v, most));
const filled = (values: number[], length: number) =>
  values.concat(new Array<number>(length - values.length).fill(0));
const list = <T>(value: unknown, most: number, each: (v: unknown) => v is T): value is T[] =>
  Array.isArray(value) && value.length <= most && value.every(each);
const once = (keys: (string | number)[]) => new Set(keys).size === keys.length;

function isHunt(h: unknown): h is HuntReport {
  return (
    exactly(h, HUNT_KEYS) &&
    whole(h.n, MOST_HUNTS - 1) &&
    whole(h.map, MAPS - 1) &&
    oneOf(ENDINGS, h.ending) &&
    oneOf(WEAPONS, h.weapon) &&
    [h.outside, h.within, h.idle, h.firstDrop].every((s) => whole(s, MOST_SECONDS)) &&
    whole(h.plates, 1000) &&
    counts(h.moves, MOVES.length, 1_000_000, 1) &&
    counts(h.deaths, KILLERS.length, 10_000, 1) &&
    whole(h.lowered, 1000)
  );
}

function isPlace(p: unknown): p is PlaceReport {
  return (
    exactly(p, PLACE_KEYS) &&
    oneOf(PLACES, p.place) &&
    whole(p.map, MAPS - 1) &&
    whole(p.pictures, MOST_PICTURES) &&
    counts(p.gaps, BUCKETS, MOST_PICTURES) &&
    counts(p.works, BUCKETS, MOST_PICTURES) &&
    [p.work, p.longestGap, p.longestWork].every((ms) => whole(ms, MOST_MS))
  );
}

const areTimes = (times: unknown, seconds: number) =>
  Array.isArray(times) &&
  times.length <= STEPS.length &&
  times.every((s) => s === -1 || whole(s, seconds));

const isError = (e: unknown): e is string => fits(ERROR, e);

function isReport(r: unknown): r is Report {
  return (
    exactly(r, REPORT_KEYS) &&
    r.format === 1 &&
    whole(r.visit, VISITS - 1) &&
    fits(VERSION, r.version) &&
    oneOf(PLAYERS, r.player) &&
    oneOf(DEVICES, r.device) &&
    oneOf(CARDS, r.card) &&
    whole(r.screen, MOST_RATE) &&
    whole(r.pixels, 1000) &&
    fitsOrEmpty(SITE, r.site) &&
    fitsOrEmpty(TAG, r.tag) &&
    whole(r.steps, 2 ** STEPS.length - 1) &&
    whole(r.seconds, MOST_SECONDS) &&
    areTimes(r.times, r.seconds) &&
    whole(r.ready, MOST_START) &&
    whole(r.entering, MOST_START) &&
    list(r.hunts, MOST_HUNTS, isHunt) &&
    once(r.hunts.map((h) => h.n)) &&
    list(r.places, PLACES.length * MAPS, isPlace) &&
    once(r.places.map((p) => `${p.place} ${p.map}`)) &&
    list(r.errors, MOST_ERRORS, isError)
  );
}

/** The report in this text, or nothing when any part of it is wrong. */
export function readReport(text: string): Report | undefined {
  if (text.length > REPORT_LIMIT) return undefined;
  try {
    // A tab from before an update says nothing about its start, nor when it reached its steps.
    const report: unknown = { ready: 0, entering: 0, times: [], ...JSON.parse(text) };
    if (!isReport(report)) return undefined;
    for (const h of report.hunts) {
      h.moves = filled(h.moves, MOVES.length);
      h.deaths = filled(h.deaths, KILLERS.length);
    }
    return report;
  } catch {
    return undefined;
  }
}

/** Seconds nobody needs less than to get this far. `town` and `again` may follow from an earlier visit. */
const SOONEST: Partial<Record<StepName, number>> = {
  plate: 2,
  open: 5,
  inside: 5,
  heart: 10,
  fell: 15,
  out: 15,
};
export const fought = (h: { outside: number; within: number }) => h.outside + h.within;
/** Seconds that so many pictures take at the least. */
export const drawn = (pictures: number) => pictures / MOST_RATE;
export const picturesOf = (pictures: number, gaps: number[], works: number[]) =>
  Math.max(pictures, sum(gaps), sum(works));
const soonest = (steps: number) =>
  Math.max(0, ...STEPS.map((step, i) => (steps & (1 << i) ? (SOONEST[step] ?? 0) : 0)));

/** Seconds a visit must have lasted before its first report, which may come late. */
export function lasted({ seconds, steps, hunts, places }: Report) {
  return Math.max(
    seconds,
    soonest(steps),
    sum(hunts.map(fought)),
    ...hunts.map((h) => h.idle),
    drawn(sum(places.map((p) => picturesOf(p.pictures, p.gaps, p.works)))),
  );
}
export const canHaveLasted = (time: number) => time <= LONGEST_START + SLACK;
export const stepsFit = (steps: number, time: number) => soonest(steps) <= time;

export const BROWSERS = [
  "other",
  "chrome",
  "edge",
  "firefox",
  "safari",
  "opera",
  "samsung",
] as const;
export type Browser = (typeof BROWSERS)[number];

/** The first that fits wins, because most browsers also call themselves Chrome or Safari. */
const MARKS: [RegExp, Browser][] = [
  [/edg(e|a|ios)?\//i, "edge"],
  [/opr\/|opera|opios\//i, "opera"],
  [/samsungbrowser/i, "samsung"],
  [/firefox\/|fxios\//i, "firefox"],
  [/chrome\/|crios\/|chromium\//i, "chrome"],
  [/safari\//i, "safari"],
];
export const browserOf = (agent: string): Browser =>
  MARKS.find(([mark]) => mark.test(agent))?.[1] ?? "other";

/** Cubot makes phones. */
const MACHINE =
  /headless|(?<!cu)bot\b|bot\/|crawl|spider|slurp|curl|wget|python|scrapy|httpclient|okhttp|go-http|java\/|libwww|axios|node-fetch|undici|postman|phantom|puppeteer|playwright|selenium|lighthouse|facebookexternalhit|^bun\/|^node/i;
export const isMachine = (agent: string) => MACHINE.test(agent);
