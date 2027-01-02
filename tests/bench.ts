/**
 * A bench for weapons, without a world: one plate on a wall, the real recognition of moves, and
 * hands like a person's. Run `bun tests/bench.ts` to see how each weapon does.
 */
import { Vector3 } from "three";
import { Box, random } from "../src/sim/boxes";
import { haste } from "../src/sim/cable";
import { HOLD, Lance, markFor, slingOf } from "../src/sim/lance";
import { type Act, Moves, type Stance } from "../src/sim/moves";
import { bite, canWrench, type Stage, stageOf, within } from "../src/sim/stages";
import { carriedOn, Sword } from "../src/sim/sword";
import { T } from "../src/sim/tuning";
import { CUTTERS, type Cutter } from "../src/sim/weapons";
import {
  type Field,
  gapTo,
  type Hit,
  nearest,
  strike,
  type Target,
  tearOff,
  type Wield,
} from "../src/sim/wield";

const dt = T.step;
const OUT = new Vector3(0, 0, 1);

/** The knives as the fight carries them out: one plate at a time. */
class Knives implements Wield<Target> {
  form = "quick";
  constructor(readonly moves: Moves) {
    moves.cutter = CUTTERS.knives;
  }
  step(s: boolean, l: boolean, f: Field<Target>, d: number) {
    const landed = this.moves.step(s, l, f.stance, d);
    if (this.moves.started) this.form = this.moves.started.move;
    return landed;
  }
  arrive(drop = 0) {
    return this.moves.arrive(drop);
  }
  kick() {
    return this.moves.kick();
  }
  drop() {
    this.moves.drop();
  }
  meets(_: Act, f: Field<Target>, __: readonly Target[], aimed: Target | null = f.near) {
    return aimed ? [aimed] : [];
  }
  land(act: Act, [t]: readonly Target[]) {
    if (!t) return [];
    if (act.move === "wrench") return [tearOff(t, "wrench", act.weight)];
    return [
      strike(t, act.move, act.move, act.cut, act.weight, this.moves.cutter.bite, act.isFinish),
    ];
  }
  pass(t: Target, speed: number) {
    const { bite: table, pass } = this.moves.cutter;
    return strike(t, "pass", "pass", this.moves.passCut(speed), pass.weight, table);
  }
  come(t: Target) {
    const { bite: table, arrive } = this.moves.cutter;
    return strike(t, "arrive", "arrive", this.moves.arriveCut(), arrive.weight, table);
  }
}

export type Kind = "knives" | "sword" | "lance";
export const KINDS: readonly Kind[] = ["knives", "sword", "lance"];

export interface Keys {
  strike: boolean;
  leap: boolean;
  hook: boolean;
  across: boolean;
}

type Body = "cling" | "air" | "pulled" | "carried" | "rise" | "vault";

/** One hunter and one plate, the size of a thigh plate, 40 m up a wall that faces +z. */
export class Bench {
  readonly plate: Target;
  readonly moves = new Moves();
  readonly hand: Wield<Target>;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly look = new Vector3(0, 0, -1);
  body: Body = "air";
  time = 0;
  /** The cable sits in the plate. */
  isHooked = false;
  private hookIn = -1;
  private onSling = false;
  private from = 0;
  private top = 0;
  private sweepLeft = 0;
  private sweepSpeed = 0;
  private hasSwept = false;
  private side = 1;
  private readonly goal = new Vector3();
  /** Seconds until a blow comes down on the plate. Infinite while none comes. */
  threat = Number.POSITIVE_INFINITY;
  private threatIn: number;
  readonly log: { form: string; move: string; cut: number; at: number; stage: Stage }[] = [];
  stunned = 0;
  /** How far the aim is off. */
  readonly sway = new Vector3();
  keys: Keys = { strike: false, leap: false, hook: false, across: false };
  was: Keys = { ...this.keys };

  constructor(
    readonly kind: Kind,
    toughness: number = T.plate.leg,
    readonly danger = 0,
    /** Metres out from the plate at the start. */
    start = 40,
  ) {
    const box = new Box("plate", new Vector3(8.5, 9.5, 8.5));
    box.pos.set(0, 40, -8.5);
    box.remember();
    this.plate = { box, tear: 0, toughness, broken: false, seam: false };
    this.hand =
      kind === "sword"
        ? new Sword(this.moves)
        : kind === "lance"
          ? new Lance(this.moves)
          : new Knives(this.moves);
    this.threatIn = danger;
    this.pos.set(0, 30, start);
  }
  get w(): Cutter {
    return this.moves.cutter;
  }
  get lance() {
    return this.hand instanceof Lance ? this.hand : null;
  }
  get sword() {
    return this.hand instanceof Sword ? this.hand : null;
  }
  get gap() {
    return gapTo(this.plate.box, this.pos);
  }
  get stage() {
    return stageOf(this.plate);
  }

  private cling(at: Vector3) {
    const { half, pos } = this.plate.box;
    this.pos.set(
      Math.max(-half.x, Math.min(half.x, at.x)),
      Math.max(pos.y - half.y, Math.min(pos.y + half.y, at.y)),
      T.cut.off,
    );
    this.vel.set(0, 0, 0);
    this.body = "cling";
    this.isHooked = this.onSling = false;
    this.hookIn = -1;
  }

  private apply(hit: Hit | null) {
    if (!hit || this.plate.broken) return;
    const stage = this.stage;
    const before = this.plate.tear;
    this.plate.tear = hit.tearsOff
      ? this.plate.toughness
      : Math.min(this.plate.toughness, before + hit.cut);
    if (this.plate.tear >= this.plate.toughness) this.plate.broken = true;
    this.log.push({
      form: hit.form,
      move: hit.move,
      cut: this.plate.tear - before,
      at: this.time,
      stage,
    });
  }

  private field(): Field<Target> {
    const { w, body } = this;
    const gap = this.gap;
    const footing = body === "cling" ? "firm" : body === "pulled" ? "pulled" : "air";
    const near = gap <= w.reach ? this.plate : null;
    const stance: Stance = {
      footing,
      speed: this.vel.length(),
      canDive:
        footing === "air" && this.pos.y > T.cut.diveFrom && this.vel.y < 0.5 && gap < w.dive.far,
      canRise: footing === "air" && gap < 14,
      canWrench: this.isHooked && canWrench(this.plate) && gap <= w.reach,
      isComing: this.moves.isFleeing && this.isThreatened,
      canSweep: footing === "air" && gap < w.pass.far,
      isAcross: this.keys.across,
      canArrive: footing === "pulled" && this.moves.run + gap > w.reach,
    };
    return {
      stance,
      eye: this.pos,
      look: this.look,
      isAfoot: false,
      near,
      held: this.isHooked ? this.plate : null,
      aimed: markFor(this.pos, this.look, [this.plate]),
    };
  }

  step(keys: Partial<Keys>) {
    this.was = this.keys;
    const k: Keys = { strike: false, leap: false, hook: false, across: false, ...keys };
    this.keys = k;
    const leap = k.leap && !this.was.leap;
    const hook = k.hook && !this.was.hook;
    this.time += dt;
    this.look.subVectors(this.plate.box.pos, this.pos).normalize();
    if (this.body === "cling") this.look.set(0, 0, -1);
    this.look.add(this.sway).normalize();
    this.endanger();

    if (hook && !this.isHooked && this.hookIn < 0) {
      const sling = this.lance?.catches(this.pos, this.look, T.hook.range, this.plate);
      if (this.body === "cling") {
        if (sling || canWrench(this.plate)) {
          this.moves.cancel();
          this.isHooked = true;
        }
      } else if (this.gap < T.hook.range) {
        this.moves.cancel();
        this.onSling = !!sling;
        this.hookIn = this.gap / T.hook.speed;
        this.body = "air";
      }
    }
    if (this.hookIn >= 0) {
      this.hookIn -= dt;
      if (this.hookIn < 0) {
        this.isHooked = true;
        this.body = "pulled";
        if (this.onSling) this.vel.subVectors(this.plate.box.pos, this.pos).setLength(HOLD.reel);
      }
    }

    const f = this.field();
    const landed = this.hand.step(k.strike, leap, f, dt);
    if (this.lance?.struck) this.apply(this.lance.struck);
    const { started } = this.moves;
    if (started) this.begin(started);
    if (landed) this.land(landed, f);
    if (leap && started?.move !== "wrench" && this.body === "cling") {
      const flees = this.isThreatened;
      this.moves.leapt(true, flees);
      this.isHooked = false;
      this.body = "air";
      this.pos.z += 1.2;
      this.vel.set(k.across ? T.fighter.leap : 0, T.fighter.leap, T.fighter.leap);
      if (flees)
        this.vel
          .set(0, 0.3, 1)
          .setLength(T.slap.flee)
          .setY(this.vel.y + 6);
    }
    this.move(k);
  }

  private endanger() {
    if (!this.danger) return;
    if (!this.isThreatened) {
      if (this.body === "cling") this.threatIn -= dt;
      if (this.threatIn <= 0) this.threat = T.slap.aim;
      return;
    }
    this.threat -= dt;
    if (this.threat > 0) return;
    this.threat = Number.POSITIVE_INFINITY;
    this.threatIn = this.danger;
    if (this.gap < T.hit.slap.radius && this.body !== "carried") {
      this.hand.drop();
      this.isHooked = false;
      this.hookIn = -1;
      this.body = "air";
      this.vel.set(0, 9, 22);
      this.stunned = 1;
    } else if (this.moves.hasLeapt) this.moves.missed();
  }
  get isThreatened() {
    return this.threat < Number.POSITIVE_INFINITY;
  }

  private begin(act: Act) {
    const { half, pos } = this.plate.box;
    const low = pos.y - half.y * 0.7;
    if (act.move === "wrench" && this.lance?.staysOn) return;
    if (act.move === "wrench") {
      this.body = "air";
      this.vel.set(0, 0.3, 1).setLength(this.w.wrench.speed);
      this.vel.y += 8;
      this.pos.z += 1.5;
    } else if (act.move === "rise") {
      this.from = this.pos.y;
      if (this.lance) {
        this.body = "vault";
        this.vel.set(0, 0, 0);
      } else {
        this.body = "rise";
        this.top = pos.y + half.y;
      }
    } else if (act.isCarried) {
      this.from = this.pos.y;
      this.isHooked = false;
      if (act.move === "pass") {
        this.side = -this.side;
        this.goal.set(0, Math.max(pos.y - 5, Math.min(pos.y + 5, this.pos.y)), 5);
        this.sweepLeft = half.x * 0.8 + 10;
        this.hasSwept = false;
        this.sweepSpeed = Math.min(T.swing.fast, Math.max(this.w.pass.speed, this.vel.length()));
      } else if (this.lance?.pin) slingOf(this.lance.pin, this.goal);
      else
        this.goal.set(
          this.pos.x * 0.5,
          act.move === "dive" ? Math.min(this.pos.y, low) : this.pos.y,
          0,
        );
      this.body = "carried";
    }
  }

  private land(act: Act, f: Field<Target>) {
    const { w } = this;
    const { move } = act;
    const reach =
      move === "wrench"
        ? Number.POSITIVE_INFINITY
        : move === "dive"
          ? w.dive.reach + 4
          : move === "rise"
            ? w.reach + 8
            : move === "counter"
              ? w.reach + 4
              : w.reach;
    const aimed = this.gap <= reach ? this.plate : null;
    for (const hit of this.hand.land(act, this.hand.meets(act, f, [this.plate], aimed)))
      this.apply(hit);
    if (act.move === "wrench") this.isHooked = false;
    if (this.body === "vault" && act.move === "rise") {
      this.lance?.takeOff(OUT, this.vel);
    }
  }

  private move(k: Keys) {
    const act = this.moves.act;
    const { w } = this;
    this.stunned = Math.max(0, this.stunned - dt);
    switch (this.body) {
      case "cling": {
        if (this.sword) {
          const v = carriedOn(this.sword.carry(dt, new Vector3()), this.look, OUT, new Vector3());
          const { half, pos } = this.plate.box;
          this.pos.x = Math.max(-half.x, Math.min(half.x, this.pos.x + v.x * dt));
          this.pos.y = Math.max(pos.y - half.y, Math.min(pos.y + half.y, this.pos.y + v.y * dt));
        }
        return;
      }
      case "pulled": {
        const to = nearest(this.plate.box, this.pos, new Vector3());
        if (this.onSling && this.lance?.pin) slingOf(this.lance.pin, to);
        const way = to.clone().sub(this.pos);
        const d = way.length();
        way.normalize();
        const speed = haste(this.vel, way, dt);
        if (d < speed * dt + 1.5) {
          if (this.moves.isDrawn) this.apply(this.hand.come(this.plate));
          this.cling(to);
          return;
        }
        this.vel.copy(way).multiplyScalar(speed);
        this.pos.addScaledVector(this.vel, dt);
        return;
      }
      case "rise": {
        if (act?.move !== "rise") {
          this.body = "air";
          return;
        }
        if (act.age > act.time * 0.8) {
          if (k.strike) {
            this.body = "air";
            this.pos.z += 3;
            this.vel.set(0, 0.3, 1).setLength(12);
            this.moves.cancel();
            this.moves.follow();
          } else this.cling(this.pos);
          return;
        }
        const up = w.rise.speed * (1 - (act.age / act.time) * 0.6);
        this.vel.set(0, this.pos.y > this.top ? up * 0.25 : up, (2.4 - this.pos.z) * 8);
        this.pos.addScaledVector(this.vel, dt);
        return;
      }
      case "vault": {
        if (act?.move === "rise" && !act.hasLanded) return;
        if (!this.lance?.arc) {
          this.body = "air";
          return;
        }
        this.lance.soar(this.vel, dt);
        this.vel.y -= T.fighter.gravity * dt;
        this.pos.addScaledVector(this.vel, dt);
        if (this.pos.z <= T.cut.off && this.vel.z < 0) this.cling(this.pos);
        return;
      }
      case "carried": {
        if (!act?.isCarried) {
          this.body = "air";
          return;
        }
        const way = this.goal.clone().sub(this.pos);
        const d = way.length();
        if (act.move === "pass") {
          const s = this.sweepSpeed * dt;
          if (!this.hasSwept) {
            this.vel.copy(way).setLength(this.sweepSpeed);
            if (d < s + 1) {
              this.hasSwept = true;
              act.hasLanded = true;
              this.apply(this.hand.pass(this.plate, this.sweepSpeed));
            }
          } else {
            this.vel.set(this.side, -0.25, 0).setLength(this.sweepSpeed);
            this.sweepLeft -= s;
            if (this.sweepLeft <= 0) {
              this.vel.multiplyScalar(0.4);
              this.vel.y = 8;
              this.moves.arrive();
              this.body = "air";
              return;
            }
          }
          this.pos.addScaledVector(this.vel, dt);
          return;
        }
        const speed = act.move === "dive" ? w.dive.speed : w.counter.speed;
        this.vel.copy(way).setLength(speed);
        if (d < speed * dt + 1.2) {
          this.cling(this.goal);
          const landed = this.hand.arrive(this.from - this.goal.y);
          if (landed) this.land(landed, this.field());
          return;
        }
        this.pos.addScaledVector(this.vel, dt);
        return;
      }
      case "air": {
        this.vel.y -= T.fighter.gravity * dt;
        if (this.moves.isFleeing) {
          const keep = Math.exp(-T.moves.brake * dt);
          this.vel.x *= keep;
          this.vel.z *= keep;
          this.vel.y += T.fighter.gravity * T.moves.hang * dt;
        }
        this.pos.addScaledVector(this.vel, dt);
        if (this.pos.z < 0.9) {
          this.pos.z = 0.9;
          this.vel.z = Math.max(0, this.vel.z);
        }
        if (this.pos.y < 0) {
          this.pos.y = 0;
          this.vel.set(0, 0, 0);
        }
      }
    }
  }
}

// ---------------------------------------------------------------- hands

export type Hands = (b: Bench) => Partial<Keys>;
/** Like the hands in `bot.ts`: seconds to react and between actions, and how unevenly a hold ends. */
const HUMAN = { react: 0.28, pause: 0.2, off: 0.12, sway: 0.04 };

type Plan = "" | "rise" | "dive" | "fly" | "flee" | "back";
/** What to do next while clinging. */
export type Choice = "tap" | "hold" | "rise" | "dive" | "fly" | "wrench";
export interface Mind {
  /** Taps since the last other move. */
  taps: number;
  turn: number;
  /** The state of the plate as it was seen a moment ago. */
  stage: Stage;
}
export type Pick = (b: Bench, m: Mind) => Choice;

const nth = (m: Mind, ...all: Choice[]) => all[m.turn++ % all.length];

/** Two blows to get the blade swinging, then all of it in a cleave or a fall. */
const withSword: Pick = (b, m) => {
  if (m.stage === "loose") return "wrench";
  if (b.sword!.swing < 0.95 && m.taps < 3) return "tap";
  return m.stage === "whole" ? nth(m, "hold", "hold", "dive") : nth(m, "dive", "hold");
};

/** Find a seam or come straight in, pin, work the shaft until it rattles, and pull. */
const withLance: Pick = (b, m) => {
  const l = b.lance!;
  if (m.stage === "loose") return "wrench";
  if (l.pin) {
    if (l.rattles) return "wrench";
    return m.turn % 3 === 0 || m.taps === 1 ? "hold" : "tap";
  }
  if (b.plate.seam) return nth(m, "fly", "hold", "dive");
  if (m.stage === "cracked" && m.taps === 0) return nth(m, "dive", "hold", "fly", "hold");
  return "tap";
};

/** The choices `bot.ts` makes with the knives. */
const withKnives: Pick = (b, m) => {
  const isOpened = b.plate.seam || m.taps >= b.w.chain.length;
  if (m.stage === "loose") return within(b.plate) > 0.3 || m.turn++ % 2 ? "wrench" : "rise";
  if (m.stage === "cracked") {
    if (isOpened) return "hold";
    if (m.taps > 0) return "tap";
    const t = ++m.turn;
    return t % 4 === 1 ? "tap" : t % 2 === 0 ? "dive" : t % 4 === 3 ? "fly" : "hold";
  }
  if (isOpened) return ++m.turn % 5 === 0 ? "hold" : "fly";
  if (m.taps === 0 && m.turn % 3 === 2) {
    m.turn++;
    return "fly";
  }
  return "tap";
};

const PICKS: Record<Kind, Pick> = { knives: withKnives, sword: withSword, lance: withLance };

/** Good hands on the buttons. They see the plate late, pause, and end a hold unevenly. */
export function good(seed = 1, pick?: Pick): Hands {
  const rand = random(seed);
  const m: Mind = { taps: 0, turn: Math.floor(rand() * 12), stage: "whole" };
  const seen: Stage[] = [];
  let pause = HUMAN.react;
  let hold = 0;
  let plan: Plan = "";
  let since = 9;
  let sweeps = 0;
  let alarm = 0;
  let hasRisen = false;
  let swept = 0;
  let last: Body = "air";
  const press = (t = 0.06): Partial<Keys> => {
    hold = t;
    pause = t + HUMAN.pause * (0.4 + rand() * 0.8);
    return { strike: true };
  };
  const next = (to: Plan) => {
    plan = to;
    since = 0;
  };
  const leap = (why: Plan, across = false): Partial<Keys> => {
    next(why);
    hold = m.taps = 0;
    hasRisen = false;
    return { leap: true, across };
  };
  return (b) => {
    pause -= dt;
    hold -= dt;
    since += dt;
    seen.push(b.stage);
    if (seen.length > HUMAN.react * 60) m.stage = seen.shift()!;
    b.sway.set(Math.sin(b.time * 2.3 + seed), Math.cos(b.time * 3.1 + seed), 0);
    b.sway.multiplyScalar(HUMAN.sway);
    const { moves, lance } = b;
    const { act } = moves;
    alarm = b.isThreatened ? alarm + dt : 0;
    if (b.stunned > 0) {
      hold = 0;
      return {};
    }
    if (b.body === "cling" && last !== "cling") {
      plan = "";
      pause = Math.max(pause, HUMAN.pause * rand());
    }
    last = b.body;
    const hook = (): Partial<Keys> => {
      if (pause > 0 || b.was.hook) return {};
      pause = HUMAN.pause;
      return { hook: true };
    };

    if (b.body === "carried") {
      if (act?.move === "pass" && act.id !== swept) {
        swept = act.id;
        sweeps--;
      }
      since = hold = 0;
      return {};
    }
    if (b.body === "rise") {
      hasRisen = true;
      return { strike: plan === "dive" };
    }
    if (b.body === "pulled") {
      hold = 0;
      const pays = !!lance?.pin || bite(b.plate, "arrive", b.w.bite) >= 0.8;
      return { strike: pays && !moves.isDrawn && b.gap < 30 && !b.was.strike };
    }
    if (b.body === "cling") {
      if (alarm > HUMAN.react && b.threat < 0.9) return leap("flee");
      if (moves.isClose) return b.was.strike ? {} : press();
      if (hold > 0) return { strike: true };
      if (b.isHooked) {
        if (pause > 0) return {};
        pause = HUMAN.pause;
        m.taps = 0;
        next("back");
        return { leap: true };
      }
      if (moves.busy > 0.1 || pause > 0) return {};
      const choice = (pick ?? PICKS[b.kind])(b, m);
      if (choice !== "tap" && !lance?.pin) m.taps = 0;
      switch (choice) {
        case "tap":
          m.taps++;
          return press();
        case "hold":
          if (lance?.pin) m.taps++;
          // The sword is let go about at the top.
          if (b.sword) return press(b.moves.full + (rand() - 0.2) * 0.3);
          return press(b.moves.full * (1 + (rand() - 0.6) * 2 * HUMAN.off) + 0.03);
        case "rise":
        case "dive":
          return leap(choice);
        case "fly":
          sweeps = 2;
          return leap("fly", !lance);
        case "wrench":
          return hook();
      }
    }

    // In the air.
    if (hold > 0) return { strike: true };
    if (plan === "rise" || plan === "dive") {
      if (!hasRisen && since < 0.3 && b.body === "air") return { strike: since > 0.08 };
      if (b.body === "vault") {
        hasRisen = true;
        if (plan === "dive") return { strike: true };
        // Near the top of a vault the lance goes back in ahead of its owner.
        if (!lance?.inHand || b.vel.y > 8) return {};
        next("back");
        return press();
      }
      if (plan === "dive" && since < 1.2) return { strike: true };
    }
    if (moves.isClose && b.gap < b.w.counter.far - 4) return b.was.strike ? {} : press();
    if (plan === "flee" && (b.isThreatened || since < 0.2)) return {};
    if (plan === "fly") {
      if (lance) {
        if (since < 0.45) return {};
        next("back");
        return lance.inHand ? press() : {};
      }
      if (since < 0.6) {
        if (sweeps > 0) return { strike: since > 0.1 && since < 0.16, across: true };
        if (b.stage === "cracked" && b.pos.y > b.plate.box.pos.y - 4) {
          next("dive");
          hasRisen = true;
          return { strike: true };
        }
      }
      plan = "back";
    }
    if (lance?.flight) return {};
    if (lance?.inHand && plan === "" && b.gap > 20) {
      if (pause > 0) return {};
      next("back");
      return press();
    }
    if (plan === "back" && since < 0.25) return {};
    return hook();
  };
}

/**
 * Gets there and back with the hook, and otherwise knows one button: tapped six times a second,
 * or held until full and let go, again and again.
 */
export function single(how: "tap" | "hold"): Hands {
  let i = 0;
  let hold = 0;
  return (b) => {
    i++;
    if (b.stunned > 0) return {};
    if (b.body === "pulled") return { strike: how === "tap" && i % 10 < 4 };
    if (b.body !== "cling") {
      hold = 0;
      return { hook: i % 12 === 0 };
    }
    if (how === "tap") return { strike: i % 10 < 4 };
    if (hold > 0) {
      hold -= dt;
      return { strike: hold > 0 };
    }
    if (b.moves.busy > 0 || b.was.strike) return {};
    hold = b.moves.full + 0.05;
    return { strike: true };
  };
}

// ---------------------------------------------------------------- numbers

export const MOST = 120;

export function run(kind: Kind, hands: Hands, { danger = 0, start = 40 } = {}) {
  const b = new Bench(kind, T.plate.leg, danger, start);
  /** When the plate cracked, and when it came loose. */
  let cracked = MOST;
  let loose = MOST;
  while (!b.plate.broken && b.time < MOST) {
    b.step(hands(b));
    if (cracked === MOST && b.stage !== "whole") cracked = b.time;
    if (loose === MOST && (b.stage === "loose" || b.stage === "gone")) loose = b.time;
  }
  const used = new Map<string, number>();
  let longest = 0;
  let row = 0;
  let before = "";
  for (const e of b.log) {
    // The blows of one chain count as one move.
    const name = e.move === "quick" && e.form !== "rock" ? "chain" : e.form;
    used.set(name, (used.get(name) ?? 0) + 1);
    row = name === before ? row + 1 : 1;
    before = name;
    longest = Math.max(longest, row);
  }
  return { time: b.time, cracked, loose, kinds: used.size, longest, used, log: b.log };
}

export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
/** Each seed flies in from a distance of its own. */
export const approach = (seed: number) => 22 + ((seed * 7) % 24);
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

/** The same way of fighting over several seeds. `kinds` is the fewest, `longest` the longest. */
export function over(kind: Kind, pick?: Pick, danger = 0, seeds = SEEDS) {
  const all = seeds.map((s) => run(kind, good(s, pick), { danger, start: approach(s) }));
  const used = new Map<string, number>();
  for (const r of all)
    for (const [k, v] of r.used) used.set(k, (used.get(k) ?? 0) + v / all.length);
  return {
    time: mean(all.map((r) => r.time)),
    whole: mean(all.map((r) => r.cracked)),
    cracked: mean(all.map((r) => r.loose - r.cracked)),
    kinds: Math.min(...all.map((r) => r.kinds)),
    longest: Math.max(...all.map((r) => r.longest)),
    used,
    all,
  };
}

export function measure(kind: Kind, danger = 0) {
  return {
    ...over(kind, undefined, danger),
    tap: run(kind, single("tap"), { danger }).time,
    hold: run(kind, single("hold"), { danger }).time,
  };
}

if (import.meta.main) {
  const s = (t: number) => (t >= MOST ? `>${MOST} s` : `${t.toFixed(1)} s`);
  for (const danger of [0, 6]) {
    console.log(danger ? `\nA blow comes after every ${danger} s of clinging` : "A still plate");
    console.log("weapon  plate    whole  cracked  moves  longest run  tap only        hold only");
    for (const kind of KINDS) {
      const r = measure(kind, danger);
      const x = (t: number) => `${s(t)} ${(t / r.time).toFixed(1)}x`.padEnd(15);
      console.log(
        `${kind.padEnd(8)}${s(r.time).padEnd(9)}${s(r.whole).padEnd(7)}${s(r.cracked).padEnd(9)}${String(r.kinds).padEnd(7)}${String(r.longest).padEnd(13)}${x(r.tap)} ${x(r.hold)}`,
      );
      console.log(`        ${[...r.used].map(([n, v]) => `${n} ${v.toFixed(1)}`).join(", ")}`);
    }
  }
}
