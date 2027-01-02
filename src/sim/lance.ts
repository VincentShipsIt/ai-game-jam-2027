/**
 * The lance. Long, narrow and exact, and at its best on armour that is still whole. Driven in, it
 * stays as a wedge: every blow on that plate goes deeper and splits the armour further around the
 * point, until a wrench pulls the lance out along the split. Thrown, it is a hold for the hook.
 * Planted, it springs its bearer up.
 */
import { Vector3 } from "three";
import { type Face, faceNormal, nearestFace, rayBox } from "./boxes";
import type { Act, Moves, Stance } from "./moves";
import { type Armour, canWrench } from "./stages";
import { T } from "./tuning";
import type { Blow, Move } from "./weapons";
import {
  type Arm,
  type Field,
  gapTo,
  type Hit,
  nearest,
  plain,
  strike,
  type Target,
  tearOff,
  through,
  type Wield,
  wieldable,
} from "./wield";

export type LanceForm =
  | "jab"
  | "bore"
  | "pin"
  | "charge"
  | "throw"
  | "plunge"
  | "vault"
  | "lunge"
  | "wrench"
  // With the lance stuck in the armour.
  | "rock"
  | "twist"
  | "stamp"
  | "kick"
  | "pull";

export const LANCE: Arm<"lance"> = {
  id: "lance",
  name: "Lance",
  about: "Long and exact. Pierces whole armour, pins plates open, and can be thrown and hooked",
  // One shaft. The other hand holds it further up.
  hands: ["right"],
  reach: 12,
  bite: {
    quick: [1.3, 0.3, 0.25],
    heavy: [1.2, 0.5, 0.35],
    arrive: [1.3, 0.5, 0.3],
    pass: [1.2, 0.5, 0.35],
    dive: [1.2, 0.7, 0.5],
    rise: [0.5, 0.5, 1.3],
    counter: [1.2, 0.9, 0.8],
  },
  chain: [
    { cut: 5, lands: 0.1, time: 0.3, weight: 0.3 },
    { cut: 5, lands: 0.1, time: 0.3, weight: 0.3 },
    { cut: 8.5, lands: 0.18, time: 0.5, weight: 0.6 },
  ],
  window: 0.6,
  heavy: { cut: 10, lands: 0.1, time: 0.45, weight: 0.9, full: 0.75, least: 0.4 },
  arrive: { perMetre: 0.5, weight: 0.8 },
  // In flight the lance is thrown: `far` is how far, `speed` how fast it flies.
  pass: { reach: 12, from: 16, perSpeed: 0.18, open: 0.5, far: 60, speed: 110, weight: 0.8 },
  dive: { cut: 6, lands: 0, time: 0.45, weight: 1, speed: 66, perMetre: 0.4, reach: 10, far: 60 },
  rise: { cut: 4, lands: 0.18, time: 0.4, weight: 0.5, speed: 30 },
  counter: { cut: 8, lands: 0.08, time: 0.42, weight: 0.8, close: 2.2, far: 44, speed: 72 },
  wrench: { lands: 0.16, time: 0.5, weight: 1, speed: 24 },
};

/** How well work on a stuck lance, and pulling it out, go through each state of armour. */
export const WORK: readonly [number, number, number] = [1.2, 1, 0.6];
const worked = (a: Armour) => through(a, WORK);

/** The same buttons while the lance sits in the armour: hands and boots on the shaft. */
export const STUCK: Arm<"lance"> = {
  ...LANCE,
  bite: {
    quick: WORK,
    heavy: WORK,
    arrive: WORK,
    pass: WORK,
    dive: WORK,
    rise: WORK,
    counter: WORK,
  },
  chain: [
    { cut: 6, lands: 0.16, time: 0.55, weight: 0.6 },
    { cut: 7, lands: 0.18, time: 0.6, weight: 0.7 },
  ],
  heavy: { cut: 11, lands: 0.16, time: 0.55, weight: 0.85, full: 0.65, least: 0.4 },
  arrive: { perMetre: 0.25, weight: 0.9 },
  dive: { ...LANCE.dive, cut: 4.5, perMetre: 0.2 },
  counter: { ...LANCE.counter, cut: 6 },
};

export const PIN = {
  /** A firmly seated lance lets every blow on its plate through this much more. */
  more: 0.8,
  /** Share of each blow that runs on as a split around the point. */
  splits: 2.1,
  /** Toughness of work that loosens a full seat most of the way. */
  lasts: 14,
  /** How firmly the shortest hold seats it. */
  least: 0.45,
  /** What pulling out a fresh lance takes by itself. */
  pull: 3.5,
  /** Coming down on the shaft drives it deeper: this much seat per point of the blow. */
  drives: 0.05,
  /** What is left of work on a shaft that sits slack. */
  slack: 0.2,
  /** Below this seat the shaft rattles in its hole: time to pull. */
  rattles: 0.45,
};

export const THROW = {
  cut: 6,
  /** Each metre thrown adds this. */
  perMetre: 0.5,
  lands: 0,
  time: 0.35,
  weight: 0.8,
  /** Radians beside the crosshair in which a throw still finds armour. Narrower than a sweep. */
  assist: 0.3,
  /** Share of the seat a throw keeps when it strikes at a flat angle. */
  glance: 0.6,
  /** Thrown from this far it seats deepest. */
  run: 25,
};

export const HOLD = {
  /** The hook finds the sling of one's own lance this far off the crosshair. */
  assist: 0.5,
  /** Metres the shaft stands out of the armour. The cable holds its end. */
  out: 2,
  /** Speed the reel has at once on the way to it. */
  reel: 50,
  /** Work each second on the cable does to the split, hanging still and per metre a second. */
  hang: 1,
  swing: 0.12,
};

export const VAULT = {
  /** Metres up, and out from the wall at the widest. */
  high: 13,
  out: 8,
  /** From the ground: metres ahead. */
  ahead: 14,
  /** Looking up this much turns a dodge on the ground into a vault. */
  looksUp: 0.35,
};

/** Half the width of a thrust, in metres. */
export const WIDTH = 0.8;

// ---------------------------------------------------------------- the wedge

export interface Pin<P extends Target = Target> {
  target: P;
  /** Where the point sits and which way the shaft stands out, in the target's own frame. */
  local: Vector3;
  out: Vector3;
  /** How firmly it sits, 0 to 1. Work loosens it. */
  seat: number;
  /** Toughness that comes away when it is pulled out. */
  split: number;
}

/** Every lance stuck in something in one fight, so that anybody's blow on that plate counts. */
export class Pins<P extends Target = Target> {
  readonly all: Pin<P>[] = [];
  in(target: Armour) {
    return this.all.filter((p) => p.target === target);
  }
  /** What a blow of `cut` on `target` becomes, after the wedges in it had their share. */
  through(target: Armour, cut: number) {
    let total = cut;
    for (const pin of this.in(target)) total += wedge(pin, cut);
    return total;
  }
  add(pin: Pin<P>) {
    this.all.push(pin);
  }
  remove(pin: Pin<P>) {
    const i = this.all.indexOf(pin);
    if (i >= 0) this.all.splice(i, 1);
  }
}

/** One blow works on one wedge. Returns what the wedge adds to the blow. */
export function wedge(pin: Pin, cut: number) {
  if (cut <= 0) return 0;
  // Integrated over the blow, so that one big blow and many small ones agree.
  const left = pin.seat * Math.exp(-cut / PIN.lasts);
  const used = (pin.seat - left) * PIN.lasts;
  pin.seat = left;
  pin.split += used * PIN.splits;
  return used * PIN.more;
}

/** What pulling the lance out takes. */
export const pullOf = (pin: Pin) => (PIN.pull * pin.seat + pin.split) * worked(pin.target);

/** Where the cable holds a stuck lance. */
export function slingOf(pin: Pin, out: Vector3) {
  const { box } = pin.target;
  return box.toWorld(out.copy(pin.local).addScaledVector(pin.out, HOLD.out), out);
}

// ---------------------------------------------------------------- narrow and exact

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();

/** The first armour on the narrow line of a thrust. */
export function pierce<P extends Target>(
  from: Vector3,
  dir: Vector3,
  targets: readonly P[],
  reach: number = LANCE.reach,
  width = WIDTH,
): { target: P; at: Vector3; far: number } | null {
  let best: { target: P; at: Vector3; far: number } | null = null;
  for (const target of targets) {
    if (target.broken) continue;
    let far = rayBox(from, dir, target.box, reach);
    if (far >= 0) a.copy(from).addScaledVector(dir, far);
    else {
      // Just beside the line, within the width of the shaft. Walk toward the closest approach.
      far = Math.max(0, Math.min(reach, b.subVectors(target.box.pos, from).dot(dir)));
      for (let i = 0; i < 4; i++) {
        nearest(target.box, c.copy(from).addScaledVector(dir, far), a);
        far = Math.max(0, Math.min(reach, b.subVectors(a, from).dot(dir)));
      }
      if (far <= 0 || c.copy(from).addScaledVector(dir, far).distanceTo(a) > width) continue;
    }
    if (!best || far < best.far) best = { target, at: a.clone(), far };
  }
  return best;
}

/** How squarely a point meets a face: 1 head on, 0 along it. */
export const square = (dir: Vector3, out: Vector3) => Math.max(0, -dir.dot(out));

/** The armour a throw from here would go for. */
export function markFor<P extends Target>(
  from: Vector3,
  look: Vector3,
  targets: readonly P[],
  far: number = LANCE.pass.far,
): P | null {
  const direct = pierce(from, look, targets, far);
  if (direct) return direct.target;
  let best: P | null = null;
  let least = THROW.assist;
  for (const t of targets) {
    if (t.broken) continue;
    nearest(t.box, from, a);
    if (a.distanceTo(from) > far) continue;
    // Measured to the nearest edge as well as the middle, for armour that is wide.
    const angle = Math.min(
      a.sub(from).normalize().angleTo(look),
      b.subVectors(t.box.pos, from).normalize().angleTo(look),
    );
    if (angle < least) {
      least = angle;
      best = t;
    }
  }
  return best;
}

// ---------------------------------------------------------------- the vault

/** Seconds from take-off to the top of a vault. */
const APEX = Math.sqrt((2 * VAULT.high) / T.fighter.gravity);
/** Off a wall the arc is back at the wall after this long, three quarters of the height up. */
const BACK = 1.5 * APEX;

/**
 * Take-off from a planted lance. `out` is the way off the surface it stands in. Fills `vel` with
 * the speed and `pull` with the steady draw back to the wall that bends the arc home.
 */
export function spring(out: Vector3, look: Vector3, vel: Vector3, pull: Vector3) {
  const g = T.fighter.gravity;
  pull.set(0, 0, 0);
  if (out.y > 0.7) {
    vel.set(look.x, 0, look.z);
    if (vel.lengthSq() < 1e-4) vel.set(0, 0, 1);
    return vel.setLength(VAULT.ahead / (2 * APEX)).setY(g * APEX);
  }
  a.set(out.x, 0, out.z);
  if (a.lengthSq() < 1e-4) a.set(-look.x, 0, -look.z);
  a.normalize();
  // x(t) = v t - k t²/2 peaks at `out` halfway home.
  const k = (8 * VAULT.out) / (BACK * BACK);
  pull.copy(a).multiplyScalar(-k);
  return vel
    .copy(a)
    .multiplyScalar((k * BACK) / 2)
    .setY(g * APEX);
}

// ---------------------------------------------------------------- in hand

export interface Flight<P extends Target = Target> {
  target: P;
  pos: Vector3;
  way: Vector3;
  /** Where on the target it will strike, in the target's frame. */
  local: Vector3;
  cut: number;
  /** Metres from the hand to the target when thrown. */
  far: number;
}

const IN_HAND: Record<Move, LanceForm> = {
  quick: "jab",
  heavy: "pin",
  arrive: "charge",
  pass: "throw",
  dive: "plunge",
  rise: "vault",
  counter: "lunge",
  wrench: "wrench",
};
const ON_SHAFT: Record<Move, LanceForm> = {
  quick: "rock",
  heavy: "twist",
  arrive: "stamp",
  pass: "kick",
  dive: "stamp",
  rise: "vault",
  counter: "kick",
  wrench: "pull",
};

/** This close to armour a thrust needs no aim, because the body faces it. */
const CLOSE = 4;

export class Lance<P extends Target = Target> implements Wield<P> {
  form: LanceForm = "jab";
  pin: Pin<P> | null = null;
  flight: Flight<P> | null = null;
  /** Set in the step in which the thrown lance struck. */
  struck: Hit<P> | null = null;
  /** The arc off a planted lance, while it lasts. */
  arc: { age: number; pull: Vector3 } | null = null;
  private readonly eye = new Vector3();
  private readonly look = new Vector3(0, 0, 1);
  private readonly stance = {} as Stance;
  private readonly forms = new WeakMap<Act, LanceForm>();
  private speed = 0;
  /** The button stayed down since the vault began. */
  private holdsOn = false;
  /** A press that meant nothing stays nothing until it is let go. */
  private isMuted = false;
  private wasDown = false;

  constructor(
    readonly moves: Moves,
    readonly pins: Pins<P> = new Pins<P>(),
  ) {
    moves.cutter = wieldable(LANCE);
  }

  get inHand() {
    return !this.pin && !this.flight;
  }
  /** Worked loose in its hole: time to pull it out. */
  get rattles() {
    return !!this.pin && this.pin.seat < PIN.rattles;
  }
  /** Metres from the hunter to the armour the lance is stuck in. Anywhere on it, one is at it. */
  get toPin() {
    return this.pin ? gapTo(this.pin.target.box, this.eye) : Number.POSITIVE_INFINITY;
  }
  formOf(act: Act): LanceForm {
    return this.forms.get(act) ?? (this.pin ? ON_SHAFT : IN_HAND)[act.move];
  }
  /** Where a dive or an answer out of a dodge has to carry the hunter: to the stuck lance. */
  get bound(): P | null {
    return this.pin?.target ?? null;
  }

  step(strike: boolean, leap: boolean, f: Field<P>, dt: number): Act | null {
    const { moves } = this;
    this.eye.copy(f.eye);
    this.look.copy(f.look);
    this.speed = f.stance.speed;
    this.struck = null;
    if (this.pin?.target.broken || this.flight?.target.broken) this.recall();
    if (this.flight) this.fly(dt);
    moves.cutter = wieldable(this.pin ? STUCK : LANCE);

    const s = Object.assign(this.stance, f.stance);
    const flies = s.footing === "air" || s.footing === "cable";
    // No edge is ever held out in flight: the lance is thrown or it is elsewhere.
    if (flies) s.speed = 0;
    const press = strike && !this.wasDown;
    this.wasDown = strike;
    if (!strike) this.isMuted = false;
    if (!strike || leap) this.holdsOn = false;
    if (this.arc && (s.footing !== "air" || leap)) this.settled();
    if (this.arc) {
      this.arc.age += dt;
      // Held on through the vault: from the top it becomes a plunge.
      if (this.holdsOn && this.arc.age >= APEX * 0.9) {
        this.holdsOn = false;
        s.canDive = true;
        moves.cancel();
        moves.follow();
      }
    }

    let button = strike && !this.isMuted;
    const canThrow = this.inHand && !!f.aimed && gapTo(f.aimed.box, f.eye) <= LANCE.pass.far;
    if (this.inHand) {
      s.canSweep = flies && canThrow;
      // Hanging far out on the cable, a tap throws too.
      if (s.canSweep && s.footing === "cable" && !f.near) s.footing = "air";
    } else {
      const far = this.toPin;
      const isAt = far <= LANCE.reach;
      s.canSweep = false;
      s.canWrench = isAt && f.held === this.pin?.target;
      s.canRise &&= isAt;
      s.canDive &&= far <= LANCE.dive.far;
      s.canArrive &&= !!this.pin && f.held === this.pin.target;
      // Away from the lance only the moves that carry one back to it are left.
      const carries = (s.canDive && flies) || (moves.canCounter && far <= LANCE.counter.far);
      if (!this.pin || (!isAt && s.footing !== "pulled" && !carries)) {
        if (press) this.isMuted = true;
        button = false;
      }
    }

    const landed = moves.step(button, leap, s, dt);
    const { started } = moves;
    if (started?.move === "quick" && !this.inHand && this.toPin > LANCE.reach) {
      // A tap in the air with empty hands.
      moves.cancel();
      moves.started = null;
    } else if (started) this.began(started, f, canThrow);
    return landed;
  }

  private began(act: Act, f: Field<P>, canThrow: boolean) {
    let form = (this.pin ? ON_SHAFT : IN_HAND)[act.move];
    if (form === "jab" && act.isFinish) form = "bore";
    const set = (move: Move, blow: Blow, cut = blow.cut * act.bonus) =>
      Object.assign(act, {
        move,
        cut,
        lands: blow.lands,
        time: blow.time,
        weight: blow.weight,
        isCarried: false,
        hasLanded: false,
      });
    // On the ground Leap is a dodge. With nothing to lunge at, or looking up, it is a vault.
    if (form === "lunge" && f.isAfoot && !act.isClose && (!f.near || f.look.y > VAULT.looksUp)) {
      form = "vault";
      set("rise", LANCE.rise);
    }
    if (form === "throw" || (form === "pin" && !f.near && canThrow)) {
      const wound = form === "pin" ? 0.7 + 0.3 * this.wound(act) : 1;
      form = "throw";
      const far = gapTo(f.aimed!.box, f.eye);
      const cut = THROW.cut + far * THROW.perMetre + this.speed * LANCE.pass.perSpeed;
      set("pass", THROW, cut * wound);
      // It leaves the hand at once, so that the hook can follow straight after.
      act.hasLanded = true;
      this.launch(f.aimed!, act.cut);
    }
    this.settled();
    this.holdsOn = form === "vault";
    this.form = form;
    this.forms.set(act, form);
  }

  /** How far a held blow was wound up, 0 to 1. */
  private wound(act: Act) {
    const { cut, least } = LANCE.heavy;
    return Math.max(0, Math.min(1, (act.cut / act.bonus / cut - least) / (1 - least)));
  }

  /** A wrench that only frees the lance is done braced on the spot. With loose armour one kicks off. */
  get staysOn() {
    return this.form === "pull" && !!this.pin && !canWrench(this.pin.target);
  }

  /** A leap far out on the cable that holds the sling draws in first and pulls on arrival. */
  fetches(held: P | null) {
    return !!this.pin && held === this.pin.target && this.toPin > LANCE.reach;
  }
  kick() {
    const act = this.moves.kick();
    if (act) {
      this.form = this.pin ? "pull" : "wrench";
      this.forms.set(act, this.form);
    }
    return act;
  }

  /** The planted lance lets go. `out` is the way off what it stood in. Returns the speed. */
  takeOff(out: Vector3, vel: Vector3) {
    this.arc = { age: 0, pull: new Vector3() };
    return spring(out, this.look, vel, this.arc.pull);
  }
  /** One step along the arc, on top of gravity and the usual flight. */
  soar(vel: Vector3, dt: number) {
    if (this.arc && this.arc.age > BACK + APEX) this.settled();
    if (this.arc) vel.addScaledVector(this.arc.pull, dt);
    return vel;
  }
  /** The arc of the vault is over. */
  settled() {
    this.arc = null;
    this.holdsOn = false;
  }

  arrive(drop = 0) {
    return this.moves.arrive(drop);
  }
  /** Knocked away. A stuck lance stays stuck. */
  drop() {
    this.moves.drop();
    this.settled();
  }
  /** Back in hand at once, when its plate is gone or its owner leaves the fight. */
  recall() {
    if (this.pin) this.pins.remove(this.pin);
    this.pin = this.flight = null;
    this.moves.cutter = wieldable(LANCE);
  }

  meets(act: Act, f: Field<P>, targets: readonly P[], aimed: P | null = f.near): P[] {
    const form = this.formOf(act);
    if (form === "pull") return this.pin ? [this.pin.target] : [];
    const first = aimed && !aimed.broken ? aimed : null;
    if (this.pin) {
      const { target } = this.pin;
      const reaches = gapTo(target.box, f.eye) <= LANCE.reach + 4;
      return reaches || (first === target && act.move !== "quick") ? [target] : [];
    }
    if (act.move !== "quick" && act.move !== "heavy") return first ? [first] : [];
    const line = pierce(f.eye, f.look, targets);
    if (line) return [line.target];
    return first && gapTo(first.box, f.eye) <= CLOSE ? [first] : [];
  }

  land(act: Act, targets: readonly P[]): Hit<P>[] {
    const form = this.formOf(act);
    const t = targets.find((x) => !x.broken);
    if (form === "pull") return this.pin && !this.pin.target.broken ? [this.pull(act.weight)] : [];
    if (!t) return [];
    if (form === "wrench") return [tearOff(t, form, act.weight)];
    if (form === "vault") {
      // Planting pushes off. It neither uses a seam nor closes one.
      return [plain(t, form, "rise", act.cut, through(t, LANCE.bite.rise), act.weight)];
    }
    if (this.pin) return [this.work(form, act.move, act.cut, act.weight)];
    const hit = this.cut(t, form, act.move, act.cut, act.weight, act.isFinish);
    if (form === "pin") this.seat(t, hit, PIN.least + (1 - PIN.least) * this.wound(act));
    else if (form === "plunge") this.seat(t, hit, 1);
    return [hit];
  }

  /** Nothing is cut in passing. */
  pass(): Hit<P> | null {
    return null;
  }

  come(target: P) {
    this.moves.cutter = wieldable(this.pin ? STUCK : LANCE);
    const cut = this.moves.arriveCut();
    if (this.pin) {
      if (this.pin.target !== target) return null;
      this.form = "stamp";
      return this.work("stamp", "arrive", cut, STUCK.arrive.weight);
    }
    this.form = "charge";
    return this.cut(target, "charge", "arrive", cut, LANCE.arrive.weight);
  }

  private cut(t: P, form: LanceForm, move: Move, cut: number, weight: number, isFinish = false) {
    const hit = strike(t, form, move, cut, weight, LANCE.bite, isFinish);
    // Through the wedge of another hunter in the same plate.
    hit.cut = this.pins.through(t, hit.cut);
    return hit;
  }

  private work(form: LanceForm, move: Move, cut: number, weight: number): Hit<P> {
    const pin = this.pin!;
    if (form === "stamp") {
      // The whole body comes down on the shaft and drives the point in again.
      const hit = strike(pin.target, form, move, cut, weight, STUCK.bite);
      pin.seat = Math.min(1, pin.seat + hit.cut * PIN.drives);
      const more = 1 + PIN.more * pin.seat;
      return { ...hit, cut: hit.cut * more, share: hit.share * more };
    }
    // Hands on the shaft move the armour only as far as the point still holds it.
    const hold = PIN.slack + (1 - PIN.slack) * pin.seat;
    const hit = strike(pin.target, form, move, cut * hold, weight, STUCK.bite);
    hit.share *= hold * (1 + PIN.more * pin.seat);
    hit.cut = this.pins.through(pin.target, hit.cut);
    return hit;
  }

  private pull(weight: number): Hit<P> {
    const pin = this.pin!;
    this.recall();
    if (canWrench(pin.target)) return tearOff(pin.target, "pull", weight);
    const hit = plain(pin.target, "pull", "wrench", 0, worked(pin.target), weight);
    hit.cut = this.pins.through(pin.target, pullOf(pin));
    return hit;
  }

  // ------------------------------------------------------------ throwing and seating

  private launch(target: P, cut: number) {
    const at = this.spotOn(target);
    this.flight = {
      target,
      pos: this.eye.clone(),
      way: at.clone().sub(this.eye).normalize(),
      local: target.box.toLocal(at, new Vector3()),
      cut,
      far: at.distanceTo(this.eye),
    };
  }

  private fly(dt: number) {
    const fl = this.flight!;
    const at = fl.target.box.toWorld(fl.local, new Vector3());
    const left = at.distanceTo(fl.pos);
    if (left > 1e-3) fl.way.subVectors(at, fl.pos).divideScalar(left);
    const step = LANCE.pass.speed * dt;
    if (left > step) {
      fl.pos.addScaledVector(fl.way, step);
      return;
    }
    this.flight = null;
    const hit = this.cut(fl.target, "throw", "pass", fl.cut, THROW.weight);
    const head = square(
      fl.way,
      faceNormal(nearestFace(fl.local, fl.target.box.half), fl.target.box, a),
    );
    const run = Math.min(1, fl.far / THROW.run);
    const seat = (THROW.glance + (1 - THROW.glance) * head) * (0.8 + 0.2 * run);
    this.seat(fl.target, hit, seat, at);
    this.struck = hit;
  }

  /** On the line of sight when it meets the target, else at the point nearest the hunter. */
  private spotOn(target: P) {
    const t = rayBox(this.eye, this.look, target.box, LANCE.pass.far * 1.5);
    if (t >= 0) return this.eye.clone().addScaledVector(this.look, t);
    return nearest(target.box, this.eye, new Vector3());
  }

  private seat(target: P, hit: Hit<P>, seat: number, at = this.spotOn(target)) {
    const { box } = target;
    const local = box.toLocal(at, new Vector3());
    const face: Face = nearestFace(local, box.half);
    local.setComponent(face.axis, face.sign * box.half.getComponent(face.axis));
    this.pin = {
      target,
      local,
      out: new Vector3().setComponent(face.axis, face.sign),
      // Into an open seam it goes all the way.
      seat: hit.seam ? 1 : Math.min(1, seat),
      split: 0,
    };
    this.pins.add(this.pin);
    this.moves.cutter = wieldable(STUCK);
  }

  // ------------------------------------------------------------ a hold for the hook

  /**
   * Whether a hook thrown from `from` along `look` takes the sling of this lance. `seen` is the
   * armour that hook would bite otherwise. The answer is where the cable holds.
   */
  catches(from: Vector3, look: Vector3, range: number, seen: P | null = null) {
    const { pin } = this;
    if (!pin || pin.target.broken) return null;
    const at = slingOf(pin, new Vector3());
    const far = at.distanceTo(from);
    if (far > range) return null;
    const angle = a.subVectors(at, from).angleTo(look);
    // Beside it the hook goes into the sling, unless it is meant for other armour.
    const isBeside = gapTo(pin.target.box, from) <= LANCE.reach;
    const isMeant = seen ? seen === pin.target : isBeside || angle < HOLD.assist;
    if (!isMeant) return null;
    return { target: pin.target, at, local: pin.target.box.toLocal(at, new Vector3()), far };
  }

  /** One step on a cable that holds the sling: one's own weight works the split. */
  hang(speed: number, dt: number) {
    if (this.pin) wedge(this.pin, (HOLD.hang + HOLD.swing * speed) * dt * worked(this.pin.target));
  }
}
