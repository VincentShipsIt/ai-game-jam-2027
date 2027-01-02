import {
  CARDS,
  DEVICES,
  EDGES,
  ENDINGS,
  ERROR,
  type HuntReport,
  KILLERS,
  LONGEST_START,
  MOST_ERRORS,
  MOST_HUNTS,
  MOVES,
  PACE,
  PLACES,
  PLAYERS,
  type PlaceName,
  type PlaceReport,
  REPORT_LIMIT,
  type Report,
  SITE,
  STEPS,
  TAG,
  VISIT_PAUSE,
  VISITS,
  WEAPONS,
} from "./format";
import { bit, Hunt } from "./hunt";
import { type Card, Place } from "./pictures";

/** No visit lasts longer than this, in milliseconds. */
export const LONGEST = 20 * 3_600_000;
/** How much longer to wait after the server refused a report. */
const PATIENCE = 10;

export type Origin = Pick<Report, "player" | "device" | "site" | "tag">;

/** Something that is sent again until the server has its latest state. */
interface Kept<T> {
  what: T;
  /** The state the server has. */
  sent: number;
}

interface Stored {
  visit: number;
  began: number;
  used: number;
  due: number;
  refused: number;
  isNew: boolean;
  isShown: boolean;
  /** Not there in a tab from before the start was timed. */
  hasStarted?: boolean;
  ready?: number;
  entering?: number;
  origin: Origin;
  card: Card;
  screen: number;
  pixels: number;
  steps: number;
  /** Not there in a tab from before steps were timed. */
  times?: number[];
  seconds: number;
  errors: string[];
  hunts: { report: HuntReport; isSent: boolean }[];
  places: { report: PlaceReport; isSent: boolean }[];
}

export function newVisit() {
  const [high, low] = crypto.getRandomValues(new Uint32Array(2));
  return (high & 0xffff) * 2 ** 32 + low;
}

const whole = Math.round;
const startOf = (ms: number) => (ms > LONGEST_START ? 0 : whole(ms));
const rounded = (h: HuntReport): HuntReport => ({
  n: h.n,
  map: h.map,
  ending: h.ending,
  weapon: h.weapon,
  plates: h.plates,
  lowered: h.lowered,
  outside: whole(h.outside),
  within: whole(h.within),
  idle: whole(h.idle),
  firstDrop: whole(h.firstDrop),
  moves: h.moves.slice(),
  deaths: h.deaths.slice(),
});
const roundedPlace = (p: PlaceReport): PlaceReport => ({
  ...p,
  work: whole(p.work),
  longestGap: whole(p.longestGap),
  longestWork: whole(p.longestWork),
});

/** Everything known about one visit, and what of it the server has. */
export class Visit {
  visit: number;
  began: number;
  /** When somebody last did something. */
  used: number;
  /** When the next report may go out. */
  due: number;
  /** Until then the server is left alone, because it refused a report. */
  refused = 0;
  /** A page that explains the counting and lets it be switched off was on the screen. */
  isShown = false;
  /** Something outside the hunts and places changed since the last report arrived. */
  changes = 1;
  sent = 0;
  card: Card = "unknown";
  screen = 0;
  pixels = 0;
  steps = bit("opened");
  times: number[] = STEPS.map((step) => (step === "opened" ? 0 : -1));
  seconds = 0;
  /** A page with the game was ready in this visit. Later ones load faster and do not count. */
  hasStarted = false;
  ready = 0;
  entering = 0;
  errors: string[] = [];
  readonly hunts: Kept<Hunt>[] = [];
  readonly places: Kept<Place>[] = [];

  constructor(
    now: number,
    readonly origin: Origin,
  ) {
    this.visit = newVisit();
    this.began = this.used = now;
    this.due = now + PACE;
  }

  isOver(now: number) {
    return now - this.used > VISIT_PAUSE || now - this.began > LONGEST || now < this.began;
  }
  get hasChanged() {
    if (this.changes !== this.sent) return true;
    for (const h of this.hunts) if (h.sent !== h.what.changes) return true;
    for (const p of this.places) if (p.sent !== p.what.pictures) return true;
    return false;
  }
  get hasFinished() {
    return this.hunts.some((h) => !h.what.isGoing);
  }
  reach(steps: number) {
    if ((this.steps | steps) === this.steps) return;
    for (let i = 0; i < STEPS.length; i++)
      if (steps & ~this.steps & (1 << i)) this.times[i] = this.seconds;
    this.steps |= steps;
    this.changes++;
  }
  learn(card: Card, screen: number, pixels: number) {
    // A later page of the visit may not know what an earlier one found out.
    const c = card === "unknown" ? this.card : card;
    const s = screen || this.screen;
    const p = pixels || this.pixels;
    if (c === this.card && s === this.screen && p === this.pixels) return;
    this.card = c;
    this.screen = s;
    this.pixels = p;
    this.changes++;
  }
  /** `ms` is 0 when the page was out of sight meanwhile. */
  start(ms: number) {
    if (this.hasStarted) return;
    this.hasStarted = true;
    this.ready = startOf(ms);
    this.changes++;
  }
  enter(ms: number) {
    if (this.entering) return;
    this.entering = startOf(ms);
    this.changes++;
  }
  fail(error: string) {
    if (!error || this.errors.length >= MOST_ERRORS || this.errors.includes(error)) return;
    this.errors.push(error);
    this.changes++;
  }
  hunt(map: number, weapon: unknown) {
    if (this.hunts.length >= MOST_HUNTS) return null;
    const what = new Hunt(this.hunts.length, map, weapon);
    this.hunts.push({ what, sent: 0 });
    return what;
  }
  place(name: PlaceName, map: number) {
    const known = this.places.find((p) => p.what.place === name && p.what.map === map);
    if (known) return known.what;
    const what = new Place(name, map);
    this.places.push({ what, sent: 0 });
    return what;
  }

  /** The next report, and what to call once it arrived. What does not fit waits for the one after. */
  report(version: string) {
    const report: Report = {
      format: 1,
      visit: this.visit,
      version,
      ...this.origin,
      card: this.card,
      screen: this.screen,
      pixels: this.pixels,
      steps: this.steps,
      times: this.times.slice(),
      seconds: this.seconds,
      ready: this.ready,
      entering: this.entering,
      hunts: [],
      places: [],
      errors: this.errors.slice(),
    };
    let room = REPORT_LIMIT - JSON.stringify(report).length;
    const arrived: (() => void)[] = [];
    const changes = this.changes;
    const fits = (part: unknown) => {
      const size = JSON.stringify(part).length + 1;
      if (size > room) return false;
      room -= size;
      return true;
    };
    for (const h of this.hunts) {
      const state = h.what.changes;
      if (h.sent === state) continue;
      const part = rounded(h.what.report);
      if (!fits(part)) break;
      report.hunts.push(part);
      arrived.push(() => {
        h.sent = Math.max(h.sent, state);
      });
    }
    for (const p of this.places) {
      const state = p.what.pictures;
      if (p.sent === state) continue;
      const part = roundedPlace(p.what.report());
      if (!fits(part)) break;
      report.places.push(part);
      arrived.push(() => {
        p.sent = Math.max(p.sent, state);
      });
    }
    return {
      text: JSON.stringify(report),
      arrived: () => {
        this.sent = Math.max(this.sent, changes);
        for (const done of arrived) done();
      },
    };
  }
  refuse(now: number) {
    this.refused = this.due = now + PATIENCE * PACE;
  }

  store() {
    const { player, device, site, tag } = this.origin;
    const stored: Stored = {
      visit: this.visit,
      began: this.began,
      used: this.used,
      due: this.due,
      refused: this.refused,
      isNew: this.changes !== this.sent,
      isShown: this.isShown,
      hasStarted: this.hasStarted,
      ready: this.ready,
      entering: this.entering,
      origin: { player, device, site, tag },
      card: this.card,
      screen: this.screen,
      pixels: this.pixels,
      steps: this.steps,
      times: this.times,
      seconds: this.seconds,
      errors: this.errors,
      hunts: this.hunts.map((h) => ({ report: h.what.report, isSent: h.sent === h.what.changes })),
      places: this.places
        .filter((p) => p.what.pictures > 0)
        .map((p) => ({ report: p.what.report(), isSent: p.sent === p.what.pictures })),
    };
    return JSON.stringify(stored);
  }

  /** The visit that was kept, unless it is over or cannot be read. */
  static restore(text: string | null, now: number): Visit | null {
    if (!text) return null;
    let s: Stored;
    try {
      s = JSON.parse(text);
    } catch {
      return null;
    }
    if (!isStored(s)) return null;
    const { player, device, site, tag } = s.origin;
    const v = new Visit(s.began, { player, device, site, tag });
    Object.assign(v, {
      visit: s.visit,
      used: s.used,
      due: s.due,
      refused: s.refused,
      card: s.card,
      screen: s.screen,
      pixels: s.pixels,
      steps: s.steps,
      seconds: s.seconds,
      errors: s.errors.slice(),
    });
    if (v.isOver(now)) return null;
    v.isShown = s.isShown === true;
    v.hasStarted = s.hasStarted === true;
    const { times } = s;
    v.times = STEPS.map((_, i) => (Array.isArray(times) && isNumber(times[i]) ? times[i] : -1));
    v.ready = isNumber(s.ready) ? startOf(s.ready) : 0;
    v.entering = isNumber(s.entering) ? startOf(s.entering) : 0;
    if (!s.isNew) v.sent = v.changes;
    for (const { report, isSent } of s.hunts) {
      const what = new Hunt(report.n, report.map, report.weapon);
      Object.assign(what.report, report);
      v.hunts.push({ what, sent: isSent ? what.changes : 0 });
    }
    for (const { report, isSent } of s.places) {
      const what = new Place(report.place, report.map, report);
      v.places.push({ what, sent: isSent ? what.pictures : 0 });
    }
    return v;
  }
}

const isNumber = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
const areNumbers = (list: unknown, length: number) =>
  Array.isArray(list) && list.length === length && list.every(isNumber);
const isOneOf = (list: readonly string[], name: unknown) =>
  typeof name === "string" && list.includes(name);
const fitsOrEmpty = (shape: RegExp, text: unknown) =>
  text === "" || (typeof text === "string" && shape.test(text));
const isObject = (o: unknown) => typeof o === "object" && o !== null;

const isHunt = (h: HuntReport) =>
  isObject(h) &&
  [h.n, h.map, h.outside, h.within, h.idle, h.plates, h.lowered, h.firstDrop].every(isNumber) &&
  isOneOf(ENDINGS, h.ending) &&
  isOneOf(WEAPONS, h.weapon) &&
  areNumbers(h.moves, MOVES.length) &&
  areNumbers(h.deaths, KILLERS.length);
const isPlace = (p: PlaceReport) =>
  isObject(p) &&
  isOneOf(PLACES, p.place) &&
  [p.map, p.pictures, p.work, p.longestGap, p.longestWork].every(isNumber) &&
  areNumbers(p.gaps, EDGES.length + 1) &&
  areNumbers(p.works, EDGES.length + 1);

function isStored(s: Stored) {
  return (
    isObject(s) &&
    [s.visit, s.began, s.used, s.due, s.refused, s.screen, s.pixels, s.steps, s.seconds].every(
      isNumber,
    ) &&
    Number.isInteger(s.visit) &&
    s.visit < VISITS &&
    Number.isInteger(s.steps) &&
    s.steps < 2 ** STEPS.length &&
    isObject(s.origin) &&
    isOneOf(PLAYERS, s.origin.player) &&
    isOneOf(DEVICES, s.origin.device) &&
    fitsOrEmpty(SITE, s.origin.site) &&
    fitsOrEmpty(TAG, s.origin.tag) &&
    isOneOf(CARDS, s.card) &&
    Array.isArray(s.errors) &&
    s.errors.length <= MOST_ERRORS &&
    s.errors.every((e) => typeof e === "string" && ERROR.test(e)) &&
    Array.isArray(s.hunts) &&
    s.hunts.length <= MOST_HUNTS &&
    s.hunts.every((h) => isObject(h) && isHunt(h.report)) &&
    Array.isArray(s.places) &&
    s.places.every((p) => isObject(p) && isPlace(p.report))
  );
}
