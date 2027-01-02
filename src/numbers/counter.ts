import { LANDS } from "../sim/round";
import { PACE, PLACES, type PlaceName } from "./format";
import { bit, type Heard, type Hunt, type Hunter, hearInside, hearOutside } from "./hunt";
import { type Card, Pace, type Place, Screen } from "./pictures";
import { type Origin, Visit } from "./visit";

const HUNT = bit("hunt");
const OPEN = bit("open");
const INSIDE = bit("inside");
const OUT = bit("out");
const TOWN = bit("town");
const AGAIN = bit("again");
/** After this long without a key, a pointer or a touch, nobody is at the controls. */
const AWAY = 60_000;

/** What the counter needs from the page around it. */
export interface Around {
  version: string;
  /** Milliseconds since 1970. */
  now(): number;
  /** Milliseconds on a clock that only goes forward. */
  clock(): number;
  isHidden(): boolean;
  read(): string | null;
  /** Null forgets what was kept. */
  keep(text: string | null): void;
  /** Resolves with the status of the answer. */
  post(text: string, stop: AbortSignal): Promise<number>;
  /** Runs this soon, between two pictures. */
  soon(run: () => void): void;
}
export interface Home {
  readonly ready: Promise<unknown>;
  read(): { hunts: number };
}

interface Controls {
  readonly x: number;
  readonly y: number;
  readonly look: { x: number; y: number; z: number };
  readonly hook: boolean;
  readonly strike: boolean;
  readonly dodge: boolean;
  readonly brace: boolean;
  readonly call: boolean;
}
interface Rules {
  readonly events: readonly Heard[];
  readonly time: number;
  readonly outcome: string;
}
export interface Field extends Rules {
  readonly map: number;
  readonly giant: { readonly chest: { readonly broken: boolean }; readonly isDirect?: boolean };
}
export interface Hall extends Rules {
  /** Only the small dungeon has this. */
  readonly carried?: unknown;
}
export interface Game {
  world: Field;
  hall(): Hall | null;
  view: { readonly yaw: number; readonly pitch: number; readonly active: boolean };
  quality: { readonly lowered: number };
  card(): Card;
  pixels(): number;
  /** The weapon in hand. Without it, what the hunter holds. */
  weapon?: string;
}

const placeOf = (world: Field, hall: Hall | null): PlaceName =>
  hall
    ? hall.carried
      ? "hollow"
      : "inside"
    : world.outcome === "won"
      ? "fall"
      : world.outcome === "calm"
        ? "calm"
        : "shore";

/** In a fight with moves the hunter cuts with a weapon. Everywhere else the hook does the work. */
function inHand(world: Field, me: Hunter & { readonly cutter?: { readonly id: string } }) {
  return world.giant.isDirect ? me.cutter?.id : "hook";
}

/** Counts one visit on one page and sends what it knows. */
export class Counter {
  visit: Visit | null = null;
  private origin: Origin;
  private home: Home | null = null;
  private isReady = false;
  private isTown = false;
  private game: Game | null = null;
  private card: Card = "unknown";
  private readonly pace = new Pace();
  private screen = new Screen();
  private places: (Place | null)[] = PLACES.map(() => null);
  private at = 0;

  private hunt: Hunt | null = null;
  private input: Controls | null = null;
  private outside = 0;
  private within = 0;
  private lowered = 0;
  private isInside = false;
  private wasInside = false;
  private isActive = false;

  private touched: number;
  private flying: AbortController | null = null;
  private isPlanned = false;
  private isUrgent = false;
  /** The state that last went out, so that leaving the page does not send it twice. */
  private left = "";
  /** Something in here broke. The game goes on without counting. */
  isBroken = false;
  private readonly deliver = () => {
    try {
      this.send(false);
    } catch {
      this.giveUp();
    }
  };

  constructor(
    private readonly around: Around,
    origin: Origin,
    isOn: boolean,
  ) {
    this.origin = origin;
    this.touched = around.now();
    if (isOn) this.start();
    else around.keep(null);
  }

  get isOn() {
    return this.visit !== null;
  }
  giveUp() {
    this.isBroken = true;
    this.visit = null;
    this.hunt = null;
  }

  start() {
    if (this.visit || this.isBroken) return;
    const now = this.around.now();
    const kept = Visit.restore(this.around.read(), now);
    if (kept && this.origin.player === "computer" && kept.origin.player !== "computer") {
      kept.origin.player = "computer";
      kept.changes++;
    }
    this.enter(kept ?? new Visit(now, { ...this.origin }));
    // Only the first page of a visit says where it came from.
    this.origin = { ...this.origin, site: "", tag: "" };
    this.touched = this.visit!.used = now;
    this.save();
  }
  /** Forgets everything that was not sent, and the number of the visit. */
  stop() {
    this.flying?.abort();
    this.flying = null;
    this.visit = null;
    this.hunt = null;
    this.places.fill(null);
    this.isUrgent = false;
    this.around.keep(null);
  }
  /** The page came back from the browser's memory, and other pages may have counted meanwhile. */
  resume() {
    if (!this.visit) return;
    this.flying = null;
    this.visit = null;
    this.start();
  }
  private enter(visit: Visit) {
    this.visit = visit;
    this.hunt = null;
    this.isInside = this.wasInside = false;
    this.screen = new Screen();
    this.places.fill(null);
    this.isUrgent = false;
    this.left = "";
    const game = this.game;
    if (game) {
      this.card = game.card();
      this.furnish(visit, game);
      visit.learn(this.card, 0, game.pixels());
    }
    this.arrive();
  }
  private furnish(visit: Visit, { world }: Game) {
    if (!isMap(world.map)) return;
    for (const [i, name] of PLACES.entries()) this.places[i] = visit.place(name, world.map);
  }

  join(home: Home, isTown: boolean) {
    this.home = home;
    this.isTown = isTown;
    home.ready
      .then(() => {
        this.isReady = true;
        this.arrive();
      })
      .catch(() => this.giveUp());
  }
  private arrive() {
    const v = this.visit;
    if (!v || !this.isReady || !this.home) return;
    if (this.isTown && (v.hasFinished || this.home.read().hunts > 0)) v.reach(TOWN);
    // A hunt played by the computer begins before the town has answered.
    if (this.hunt?.report.n === 0 && this.hunt.isGoing && this.home.read().hunts > 0)
      v.reach(AGAIN);
  }

  watch(game: Game) {
    this.game = game;
    this.outside = game.world.time;
    if (!this.visit) return;
    this.card = game.card();
    this.furnish(this.visit, game);
    this.visit.learn(this.card, 0, game.pixels());
  }

  touch() {
    this.touched = this.around.now();
    const v = this.visit;
    if (!v) return;
    if (v.isOver(this.touched)) this.renew();
    this.visit!.used = this.touched;
  }
  private renew() {
    this.flying = null;
    this.enter(new Visit(this.around.now(), { ...this.origin }));
  }
  fail(error: string) {
    this.visit?.fail(error);
  }

  // ---------------------------------------------------------------- the hunt

  hold<I extends Controls>(input: I): I {
    this.input = input;
    return input;
  }

  /** One step of the rules was taken, outside or inside. */
  step(rules: Rules, me: Hunter) {
    const game = this.game;
    if (!game) return;
    const { world } = game;
    const isInside = rules !== world;
    if (isInside && (rules as Hall).carried) return;
    // Followed also while counting is off, so that a later visit only gets its own time.
    const passed = rules.time - (isInside ? this.within : this.outside);
    if (isInside) this.within = rules.time;
    else this.outside = rules.time;
    const v = this.visit;
    if (!v) return;

    if (!isInside && world.outcome === "calm") {
      if (this.wasInside && this.hunt) v.reach(OUT);
      this.wasInside = false;
      return;
    }
    if (!this.hunt) {
      if (passed <= 0 || !isMap(world.map)) return;
      const isAgain = v.hunts.length > 0 || (this.home?.read().hunts ?? 0) > 0;
      this.hunt = v.hunt(world.map, game.weapon ?? inHand(world, me));
      if (!this.hunt) return;
      v.reach(isAgain ? HUNT | AGAIN : HUNT);
      this.lowered = game.quality.lowered;
    }
    const hunt = this.hunt;
    if (isInside && !this.isInside) {
      this.isInside = this.wasInside = true;
      hunt.killer = -1;
      v.reach(INSIDE);
    }
    if (!hunt.isGoing) return;

    const input = this.input;
    if (input) {
      const isHeld =
        input.x !== 0 ||
        input.y !== 0 ||
        input.hook ||
        input.strike ||
        input.dodge ||
        input.brace ||
        input.call;
      const { view } = game;
      // The look a person sends is aimed from the camera and shifts while the hunter is carried.
      if (view.active) hunt.pass(passed, isInside, isHeld, view.yaw, view.pitch, 0);
      else hunt.pass(passed, isInside, isHeld, input.look.x, input.look.y, input.look.z);
      if (isHeld && view.active) this.isActive = true;
    } else hunt.pass(passed, isInside, false, 0, 0, 0);

    if (isInside) hearInside(hunt, rules.events, me);
    else {
      hearOutside(hunt, rules.events, me);
      if (world.giant.chest.broken) hunt.steps |= OPEN;
    }
    v.reach(hunt.steps);
    const lowered = game.quality.lowered;
    if (lowered > this.lowered) {
      hunt.lower(lowered - this.lowered);
      this.lowered = lowered;
    }
    if (!hunt.isGoing) this.isUrgent = true;
  }

  // ---------------------------------------------------------------- pictures

  begin(at: number) {
    if (!this.visit) return;
    this.at = at;
    this.pace.begin(this.around.clock());
  }
  end(isLive: boolean) {
    const game = this.game;
    if (!game || !this.visit) return;
    if (!this.pace.end(this.at, this.around.clock(), isLive && !this.around.isHidden())) return;
    const place = this.places[PLACES.indexOf(placeOf(game.world, game.hall()))];
    if (!place) return;
    place.add(this.pace.gap, this.pace.work);
    this.screen.add(this.pace.gap);
  }
  rest() {
    this.pace.rest();
  }

  // ---------------------------------------------------------------- sending

  /** Once a second. */
  tick() {
    const v = this.visit;
    if (!v) return;
    const now = this.around.now();
    if (this.isActive) {
      this.isActive = false;
      this.touch();
      if (this.visit !== v) return;
    }
    if (v.isOver(now)) return;
    if (!this.around.isHidden() && now - this.touched < AWAY) {
      v.seconds++;
      v.changes++;
    }
    this.measure(v);
    this.save();
    if (this.isPlanned || (!this.isUrgent && now < v.due) || !this.mayGo(v, now, false)) return;
    this.isPlanned = true;
    this.around.soon(this.deliver);
  }
  private measure(v: Visit) {
    if (!this.game) return;
    v.learn(this.card, this.screen.rate, this.game.pixels());
  }
  save() {
    if (this.visit) this.around.keep(this.visit.store());
  }

  /** The page is hidden or goes away. This is the last chance to send. */
  leave() {
    this.pace.rest();
    const v = this.visit;
    if (!v) return;
    this.measure(v);
    this.send(true);
    this.save();
  }

  /** Never two reports at once, except for the last one when the page goes away. */
  private mayGo(v: Visit, now: number, isLast: boolean) {
    if (!this.isReady || (this.flying && !isLast)) return false;
    return now >= v.refused && !v.isOver(now) && v.hasChanged;
  }

  private send(isLast: boolean) {
    if (!isLast) this.isPlanned = false;
    const v = this.visit;
    const now = this.around.now();
    if (!v || !this.mayGo(v, now, isLast)) return;
    const { text, arrived } = v.report(this.around.version);
    if (isLast && text === this.left) return;
    this.left = text;
    this.isUrgent = false;
    v.due = now + PACE;
    const flight = new AbortController();
    this.flying = flight;
    const land = (status: number) => {
      if (this.flying === flight) this.flying = null;
      if (this.visit !== v) return;
      if (status >= 200 && status < 300) arrived();
      else if (status >= 400 && status < 600) v.refuse(this.around.now());
      if (this.left === text && !(status >= 200 && status < 300)) this.left = "";
      this.save();
    };
    this.around
      .post(text, flight.signal)
      .then(land, () => land(0))
      .catch(() => this.giveUp());
  }
}

/** Only a mistyped tool parameter leads to a map that does not exist. */
const isMap = (map: number) => Number.isInteger(map) && map >= 0 && map < LANDS.length;
