import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { Box, joint } from "./boxes";
import { Colossus } from "./colossus";
import type { Fighter } from "./fighter";
import { stageOf } from "./stages";
import { T } from "./tuning";

export type PlateKind =
  | "leg"
  | "shoulder"
  | "chest"
  | "hand"
  | "guardian"
  | "coil"
  | "collar"
  | "ring"
  | "hub"
  | "shutter"
  | "reed";

/** A piece of armour. `tear` runs from 0 to `toughness`, then it comes off. */
export class Plate {
  readonly box: Box;
  tear = 0;
  broken = false;
  seam = false;
  readonly toughness: number;
  /** The half under a hand that guards it, by the sign of its own x. 0 when all of it is open. */
  covered: -1 | 0 | 1 = 0;
  constructor(
    readonly name: string,
    readonly kind: PlateKind,
    readonly part: Box,
    readonly local: Vector3,
    half: Vector3,
    readonly side: 0 | 1,
  ) {
    this.box = new Box(name, half);
    this.toughness = T.plate[kind];
  }
  /** Moves a point, given in the plate's own space, onto the part that no hand covers. */
  open(local: Vector3) {
    if (this.covered * local.x > 0) local.x = 0;
    return local;
  }
  /** Level direction from the plate into open air, where a fighter can hang and a camera can be. */
  outward(from: Vector3, out: Vector3) {
    if (this.kind === "leg" || this.kind === "coil" || this.kind === "collar")
      out.copy(from).sub(this.box.pos);
    else if (this.kind === "chest" || this.kind === "hand")
      out.set(0, 0, 1).applyQuaternion(this.part.quat);
    else out.set(this.side ? 1 : -1, 0, 0).applyQuaternion(this.part.quat);
    return out.setY(0).normalize();
  }
  follow() {
    this.part.toWorld(this.local, this.box.pos);
    this.box.quat.copy(this.part.quat);
  }
}

export type Mood =
  | "walk"
  | "stomp"
  | "slam"
  | "sweep"
  | "bite"
  | "brace"
  | "roll"
  | "eat"
  | "breathe"
  | "stab"
  | "shake"
  | "kneel"
  | "rest"
  | "blind"
  | "open"
  | "arrived"
  | "dead"
  | "asleep";

/** `set` is the moment the hand that followed you stops following. */
export type Warning =
  | "stomp"
  | "slam"
  | "sweep"
  | "slap"
  | "set"
  | "shudder"
  /** Its hand comes to lie on its wound. */
  | "guard";

/** How the guarding hand was got rid of: cut bare, struck by the other hand, or lured across. */
export type Way = "cut" | "trick" | "over";

export type GiantEvent =
  | { type: "impact"; kind: "step" | "knuckle" | "stomp" | "slam" | "stab"; at: Vector3 }
  | { type: "roar" }
  /** It announces a blow. `who` is the one it is meant for, when that is someone on its body. */
  | { type: "warn"; kind: Warning; at: Vector3; who: number | null }
  /** Its hand came down on its own body. */
  | { type: "slap"; at: Vector3; hand: Box; out: Vector3; on: Box }
  /** The hand on its wound came off, and the chest gives fully for a while. */
  | { type: "bared"; way: Way }
  | { type: "fall" }
  /** One part of a breath begins. */
  | { type: "breath"; part: "whistle" | "gulp" | "hush" }
  /** It put on new armour. */
  | { type: "mend"; plate: Plate };

const FRONT = new Vector3(0, 0, 1);
/** Seconds from lifting the foot until a stomp lands. */
const STOMP = 1.74;
/** A hand lies flat on the water when its middle is this high. */
const PALM = 5;
/** The middle of the hand lies this far in front of the wrist. */
const FINGERS = 9;
/** Seconds from the announcement until the guarding hand lies on the chest. */
const COMES = T.guard.raise + T.guard.slide;
/** Share of that at which it is beside the chest and begins to slide in. */
const RAISED = T.guard.raise / COMES;
/** How far it leans onto its hands. */
const LEAN = 0.24;
/** Where the middle of a guarding hand lies on the torso: fingertips at the middle of the chest plate. */
const GUARD = new Vector3(16.5, -5, 24.5);
/** It comes in from this much further out to the side, along the chest. */
const ASIDE = 22;
/** Palm on the chest, fingers inward. */
const LAID = [1, -1].map((x) =>
  new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3(0, x, 0), new Vector3(0, 0, 1), new Vector3(x, 0, 0)),
  ),
);
const held = new Quaternion();
const lay = new Vector3();
const reach = new Vector3();
const ELBOW_BEND = new Vector3(0, 0.2, -1).normalize();
const bend = new Vector3();
const outward = new Vector3();
const legFront = new Vector3();
const v = new Vector3();
const hip = new Vector3();
const knee = new Vector3();
const e = new Euler();
const q = new Quaternion();

export const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** A walking piece of coastline. It always heads for the town, toward +Z. */
export class Giant extends Colossus {
  readonly torso = new Box("torso", new Vector3(12, 14, 17));
  readonly ridge = new Box("ridge", new Vector3(16, 8, 21));
  readonly flankAngle = 0.61;
  readonly flanks = [0, 1].map((i) => new Box(`flank${i}`, new Vector3(97, 11, 19)));
  readonly back = new Box("back", new Vector3(18, 6, 40));
  readonly haunches = [0, 1].map((i) => new Box(`haunch${i}`, new Vector3(14, 5, 35)));
  readonly shoulders = [0, 1].map((i) => new Box(`shoulder${i}`, new Vector3(13, 8, 12)));
  readonly arches = [0, 1].flatMap((i) => [
    new Box(`rib${i}`, new Vector3(24, 3, 4)),
    new Box(`spur${i}`, new Vector3(38, 5, 6)),
  ]);
  readonly head = new Box("head", new Vector3(10, 14, 10));
  readonly thigh = [0, 1].map((i) => new Box(`thigh${i}`, new Vector3(7.5, 15, 7.5)));
  readonly shin = [0, 1].map((i) => new Box(`shin${i}`, new Vector3(7, 14, 7)));
  readonly foot = [0, 1].map((i) => new Box(`foot${i}`, new Vector3(9, 4, 13)));
  readonly upper = [0, 1].map((i) => new Box(`upper${i}`, new Vector3(5.5, 21, 5.5)));
  readonly fore = [0, 1].map((i) => new Box(`fore${i}`, new Vector3(7.5, 21, 7.5)));
  readonly hand = [0, 1].map((i) => new Box(`hand${i}`, new Vector3(12, 5, 16.5)));
  readonly parts: Box[];
  readonly plates: Plate[];

  readonly feet = [0, 1].map(
    (i) => new Vector3(i ? T.giant.stance : -T.giant.stance, 0, T.field.giantStart),
  );
  readonly hands = [new Vector3(), new Vector3()];
  private readonly handGoal = [new Vector3(), new Vector3()];
  /** Where each hand rests on the water. It carries weight until the body has passed over it. */
  private readonly planted = [new Vector3(), new Vector3()];
  private readonly reachFrom = new Vector3();
  private reachLanded = false;
  drop = 0;
  pitch = LEAN;
  roll = 0;
  twist = 0;
  /** It lifts its head when it is down, which bares the chest plate. */
  lift = 0.1;
  /** Its head turns toward what it hears. */
  turn = 0;

  private stepFoot: 0 | 1 = 0;
  private readonly stepFrom = new Vector3();
  private readonly stepTo = new Vector3();
  private stepsLeft: number = T.giant.stepsBetweenAttacks;
  attackSide: 0 | 1 = 0;
  readonly aim = new Vector3();
  readonly front = T.body.out;

  constructor() {
    super();
    this.body.y = T.giant.hip;
    // Leg plates wrap the whole leg, so they can be hooked from any side.
    const leg = (i: 0 | 1) => [
      new Plate(
        `thigh plate ${i}`,
        "leg",
        this.thigh[i],
        new Vector3(0, -2, 0),
        new Vector3(8.5, 9.5, 8.5),
        i,
      ),
      new Plate(
        `shin plate ${i}`,
        "leg",
        this.shin[i],
        new Vector3(0, 0, 0),
        new Vector3(8, 10, 8),
        i,
      ),
    ];
    const shoulder = (i: 0 | 1) =>
      new Plate(
        `shoulder plate ${i}`,
        "shoulder",
        this.upper[i],
        new Vector3(i ? 6.2 : -6.2, 9, 0),
        new Vector3(1.2, 10, 7.5),
        i,
      );
    this.plates = [
      ...leg(0),
      ...leg(1),
      shoulder(0),
      shoulder(1),
      new Plate(
        "chest plate",
        "chest",
        this.torso,
        new Vector3(0, -5, 17.6),
        new Vector3(12, 9.5, 1.3),
        0,
      ),
      ...([0, 1] as const).map(
        (i) =>
          new Plate(
            `hand plate ${i}`,
            "hand",
            this.hand[i],
            new Vector3(0, 5.2, 1),
            new Vector3(9.5, 1.3, 11),
            i,
          ),
      ),
    ];
    this.parts = [
      this.torso,
      this.ridge,
      this.head,
      ...this.thigh,
      ...this.shin,
      ...this.foot,
      ...this.upper,
      ...this.fore,
      ...this.hand,
      ...this.flanks,
      this.back,
      ...this.arches,
      ...this.shoulders,
      ...this.haunches,
    ];
    for (const i of [0, 1] as const) {
      this.toField(this.planted[i].set(i ? 37 : -37, PALM, i ? 2 : 14));
      this.hands[i].copy(this.planted[i]);
    }
    this.beginStep();
    this.solve();
    this.remember();
  }

  get chest() {
    return this.plates[6];
  }
  get holds() {
    return this.plates.slice(0, 4);
  }
  get solids() {
    return [...this.foot, ...this.hand, ...this.shin];
  }
  get crippled() {
    return this.legsBroken;
  }
  get gives() {
    return this.low || this.shaken !== null || this.bareFor > 0;
  }
  /** Once both legs are wounded it has to rest now and then, so the chest stays reachable. */
  tired(attacks: number) {
    return this.legsBroken === 2 && attacks % 3 === 0;
  }
  /** It has no eyes. The bell it has for a head catches every sound. */
  override get listens() {
    return this.mood !== "blind";
  }
  reaches(p: Vector3) {
    return flat(p, this.body) < 72;
  }
  answer(target: Vector3, rand: () => number) {
    const near = Math.min(flat(target, this.feet[0]), flat(target, this.feet[1]));
    const ahead = target.z > this.body.z + 12 && flat(target, this.body) < 72;
    if (near < 30 && !(ahead && this.heard.call)) this.attack("stomp", target);
    else if (ahead && !this.isSore(target.x > this.body.x ? 1 : 0)) {
      // It sweeps after running feet and brings its whole hand down on the horn.
      const mood = this.heard.call || rand() < 0.25 ? "slam" : "sweep";
      // Only the horn makes it take the hand off its wound.
      if (!this.heard.call && this.laid[target.x > this.body.x ? 1 : 0] > 0) return;
      const x = Math.min(this.body.x + 50, Math.max(this.body.x - 50, target.x));
      this.attack(mood, v.copy(target).setX(x));
    }
  }
  jolts(part: Box, at: Vector3) {
    // Only the leg that comes down throws you off. The other one is a way out.
    const leg = this.stomping;
    if (leg !== null) return this.legOf(part) === leg;
    return /shin|foot|thigh/.test(part.name) && flat(part.pos, at) <= 20;
  }
  private legOf(part: Box) {
    return ([0, 1] as const).find((i) =>
      [this.thigh[i], this.shin[i], this.foot[i]].includes(part),
    );
  }
  get sweeper() {
    return this.mood === "sweep" ? this.hand[this.attackSide] : null;
  }
  ramp(part: Box) {
    return this.mood !== "walk" && this.hand.includes(part);
  }

  /** Under an arm, where the falls meet the sea. */
  gate(side: number, out: Vector3) {
    return out.set(this.body.x + side * T.portal.side, 0, this.body.z + T.portal.front);
  }

  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const r = (calm ? 75 : 27) + f.brain.nerve * 26;
    // Afterwards they gather in front of the body, on the side of the town.
    const z = calm ? 72 + Math.abs(Math.cos(angle)) * 40 : 16 + Math.cos(angle) * r * 0.8;
    out.set(this.body.x + Math.sin(angle) * r, 0, this.body.z + z);
  }
  get legsBroken() {
    return [0, 1].filter((i) =>
      this.plates.every((p) => p.kind !== "leg" || p.side !== i || p.broken),
    ).length;
  }
  get canAct() {
    return this.mood === "walk" && this.stepsLeft <= 0 && !this.rebuff;
  }
  override get isDirect() {
    return true;
  }
  /** Close enough that the first cut comes within seconds. */
  override get start() {
    return T.field.giantStart + T.cut.start;
  }
  /** A hand without its plate is too sore to strike with. */
  isSore(side: 0 | 1) {
    return this.plates[7 + side].broken;
  }
  /**
   * What it does about whoever clings to it. It does this while it walks on: the next step of that
   * leg comes down hard, a hand leaves the ground to strike, or it shudders in mid stride.
   */
  private rebuff: {
    kind: "stomp" | "slap" | "shudder";
    side: 0 | 1;
    /** A stomp on the spot, out of turn, so that the legs keep their order afterwards. */
    isAside: boolean;
    clock: number;
    landed: boolean;
    rider: Fighter;
  } | null = null;
  private readonly spot = { box: this.torso, local: new Vector3(), out: new Vector3() };
  private rebuffs = 0;
  private bares = false;
  /** The people at its chest. */
  private near: Fighter[] = [];
  /** How far each elbow is turned outward, to reach the body from the side. */
  private readonly elbows = [0, 0];

  // ---------------------------------------------------------------- guarding its wound

  /** The hand that lies on the cracked chest plate, or is on its way there. */
  guarding: 0 | 1 | null = null;
  /** How far each hand is on its way from the ground to the chest, 0 to 1. */
  readonly laid = [0, 0];
  /** Seconds until it covers the wound again. */
  private guardIn = 0;
  /** Seconds the chest still gives fully because the hand was got rid of. */
  bareFor = 0;
  /** Seconds since its own hand struck the other one. */
  private reels: number = T.guard.reel;
  /** How long it has felt somebody at the open half. */
  private felt = 0;
  private hasRoared = false;

  /** The hand that lies still on the chest. */
  get resting() {
    const i = this.guarding;
    return i !== null && this.laid[i] >= 1 ? this.hand[i] : null;
  }
  /** True while a hand covers its half of the chest plate. */
  get isGuarded() {
    return this.chest.covered !== 0;
  }
  /** Seconds until the coming hand lies on the chest, or null when none is on its way. */
  get guardsIn() {
    const i = this.guarding;
    return i === null || this.laid[i] >= 1 ? null : (1 - this.laid[i]) * COMES;
  }
  /** The middle of the half it covers, just outside the plate. */
  guardAt(side: 0 | 1, out: Vector3) {
    return this.chest.box.toWorld(out.set(side ? 6 : -6, 0, 1.3), out);
  }

  /** The hand comes off, and stays off for `seconds`. */
  private unguard(seconds: number) {
    this.guarding = null;
    this.guardIn = seconds;
    this.felt = 0;
  }
  private bare(way: Way, seconds: number) {
    this.bareFor = Math.max(this.bareFor, seconds);
    this.events.push({ type: "bared", way });
  }
  private cover(side: 0 | 1, people: readonly Fighter[] = this.near) {
    this.guarding = side;
    this.felt = 0;
    const at = this.guardAt(side, new Vector3());
    const under = people.find((f) => this.halfOf(f) === side);
    this.events.push({ type: "warn", kind: "guard", at, who: under?.id ?? null });
  }
  /** Its own blow came down on a part of itself, and nobody was there any more. */
  override missed(part: Box) {
    const i = this.guarding;
    if (i === null || part !== this.hand[i]) return false;
    this.unguard(T.guard.reel);
    this.reels = 0;
    this.events.push({ type: "roar" });
    this.bare("trick", T.guard.reel);
    return true;
  }

  /** From the hand that was struck, straight on to the chest it has laid bare. */
  override answerAt(plate: Plate) {
    return plate.kind === "hand" && this.bareFor > 0 ? this.chest : plate;
  }

  /** The half of its chest this hunter is at, or null. */
  private halfOf(f: Fighter): 0 | 1 | null {
    const { chest } = this;
    const p = chest.box.toLocal(f.pos, v);
    if (Math.abs(p.y) > chest.box.half.y + 12 || p.z < -3 || p.z > 22) return null;
    return Math.abs(p.x) > chest.box.half.x + 8 ? null : p.x > 0 ? 1 : 0;
  }

  /**
   * Once its chest plate is cracked it keeps a hand on the wound. Everything here follows from the
   * state of the armour, so a hand whose plate is whole again could guard again.
   */
  private guard(dt: number) {
    const G = T.guard;
    const stage = stageOf(this.chest);
    const isWounded = stage === "cracked" || stage === "loose";
    this.guardIn = Math.max(0, this.guardIn - dt);
    this.bareFor = Math.max(0, this.bareFor - dt);
    this.reels += dt;
    const isHurt = this.guarding !== null && this.isSore(this.guarding);
    if (!isWounded || this.lying || this.mood === "blind") this.guarding = null;
    else if (isHurt) {
      this.unguard(G.sore);
      this.bare("cut", G.sore);
      this.events.push({ type: "roar" });
    } else if (this.guarding === null) {
      const busy = this.doing("slap")?.side ?? (this.isStriking ? this.attackSide : null);
      // The hand of the half where nobody is, so that nobody is pressed without having done anything.
      const first = this.near.some((f) => this.halfOf(f) === 0) ? 1 : 0;
      const side = [first, 1 - first].find((i) => i !== busy && !this.isSore(i as 0 | 1));
      if (this.guardIn <= 0 && side !== undefined) {
        if (!this.hasRoared) this.events.push({ type: "roar" });
        this.hasRoared = true;
        this.cover(side as 0 | 1);
      }
    } else if (this.laid[this.guarding] >= 1) {
      // It feels whoever works at the open half, and after a while the other hand comes for them.
      const other = this.guarding ? 0 : 1;
      const isThere = this.near.some((f) => this.halfOf(f) === other);
      this.felt = Math.max(0, this.felt + (isThere ? dt : -dt / 2));
      if (this.felt > G.patience && !this.isSore(other) && !this.rebuff && !this.isStriking) {
        this.cover(other);
        this.bare("over", COMES + G.over);
      }
    }
    for (const i of [0, 1] as const) {
      const isComing = this.guarding === i;
      // The hand that is there stays until the other one is beside the chest.
      const waits = !isComing && this.guarding !== null && this.laid[this.guarding] < RAISED;
      if (isComing) this.laid[i] = Math.min(1, this.laid[i] + dt / COMES);
      else if (!waits) this.laid[i] = Math.max(0, this.laid[i] - dt / G.leave);
    }
    // As soon as its fingers reach over the plate.
    const on = [0, 1].find((i) => this.inward(i as 0 | 1) > 0.5);
    this.chest.covered = on === undefined || this.chest.broken ? 0 : on ? 1 : -1;
  }
  /** Is a hand striking at somebody on the ground? */
  private get isStriking() {
    return this.mood === "slam" || this.mood === "sweep";
  }
  /** How far a hand that is beside the chest has slid in over it. */
  private inward(side: 0 | 1) {
    return smooth((this.laid[side] - RAISED) / (1 - RAISED));
  }

  private doing(kind: "stomp" | "slap" | "shudder") {
    return this.rebuff?.kind === kind ? this.rebuff : null;
  }
  /** The place the hand comes down on. */
  get slapAt() {
    return this.spot.box.toWorld(this.spot.local, new Vector3());
  }
  /** The way out from that place. */
  get slapOut() {
    return this.spot.out.clone().applyQuaternion(this.spot.box.quat);
  }
  /** Seconds until the hand comes down, or null when none is on its way. */
  get slapIn() {
    const r = this.doing("slap");
    if (!r || r.landed) return null;
    return Math.max(0, this.slowOf(r.side) * T.slap.aim + T.slap.down - r.clock);
  }
  /** The hand no longer follows: leaving now makes it miss. */
  get isSet() {
    const r = this.doing("slap");
    return !!r && !r.landed && r.clock >= T.slap.follow * this.slowOf(r.side);
  }
  /** Seconds until the raised foot comes down hard, or null. */
  get stompIn() {
    if (this.doing("stomp") && !this.landed) return Math.max(0, STOMP - this.clock);
    if (this.mood !== "stomp" || this.landed) return null;
    return Math.max(0, STOMP - this.clock);
  }
  /** The leg that is raised for a stomp. */
  private get stomping() {
    return this.doing("stomp")?.side ?? (this.mood === "stomp" ? this.attackSide : null);
  }
  override get shaken() {
    return this.doing("shudder")?.clock ?? super.shaken;
  }
  override strikes(part: Box) {
    const r = this.doing("slap");
    return (
      !!r &&
      (part === this.hand[r.side] || part === this.fore[r.side] || part === this.upper[r.side])
    );
  }
  override threatens(f: Fighter) {
    if (this.slapIn !== null)
      return this.rebuff?.rider === f || this.slapAt.distanceTo(f.pos) < T.hit.slap.radius;
    if (this.stompIn === null) return false;
    return f.on ? this.legOf(f.on.box) === this.stomping : this.doing("stomp")?.rider === f;
  }
  /** An arm without its shoulder plate moves slowly. */
  private slowOf(side: 0 | 1) {
    return this.plates[4 + side].broken ? 1.45 : 1;
  }
  /** It feels you cut. The hand comes for you, or the leg you hold on to comes down hard. */
  override answerRiders(people: Fighter[], patience: number) {
    // Its patience starts anew once it has done shaking.
    if (this.doing("shudder")) return true;
    if (patience < T.slap.patience || this.mood !== "walk" || this.rebuff) return false;
    const rider = people.find((p) => p.state === "climb" && p.on);
    if (!rider?.on) return false;
    const part = rider.on.box;
    const leg = this.legOf(part);
    const begin = (kind: "stomp" | "slap" | "shudder", side: 0 | 1) => {
      this.rebuffs++;
      this.rebuff = { kind, side, clock: 0, landed: false, rider, isAside: false };
      if (kind === "shudder") this.events.push({ type: "roar" });
      this.events.push({ type: "warn", kind, at: rider.pos.clone(), who: rider.id });
      return true;
    };
    // Every fourth answer it shudders, and that gets everybody off.
    // On the hand that guards, the other hand always comes, so that this trick can be relied on.
    const isOnGuard = this.guarding !== null && part === this.hand[this.guarding];
    const shudders = this.rebuffs % 4 === 3 && !isOnGuard;
    if (leg !== undefined && !shudders) {
      // As soon as both feet are down. In its turn the stomp is the next step, otherwise on the spot.
      if (!this.landed) return false;
      this.stepsLeft = Math.max(this.stepsLeft, 2);
      const isAside = this.stepFoot === leg;
      if (isAside) {
        this.stepFrom.copy(this.feet[leg]);
        this.stepTo.copy(this.feet[leg]);
        this.clock = 0;
        this.landed = false;
        this.reachLanded = true;
      } else this.beginStep();
      begin("stomp", leg);
      this.rebuff!.isAside = isAside;
      return true;
    }
    if (shudders) return begin("shudder", 0);
    const arm = [0, 1].find((i) => [this.upper[i], this.fore[i], this.hand[i]].includes(part));
    const near = rider.pos.x > this.body.x ? 1 : 0;
    const first = (arm === undefined ? near : 1 - arm) as 0 | 1;
    const free = [first, (1 - first) as 0 | 1].filter((i) => i !== arm && !this.isSore(i));
    // The hand on its wound only leaves it when the other one cannot strike.
    const side = free.find((i) => i !== this.guarding) ?? free[0];
    if (side === undefined) return begin("shudder", 0);
    this.mark(rider);
    if (side === this.guarding) this.unguard(T.slap.aim * this.slowOf(side) + T.slap.back);
    return begin("slap", side);
  }
  /** With someone at its chest it throws its head up, which leaves room to fight there. */
  override feel(fighters: Fighter[]) {
    this.near = fighters.filter((f) => f.driver === "person" && f.alive && this.halfOf(f) !== null);
    this.bares = fighters.some(
      (f) =>
        f.driver === "person" &&
        f.alive &&
        f.pos.y > 8 &&
        f.pos.distanceTo(this.chest.box.pos) < T.slap.bares,
    );
  }
  private mark(f: Fighter) {
    if (!f.on) return;
    this.spot.box = f.on.box;
    this.spot.local.copy(f.on.local);
    this.spot.out.set(0, 0, 0).setComponent(f.on.face.axis, f.on.face.sign);
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    this.rebuff = null;
    if (mood === "kneel" || mood === "rest" || mood === "open") this.events.push({ type: "fall" });
    // It catches itself with both hands, and keeps them there until it gets up.
    if (this.guarding !== null && (mood === "kneel" || mood === "rest"))
      this.unguard(T.giant[mood]);
    if (mood === "shake") this.events.push({ type: "roar" });
    if (mood === "walk") {
      this.stepsLeft = T.giant.stepsBetweenAttacks;
      this.beginStep();
    }
  }

  attack(mood: "stomp" | "slam" | "sweep", at: Vector3) {
    this.attackSide = at.x > this.body.x ? 1 : 0;
    this.aim.copy(at);
    this.stepFrom.copy(this.feet[this.attackSide]);
    if (mood !== "stomp" && this.attackSide === this.guarding) this.unguard(0);
    this.setMood(mood);
    this.events.push({ type: "warn", kind: mood, at: this.aim.clone(), who: null });
  }

  private beginStep() {
    this.stepFoot = this.stepFoot ? 0 : 1;
    this.stepFrom.copy(this.feet[this.stepFoot]);
    const other = this.feet[this.stepFoot ? 0 : 1];
    const stride = T.giant.stride * (1 - 0.22 * this.legsBroken);
    this.stepTo.set(this.stepFoot ? T.giant.stance : -T.giant.stance, 0, other.z + stride);
    this.clock = 0;
    this.landed = this.reachLanded = false;
    // The hand on the other side reaches out, far enough to hold while the body takes two steps.
    const hand = this.stepFoot ? 0 : 1;
    this.reachFrom.copy(this.hands[hand]);
    this.planted[hand].set(
      this.body.x + (hand ? 37 : -37),
      PALM,
      this.stepTo.z - stride / 2 + T.giant.handAhead,
    );
  }

  step(dt: number) {
    this.remember();
    this.events = [];
    this.guard(dt);
    // With a hand on its chest it limps along on the other one.
    const limps = this.mood === "walk" && this.guarding !== null && !this.rebuff;
    this.clock += limps ? dt * T.guard.pace : dt;
    const t = this.clock;
    const G = T.giant;
    let drop = 2;
    let pitch = LEAN;
    let roll = 0;
    let twist = 0;
    let quick = 3.2;
    let handSpeed = 3.4;
    const slow = this.slowOf(this.attackSide);
    const s = this.attackSide ? 1 : -1;

    for (const i of [0, 1] as const) this.handGoal[i].copy(this.planted[i]);
    switch (this.mood) {
      case "walk": {
        const isHard = !!this.doing("stomp");
        const k = smooth(t / (isHard ? STOMP : G.swing));
        const f = this.feet[this.stepFoot];
        f.lerpVectors(this.stepFrom, this.stepTo, k);
        const hand = this.stepFoot ? 0 : 1;
        const isAside = !!this.doing("stomp")?.isAside;
        const over = isAside ? 1 : Math.min(1, t / G.handSwing);
        const g = this.handGoal[hand].lerpVectors(this.reachFrom, this.planted[hand], smooth(over));
        g.y += Math.sin(Math.PI * over) * G.handLift;
        handSpeed = 22;
        if (over >= 1 && !this.reachLanded) {
          this.reachLanded = true;
          if (this.doing("slap")?.side !== hand && !this.laid[hand])
            this.events.push({
              type: "impact",
              kind: "knuckle",
              at: this.hand[hand].pos.clone().setY(0),
            });
        }
        const lean = this.stepFoot ? 1 : -1;
        if (isHard) {
          const up = smooth(t / 1.25) * (1 - smooth((t - 1.5) / 0.24));
          f.y = 25 * up;
          roll = -lean * 0.13 * up;
        } else {
          f.y = Math.sin(Math.PI * Math.min(1, t / G.swing)) * G.lift;
          roll = lean * 0.05 * Math.sin(Math.PI * Math.min(1, t / G.swing));
        }
        if (t >= (isHard ? STOMP : G.swing) && !this.landed) {
          f.y = 0;
          this.impact(isHard ? "stomp" : "step", f);
          if (!isAside) this.stepsLeft--;
        }
        if (this.rebuff) {
          const r = this.rebuff;
          r.clock += dt;
          const S = T.slap;
          if (r.kind === "stomp") {
            if (this.landed && t > STOMP + 0.3) this.rebuff = null;
          } else if (r.kind === "shudder") {
            const warn = r.clock < G.shakeWarn;
            const power = warn ? 0 : Math.sin((Math.PI * (r.clock - G.shakeWarn)) / S.heave);
            pitch = warn ? -0.12 : LEAN + Math.sin(r.clock * 5.2) * 0.16 * power;
            roll = Math.sin(r.clock * 3.7) * 0.16 * power;
            twist = Math.sin(r.clock * 4.3) * 0.3 * power;
            quick = 9;
            if (r.clock > G.shakeWarn + S.heave) this.rebuff = null;
          } else {
            const lag = this.slowOf(r.side);
            // It follows you with the hand first. Then it has made up its mind.
            if (r.clock < S.follow * lag) this.mark(r.rider);
            else if (r.clock - dt < S.follow * lag)
              this.events.push({ type: "warn", kind: "set", at: this.slapAt, who: r.rider.id });
            const late = r.clock - S.aim * lag;
            const up = smooth(r.clock / (0.8 * lag));
            const back = smooth((late - S.down - 0.05) / S.back);
            const at = this.slapAt;
            const out = this.slapOut;
            const { half } = this.hand[r.side];
            // How far the middle of the hand is from the spot when its edge touches it.
            const edge =
              Math.abs(out.x) * half.x + Math.abs(out.y) * half.y + Math.abs(out.z) * half.z;
            const aside = r.side ? 1 : -1;
            // The middle of the hand lies in front of the wrist.
            at.z -= FINGERS;
            const k = up * (1 - back);
            const goal = this.handGoal[r.side];
            this.elbows[r.side] = k;
            if (late < 0 || back > 0) {
              // Raised beside the spot and clear of it, on a path that swings wide around the body.
              at.addScaledVector(out, edge + 4);
              at.x += aside * 20;
              at.y += 4;
              goal.lerp(at, k);
              const wide = Math.sin(Math.PI * k);
              goal.x += aside * 18 * wide;
              goal.addScaledVector(out, 18 * wide);
            } else goal.copy(at.addScaledVector(out, edge));
            twist = (r.side ? -0.1 : 0.1) * up * (1 - back);
            if (late > S.down && !r.landed) {
              r.landed = true;
              this.events.push({
                type: "slap",
                at: this.slapAt,
                hand: this.hand[r.side],
                out,
                on: this.spot.box,
              });
            }
            if (back >= 1) this.rebuff = null;
          }
        }
        if (t >= G.swing + G.settle && (this.stepsLeft > 0 || this.rebuff)) this.beginStep();
        // Nothing to attack: the world would normally choose here, so keep walking.
        if (t >= G.swing + G.settle + 0.6) {
          this.stepsLeft = 1;
          this.beginStep();
        }
        if (this.body.z >= T.field.town) this.setMood("arrived");
        break;
      }
      case "stomp": {
        const f = this.feet[this.attackSide];
        const up = smooth(t / 1.25);
        const down = smooth((t - 1.5) / 0.24);
        f.y = 25 * up * (1 - down);
        roll = -s * 0.13 * up * (1 - down);
        if (down >= 1 && !this.landed) this.impact("stomp", f);
        if (t > 3) this.setMood("walk");
        break;
      }
      case "slam": {
        const up = smooth(t / (1.35 * slow));
        const t2 = t - 1.55 * slow;
        const down = smooth(t2 / 0.3);
        const back = smooth((t2 - 3.4) / 1.3);
        const held = down * (1 - back);
        drop = 2 + 19 * held;
        pitch = LEAN - 0.16 * up * (1 - down) + (0.46 - LEAN) * held;
        twist = -s * 0.2 * held;
        quick = t2 > 0 ? 9 : 3.2;
        handSpeed = t2 > 0 && back <= 0 ? 15 : 4;
        const g = this.handGoal[this.attackSide];
        if (t2 < 0) g.lerp(this.toField(v.set(s * 40, 106, 34)), up);
        else if (back < 1) g.lerp(v.set(this.aim.x, PALM, this.aim.z - FINGERS), 1 - back);
        if (t2 > 0.34 && !this.landed) this.impact("slam", this.hand[this.attackSide].pos);
        // An arm without its shoulder plate cannot carry it back up.
        if (t2 > 1 && this.plates[4 + this.attackSide].broken) this.setMood("rest");
        else if (back >= 1) this.setMood("walk");
        break;
      }
      case "sweep": {
        const ready = smooth(t / (1.3 * slow));
        const swing = smooth((t - 1.5 * slow) / 1.25);
        const back = smooth((t - 1.5 * slow - 1.5) / 1.1);
        drop = 2 + 19 * ready * (1 - back);
        pitch = LEAN + (0.43 - LEAN) * ready * (1 - back);
        twist = s * (0.5 - swing) * ready * (1 - back);
        const a = s * (1.25 - 2.5 * swing);
        const g = this.handGoal[this.attackSide];
        g.lerp(
          this.toField(v.set(Math.sin(a) * 52, PALM + 0.5, 12 + Math.cos(a) * 50)),
          ready * (1 - back),
        );
        handSpeed = 10;
        quick = 5;
        if (back >= 1) this.setMood("walk");
        break;
      }
      case "shake": {
        const warn = t < G.shakeWarn;
        const power = warn ? 0 : Math.sin((Math.PI * (t - G.shakeWarn)) / G.shake);
        pitch = warn ? -0.12 : LEAN + Math.sin(t * 5.2) * 0.16 * power;
        roll = Math.sin(t * 3.7) * 0.16 * power;
        twist = Math.sin(t * 4.3) * 0.3 * power;
        quick = 9;
        if (t > G.shakeWarn + G.shake) this.setMood("walk");
        break;
      }
      case "kneel":
      case "rest":
      case "open": {
        const time = this.mood === "kneel" ? G.kneel : this.mood === "rest" ? G.rest : 1e9;
        const down = smooth(t / 1.1) * (1 - smooth((t - time + 1.6) / 1.6));
        // It claws at the ground while it is down. That motion also tears at a cable.
        const heave = this.mood === "open" ? 0 : Math.sin(t * 1.9) * down;
        drop = 2 + 30 * down + heave * 2.5;
        pitch = LEAN + (0.3 - LEAN) * down + heave * 0.09;
        roll = heave * 0.05;
        for (const i of [0, 1] as const)
          this.handGoal[i].lerp(this.toField(v.set(i ? 33 : -33, PALM, 48)), down);
        quick = 5;
        handSpeed = 7;
        if (t > 0.9 && !this.landed) this.impact("slam", this.hands[0]);
        if (t > time) this.setMood("walk");
        break;
      }
      case "blind": {
        pitch = -0.1 + Math.sin(t * 2.2) * 0.07;
        twist = Math.sin(t * 1.7) * 0.2;
        for (const i of [0, 1] as const)
          this.handGoal[i].copy(this.toField(v.set(i ? 16 : -16, 86, 40)));
        if (t > G.blind) this.setMood("walk");
        break;
      }
      case "arrived":
        break;
      case "asleep":
      case "dead": {
        // Flat on its chest in the shallows, legs trailing behind and arms reaching for the town.
        // A breath only sinks from there, so no gap ever opens under the chest.
        drop = this.mood === "asleep" ? 57 - Math.cos(t * 0.8) : 56;
        pitch = 0.03;
        handSpeed = 6;
        for (const i of [0, 1] as const) {
          this.handGoal[i].copy(this.toField(v.set(i ? 46 : -46, PALM, 62)));
          this.feet[i].lerp(this.toField(v.set(i ? 34 : -34, -3, -52)), 1 - Math.exp(-3 * dt));
        }
        break;
      }
    }

    if (this.reels < T.guard.reel && this.mood === "walk") {
      // Struck by its own hand it lurches back and sways until it has found its feet.
      const left = 1 - this.reels / T.guard.reel;
      pitch -= 0.3 * left;
      roll += Math.sin(this.reels * 3.1) * 0.13 * left;
      twist += Math.sin(this.reels * 2.3) * 0.12 * left;
    }
    const k = 1 - Math.exp(-quick * dt);
    this.drop += (drop - this.drop) * k;
    this.pitch += (pitch - this.pitch) * k;
    this.roll += (roll - this.roll) * k;
    this.twist += (twist - this.twist) * k;
    const lift =
      this.low || this.shaken !== null
        ? 1.3
        : (this.bares || this.guarding !== null) && !this.lying
          ? 1
          : 0.1;
    this.lift += (lift - this.lift) * k;
    const { at, loud } = this.heard;
    const side =
      loud > 0.02 && !this.lying ? Math.atan2(at.x - this.body.x, at.z - this.body.z) : 0;
    this.turn += (Math.min(1.1, Math.max(-1.1, side)) - this.turn) * (1 - Math.exp(-4 * dt));
    const bodyK = this.lying ? 0 : 1 - Math.exp(-2.2 * dt);
    this.body.x += ((this.feet[0].x + this.feet[1].x) / 2 - this.body.x) * bodyK;
    this.body.z += ((this.feet[0].z + this.feet[1].z) / 2 - this.body.z) * bodyK;
    this.body.y = T.giant.hip - this.drop;
    const handK = 1 - Math.exp(-handSpeed * dt);
    if (!this.doing("slap")) for (const i of [0, 1]) this.elbows[i] *= 1 - Math.exp(-6 * dt);
    for (const i of [0, 1] as const) this.hands[i].lerp(this.handGoal[i], handK);
    this.solve();
  }

  /**
   * Where the front of a leg's bone looks. Its side always faces sideways, so that a shin laid
   * flat while kneeling turns on smoothly and never flips over.
   */
  private legFront(top: Vector3, bottom: Vector3) {
    if (this.lying) return FRONT;
    return legFront.subVectors(top, bottom).normalize().crossVectors(X, legFront);
  }

  /** Place every box from the body, the feet and the hands. */
  private solve() {
    q.setFromEuler(e.set(this.pitch, this.twist, this.roll, "YXZ"));
    const place = (box: Box, x: number, y: number, z: number, tilt = 0) => {
      box.pos.set(x, y, z).applyQuaternion(q).add(this.body);
      box.quat.copy(q);
      if (tilt) box.quat.multiply(tiltQ.setFromAxisAngle(X, tilt));
    };
    place(this.torso, 0, 14, 6);
    place(this.ridge, 0, 31, -1, 0.06);
    place(this.back, 0, 7, -50, -0.61);
    // The head hangs from the end of the neck and swings up there.
    place(this.head, 0, 28, 34);
    this.head.quat
      .multiply(tiltQ.setFromAxisAngle(UP, this.turn))
      .multiply(tiltQ.setFromAxisAngle(X, -this.lift));
    this.head.pos.add(v.set(0, -12, 5).applyQuaternion(this.head.quat));
    for (const i of [0, 1] as const) {
      const sx = i ? 1 : -1;
      // Each ledge shares the torso's motion, with a fixed local gradient.
      const slope = (box: Box, x: number, y: number, z: number, roll: number) => {
        place(box, sx * x, y, z);
        box.quat.multiply(tiltQ.setFromAxisAngle(Z, sx * roll));
      };
      // The inner end meets the ridge and the outer end stays submerged through a stride.
      slope(this.flanks[i], 85.7, -31.3, -17, -this.flankAngle);
      place(this.haunches[i], sx * 34, -1, -44);
      this.haunches[i].quat.multiply(tiltQ.setFromEuler(e.set(-0.63, -sx * 0.42, 0, "YXZ")));
      slope(this.shoulders[i], 17, 26, 10, -0.26);
      slope(this.arches[2 * i], 32, -2, -8, -0.26);
      slope(this.arches[2 * i + 1], 67, -37, -13, -0.98);
      hip
        .set(sx * 13, 2, 0)
        .applyQuaternion(q)
        .add(this.body);
      const ankle = v.copy(this.feet[i]);
      ankle.y += 6;
      joint(hip, ankle, 30, 28, FRONT, knee);
      this.thigh[i].setBone(hip, knee, this.legFront(hip, knee));
      this.shin[i].setBone(knee, ankle, this.legFront(knee, ankle));
      this.foot[i].pos.copy(this.feet[i]);
      this.foot[i].pos.y += 4;
      this.foot[i].pos.z += 3;
      this.foot[i].quat.identity();

      const shoulder = hip
        .set(sx * 28, 25, 6)
        .applyQuaternion(q)
        .add(this.body);
      const wrist = ankle.copy(this.hands[i]);
      const turned = this.hand[i].quat.identity();
      const up = smooth(this.laid[i] / RAISED);
      if (up > 0) {
        // From the ground up to the side of the chest, then in over it. There it moves with the torso.
        turned.slerp(held.copy(this.torso.quat).multiply(LAID[i]), up);
        const away = 1 - this.inward(i);
        const place = lay.set(sx * (GUARD.x + ASIDE * away), GUARD.y, GUARD.z + 2 * away);
        place.addScaledVector(reach.set(0, 0, 1).applyQuaternion(LAID[i]), -FINGERS);
        this.torso.toWorld(place, place);
        const wide = Math.sin(Math.PI * up);
        wrist.lerp(place, up);
        wrist.x += sx * 14 * wide;
        wrist.z += 12 * wide;
      }
      const far = wrist.distanceTo(shoulder);
      if (far > 83)
        wrist
          .sub(shoulder)
          .multiplyScalar(83 / far)
          .add(shoulder);
      bend.copy(ELBOW_BEND);
      const wing = Math.max(this.elbows[i], up);
      if (wing > 0) bend.lerp(outward.set(sx, 0.3, 0.8), wing).normalize();
      joint(shoulder, wrist, 42, 42, bend, knee);
      this.upper[i].setBone(shoulder, knee, FRONT);
      this.fore[i].setBone(knee, wrist, FRONT);
      this.hand[i].pos
        .copy(wrist)
        .addScaledVector(reach.set(0, 0, 1).applyQuaternion(turned), FINGERS);
    }
    for (const p of this.plates) p.follow();
  }
}
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
const X = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const tiltQ = new Quaternion();
