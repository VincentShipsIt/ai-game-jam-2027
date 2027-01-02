import { HOUR, MINUTE } from "./numbers-days";

/** More addresses than this in one span are turned away, so that the list cannot fill the memory. */
const MOST_ADDRESSES = 50_000;

/** Counts per address in one fixed span of time, and forgets all of them when it is over. */
export class Allowance {
  private used = new Map<string, number>();
  private until = 0;
  constructor(
    private readonly most: number,
    private readonly span: number,
  ) {}

  private turn(t: number) {
    if (t < this.until && t >= this.until - this.span) return;
    this.used = new Map();
    this.until = t + this.span;
  }
  left(who: string, t: number) {
    this.turn(t);
    const used = this.used.get(who);
    return used === undefined ? this.used.size < MOST_ADDRESSES : used < this.most;
  }
  take(who: string, t: number) {
    if (!this.left(who, t)) return false;
    this.used.set(who, (this.used.get(who) ?? 0) + 1);
    return true;
  }
  forget(t: number) {
    this.turn(t);
  }
}

export const LIMITS = { minute: 30, hour: 60, day: 200_000, versions: 40 };

/** How much one address and all addresses together may send. Kept in memory only. */
export class Limits {
  readonly reports: Allowance;
  private readonly visits: Allowance;
  private day = Number.NaN;
  private today = 0;
  private fresh = 0;
  constructor(private readonly most = LIMITS) {
    this.reports = new Allowance(most.minute, MINUTE);
    this.visits = new Allowance(most.hour, HOUR);
  }

  private turn(day: number) {
    if (day === this.day) return;
    this.day = day;
    this.today = 0;
    this.fresh = 0;
  }
  /** Whether one more visit may begin. `isNew` says that nobody used this version before. */
  allows(who: string, t: number, day: number, isNew: boolean) {
    this.turn(day);
    return (
      this.today < this.most.day &&
      (!isNew || this.fresh < this.most.versions) &&
      this.visits.left(who, t)
    );
  }
  began(who: string, t: number, day: number, isNew: boolean) {
    this.turn(day);
    this.today++;
    if (isNew) this.fresh++;
    this.visits.take(who, t);
  }
  forget(t: number) {
    this.reports.forget(t);
    this.visits.forget(t);
  }
}
