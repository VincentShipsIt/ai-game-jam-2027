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
const BOTH = [0, 1] as const;
const SPOKES = 8;
const BONE = 21;

const v = new Vector3();
const shoulder = new Vector3();
const elbow = new Vector3();
const bend = new Vector3();
const facing = new Quaternion();
const turned = new Quaternion();

/**
 * The giant that tears out piers and wears them as a wheel. Four ringed plates hold the wheel
 * together. It digs its claws in and heaves the wheel backwards: a hooked plate tears itself off.
 * After each torn plate it curls up inside the wheel and rolls at whoever is near.
 */
export class Keelpicker extends Colossus {
  readonly torso = new Box("torso", new Vector3(17, 12, 21));
  readonly head = new Box("head", new Vector3(11, 9, 19));
  /** The axle in the eye of the wheel. The wound is there. */
  readonly axle = new Box("axle", new Vector3(12, 9, 9));
  readonly rim = Array.from(
    { length: SPOKES },
    (_, i) => new Box(`rim${i}`, new Vector3(13, 8, 17.5)),
  );
  readonly upper = BOTH.map((i) => new Box(`upper${i}`, new Vector3(6.5, BONE / 2, 6.5)));
  readonly fore = BOTH.map((i) => new Box(`fore${i}`, new Vector3(6, BONE / 2, 6)));
  readonly foot = BOTH.map((i) => new Box(`foot${i}`, new Vector3(9, 3.5, 11)));
  /** Where the wheel stands. It stops people on the ground, and hits them when it rolls. */
  readonly track = new Box("track", new Vector3(13, 8, 24));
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
  private readonly feet = BOTH.map(() => new Vector3());
  private readonly goals = BOTH.map(() => new Vector3());
  private readonly from = new Vector3();
  readonly aim = new Vector3();
  private readonly way = new Vector3();
  private heading = 0;
  private far = 0;
  /** What the walk does now: a claw reaches (0, 1), or the wheel follows (2). */
  turn = 1;
  private turnsLeft: number = K.turnsBetweenAttacks;
  private was = 0;
  private rolls = 0;
  private braced = false;

  constructor() {
    super();
    this.rings = BOTH.flatMap((n) => [n, n + 2]).map(
      (i) =>
        new Plate(`ring plate ${i}`, "ring", this.rim[i * 2], new Vector3(0, 0.6, 0), ringHalf, 0),
    );
    this.hubPlate = new Plate("hub plate", "hub", this.axle, new Vector3(), hubHalf, 0);
    this.plates = [...this.rings, this.hubPlate];
    this.parts = [
      this.torso,
      this.head,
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
    return [this.torso, this.track, ...this.foot];
  }
  get ridge() {
    return this.torso;
  }
  get torn() {
    return this.rings.filter((p) => p.broken).length;
  }
  /** The wheel loses its grip with every second plate. */
  get crippled() {
    return Math.floor(this.torn / 2);
  }
  /** It owes you one roll for each plate. */
  get angry() {
    return this.rolls < this.torn;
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
  /** Between its shoulder and the wheel. */
  gate(side: number, out: Vector3) {
    return this.toField(out.set(side * 36, 0, -22)).setY(0);
  }
  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const r = (calm ? 64 : 34) + f.brain.nerve * 24;
    if (calm) out.set(this.body.x, 0, this.body.z + 74 + Math.abs(Math.cos(angle)) * 36);
    else out.set(this.hub.x, 0, this.hub.z + Math.cos(angle) * r * 0.9);
    out.x += Math.sin(angle) * r;
  }

  answer(target: Vector3, rand: () => number) {
    this.aim.copy(target);
    if (this.angry) {
      this.rolls++;
      this.setMood("roll");
    } else if (this.braced && rand() < K.whim) this.setMood("roll");
    else if (flat(target, this.head.pos) < 34 && target.z > this.body.z && rand() < 0.45)
      this.setMood("bite");
    else this.setMood("brace");
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    this.was = 0;
    if (mood === "brace") this.braced = true;
    if (mood === "roll") this.braced = false;
    if (mood === "kneel" || mood === "rest" || mood === "open") this.events.push({ type: "fall" });
    if (mood === "shake" || mood === "roll" || mood === "brace") this.events.push({ type: "roar" });
    if (mood === "walk") {
      this.turnsLeft = K.turnsBetweenAttacks;
      this.nextTurn();
    }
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
    return this.out(out.set(i ? 29 : -29, -this.body.y, 27));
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
      case "bite": {
        const up = smooth(t / 1.1);
        const down = smooth((t - 1.35) / 0.25);
        duck = -1.2 * up * (1 - down) + 1.5 * down * (1 - smooth((t - 2.6) / 0.8));
        quick = down > 0 ? 18 : 5;
        if (down >= 1 && !this.landed) this.impact("stomp", this.head.pos);
        if (t > 3.5) this.setMood("walk");
        break;
      }
      case "roll": {
        if (t < K.curl) {
          // It follows you until just before it starts.
          if (t < K.curl - K.fair) {
            const to = Math.atan2(this.aim.x - this.hub.x, this.aim.z - this.hub.z);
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
    if (this.mood !== "roll" && !this.lying) {
      this.curl *= Math.exp(-4 * dt);
      this.yaw *= Math.exp(-4 * dt);
    }

    const k = 1 - Math.exp(-quick * dt);
    this.sink += (sink - this.sink) * k;
    this.duck += (duck - this.duck) * k;
    this.place();
    const walks = this.mood === "walk" || this.mood === "brace";
    for (const i of BOTH) {
      if (!walks) this.resting(i, this.goals[i]);
      this.feet[i].lerp(this.goals[i], 1 - Math.exp(-claws * dt));
    }
    this.solve();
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
    let far: number = K.far;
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

  private solve() {
    facing.setFromAxisAngle(UP, this.yaw);
    turned.setFromAxisAngle(SIDE, this.spin).premultiply(facing);
    const put = (box: Box, x: number, y: number, z: number, tilt = 0) => {
      this.out(box.pos.set(x, y, z));
      box.quat.setFromAxisAngle(SIDE, tilt).premultiply(facing);
    };
    const d = this.duck;
    put(this.torso, 0, 24 - d, 0);
    put(this.head, 0, 24 - 7 * d, 36, 0.12 + 0.16 * d);
    this.axle.pos.copy(this.hub);
    this.axle.quat.copy(facing);
    for (const [i, box] of this.rim.entries()) {
      box.quat.setFromAxisAngle(SIDE, this.spin + (i * Math.PI * 2) / SPOKES).premultiply(facing);
      box.pos
        .set(0, K.radius - 8.5, 0)
        .applyQuaternion(box.quat)
        .add(this.hub);
    }
    for (const i of BOTH) {
      const s = i ? 1 : -1;
      this.out(shoulder.set(s * 18, 26, 9));
      const foot = this.feet[i];
      v.copy(foot).setY(foot.y + 5);
      bend.set(s, 0.5, 0.2).applyQuaternion(facing);
      joint(shoulder, v, BONE, BONE, bend, elbow);
      this.upper[i].setBone(shoulder, elbow, FRONT);
      this.fore[i].setBone(elbow, v, FRONT);
      this.foot[i].pos.copy(foot).setY(Math.max(0, foot.y) + 3.5);
      this.foot[i].quat.copy(facing);
    }
    if (this.curl > 0.001)
      for (const box of [this.torso, this.head, ...this.upper, ...this.fore, ...this.foot]) {
        box.pos.lerp(this.hub, this.curl);
        box.quat.slerp(turned, this.curl);
      }
    this.track.pos.copy(this.hub).setY(8);
    this.track.quat.copy(facing);
    for (const p of this.plates) p.follow();
  }
}
const ringHalf = new Vector3(14.4, 8.8, 11);
const hubHalf = new Vector3(13.2, 11, 11);
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
