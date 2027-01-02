/**
 * Which move a hunter makes with one button to strike and one to leap, and when it lands. It knows
 * nothing about what is struck: whoever owns the fight says where the hunter is and applies the cut.
 */
import { T } from "./tuning";
import { type Blow, CUTTERS, type Cutter, type Move } from "./weapons";

/** Where the hunter is: standing or clinging, free in the air, on a cable, or drawn in by it. */
export type Footing = "firm" | "air" | "cable" | "pulled";

export interface Stance {
  footing: Footing;
  speed: number;
  /** High enough, and on the way down. */
  canDive: boolean;
  /** Something to rise along. */
  canRise: boolean;
  /** The cable sits in something loose. */
  canWrench: boolean;
  /** The blow leapt away from is still on its way. */
  isComing: boolean;
  /** Something near enough in the air to sweep past. */
  canSweep: boolean;
  /** Leaping sideways: a strike now sweeps across instead of rising. */
  isAcross: boolean;
  /** The cable is drawing the hunter in to something that can be cut on arrival. */
  canArrive: boolean;
}

/** The move under way. */
export interface Act {
  move: Move;
  /** Counts up with every move, so the picture knows a new one. */
  id: number;
  /** Which blow of the chain. */
  index: number;
  age: number;
  lands: number;
  time: number;
  cut: number;
  weight: number;
  hasLanded: boolean;
  /** On its way to the target. It lands when the fight says it arrived. */
  isCarried: boolean;
  /** A blow had just missed. */
  isClose: boolean;
  /** More than one when it follows a different move. */
  bonus: number;
  /** The last blow of a chain. */
  isFinish: boolean;
}

export class Moves {
  cutter: Cutter = CUTTERS.knives;
  act: Act | null = null;
  /** Seconds the button has been held, or -1 while this press means nothing more. */
  private held = -1;
  private isDown = false;
  /** A tap that waits for the blow before it. */
  private waits = 0;
  /** A tap kept until the hunter arrives, or until the blow they fled has missed. */
  private isKept = false;
  private next = 0;
  private sinceBlow = 99;
  private sinceLeap = 99;
  private sinceMiss = 99;
  private isAirLeap = false;
  private flees = false;
  /** Seconds the edge stays out in flight. */
  private out = 0;
  private last: Move | null = null;
  private sinceLast = 99;
  private count = 0;
  /** Set by `step`: the act that began in it, and whether a wind-up just began or became full. */
  started: Act | null = null;
  isBegun = false;
  isFilled = false;
  /** A strike in flight ended in this step without cutting anything. */
  isSpent = false;
  private hasCut = true;
  /** Counts the strikes in flight. Each one cuts a target once per fly-past. */
  passes = 0;
  private isWinding = false;
  private isAtTop = false;
  private isPass = false;
  private wasLong = false;

  /** How far the heavy blow is wound up, 0 to 1. Zero while there is none. */
  get charge() {
    if (!this.isWinding) return 0;
    const { full } = this.cutter.heavy;
    return Math.max(0.01, Math.min(1, (this.held - T.moves.hold) / (full - T.moves.hold)));
  }
  get isOut() {
    return this.out > 0;
  }
  /** Seconds left of the move under way. */
  get busy() {
    const { act } = this;
    return !act ? 0 : act.isCarried ? act.time : Math.max(0, act.time - act.age);
  }
  get isClose() {
    return this.sinceMiss < T.moves.close;
  }
  /** A strike now would come out of a dodge. */
  get canCounter() {
    return this.isClose || (this.sinceLeap < T.moves.counter && (!this.isAirLeap || this.flees));
  }
  /** In the air after leaping away from a blow, until the answer comes. */
  get isFleeing() {
    return this.flees && this.sinceLeap < T.moves.flee + (this.isClose ? T.moves.counter : 0);
  }
  /** Leapt or dodged a moment ago. */
  get hasLeapt() {
    return this.sinceLeap < T.moves.flee * 1.5;
  }
  /** The edge is out on the way in, and cuts on arrival. */
  isDrawn = false;
  /** Metres flown in on this pull. */
  run = 0;
  /** Pulled in to wrench on arrival. */
  isFetching = false;
  draw() {
    this.spend();
    this.isDrawn = true;
  }
  fetch() {
    this.cancel();
    this.isFetching = true;
  }
  /** Arrived where the cable drew in. Begins the wrench that was asked for on the way. */
  kick() {
    if (!this.isFetching) return null;
    this.isFetching = false;
    return this.begin("wrench", this.cutter.wrench);
  }
  /** A button held through a move that rose goes on as a hold, and dives from this top. */
  follow() {
    this.held = T.moves.hold;
    this.isAtTop = true;
  }

  /** How many blows of the chain lie behind, while it is still alive. */
  get linked() {
    if (this.act?.move === "quick") return this.next;
    return this.sinceBlow > this.cutter.window ? 0 : this.next;
  }
  /** A button already down counts as pressed in the next step. */
  again() {
    this.isDown = false;
  }
  /** Keeps a living chain alive through something else, such as a pull on the cable. */
  keep() {
    if (this.linked > 0) this.sinceBlow = 0;
  }
  /** The hunter leapt. `airborne` off a surface into the air, `fleeing` away from a coming blow. */
  leapt(airborne: boolean, fleeing = false) {
    this.cancel();
    this.sinceLeap = 0;
    this.isAirLeap = airborne;
    this.flees = fleeing;
  }
  /** A blow missed the hunter, who got away in time. */
  missed() {
    this.sinceMiss = 0;
  }
  /** Leap and hook end any move at once. A button still held has to be pressed again. */
  cancel() {
    this.act = null;
    this.let();
    this.waits = 0;
    this.isKept = false;
    this.isDrawn = this.isFetching = false;
    this.out = 0;
    this.hasCut = true;
  }
  /** Knocked away: nothing carries over. */
  drop() {
    this.cancel();
    this.sinceLeap = this.sinceMiss = this.sinceBlow = this.sinceLast = 99;
    this.flees = false;
    this.next = 0;
  }

  /** This press was used for something else. */
  spend() {
    this.cancel();
    this.isDown = true;
  }
  private let() {
    this.held = -1;
    this.isAtTop = false;
    this.isWinding = false;
  }

  /** One step. `leap` is a fresh press of the leap button. Returns the act that lands in this step. */
  step(strike: boolean, leap: boolean, s: Stance, dt: number): Act | null {
    const M = T.moves;
    const w = this.cutter;
    const press = strike && !this.isDown;
    const release = !strike && this.isDown;
    this.isDown = strike;
    this.started = null;
    this.isBegun = this.isFilled = false;
    this.sinceBlow += dt;
    this.sinceLeap += dt;
    this.sinceMiss += dt;
    this.sinceLast += dt;
    this.waits = Math.max(0, this.waits - dt);
    this.out = Math.max(0, this.out - dt);
    if (s.footing === "firm" || s.footing === "pulled") this.out = 0;
    if (s.footing === "pulled") this.run += s.speed * dt;
    else {
      this.run = 0;
      this.isDrawn = this.isFetching = false;
    }
    this.isSpent = this.out === 0 && !this.hasCut;
    if (this.isSpent) this.hasCut = true;

    if (leap && s.canWrench) {
      this.cancel();
      this.begin("wrench", w.wrench);
      return null;
    }

    let landed: Act | null = null;
    const { act } = this;
    if (act) {
      act.age += dt;
      if (!act.isCarried) {
        if (!act.hasLanded && act.age >= act.lands) landed = this.land(act);
        if (act.age >= act.time) {
          this.act = null;
          this.sinceBlow = 0;
        }
      }
    }

    // Drawn straight in on the cable is no flight past anything.
    const isFast = (s.footing === "air" || s.footing === "cable") && s.speed > w.pass.from;
    const isEarly = this.isFleeing && s.isComing && !this.isClose;
    if (press) {
      this.held = 0;
      this.isPass = this.wasLong = false;
      if (isEarly) {
        // Too soon to strike back: the answer goes out the moment the blow has missed.
        this.isKept = true;
        this.let();
      } else if (this.answer(s)) this.let();
      else if (s.footing === "pulled" && s.canArrive && !this.isFetching) {
        this.isDrawn = true;
        this.let();
      }
      // In flight the edge comes out at once. Holding on turns it into a dive.
      else if (isFast && !(s.footing === "air" && s.canSweep)) {
        this.out = w.pass.open;
        this.isPass = true;
        this.passes++;
        this.hasCut = false;
      }
    } else if (strike && this.held >= 0) {
      const was = this.charge;
      this.held += dt;
      if (this.held >= M.hold) {
        this.wasLong = true;
        const flies = s.footing === "air" || s.footing === "cable";
        if (flies && (s.canDive || this.isAtTop) && !this.isWinding) {
          this.let();
          this.out = this.waits = 0;
          this.hasCut = true;
          this.begin("dive", w.dive).isCarried = true;
        } else if (s.footing === "firm" || (s.footing === "cable" && !isFast)) {
          if (!this.isWinding) {
            this.held = M.hold;
            this.isBegun = true;
          }
          this.isWinding = true;
          this.waits = 0;
          if (this.act?.hasLanded) this.act = null;
          if (was < 1 && this.charge >= 1) this.isFilled = true;
        } else if (!this.isWinding) this.held = M.hold;
      }
    }
    if (release && this.held >= 0) {
      const { charge } = this;
      this.let();
      if (charge > 0 && s.footing !== "pulled") {
        const { heavy } = w;
        this.waits = 0;
        const a = this.begin("heavy", heavy);
        a.cut *= heavy.least + (1 - heavy.least) * charge;
        a.weight = heavy.weight * (0.5 + 0.5 * charge);
      } else if (this.isPass) {
        // Held too long for a tap, and no dive came of it.
        if (this.wasLong) this.out = 0;
      }
      // Tapped on the way in: the blow lands on arrival.
      else if (s.footing === "pulled") this.isKept = true;
      else if (s.footing === "air" && s.canSweep) {
        if (this.act?.isCarried) this.isKept = true;
        else this.sweep();
      } else this.waits = M.buffer;
    }
    if ((this.waits > 0 || this.isKept) && this.busy <= 0 && s.footing !== "pulled" && !isEarly) {
      this.waits = 0;
      this.isKept = false;
      if (this.answer(s)) return landed;
      if (s.footing === "air" && s.canSweep) {
        this.sweep();
        return landed;
      }
      if (this.sinceBlow > w.window) this.next = 0;
      const index = this.next % w.chain.length;
      this.next = index + 1;
      const a = this.begin("quick", w.chain[index]);
      a.index = index;
      a.isFinish = index === w.chain.length - 1;
    }
    return landed;
  }

  /** Moves that answer a leap. They begin on the press, because their moment is short. */
  private answer(s: Stance) {
    const w = this.cutter;
    const M = T.moves;
    if (s.footing === "pulled" || this.act?.isCarried) return false;
    if (this.canCounter && (s.footing !== "cable" || this.isClose)) {
      const isClose = this.isClose;
      const a = this.begin("counter", w.counter);
      a.isClose = isClose;
      a.isCarried = true;
      if (isClose) {
        a.cut *= w.counter.close;
        a.weight = 1;
      }
      this.sinceLeap = this.sinceMiss = 99;
      this.flees = false;
      this.waits = 0;
      return true;
    }
    const isFresh = this.isAirLeap && this.sinceLeap < M.rise && s.footing === "air";
    if (isFresh && s.isAcross && s.canSweep) {
      this.sweep();
      return true;
    }
    if (isFresh && s.canRise) {
      this.begin("rise", w.rise);
      this.sinceLeap = 99;
      this.waits = 0;
      return true;
    }
    return false;
  }

  /** Carried past a target nearby. It cuts on the way and flies on. */
  private sweep() {
    const { pass } = this.cutter;
    const a = this.begin("pass", { cut: 0, lands: 0, time: 0.3, weight: pass.weight }, false);
    a.isCarried = true;
    this.sinceLeap = 99;
    this.waits = 0;
    this.passes++;
  }

  /** A carried move reached its target, or found none. `drop` is the height a dive fell. */
  arrive(drop = 0) {
    const { act } = this;
    if (!act?.isCarried) return null;
    act.isCarried = false;
    act.age = 0;
    if (act.move === "pass") act.hasLanded = true;
    if (act.move !== "dive") return null;
    const { dive } = this.cutter;
    act.cut = (dive.cut + Math.max(0, drop) * dive.perMetre) * act.bonus;
    return this.land(act);
  }

  /** The cut on arrival as a move of its own that has just landed. The chain goes on after it. */
  arrived(cut: number, time: number) {
    const kept = this.linked;
    const a = this.begin("arrive", { cut, lands: 0, time, weight: this.cutter.arrive.weight });
    this.next = kept;
    this.sinceBlow = 0;
    this.run = 0;
    this.isDrawn = false;
    return this.land(a);
  }

  /** What the cut at the end of a flight in takes. */
  arriveCut() {
    const cut = this.run * this.cutter.arrive.perMetre * this.vary("arrive");
    this.cancel();
    this.run = 0;
    return cut;
  }

  /** What a cut in flight at this speed takes. */
  passCut(speed: number) {
    const { pass } = this.cutter;
    const cut = speed * pass.perSpeed * this.vary("pass");
    this.hasCut = true;
    // The edge stays out a moment longer, for the next target on the same path.
    this.out = Math.max(this.out, pass.open / 2);
    return cut;
  }

  /** A different move right after another cuts deeper, so that mixing them pays. */
  private vary(move: Move) {
    const isVaried = this.last !== null && this.last !== move && this.sinceLast < T.moves.mix;
    this.last = move;
    this.sinceLast = 0;
    return isVaried ? T.moves.mixed : 1;
  }

  private begin(move: Move, blow: Omit<Blow, "cut"> & { cut?: number }, varies = true): Act {
    const bonus = varies ? this.vary(move) : 1;
    if (move !== "quick") this.next = 0;
    this.act = {
      move,
      id: ++this.count,
      index: 0,
      age: 0,
      lands: blow.lands,
      time: blow.time,
      cut: (blow.cut ?? 0) * bonus,
      weight: blow.weight,
      hasLanded: false,
      isCarried: false,
      isClose: false,
      bonus,
      isFinish: false,
    };
    this.started = this.act;
    return this.act;
  }
  private land(act: Act) {
    act.hasLanded = true;
    return act;
  }
}
