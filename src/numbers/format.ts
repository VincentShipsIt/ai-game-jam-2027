/**
 * What the online version tells our own server about a visit, and nothing else. The sender and the
 * server share this list, so a value that is not in it cannot be sent or kept.
 *
 * A report is never a single event. It is everything known about the visit so far, and the server
 * keeps the largest value it has seen. So a report may get lost, come twice or come late.
 */

/**
 * How far a player got, in the order of the game. A visit keeps one bit for each. From `hunter` on
 * they can happen at any time, so they say nothing about how far somebody got.
 */
export const STEPS = [
  "opened",
  "hunt",
  "hook",
  "cut",
  "plate",
  "open",
  "inside",
  "heart",
  "fell",
  "out",
  "town",
  "again",
  "hunter",
] as const;
export type StepName = (typeof STEPS)[number];
/** So many steps follow one another. */
export const ROAD = STEPS.indexOf("hunter");

/**
 * Ways to hurt a giant from outside. `strike` and `haul` belong to the giants whose plates are torn
 * off with the cable, the rest to the fight with moves. New ones go at the end.
 */
export const MOVES = [
  "strike",
  "haul",
  "quick",
  "heavy",
  "arrive",
  "pass",
  "dive",
  "rise",
  "counter",
  "wrench",
] as const;
export type MoveName = (typeof MOVES)[number];

/** What took the last health of a hunter. New ones go at the end. */
export const KILLERS = [
  "unknown",
  "blow",
  "ring",
  "gulp",
  "sweep",
  "shake",
  "fall",
  "inside",
  "roll",
] as const;
export type Killer = (typeof KILLERS)[number];

/** `going` also stands for a hunt that was left: then no later report ever comes. */
export const ENDINGS = ["going", "take", "spare", "town", "company", "inside"] as const;
export type EndingName = (typeof ENDINGS)[number];

export const WEAPONS = ["hook", "knives"] as const;
export const DEVICES = ["desktop", "touch"] as const;
export const PLAYERS = ["person", "computer"] as const;

export interface HuntReport {
  /** Counts the hunts of this visit from 0. */
  n: number;
  map: number;
  ending: EndingName;
  weapon: string;
  /** Seconds of the fight outside, and inside the body. */
  outside: number;
  within: number;
  /** Seconds of the fight in which no key was held and the view did not turn. */
  idle: number;
  plates: number;
  /** In the order of `MOVES`. */
  moves: number[];
  /** In the order of `KILLERS`. */
  deaths: number[];
  /** How often the picture was made lighter, and how many seconds into the hunt the first time. */
  lowered: number;
  firstDrop: number;
}

/** Where pictures are drawn. Each place has its own speed. */
export const PLACES = ["shore", "fall", "inside", "hollow", "calm"] as const;
export type PlaceName = (typeof PLACES)[number];

/** Upper edges in milliseconds. One more count at the end holds everything above. */
export const EDGES = [1, 2, 3.3, 4.2, 5.6, 7, 8.4, 11.2, 16.8, 25, 33.4, 50, 100] as const;

/** How the game ran in one place of one map, for the whole visit. */
export interface PlaceReport {
  place: PlaceName;
  map: number;
  pictures: number;
  /** How many pictures fell between each two `EDGES`: time from picture to picture. */
  gaps: number[];
  /** The same for the time the processor works on a picture. Some browsers round it to 1 ms. */
  works: number[];
  /** Milliseconds of work on all pictures together, which stays right where single times do not. */
  work: number;
  /** The longest single ones, in milliseconds. */
  longestGap: number;
  longestWork: number;
}

/** Whatever took longer to start than this many milliseconds was a sleeping computer. */
export const LONGEST_START = 600_000;

/** Only the maker of the graphics card, or "software" without one. The full name could single out a person. */
export const CARDS = [
  "unknown",
  "software",
  "apple",
  "intel",
  "nvidia",
  "amd",
  "adreno",
  "mali",
  "other",
] as const;

export interface Report {
  format: 1;
  /** A random number that lives as long as the tab, at most `VISIT_PAUSE` after its last use. */
  visit: number;
  /** The day and the short name of the commit the game was built from, such as "2027-01-02 a42c944". */
  version: string;
  player: (typeof PLAYERS)[number];
  device: (typeof DEVICES)[number];
  card: (typeof CARDS)[number];
  /** Pictures a second the screen shows, from the most common time between two. 0 while unknown. */
  screen: number;
  /** Drawn pixels in half millions, rounded, so that it tells nobody apart. */
  pixels: number;
  /** Only the name of the site that led here, such as "x.com". Empty when there was none. */
  site: string;
  /** The `from` of a link we gave out, such as "?from=trailer". Empty when there was none. */
  tag: string;
  /** Bits in the order of `STEPS`. */
  steps: number;
  /**
   * In the order of `STEPS`: how many of the `seconds` had passed when each was first reached. -1
   * for those not reached, and where nobody took the time.
   */
  times: number[];
  /** Seconds with the page in sight and somebody at the controls. */
  seconds: number;
  /**
   * Milliseconds from opening the page to its first picture of the game, and from the first press on
   * the play button to the first picture after it. 0 while unknown. Of the first page that stays.
   */
  ready: number;
  entering: number;
  /** The hunts that changed since the last report that arrived. */
  hunts: HuntReport[];
  /** The places that changed since the last report that arrived. */
  places: PlaceReport[];
  /** Kind and place of script errors, such as "TypeError index-Bx1.js:12:80". Never the message. */
  errors: string[];
}

export const VERSION = /^\d{4}-\d\d-\d\d [0-9a-f]{7,12}$|^unknown$/;
export const SITE = /^(?=.{1,60}$)[a-z0-9-]+(\.[a-z0-9-]+)+$/;
export const TAG = /^[a-z0-9_-]{1,32}$/;
export const ERROR = /^[A-Za-z]{1,40} [\w.-]{1,60}:\d{1,7}:\d{1,7}$/;

/** A visit number fits a whole number of JavaScript and of SQLite. */
export const VISITS = 2 ** 48;
/** After this long without use the next visit begins, in milliseconds. */
export const VISIT_PAUSE = 30 * 60_000;
/** Between two reports while somebody plays, in milliseconds. */
export const PACE = 30_000;
/** The longest report the server reads, in characters. */
export const REPORT_LIMIT = 8_000;
export const MOST_HUNTS = 200;
export const MOST_ERRORS = 5;
