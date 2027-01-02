import { type CARDS, EDGES, type PlaceName, type PlaceReport } from "./format";

export type Card = (typeof CARDS)[number];
const BINS = EDGES.length + 1;
const LIMITS = Float64Array.from(EDGES);
const RATES = [30, 50, 60, 75, 90, 100, 120, 144, 165, 180, 200, 240, 300, 360, 480];
/** Pictures needed before the speed of the screen is known. */
const ENOUGH = 300;
/** Pictures in the first milliseconds after loading say more about loading than about the game. */
const SETTLE = 2000;

/** The count a time belongs to. An edge itself still belongs below it. */
export function binOf(ms: number) {
  for (let i = 0; i < LIMITS.length; i++) if (ms <= LIMITS[i]) return i;
  return LIMITS.length;
}

export class Place {
  pictures = 0;
  readonly gaps = new Uint32Array(BINS);
  readonly works = new Uint32Array(BINS);
  work = 0;
  longestGap = 0;
  longestWork = 0;

  constructor(
    readonly place: PlaceName,
    readonly map: number,
    kept?: PlaceReport,
  ) {
    if (!kept) return;
    this.pictures = kept.pictures;
    this.gaps.set(kept.gaps);
    this.works.set(kept.works);
    this.work = kept.work;
    this.longestGap = kept.longestGap;
    this.longestWork = kept.longestWork;
  }
  add(gap: number, work: number) {
    this.pictures++;
    this.gaps[binOf(gap)]++;
    this.works[binOf(work)]++;
    this.work += work;
    if (gap > this.longestGap) this.longestGap = gap;
    if (work > this.longestWork) this.longestWork = work;
  }
  report(): PlaceReport {
    return {
      place: this.place,
      map: this.map,
      pictures: this.pictures,
      gaps: Array.from(this.gaps),
      works: Array.from(this.works),
      work: this.work,
      longestGap: this.longestGap,
      longestWork: this.longestWork,
    };
  }
}

/** How fast the screen shows pictures, from the most common time between two. */
export class Screen {
  /** Tenths of a millisecond, up to a tenth of a second. */
  private readonly bins = new Uint32Array(1000);
  private seen = 0;
  add(gap: number) {
    this.seen++;
    const i = Math.round(gap * 10);
    if (i > 0 && i < this.bins.length) this.bins[i]++;
  }
  get rate() {
    if (this.seen < ENOUGH) return 0;
    let most = 0;
    for (let i = 1; i < this.bins.length; i++) if (this.bins[i] > this.bins[most]) most = i;
    if (most === 0) return RATES[0];
    const rate = 10_000 / most;
    return RATES.reduce((a, b) => (Math.abs(b - rate) < Math.abs(a - rate) ? b : a));
  }
}

/** Turns the start and the end of each picture into the time between two and the work on one. */
export class Pace {
  private since = -1;
  private before = -1;
  private began = 0;
  gap = 0;
  work = 0;

  begin(now: number) {
    this.began = now;
  }
  /** The next picture follows a pause, so the time before it does not count. */
  rest() {
    this.before = -1;
  }
  /** `at` is the time the browser gave this picture. True when `gap` and `work` hold a new one. */
  end(at: number, now: number, isLive: boolean) {
    if (this.since < 0) this.since = at;
    if (!isLive) {
      this.before = -1;
      return false;
    }
    const before = this.before;
    this.before = at;
    if (before < 0 || at - this.since < SETTLE || at <= before) return false;
    this.gap = at - before;
    this.work = Math.max(0, now - this.began);
    return true;
  }
}

const MAKERS: [RegExp, Card][] = [
  [/swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i, "software"],
  [/adreno|qualcomm/i, "adreno"],
  [/\bmali\b|\bimmortalis\b/i, "mali"],
  [/nvidia|geforce|quadro|\brtx\b|\bgtx\b|tegra/i, "nvidia"],
  [/\bamd\b|radeon|\bati\b/i, "amd"],
  [/intel|\biris\b|\buhd graphics/i, "intel"],
  [/apple/i, "apple"],
];
/** Names that browsers give when they keep the real one to themselves. */
const HIDDEN = /^(|webkit webgl|mozilla|generic renderer)$/i;

export function cardOf(name: string): Card {
  if (HIDDEN.test(name.trim())) return "unknown";
  for (const [pattern, card] of MAKERS) if (pattern.test(name)) return card;
  return "other";
}

export const pixelsOf = (width: number, height: number) => Math.round((width * height) / 500_000);
