/**
 * One hunter against one small monster on flat ground. The hunter's moves are those of `moves.ts`,
 * the monster waits, warns, attacks and staggers by `brawl.ts`. This file adds parry, guard and
 * dodge, and what each attack of the monster does. The same seed and inputs give the same fight.
 */
import { Vector3 } from "three";
import { random } from "./boxes";
import { Brawl, Brawler, type Move as BrawlMove, taken } from "./brawl";
import { Fighter, type Input, idle } from "./fighter";
import { type Hurt, kindOf, Wounds } from "./hurt";
import { Lock } from "./lock";
import type { Act, Stance } from "./moves";
import { T } from "./tuning";
import { CUTTERS, type Cutter, type Move } from "./weapons";

const D = T.duel;
export type Attack = "rush" | "sweep" | "slam";
export const ATTACKS: readonly Attack[] = ["rush", "sweep", "slam"];
const MOVES: Record<Attack, BrawlMove> = { rush: "lunge", sweep: "sweep", slam: "slam" };
/** What the hunter did about the last attack. */
export type Reply = "none" | "parry" | "guard" | "dodge" | "hit";

const EPS = 1e-6;

/**
 * The same knives, with a wind-up long enough to be seen and to be left. Against a giant a blow
 * lands almost at once.
 */
const K = CUTTERS.knives;
export const DUEL_CUTTER: Cutter = {
  ...K,
  reach: D.reach,
  chain: [
    { ...K.chain[0], cut: D.cut.quick[0], lands: 0.12, time: 0.3 },
    { ...K.chain[1], cut: D.cut.quick[1], lands: 0.12, time: 0.3 },
    { ...K.chain[2], cut: D.cut.quick[2], lands: 0.18, time: 0.46 },
  ],
  counter: { ...K.counter, cut: D.cut.counter, lands: 0.1, time: 0.4, close: D.parry.answer },
};

export type DuelEvent =
  /** The monster begins to warn. Each attack has its own. */
  | { type: "warn"; attack: Attack; at: Vector3 }
  /** The warning is over and the attack goes out. */
  | { type: "loose"; attack: Attack; at: Vector3 }
  /** The attack landed. */
  | { type: "land"; attack: Attack; at: Vector3; met: "parry" | "guard" | "dodge" | "miss" | "hit" }
  /** The hunter raised the blades for a parry. `ready` is false while an early press still locks it. */
  | { type: "raise"; ready: boolean }
  | { type: "parry"; attack: Attack; at: Vector3 }
  | { type: "guard"; attack: Attack; at: Vector3; damage: number }
  | { type: "dodge" }
  | { type: "jump" }
  | { type: "lock"; on: boolean }
  /** Dodged at the last moment: the strike back is ready. */
  | { type: "evaded"; attack: Attack }
  /** A hit. `from` is where it came from, `kind` how the body takes it. */
  | { type: "hurt"; attack: Attack; damage: number; from: Vector3; kind: Hurt }
  | { type: "heal"; amount: number }
  | { type: "begin"; move: Move; index: number }
  | { type: "left"; move: Move }
  | {
      type: "blow";
      move: Move;
      index: number;
      at: Vector3;
      cut: number;
      weight: number;
      answer: boolean;
    }
  | { type: "whiff"; move: Move }
  | { type: "won"; seconds: number }
  | { type: "lost"; seconds: number }
  | { type: "next" };

export class Beast extends Brawler {
  attack: Attack = "rush";
  /** Where the attack comes down. */
  readonly spot = new Vector3();
  /** The way it faced when the attack went out. */
  heading = 0;
  /** Seconds this stagger lasts. */
  lasts = 0;
  /** Seconds since a blow met it. */
  sinceHit = 9;
  /** How hard that blow was, and from which side: 1 is its left. */
  hitWeight = 0;
  hitSide = 1;
  hasLanded = false;
  /** Staggered once already since its last attack: it holds firm now. */
  isFirm = false;
  constructor(id: number, at: Vector3, turn: 1 | -1) {
    super(id, 0, at, turn, D.beast);
  }
  get numbers() {
    return D.attacks[this.attack];
  }
  /** Seconds until its blow lands, or null when none is coming. */
  get landsIn(): number | null {
    const n = this.numbers;
    if (this.mood === "windup") return Math.max(0, n.warn - this.clock) + n.lands;
    if (this.mood === "attack" && !this.hasLanded) return Math.max(0, n.lands - this.clock);
    return null;
  }
  /** 0 to 1 through the warning. */
  get warned() {
    return this.mood === "windup" ? Math.min(1, this.clock / this.numbers.warn) : 0;
  }
  reel(seconds: number, open: boolean) {
    this.set("stagger");
    this.isOpen = open;
    this.lasts = seconds;
    this.clock = this.build.stagger - seconds;
  }
}

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const fwd = new Vector3();
const STILL = new Vector3();
const right = new Vector3();
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
const toward = (from: Vector3, to: Vector3, out: Vector3) => {
  out.set(to.x - from.x, 0, to.z - from.z);
  return out.lengthSq() < 1e-8 ? out.set(0, 0, -1) : out.normalize();
};

export class Duel extends Brawl<Beast> {
  readonly me = new Fighter(0);
  readonly fighters = [this.me];
  beast!: Beast;
  private readonly one: Beast[] = [];
  readonly lock = new Lock<Beast>();
  events: DuelEvent[] = [];
  time = 0;
  /** Seconds of this fight. */
  clock = 0;
  outcome: "fighting" | "won" | "lost" = "fighting";
  /** How many were beaten, and how long the last fight took. */
  wins = 0;
  took = 0;
  private over = 0;
  private readonly dice: () => number;
  private input: Input = idle();

  // The hunter's side.
  private wasBraced = false;
  private wasUp = false;
  private wasTarget = false;
  /** Seconds since a parry was raised. */
  sinceRaise = 9;
  /** Seconds until another parry can be raised. */
  private barred = 0;
  private isRaised = false;
  isGuarding = false;
  /** Seconds since the last parry that met a blow. */
  sinceParry = 9;
  /** Seconds since the last dodge began. */
  sinceDodge = 9;
  /** The way the dodge goes: 1 to the right around it, -1 to the left, 0 straight. */
  private around = 0;
  private readonly way = new Vector3();
  /** The way the present blow goes. */
  private readonly aimWay = new Vector3(0, 0, -1);
  readonly wounds = new Wounds(this.me);
  /** The strike back that is ready follows a parry. */
  private owes = false;
  /** A parry or dodge asked for in the last moment of a blow. */
  private kept: "" | "parry" | "dodge" = "";
  reply: Reply = "none";
  private readonly stance: Stance = {
    footing: "firm",
    speed: 0,
    canDive: false,
    canRise: false,
    canWrench: false,
    isComing: false,
    canSweep: false,
    isAcross: false,
    canArrive: false,
  };

  constructor(readonly seed = 1) {
    super();
    this.dice = random(seed);
    this.me.driver = "person";
    this.me.moves.cutter = DUEL_CUTTER;
    this.begin();
  }

  private begin() {
    const { me } = this;
    me.pos.set(0, 0, D.apart / 2);
    me.vel.set(0, 0, 0);
    me.state = "ground";
    this.wounds.reset();
    this.owes = false;
    me.facing = Math.PI;
    me.dodge = me.dodgeWait = me.strike = me.downFor = 0;
    me.sinceHurt = 99;
    me.moves.drop();
    const side = (this.dice() - 0.5) * 4;
    this.beast = new Beast(
      this.wins,
      new Vector3(side, 0, -D.apart / 2),
      this.dice() < 0.5 ? 1 : -1,
    );
    this.beast.facing = Math.atan2(-side, D.apart);
    this.beast.set("rise");
    this.beast.patience = 0.6 + this.dice() * 0.6;
    this.one[0] = this.beast;
    this.clock = this.over = this.barred = 0;
    this.sinceRaise = this.sinceParry = this.sinceDodge = 9;
    this.isRaised = this.isGuarding = false;
    this.lock.reset();
    this.kept = "";
    this.reply = "none";
    this.outcome = "fighting";
  }

  send(_id: number, input: Input) {
    this.input = input;
  }
  /** Seconds without control. */
  get reels() {
    return this.wounds.reels;
  }
  get gap() {
    return flat(this.me.pos, this.beast.pos);
  }
  /** True while a blow that lands now would be parried. */
  get isParrying() {
    return this.isRaised;
  }

  step() {
    const dt = T.step;
    this.events = [];
    this.time += dt;
    if (this.outcome === "fighting") this.clock += dt;
    else this.over += dt;
    this.hunter(this.input, dt);
    const s = this.beast;
    s.sinceHit += dt;
    if (s.mood === "fall") {
      s.clock += dt;
      s.age += dt;
      s.vel.multiplyScalar(Math.exp(-5 * dt));
      s.pos.addScaledVector(s.vel, dt);
    } else this.think(s, dt);
    this.apart();
    if (this.outcome === "won" && this.over >= D.again) {
      this.begin();
      this.events.push({ type: "next" });
    }
  }

  private apart() {
    const { me, beast } = this;
    for (const p of [me.pos, beast.pos]) {
      const r = Math.hypot(p.x, p.z);
      if (r > D.ground) p.multiply(c.set(D.ground / r, 1, D.ground / r));
    }
    if (!beast.alive || me.pos.y > 1.2 || me.dodge > 0) return;
    const d = this.gap;
    if (d >= D.room) return;
    toward(beast.pos, me.pos, a);
    me.pos.addScaledVector(a, D.room - d);
  }

  // ---------------------------------------------------------------- the hunter

  private hunter(input: Input, dt: number) {
    const { me, beast } = this;
    const F = T.fighter;
    const pressDodge = input.dodge && !me.held.dodge;
    const pressParry = input.brace && !this.wasBraced;
    const pressUp = input.up && !this.wasUp;
    const pressTarget = input.target && !this.wasTarget;
    this.wasUp = input.up;
    this.wasTarget = input.target;
    me.held.dodge = input.dodge;
    me.held.strike = input.strike;
    this.wasBraced = input.brace;
    if (me.state === "down") {
      me.downFor += dt;
      me.vel.multiplyScalar(Math.exp(-5 * dt));
      me.pos.addScaledVector(me.vel, dt);
      return;
    }
    me.dodge = Math.max(0, me.dodge - dt);
    me.dodgeWait = Math.max(0, me.dodgeWait - dt);
    me.sinceHurt += dt;
    this.sinceRaise += dt;
    this.sinceParry += dt;
    this.sinceDodge += dt;
    this.wounds.step(dt);
    if (this.isRaised && this.sinceRaise > D.parry.window + EPS) {
      // It met nothing. The next one has to wait.
      this.isRaised = false;
      this.barred = D.parry.lock;
    } else if (!this.isRaised) this.barred = Math.max(0, this.barred - dt);

    fwd.set(input.look.x, 0, input.look.z).normalize();
    const steer = b;
    const push = (to: Vector3) => {
      right.set(-to.z, 0, to.x);
      steer.set(0, 0, 0).addScaledVector(to, input.y).addScaledVector(right, input.x);
      if (steer.lengthSq() > 1) steer.normalize();
    };
    const had = this.lock.on;
    // Held on, forward is toward the target, wherever the camera stands.
    push(had ? toward(me.pos, had.pos, c) : fwd);
    // A dodge or a blow is no running away.
    const walks = me.dodge <= 0 && !me.moves.act && this.reels <= 0;
    this.lock.step(me.pos, fwd, walks ? steer : STILL, pressTarget, this.one, dt);
    const locked = this.lock.on;
    if (locked !== had) push(locked ? toward(me.pos, locked.pos, c) : fwd);
    if (locked !== had) this.events.push({ type: "lock", on: !!locked });

    let wants: "" | "parry" | "dodge" = pressDodge ? "dodge" : pressParry ? "parry" : "";
    const { moves } = me;
    const act = moves.act;
    if (wants && act && !act.hasLanded && !act.isCarried) {
      if (act.lands - act.age <= D.commit + EPS) {
        // Too late to leave this blow. It follows right after.
        this.kept = wants;
        wants = "";
      } else this.events.push({ type: "left", move: act.move });
    } else if (!wants && this.kept && (!act || act.hasLanded)) {
      wants = this.kept;
      this.kept = "";
    }
    if (this.reels > 0) {
      // Asked for just before control is back, it follows then.
      if (wants && this.reels < 0.2) this.kept = wants;
      wants = "";
    }
    if (wants === "parry") this.raise();
    if (wants === "dodge" && me.dodgeWait <= 0 && me.state === "ground") this.dodge(steer);
    else if (pressUp && this.reels <= 0 && me.state === "ground" && me.dodge <= 0) {
      if (!act || act.hasLanded) this.jump(steer);
    }

    this.isGuarding =
      input.brace && me.state === "ground" && me.dodge <= 0 && !moves.act && this.reels <= 0;

    const canStrike = this.reels <= 0 && me.state === "ground" && this.outcome === "fighting";
    const landed = moves.step(canStrike && input.strike && !this.isRaised, false, this.stance, dt);
    if (!canStrike && input.strike) moves.spend();
    const { started } = moves;
    if (started) {
      if (started.isCarried) moves.arrive();
      me.dodge = 0;
      this.isGuarding = false;
      if (locked) toward(me.pos, locked.pos, this.aimWay);
      else if (steer.lengthSq() > 0.01) this.aimWay.copy(steer).normalize();
      else this.aimWay.set(Math.sin(me.facing), 0, Math.cos(me.facing));
      this.events.push({ type: "begin", move: started.move, index: started.index });
    }
    if (landed) this.lands(landed);
    me.strike = moves.busy;

    // Moving.
    const to = toward(me.pos, beast.pos, c);
    const d = this.gap;
    const now = moves.act;
    if (me.state === "air") {
      me.airTime += dt;
      me.vel.y -= F.gravity * dt;
      me.pos.addScaledVector(me.vel, dt);
      if (me.pos.y <= 0) {
        me.pos.y = me.vel.y = 0;
        me.state = "ground";
      }
    } else if (me.dodge > 0) {
      // Fast at first, then settling.
      const k = me.dodge / F.dodgeTime;
      const speed = D.dodge.speed * (0.45 + 1.1 * k);
      if (this.around) me.vel.set(-to.z, 0, to.x).multiplyScalar(this.around * speed);
      else me.vel.copy(this.way).multiplyScalar(speed);
      me.pos.addScaledVector(me.vel, dt);
    } else if (this.reels > 0) {
      me.vel.multiplyScalar(Math.exp(-(this.wounds.kind === "thrown" ? 5 : 7) * dt));
      me.pos.addScaledVector(me.vel, dt);
    } else if (now) {
      // Each blow carries the hunter on, each in its own way.
      const left = now.lands - now.age;
      const isAnswer = now.move === "counter";
      if (now.hasLanded) me.vel.multiplyScalar(Math.exp(-14 * dt));
      else {
        const way = this.aimWay;
        if (locked) toward(me.pos, beast.pos, way);
        let close = 5;
        if (locked && d < D.lunge + (isAnswer ? 6 : 0))
          close = Math.min(
            Math.max(0, d - (D.room + 0.5)) / Math.max(dt, left),
            isAnswer ? 40 : 16,
          );
        const side = isAnswer ? 0 : [3, -3, 0][now.index % 3];
        me.vel.copy(way).multiplyScalar(close);
        me.vel.addScaledVector(a.set(-way.z, 0, way.x), side);
      }
      me.pos.addScaledVector(me.vel, dt);
    } else {
      const pace = D.run * (this.isGuarding || moves.charge > 0 ? D.guard.walk : 1);
      a.copy(steer);
      if (locked && steer.lengthSq() > 0) {
        // Sideways becomes circling: the step follows the arc around it.
        const along = a.dot(to);
        const across = a.x * -to.z + a.z * to.x;
        const turn = (across * pace * dt) / Math.max(d, 1);
        const r = d - along * pace * dt;
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const ux = -to.x * cos - to.z * sin;
        const uz = -to.z * cos + to.x * sin;
        a.set(beast.pos.x + ux * r - me.pos.x, 0, beast.pos.z + uz * r - me.pos.z).divideScalar(
          pace * dt,
        );
      }
      a.multiplyScalar(pace).sub(me.vel).setY(0);
      const most = F.accel * dt;
      if (a.length() > most) a.setLength(most);
      me.vel.add(a).setY(0);
      me.pos.addScaledVector(me.vel, dt);
    }
    if (now) me.facing = Math.atan2(this.aimWay.x, this.aimWay.z);
    else if (locked || (beast.alive && (this.isRaised || this.isGuarding) && d < D.lunge))
      me.facing = Math.atan2(to.x, to.z);
    else if (Math.hypot(me.vel.x, me.vel.z) > 1) me.facing = Math.atan2(me.vel.x, me.vel.z);
  }

  private jump(steer: Vector3) {
    const { me } = this;
    me.moves.cancel();
    this.isRaised = false;
    me.state = "air";
    me.airTime = 0;
    me.vel
      .copy(steer)
      .multiplyScalar(D.run * 0.6)
      .setY(D.jump);
    this.events.push({ type: "jump" });
  }

  private raise() {
    const { me } = this;
    if (me.state !== "ground") return;
    me.moves.cancel();
    if (this.isRaised) return;
    if (this.barred > 0) {
      // Hammering the key keeps it locked.
      this.barred = D.parry.lock;
      this.events.push({ type: "raise", ready: false });
      return;
    }
    this.isRaised = true;
    this.sinceRaise = 0;
    me.dodge = 0;
    this.events.push({ type: "raise", ready: true });
  }

  private dodge(steer: Vector3) {
    const { me } = this;
    const F = T.fighter;
    const locked = this.lock.on;
    const to = locked
      ? toward(me.pos, locked.pos, new Vector3())
      : new Vector3(Math.sin(me.facing), 0, Math.cos(me.facing));
    const way = steer.lengthSq() > 0.01 ? steer.clone().normalize() : to.clone().negate();
    me.moves.leapt(false);
    this.isRaised = false;
    this.sinceDodge = 0;
    me.dodge = F.dodgeTime;
    me.dodgeWait = F.dodgeCooldown;
    const across = way.x * -to.z + way.z * to.x;
    this.around = locked && Math.abs(across) > 0.6 && this.gap < 9 ? Math.sign(across) : 0;
    this.way.copy(way);
    this.events.push({ type: "dodge" });
  }

  private lands(act: Act) {
    const { me, beast } = this;
    const faces = toward(me.pos, beast.pos, a).dot(this.aimWay) > 0.5;
    if (!beast.alive || beast.mood === "rise" || this.gap > D.reach || !faces) {
      this.events.push({ type: "whiff", move: act.move });
      return;
    }
    const answer = act.move === "counter" && act.isClose;
    // The answer cuts double. Other blows cut deeper while it lies open.
    const plain = act.cut / act.bonus;
    const cut = answer ? plain : taken(beast, plain);
    beast.health -= cut;
    beast.sinceHit = 0;
    beast.hitWeight = act.weight;
    beast.hitSide = act.index % 2 ? -1 : 1;
    toward(me.pos, beast.pos, a);
    const at = beast.pos.clone().addScaledVector(a, -0.9).setY(0.8);
    this.events.push({
      type: "blow",
      move: act.move,
      index: act.index,
      at,
      cut,
      weight: act.weight,
      answer,
    });
    if (answer && this.owes) this.heal(T.hurt.heal.answer);
    if (answer) this.owes = false;
    if (beast.health <= 0) {
      beast.health = 0;
      beast.set("fall");
      beast.vel.copy(a).multiplyScalar(4 + 8 * act.weight);
      this.wins++;
      this.end("won");
      return;
    }
    const busy = beast.mood === "windup" || beast.mood === "attack";
    if (busy) return;
    if (beast.isOpen) {
      beast.vel.addScaledVector(a, 3);
      return;
    }
    if ((act.isFinish || act.move === "counter") && !beast.isFirm) {
      beast.reel(D.flinch, false);
      beast.isFirm = true;
      beast.vel.copy(a).multiplyScalar(9);
    } else {
      beast.vel.addScaledVector(a, 4);
      // Struck again and again, it answers sooner.
      beast.patience -= D.provoked;
    }
  }

  private heal(amount: number) {
    const got = this.wounds.heal(amount);
    if (got > 0) this.events.push({ type: "heal", amount: got });
  }

  private end(outcome: "won" | "lost") {
    this.outcome = outcome;
    this.took = this.clock;
    this.over = 0;
    this.events.push({ type: outcome, seconds: this.clock });
  }

  // ---------------------------------------------------------------- the monster

  protected get all() {
    return this.one;
  }
  protected get hunters() {
    return this.fighters;
  }
  protected rand() {
    return this.dice();
  }
  protected floorAt() {
    return 0;
  }
  protected override windup(s: Beast) {
    return s.numbers.warn;
  }
  protected override rest(s: Beast) {
    return s.numbers.recover;
  }
  protected override mayAttack() {
    // Never while the hunter is still thrown.
    return this.outcome === "fighting" && this.reels <= 0 && !this.wounds.isSpared;
  }

  /** By distance, and by what the hunter did about the last one. */
  protected override choose(s: Beast, far: number) {
    const w: Record<Attack, number> =
      far > D.attacks.slam.far
        ? { rush: 1, sweep: 0, slam: 0 }
        : far > D.attacks.sweep.far
          ? { rush: 0.7, sweep: 0, slam: 0.3 }
          : { rush: 0.2, sweep: 0.55, slam: 0.25 };
    if (this.reply === "parry") w.slam += 0.5;
    if (this.reply === "guard" || this.isGuarding) w.slam += 0.8;
    if (this.reply === "dodge") {
      if (w.sweep > 0) w.sweep += 0.4;
      w.rush += 0.2;
    }
    if (this.reply !== "none") w[s.attack] *= 0.5;
    let pick = this.dice() * (w.rush + w.sweep + w.slam);
    let chosen: Attack = "rush";
    for (const k of ATTACKS) {
      if (w[k] <= 0) continue;
      chosen = k;
      pick -= w[k];
      if (pick <= 0) break;
    }
    this.arm(s, chosen);
  }
  private arm(s: Beast, attack: Attack) {
    s.attack = attack;
    s.move = MOVES[attack];
    s.combo = 0;
    s.hasLanded = false;
  }
  /** Makes it begin this attack now. */
  provoke(attack: Attack) {
    const s = this.beast;
    this.arm(s, attack);
    s.set("windup");
    this.warn(s);
  }
  protected warn(s: Beast) {
    s.isFirm = false;
    this.aim(s);
    this.events.push({ type: "warn", attack: s.attack, at: s.pos.clone() });
  }
  private aim(s: Beast) {
    const { me } = this;
    const d = this.gap;
    toward(s.pos, me.pos, a);
    if (s.attack === "slam") s.spot.copy(s.pos).addScaledVector(a, Math.min(d, 4)).setY(0);
    else if (s.attack === "rush")
      s.spot
        .copy(s.pos)
        .addScaledVector(a, Math.max(0, Math.min(d, s.numbers.far) - D.room * 0.8))
        .setY(0);
    else s.spot.copy(s.pos);
  }

  override think(s: Beast, dt: number) {
    // It follows until shortly before it goes.
    if (s.mood === "windup" && s.warned < (s.attack === "slam" ? 0.45 : 0.7)) this.aim(s);
    super.think(s, dt);
  }

  protected override loose(s: Beast) {
    s.hasLanded = false;
    toward(s.pos, s.attack === "sweep" ? this.me.pos : s.spot, a);
    if (s.attack === "sweep" || flat(s.pos, s.spot) > 0.1) s.facing = Math.atan2(a.x, a.z);
    s.heading = s.facing;
    s.vel.set(0, 0, 0);
    this.events.push({ type: "loose", attack: s.attack, at: s.pos.clone() });
  }

  protected override attack(s: Beast, _dt: number) {
    const n = s.numbers;
    const k = Math.min(1, s.clock / n.lands);
    if (!s.hasLanded) {
      if (s.attack === "rush") s.pos.lerpVectors(s.from, s.spot, k * k * (1.5 - 0.5 * k));
      if (s.attack === "slam") {
        toward(s.from, s.spot, a);
        const go = Math.max(0, flat(s.from, s.spot) - 1.2);
        s.pos.copy(s.from).addScaledVector(a, go * k);
      }
      if (s.clock >= n.lands - EPS) {
        s.hasLanded = true;
        this.meet(s);
      }
      return;
    }
    if (s.clock > n.lands + 0.2) this.next(s);
  }
  protected override walk(s: Beast, dt: number) {
    if (s.mood === "attack") return;
    super.walk(s, dt);
  }

  /** Whether the blow reaches the hunter where they are. */
  private reaches(s: Beast) {
    const { me } = this;
    const { reach } = s.numbers;
    if (s.attack === "slam") return flat(me.pos, s.spot) < reach;
    if (s.attack === "sweep") return this.gap < reach && me.pos.y < 0.9;
    // Along the last stretch of the rush.
    a.set(Math.sin(s.heading), 0, Math.cos(s.heading));
    const x = me.pos.x - s.pos.x;
    const z = me.pos.z - s.pos.z;
    const along = x * a.x + z * a.z;
    const across = Math.abs(x * a.z - z * a.x);
    return along > -1.5 && along < reach + 0.6 && across < reach * 0.75 && me.pos.y < 1.5;
  }

  private meet(s: Beast) {
    const { me } = this;
    const { attack } = s;
    const at = (attack === "slam" ? s.spot : s.pos).clone();
    const land = (met: Extract<DuelEvent, { type: "land" }>["met"]) =>
      this.events.push({ type: "land", attack, at, met });
    if (!me.alive || this.outcome !== "fighting") return;
    const hit = this.reaches(s) && !this.wounds.isSpared;
    const { damage: harm } = T.hurt.blows[attack];
    const dodging = this.sinceDodge < T.fighter.dodgeTime + 0.2;
    const between = me.pos.clone().lerp(s.pos, 0.35).setY(1.1);

    if (attack !== "slam" && hit && this.isRaised) {
      land("parry");
      this.isRaised = false;
      this.barred = 0;
      this.sinceParry = 0;
      this.reply = "parry";
      s.reel(D.parry.open, true);
      s.vel.copy(toward(me.pos, s.pos, a)).multiplyScalar(7);
      me.moves.missed();
      this.owes = true;
      this.events.push({ type: "parry", attack, at: between });
      return;
    }
    const safe = attack !== "slam" && me.safe;
    if (!hit || safe) {
      const near = flat(me.pos, at) < s.numbers.reach + 6;
      if (dodging && near) {
        land("dodge");
        this.reply = "dodge";
        if (this.sinceDodge <= D.dodge.late + EPS) {
          me.moves.missed();
          this.owes = false;
          this.events.push({ type: "evaded", attack });
        }
      } else land("miss");
      return;
    }
    if (attack !== "slam" && this.isGuarding) {
      land("guard");
      this.reply = "guard";
      const damage = harm * D.guard.share;
      this.events.push({ type: "guard", attack, at: between, damage });
      this.wounds.lose(damage, "stagger", D.braced);
      this.take(D.guard.push);
      return;
    }
    land("hit");
    this.reply = "hit";
    // A sweep comes round from its left.
    const from = s.pos.clone();
    if (attack === "sweep")
      from.add(a.set(Math.cos(s.heading), 0, -Math.sin(s.heading)).multiplyScalar(2));
    this.events.push({ type: "hurt", attack, damage: harm, from, kind: kindOf(attack) });
    this.hurt(me, harm);
  }

  protected hurt(_f: Fighter, damage: number) {
    this.take(this.wounds.take(damage, kindOf(this.beast.attack)));
  }
  private take(push: number) {
    const { me, beast } = this;
    this.owes = false;
    me.moves.drop();
    me.dodge = 0;
    this.kept = "";
    this.isRaised = false;
    me.vel.copy(toward(beast.pos, me.pos, a)).multiplyScalar(push);
    if (me.health > 0) return;
    me.pos.y = 0;
    me.state = "down";
    me.downFor = 0;
    this.isGuarding = false;
    this.end("lost");
  }
}
