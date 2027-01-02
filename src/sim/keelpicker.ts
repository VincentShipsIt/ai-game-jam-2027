import { Quaternion, Vector3 } from "three";
import { Box, joint } from "./boxes";
import { Colossus } from "./colossus";
import type { Fighter } from "./fighter";
import { type Mood, Plate, smooth } from "./giant";
import { T } from "./tuning";

const K = T.keelpicker;
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);
const FRONT = new Vector3(0, 0, 1);
const at = (x: number, y: number, z: number) => new Vector3(x, y, z);

/**
 * Every size of Keelpicker and every place its body is carried, in metres. The rules and the
 * drawn body both read them here. `half` holds half the size of each box. Places are in its own
 * space: x to one side, y up, z ahead.
 */
export const SIZE = {
  half: {
    torso: at(17, 12, 21),
    neck: at(15, 12, 9),
    head: at(13, 12, 13.5),
    beak: at(6.5, 9.5, 8),
    jaw: at(6.5, 4, 10),
    axle: at(12, 9.75, 11),
    rim: at(13, 8, 18.5),
    // Thicker than this, its top stands above the back and stops whoever climbs in from the side.
    upper: at(9.5, 10.5, 9.5),
    fore: at(8.5, 10.5, 8.5),
    foot: at(12, 4.5, 15),
    track: at(13, 8, 24),
    ring: at(14.4, 8.8, 11),
    hub: at(13.2, 8.7, 12.5),
  },
  /** Pieces of the ring, and how far inside its radius their middles lie. */
  spokes: 8,
  rimInset: 8.5,
  /** Where the plates sit on their parts. */
  ringAt: at(0, 0.6, 0),
  hubAt: at(0, 2.25, 0),
  /** How far below the middle of the wheel the axle hangs. */
  axleDrop: 21.25,
  torsoAt: at(0, 24, 0),
  /** How far ahead on its back the way in lies. */
  wayIn: 11,
  shoulder: at(20, 26, 7),
  /** Where a claw rests, how high above that the wrist is, and which way the elbow bends. */
  stance: at(32, 0, 24),
  wrist: 5,
  elbow: at(1, 0.5, 0.2),
  /** The point by which the whole head is carried at rest, and how it tilts. */
  headAt: at(0, 22, 42),
  headTilt: 0.04,
  /** The middles of skull and upper beak, seen from that point. */
  skullAt: at(0, 0.5, -4),
  beakAt: at(0, -1, 17),
  /** How much steeper than the head the neck hump slopes, and its middle seen from that point. */
  neckTilt: 0.08,
  neckAt: at(0, 1.6, -16.7),
  /** Where the jaw hinges, seen from that point, and the middle of the jaw seen from the hinge. */
  hinge: at(0, -1.5, -7),
  jawAt: at(0, -6, 18.5),
  /** How far ahead of that point the skull rears. */
  pivot: 4,
  /** The chin, seen from the hinge. */
  chin: at(0, -10, 26),
};

/** How it carries its head and opens its mouth. */
const CARRY = {
  /** Height of the head when it ducks fully, the lowest it goes, and how much it nods. */
  low: 11,
  lowest: 9,
  nod: 0.1,
  /** Metres it rises for each unit it rears up. */
  rise: 4,
  /** Seconds it roars at you when it braces, how it holds its head then, and how fast. */
  roar: 2,
  roarAt: 18,
  roarTilt: -0.2,
  lift: 0.6,
  lower: 0.8,
  /** Radians between the jaws when wide open. */
  wide: 0.62,
  /** Share of that which the skull rears, high up and near the ground. */
  rear: 0.45,
  rearLow: 0.3,
  /** The chin stays this far above the water, by lifting the head at most this far. */
  floor: 2,
  most: 4,
  /** Radians a second at which the mouth closes when something cuts a roar short. */
  close: 3,
};

/** Seconds into a bite and into a meal at which the jaws come down. */
const BITE = { from: 1.35, over: 0.25 };
const MEAL = 2;

const BOTH = [0, 1] as const;

const v = new Vector3();
const shoulder = new Vector3();
const elbow = new Vector3();
const bend = new Vector3();
const facing = new Quaternion();
const turned = new Quaternion();
const carried = new Quaternion();
const slope = new Quaternion().setFromAxisAngle(SIDE, SIZE.neckTilt);
const hold = new Vector3();
const off = new Vector3();
const span = (t: number, a: number, b: number, c: number) =>
  smooth((t - a) / b) * (1 - smooth((t - c) / 0.5));

/**
 * The giant that tears out piers and wears them as a wheel. Four ringed plates hold the wheel
 * together. It digs its claws in and heaves the wheel backwards: a hooked plate tears itself off.
 * After each torn plate it curls up inside the wheel and rolls at whoever is near.
 */
export class Keelpicker extends Colossus {
  readonly torso = new Box("torso", SIZE.half.torso);
  /** The hump of muscle from the shoulders down to the skull. */
  readonly neck = new Box("neck", SIZE.half.neck);
  /** The skull. */
  readonly head = new Box("head", SIZE.half.head);
  /** The upper beak, narrower than the skull, and fixed to it. */
  readonly beak = new Box("beak", SIZE.half.beak);
  /** The lower jaw. It swings down out of the beak when the mouth opens. */
  readonly jaw = new Box("jaw", SIZE.half.jaw);
  /** Radians between skull and jaw. */
  gape = 0;
  /**
   * The winch house low in the eye of the wheel. It stays still while the wheel turns around it,
   * and leaves the eye open. The wound is there. The box reaches down into the rim, below the drawn
   * cradle: the rim has flat sides, and a slit between them would let hunters in.
   */
  readonly axle = new Box("axle", SIZE.half.axle);
  readonly rim = Array.from({ length: SIZE.spokes }, (_, i) => new Box(`rim${i}`, SIZE.half.rim));
  readonly upper = BOTH.map((i) => new Box(`upper${i}`, SIZE.half.upper));
  readonly fore = BOTH.map((i) => new Box(`fore${i}`, SIZE.half.fore));
  readonly foot = BOTH.map((i) => new Box(`foot${i}`, SIZE.half.foot));
  /** Where the wheel stands. It stops people on the ground, and hits them when it rolls. */
  readonly track = new Box("track", SIZE.half.track);
  readonly parts: Box[];
  readonly plates: Plate[];
  readonly rings: Plate[];
  readonly hubPlate: Plate;
  readonly front = 120;

  /** The centre of the wheel. Everything else hangs on it. */
  readonly hub = new Vector3(0, K.radius, T.field.giantStart - K.behind);
  /** Where it looks. 0 is toward the town. */
  yaw = 0;
  spin = 0;
  /** 1 while it is curled up inside the wheel. */
  curl = 0;
  private sink = 0;
  private duck = 0;
  /** 1 while it holds its head up to roar. */
  private roar = 0;
  private readonly feet = BOTH.map(() => new Vector3());
  private readonly goals = BOTH.map(() => new Vector3());
  private readonly from = new Vector3();
  readonly aim = new Vector3();
  /** How far one roll goes at most. */
  reach: number = K.far;
  private readonly way = new Vector3();
  private heading = 0;
  private far = 0;
  /** What the walk does now: a claw reaches (0, 1), or the wheel follows (2). */
  turn = 1;
  private turnsLeft: number = K.turnsBetweenAttacks;
  private was = 0;
  private rolls = 0;
  /** Plates torn off so far, also those it has replaced. */
  private ripped = 0;
  private wasTorn = 0;
  /** What it eats on its way. `gone` once it is eaten or crushed. */
  readonly piers = K.piers.map(([x, z]) => ({ at: new Vector3(x, 0, z), gone: false }));
  private meal: { at: Vector3; gone: boolean } | null = null;
  /** True while cables from both sides hold the wheel. */
  jammed = false;
  private braced = false;
  private shook = false;
  private provoked = false;

  constructor() {
    super();
    this.rings = BOTH.flatMap((n) => [n, n + 2]).map(
      (i) =>
        new Plate(
          `ring plate ${i}`,
          "ring",
          this.rim[i * 2],
          SIZE.ringAt.clone(),
          SIZE.half.ring,
          0,
        ),
    );
    this.hubPlate = new Plate("hub plate", "hub", this.axle, SIZE.hubAt.clone(), SIZE.half.hub, 0);
    this.plates = [...this.rings, this.hubPlate];
    this.parts = [
      this.torso,
      this.neck,
      this.head,
      this.beak,
      this.jaw,
      this.axle,
      ...this.rim,
      ...this.upper,
      ...this.fore,
      ...this.foot,
    ];
    this.place();
    for (const i of BOTH) this.feet[i].copy(this.resting(i, this.goals[i]));
    this.nextTurn();
    this.solve();
    this.remember();
  }

  get chest() {
    return this.hubPlate;
  }
  get holds() {
    return this.rings;
  }
  get solids() {
    // A rolling wheel does not push people aside. It hits them.
    return this.mood === "roll"
      ? []
      : [this.torso, this.neck, this.head, this.beak, this.jaw, this.track, ...this.foot];
  }
  get ridge() {
    return this.torso;
  }
  /** On the part of its back that sticks out of the wheel. Further in, the wheel closes over it. */
  override split(out: Vector3) {
    return this.torso.toWorld(out.set(0, this.torso.half.y, SIZE.wayIn), out);
  }
  get torn() {
    return this.rings.filter((p) => p.broken).length;
  }
  /** The wheel loses its grip with every second plate. */
  get crippled() {
    return Math.floor(this.ripped / 2);
  }
  /** It owes you one roll for each plate. */
  get angry() {
    return this.rolls < this.ripped;
  }
  /** The ground it is about to roll over. */
  get lane() {
    if (this.mood !== "roll" || this.clock > K.curl + this.far / K.speed) return null;
    return { far: this.far, sure: this.clock > K.curl - K.fair };
  }
  get canAct() {
    const settled = this.turnsLeft < K.turnsBetweenAttacks;
    return this.mood === "walk" && (this.turnsLeft <= 0 || (this.angry && settled));
  }
  get gives() {
    return this.low;
  }
  tired(attacks: number) {
    return this.torn === 4 && !this.angry && attacks % 2 === 0;
  }
  reaches(p: Vector3) {
    return flat(p, this.hub) < (this.angry ? 150 : 110);
  }
  /** Curling up throws off everyone who does not hold on. */
  jolts(part: Box, at: Vector3) {
    return this.mood === "roll" || (this.foot.includes(part) && flat(part.pos, at) < 16);
  }
  get rolling() {
    return this.mood === "roll" && this.clock > K.curl && this.clock < K.curl + this.far / K.speed;
  }
  get sweeper() {
    return this.rolling ? this.track : null;
  }
  override get sweep() {
    return K.hit;
  }
  /** Nobody stays on a rolling wheel. */
  override get spills() {
    return this.rolling;
  }
  ramp(part: Box) {
    return this.foot.includes(part);
  }
  /** Beside its shoulder, clear of the claw in front of it. */
  gate(side: number, out: Vector3) {
    return this.toField(out.set(side * 60, 0, 0)).setY(0);
  }
  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const r = (calm ? 64 : 34) + f.brain.nerve * 24;
    if (calm) out.set(this.body.x, 0, this.body.z + 74 + Math.abs(Math.cos(angle)) * 36);
    else out.set(this.hub.x, 0, this.hub.z + Math.cos(angle) * r * 0.9);
    out.x += Math.sin(angle) * r;
  }

  /** Whoever still hangs on after one shake is rolled off. */
  override answerRiders(people: Fighter[]) {
    if (!this.shook || !people.some((f) => f.onGiant)) return false;
    if (this.angry) this.rolls++;
    this.provoked = true;
    this.setMood("roll");
    return true;
  }
  answer(target: Vector3, rand: () => number) {
    this.aim.copy(target);
    this.provoked = this.angry;
    if (this.angry) {
      this.rolls++;
      this.setMood("roll");
    } else if (this.braced && rand() < K.whim) this.setMood("roll");
    else if (
      flat(target, this.out(v.copy(SIZE.headAt))) < 34 &&
      target.z > this.body.z &&
      rand() < 0.45
    )
      this.setMood("bite");
    else this.setMood("brace");
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    this.was = 0;
    this.jammed = false;
    if (mood === "brace") this.braced = true;
    if (mood === "shake") this.shook = true;
    if (mood === "roll") this.braced = this.shook = false;
    if (mood === "kneel" || mood === "rest" || mood === "open") this.events.push({ type: "fall" });
    if (mood === "shake" || mood === "roll" || mood === "brace") this.events.push({ type: "roar" });
    if (mood === "roll")
      this.events.push({ type: "warn", kind: "roll", at: this.hub.clone(), who: null });
    if (mood === "brace") {
      const between = new Vector3().addVectors(this.foot[0].pos, this.foot[1].pos).divideScalar(2);
      this.events.push({ type: "warn", kind: "dig", at: between.setY(0), who: null });
    }
    if (mood === "walk") {
      this.turnsLeft = K.turnsBetweenAttacks;
      this.nextTurn();
    }
  }
  override feel(fighters: Fighter[], called: boolean) {
    if (this.mood !== "brace" || this.clock < K.warn + 0.4 || this.clock > K.warn + K.pull) return;
    let person = 0;
    const pulling = [0, 0];
    for (const f of fighters) {
      if (f.state !== "tether" || f.hook?.plate?.kind !== "ring") continue;
      const side = f.pos.x > this.hub.x ? 1 : 0;
      if (f.driver === "person") {
        pulling[side] += K.jam;
        person |= 1 << side;
      } else if (called) pulling[side]++;
    }
    if (!person || Math.min(...pulling) < K.jam) return;
    this.setMood("rest");
    this.jammed = true;
  }
  private nextTurn() {
    this.turn = (this.turn + 1) % 3;
    this.clock = 0;
    this.was = 0;
    this.landed = false;
    if (this.turn < 2) this.from.copy(this.feet[this.turn]);
  }

  /** From its own sides and front to the shore. */
  private out(p: Vector3) {
    return p.applyAxisAngle(UP, this.yaw).add(this.body);
  }
  private resting(i: number, out: Vector3) {
    return this.out(out.set(i ? SIZE.stance.x : -SIZE.stance.x, -this.body.y, SIZE.stance.z));
  }
  /** Move the wheel along the ground. It turns with it. */
  private drive(metres: number) {
    this.hub.x += Math.sin(this.yaw) * metres;
    this.hub.z += Math.cos(this.yaw) * metres;
    this.spin += metres / (K.radius - 2);
  }
  /** The part of a movement that belongs to this step. `done` runs from 0 to 1. */
  private part(done: number) {
    const step = done - this.was;
    this.was = done;
    return step;
  }

  step(dt: number) {
    this.remember();
    this.events = [];
    this.clock += dt;
    const t = this.clock;
    if (this.torn > this.wasTorn) this.ripped += this.torn - this.wasTorn;
    this.wasTorn = this.torn;
    let sink = 0;
    let duck = 0;
    let quick = 4;
    let claws = 9;

    switch (this.mood) {
      case "walk": {
        if (this.turn === 2) {
          this.drive(K.stride * this.part(smooth(t / K.heave)));
          this.hub.x *= 1 - 0.25 * dt;
          if (t > K.heave + K.settle) this.endTurn();
        } else {
          const k = smooth(t / K.reach);
          const g = this.goals[this.turn];
          this.resting(this.turn, v).z += K.stride;
          g.lerpVectors(this.from, v, k);
          g.y = Math.sin(Math.PI * Math.min(1, t / K.reach)) * 9;
          claws = 24;
          if (k >= 1 && !this.landed) this.impact("step", g);
          if (t > K.reach + K.settle) this.endTurn();
        }
        if (this.body.z >= T.field.town) this.setMood("arrived");
        else {
          this.meal = this.piers.find((p) => !p.gone && p.at.z < this.body.z + 58) ?? null;
          if (this.meal && this.turn === 0) this.setMood("eat");
        }
        break;
      }
      case "brace": {
        // Claws in, a moment of stillness, then it heaves the wheel back, twice.
        duck = smooth(t / 0.8);
        if (t > 0.8 && !this.landed) this.impact("stomp", this.foot[t % 1 < 0.5 ? 0 : 1].pos);
        const pull = [0, 1].reduce(
          (sum, n) => sum + smooth((t - K.warn - n * (K.pull + K.breath)) / K.pull),
          0,
        );
        const step = this.part(pull);
        this.drive(-K.back * step);
        // The wheel slips and turns further than it moves.
        this.spin -= K.slip * step;
        quick = 7;
        if (t > K.warn + 2 * (K.pull + K.breath)) {
          this.setMood("walk");
          this.turnsLeft = 2;
        }
        break;
      }
      case "eat": {
        const meal = this.meal;
        if (!meal) {
          this.setMood("walk");
          break;
        }
        const to = Math.atan2(meal.at.x - this.hub.x, Math.max(20, meal.at.z - this.hub.z));
        const k = smooth(t / 1) * (1 - smooth((t - K.eat + 1) / 1));
        this.yaw = to * k;
        duck = 2 * smooth((t - 0.9) / 0.6) * (1 - smooth((t - 2.4) / 1));
        quick = 8;
        if (t > MEAL && !this.landed) {
          this.impact("stomp", meal.at);
          meal.gone = true;
          this.wear();
        }
        if (t > K.eat) this.setMood("walk");
        break;
      }
      case "bite": {
        const up = smooth(t / 1.1);
        const down = smooth((t - BITE.from) / BITE.over);
        duck = -1.2 * up * (1 - down) + 1.5 * down * (1 - smooth((t - 2.6) / 0.8));
        quick = down > 0 ? 18 : 5;
        if (down >= 1 && !this.landed) this.impact("stomp", this.out(v.copy(SIZE.headAt)));
        if (t > 3.5) this.setMood("walk");
        break;
      }
      case "roll": {
        if (t < K.curl) {
          // It follows you until just before it starts.
          if (t < K.curl - K.fair) {
            let to = Math.atan2(this.aim.x - this.hub.x, this.aim.z - this.hub.z);
            // You can lead a roll you provoked out to sea. On its own it always gains ground.
            if (!this.provoked) to = Math.min(K.ahead, Math.max(-K.ahead, to));
            const gap = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
            this.yaw += gap * (1 - Math.exp(-4.5 * dt));
          }
          if (!this.landed && t > 0.5) this.impact("step", this.hub);
          this.curl = smooth(t / (K.curl * 0.7));
          this.spin += 7 * (t / K.curl) ** 2 * dt;
          this.heading = this.yaw;
          this.far = this.room();
          break;
        }
        this.curl = 1;
        const run = Math.min(1, ((t - K.curl) * K.speed) / this.far);
        this.yaw = this.heading;
        this.drive(this.far * this.part(run));
        for (const p of this.piers) if (!p.gone && flat(p.at, this.hub) < 22) this.crush(p);
        if (run < 1) break;
        // It uncurls and turns back to the town.
        const rest = t - K.curl - this.far / K.speed;
        const k = smooth((rest - 0.5) / K.uncurl);
        this.curl = 1 - k;
        this.yaw = this.heading * (1 - k);
        if (rest > K.uncurl + 0.7) this.setMood("walk");
        break;
      }
      case "shake": {
        const power =
          t < T.giant.shakeWarn ? 0 : Math.sin((Math.PI * (t - T.giant.shakeWarn)) / T.giant.shake);
        sink = -Math.sin(t * 5) * 4 * power;
        duck = Math.sin(t * 6) * 0.7 * power;
        this.spin += Math.sin(t * 4.1) * 0.9 * power * dt;
        quick = 10;
        if (t > T.giant.shakeWarn + T.giant.shake) this.setMood("walk");
        break;
      }
      case "kneel":
      case "rest":
      case "open": {
        const time = this.mood === "kneel" ? K.fallen : this.mood === "rest" ? K.rest : 1e9;
        const down = smooth(t / 0.9) * (1 - smooth((t - time + 1.4) / 1.4));
        // It rocks the wheel to get free. That tears the plate over the hub.
        const rock = this.mood === "open" ? 0 : Math.sin(t * 2) * down;
        sink = 13 * down + rock * 3.6;
        duck = 1.4 * down;
        this.spin += Math.cos(t * 2) * 0.3 * down * dt;
        quick = 6;
        if (t > 0.8 && !this.landed) this.impact("slam", this.hub);
        if (t > time) this.setMood("walk");
        break;
      }
      case "blind":
        duck = Math.sin(t * 3) * 0.8;
        if (t > T.giant.blind) this.setMood("walk");
        break;
      case "arrived":
        break;
      case "dead":
      case "asleep":
        sink = 17 + (this.mood === "asleep" ? 0.6 * (1 - Math.cos(t * 0.8)) : 0);
        duck = 2;
        quick = 3;
        this.curl *= Math.exp(-3 * dt);
        this.yaw *= Math.exp(-3 * dt);
        break;
    }
    // Whatever interrupts a roll, it uncurls and turns back.
    if (this.mood !== "roll" && this.mood !== "eat" && !this.lying) {
      this.curl *= Math.exp(-4 * dt);
      this.yaw *= Math.exp(-4 * dt);
    }

    const k = 1 - Math.exp(-quick * dt);
    this.sink += (sink - this.sink) * k;
    this.duck += (duck - this.duck) * k;
    const roars = this.mood === "brace" && this.clock < CARRY.roar;
    this.roar = roars
      ? Math.min(1, this.roar + dt / CARRY.lift)
      : Math.max(0, this.roar - dt / CARRY.lower);
    const gape = this.opening() * CARRY.wide;
    // A mood that is cut short lets the mouth close, and never snaps it.
    this.gape = gape > this.gape ? gape : Math.max(gape, this.gape - CARRY.close * dt);
    this.place();
    const walks = this.mood === "walk" || this.mood === "brace";
    for (const i of BOTH) {
      if (!walks) this.resting(i, this.goals[i]);
      this.feet[i].lerp(this.goals[i], 1 - Math.exp(-claws * dt));
    }
    this.solve();
  }
  /** How wide its mouth is open now, 0 to 1. */
  private opening() {
    const t = this.clock;
    switch (this.mood) {
      case "bite":
      case "eat": {
        const impact = this.mood === "eat" ? MEAL : BITE.from + BITE.over;
        return smooth(t / 0.9) * (1 - smooth((t - impact + 0.28) / 0.28));
      }
      case "brace": {
        // It roars as it digs in, and snarls through both heaves.
        const pull = (n: number) =>
          Math.sin(
            Math.PI * Math.min(1, Math.max(0, (t - K.warn - n * (K.pull + K.breath)) / K.pull)),
          );
        const release = K.warn + 2 * (K.pull + K.breath);
        return Math.max(
          span(t, 0, CARRY.lift, CARRY.roar),
          span(t, 0, CARRY.lift, release - 0.6) * (0.45 + 0.45 * Math.max(pull(0), pull(1))),
        );
      }
      case "shake":
        return span(t, 0, 0.6, T.giant.shakeWarn + T.giant.shake - 0.6);
      // The roll is announced: a last roar while the body starts to fold into the wheel.
      case "roll":
        return span(t, 0, 0.15, 0.45) * (1 - smooth(this.curl * 1.6));
      case "kneel":
      case "rest":
        return 0.8 * span(t, 0, 0.3, 1.2);
      default:
        return 0;
    }
  }
  /** The wood becomes armour: a new plate for a lost one, or the worst one mended. */
  private wear() {
    const plate =
      this.rings.find((p) => p.broken) ?? [...this.rings].sort((p, q) => q.tear - p.tear)[0];
    plate.tear = 0;
    plate.broken = false;
    this.wasTorn = this.torn;
    this.events.push({ type: "mend", plate });
  }
  private crush(pier: { at: Vector3; gone: boolean }) {
    pier.gone = true;
    this.events.push({ type: "impact", kind: "step", at: pier.at.clone() });
  }
  private endTurn() {
    this.turnsLeft--;
    // Nothing to attack: the world chooses first, and otherwise it walks on.
    this.nextTurn();
  }
  /** How far it can roll before it would leave the shore. */
  private room() {
    const dx = Math.sin(this.heading);
    const dz = Math.cos(this.heading);
    let far = this.reach;
    if (dx) far = Math.min(far, (Math.sign(dx) * K.edge - this.hub.x) / dx);
    if (dz > 0) far = Math.min(far, (T.field.town - 90 - this.hub.z) / dz);
    else if (dz < 0) far = Math.min(far, (T.field.giantStart - K.behind - 40 - this.hub.z) / dz);
    return Math.max(8, far);
  }

  /** The body follows from the wheel and where it looks. */
  private place() {
    this.way.set(0, 0, K.behind).applyAxisAngle(UP, this.yaw);
    this.hub.y = K.radius - this.sink;
    this.body.set(this.hub.x + this.way.x, -this.sink * 0.72, this.hub.z + this.way.z);
  }

  /**
   * Carries the head. To open wide the skull rears up as the jaw drops, and the chin stays out of
   * the water. The neck sits halfway between where the trunk and the head would have it.
   */
  private carry(d: number) {
    const { head, beak, jaw, neck, gape } = this;
    const H = SIZE.headAt;
    const C = CARRY;
    const up = smooth(this.roar);
    const y = d > 0 ? Math.max(C.lowest, H.y - (H.y - C.low) * d) : H.y - C.rise * d;
    const tilt = SIZE.headTilt + C.nod * d;
    this.out(hold.set(H.x, y + (C.roarAt - y) * up, H.z));
    carried.setFromAxisAngle(SIDE, tilt + (C.roarTilt - tilt) * up).premultiply(facing);

    const low = 1 - smooth((hold.y - C.low) / 10);
    const rear = Math.max(0, gape - 0.1) * (C.rear + C.rearLow * low);
    head.quat.setFromAxisAngle(SIDE, -rear).premultiply(carried);
    beak.quat.copy(head.quat);
    hold
      .add(off.set(0, 0, SIZE.pivot).applyQuaternion(carried))
      .add(off.set(0, 0, -SIZE.pivot).applyQuaternion(head.quat));
    jaw.quat.setFromAxisAngle(SIDE, gape).premultiply(head.quat);
    off.copy(SIZE.hinge).applyQuaternion(head.quat).add(hold);
    const chin = off.y + v.copy(SIZE.chin).applyQuaternion(jaw.quat).y;
    const clear = smooth(gape / 0.25) * (1 - smooth(this.curl * 4));
    hold.y += Math.min(C.most, Math.max(0, C.floor - chin)) * clear;
    head.pos.copy(SIZE.skullAt).applyQuaternion(head.quat).add(hold);
    beak.pos.copy(SIZE.beakAt).applyQuaternion(head.quat).add(hold);
    jaw.pos
      .copy(SIZE.jawAt)
      .applyQuaternion(jaw.quat)
      .add(off.copy(SIZE.hinge).applyQuaternion(head.quat))
      .add(hold);

    this.torso.toWorld(off.copy(H).sub(SIZE.torsoAt), neck.pos).lerp(hold, 0.5);
    neck.quat
      .setFromAxisAngle(SIDE, SIZE.headTilt)
      .premultiply(facing)
      .slerp(head.quat, 0.5)
      .multiply(slope);
    neck.pos.add(off.copy(SIZE.neckAt).applyQuaternion(neck.quat));
  }

  private solve() {
    facing.setFromAxisAngle(UP, this.yaw);
    turned.setFromAxisAngle(SIDE, this.spin).premultiply(facing);
    const put = (box: Box, x: number, y: number, z: number, tilt = 0) => {
      this.out(box.pos.set(x, y, z));
      box.quat.setFromAxisAngle(SIDE, tilt).premultiply(facing);
    };
    const d = this.duck;
    put(this.torso, SIZE.torsoAt.x, SIZE.torsoAt.y - d, SIZE.torsoAt.z);
    this.carry(d);
    this.axle.pos.copy(this.hub).y -= SIZE.axleDrop;
    this.axle.quat.copy(facing);
    for (const [i, box] of this.rim.entries()) {
      box.quat
        .setFromAxisAngle(SIDE, this.spin + (i * Math.PI * 2) / SIZE.spokes)
        .premultiply(facing);
      box.pos
        .set(0, K.radius - SIZE.rimInset, 0)
        .applyQuaternion(box.quat)
        .add(this.hub);
    }
    for (const i of BOTH) {
      const s = i ? 1 : -1;
      const S = SIZE.shoulder,
        E = SIZE.elbow;
      this.out(shoulder.set(s * S.x, S.y, S.z));
      const foot = this.feet[i];
      v.copy(foot).setY(foot.y + SIZE.wrist);
      bend.set(s * E.x, E.y, E.z).applyQuaternion(facing);
      joint(shoulder, v, 2 * SIZE.half.upper.y, 2 * SIZE.half.fore.y, bend, elbow);
      this.upper[i].setBone(shoulder, elbow, FRONT);
      this.fore[i].setBone(elbow, v, FRONT);
      this.foot[i].pos.copy(foot).setY(Math.max(0, foot.y) + SIZE.half.foot.y);
      this.foot[i].quat.copy(facing);
    }
    if (this.curl > 0.001)
      for (const box of [
        this.torso,
        this.neck,
        this.head,
        this.beak,
        this.jaw,
        ...this.upper,
        ...this.fore,
        ...this.foot,
      ]) {
        box.pos.lerp(this.hub, this.curl);
        box.quat.slerp(turned, this.curl);
      }
    this.track.pos.copy(this.hub).setY(SIZE.half.track.y);
    this.track.quat.copy(facing);
    for (const p of this.plates) p.follow();
  }
}
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
