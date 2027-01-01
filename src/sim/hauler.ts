import { Vector3 } from "three";
import { Box, joint } from "./boxes";
import { Colossus } from "./colossus";
import type { Fighter } from "./fighter";
import { type Mood, Plate, smooth } from "./giant";
import { T } from "./tuning";

const H = T.hauler;
const UP = new Vector3(0, 1, 0);
const FRONT = new Vector3(0, 0, 1);
const BONE = 50;
const BOTH = [0, 1] as const;

const v = new Vector3();
const shoulder = new Vector3();
const elbow = new Vector3();
const bend = new Vector3();

/**
 * The last giant: a mountain without legs that drags itself along on two arms. A band on each
 * wrist tears when that hand lifts. A bare hand can be ridden, and from a raised fist you can hook
 * the armour on its shoulder: its own blow tears it off. Its gate gives when it rears up.
 */
export class Hauler extends Colossus {
  readonly torso = new Box("torso", new Vector3(30, 44, 20));
  readonly head = new Box("head", new Vector3(12, 12, 11));
  /** The rock it drags behind it. */
  readonly root = new Box("root", new Vector3(24, 13, 30));
  readonly shoulders = BOTH.map((i) => new Box(`shoulder${i}`, new Vector3(13, 10, 14)));
  readonly upper = BOTH.map((i) => new Box(`upper${i}`, new Vector3(8, BONE / 2, 8)));
  readonly fore = BOTH.map((i) => new Box(`fore${i}`, new Vector3(7, BONE / 2, 7)));
  readonly hand = BOTH.map((i) => new Box(`hand${i}`, new Vector3(11, 4, 13)));
  readonly parts: Box[];
  readonly plates: Plate[];
  readonly bands: Plate[];
  readonly caps: Plate[];
  readonly hatch: Plate;
  readonly front = 112;

  readonly hands = BOTH.map((i) => new Vector3(i ? 46 : -46, 4, T.field.giantStart + 52));
  private readonly goals = this.hands.map((p) => p.clone());
  private readonly from = new Vector3();
  readonly aim = new Vector3();
  /** The hand that strikes now. */
  arm: 0 | 1 = 0;
  /** What the crawl does now: a hand reaches (0, 1), or the body follows (2). */
  turn = 2;
  private wave = 2;
  private turnsLeft: number = H.turnsBetweenAttacks;
  private fromZ: number = T.field.giantStart;
  /** How high it rears, or how far it has sunk down. */
  private height = 0;

  constructor() {
    super();
    const plate = (name: string, kind: Plate["kind"], part: Box, at: Vector3, half: Vector3) =>
      new Plate(name, kind, part, at, half, part.name.endsWith("1") ? 1 : 0);
    this.bands = BOTH.map((i) =>
      plate(`wrist ${i}`, "wrist", this.fore[i], new Vector3(0, -13, 0), new Vector3(8.6, 8, 8.6)),
    );
    this.caps = BOTH.map((i) =>
      plate(`cap ${i}`, "cap", this.shoulders[i], new Vector3(0, 6, 0), new Vector3(15, 7, 16)),
    );
    this.hatch = plate(
      "gate",
      "gate",
      this.torso,
      new Vector3(0, -20, 20.8),
      new Vector3(16, 13, 1.6),
    );
    this.plates = [...this.bands, ...this.caps, this.hatch];
    this.parts = [
      this.torso,
      this.head,
      this.root,
      ...this.shoulders,
      ...this.upper,
      ...this.fore,
      ...this.hand,
    ];
    this.nextTurn();
    this.solve();
    this.remember();
  }

  get chest() {
    return this.hatch;
  }
  get holds() {
    return this.bands;
  }
  get solids() {
    return [this.torso, this.root, ...this.hand];
  }
  get ridge() {
    return this.torso;
  }
  /** Behind its shoulder, where neither an arm nor the rock it drags is in the way. */
  gate(side: number, out: Vector3) {
    return this.toField(out.set(side * 62, 0, -30)).setY(0);
  }
  /** An arm without its shoulder armour hangs limp. */
  limp(i: number) {
    return this.caps[i].broken;
  }
  get crippled() {
    return BOTH.filter((i) => this.limp(i)).length;
  }
  get canAct() {
    return this.mood === "walk" && this.turnsLeft <= 0;
  }
  get gives() {
    return this.low || this.mood === "rear";
  }
  tired(attacks: number) {
    return this.crippled === 2 && attacks % 3 === 0;
  }
  reaches(p: Vector3) {
    return flat(p, this.body) < 96;
  }
  jolts(part: Box, at: Vector3) {
    return /hand|fore/.test(part.name) && flat(part.pos, at) < 24;
  }
  get sweeper() {
    return this.mood === "sweep" ? this.hand[this.arm] : null;
  }
  /** The spikes on its wrist keep you off the hand until the band is gone. */
  ramp(part: Box) {
    const i = this.hand.indexOf(part);
    return i >= 0 && this.bands[i].broken;
  }
  override anchors(part: Box) {
    return this.ramp(part);
  }
  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const r = (calm ? 60 : 22) + f.brain.nerve * 24;
    const hand = this.hands[f.id % 2];
    if (calm) out.set(this.body.x + Math.sin(angle) * r, 0, this.body.z + 84);
    else out.set(hand.x + Math.sin(angle) * r, 0, hand.z + 8);
    out.z += calm ? Math.abs(Math.cos(angle)) * 40 : Math.cos(angle) * r * 0.8;
  }

  /** It feels who stands on its hand, and strikes with that fist. */
  override answerRiders(people: Fighter[]) {
    for (const f of people) {
      const i = f.on ? this.hand.indexOf(f.on.box) : -1;
      if (i < 0 || this.limp(i) || !this.bands[i].broken) continue;
      this.strike(i as 0 | 1, this.toField(v.set(i ? 26 : -26, 0, 66)));
      return true;
    }
    return false;
  }
  answer(target: Vector3, rand: () => number) {
    const side = target.x > this.body.x ? 1 : 0;
    const able = [side, 1 - side].find((i) => !this.limp(i)) as 0 | 1 | undefined;
    const ahead = target.z > this.body.z + 24;
    const roll = rand();
    if (able === undefined || !ahead || roll < 0.25 * this.crippled) this.setMood("rear");
    else if (roll < 0.7) this.strike(able, target);
    else {
      this.arm = able;
      this.setMood("sweep");
    }
  }
  private strike(arm: 0 | 1, at: Vector3) {
    this.arm = arm;
    // Within reach of that arm, and never through its own body.
    const x = Math.min(64, Math.max(-64, at.x - this.body.x));
    const z = Math.min(78, Math.max(44, at.z - this.body.z));
    this.toField(this.aim.set(x, 4, z));
    this.setMood("hammer");
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    if (mood === "kneel" || mood === "rest" || mood === "open") this.events.push({ type: "fall" });
    if (mood === "shake" || mood === "rear" || mood === "hammer")
      this.events.push({ type: "roar" });
    if (mood === "walk") {
      this.turnsLeft = H.turnsBetweenAttacks;
      this.nextTurn();
    }
  }
  private nextTurn() {
    this.wave = (this.wave + 1) % 3;
    this.turn = this.wave;
    this.fromZ = this.body.z;
    if (this.turn < 2) this.from.copy(this.hands[this.turn]);
    this.clock = 0;
    this.landed = false;
  }
  private endTurn(at: number) {
    if (this.clock < at) return;
    if (!this.landed) {
      this.landed = true;
      this.turnsLeft--;
    }
    if (this.turnsLeft > 0) this.nextTurn();
    // Nothing to attack: the world would normally choose here, so keep crawling.
    else if (this.clock >= at + 0.6) {
      this.turnsLeft = 1;
      this.nextTurn();
    }
  }
  /** Where a hand lies when it does nothing. */
  private resting(i: number, out: Vector3) {
    return this.toField(out.set(i ? 46 : -46, 4, 52));
  }

  step(dt: number) {
    this.remember();
    this.events = [];
    this.clock += dt;
    const t = this.clock;
    let height = 0;
    let quick = 4;
    let speed = 9;
    for (const i of BOTH) {
      // A limp arm is dragged along. The other stays planted where it was.
      if (!this.limp(i)) continue;
      const g = this.goals[i];
      this.toField(g.set(i ? 52 : -52, 4, Math.min(52, Math.max(30, g.z - this.body.z))));
    }

    switch (this.mood) {
      case "walk": {
        if (this.turn === 2) {
          const k = smooth(t / H.heave);
          this.body.z = this.fromZ + H.stride * k;
          height = 5 * Math.sin(Math.PI * Math.min(1, t / H.heave));
          this.endTurn(H.heave + H.settle);
        } else if (this.limp(this.turn)) this.endTurn(H.drag);
        else {
          const g = this.goals[this.turn];
          const k = smooth(t / H.reach);
          this.resting(this.turn, v).z += H.stride * 0.5;
          g.lerpVectors(this.from, v, k);
          g.y = 4 + Math.sin(Math.PI * Math.min(1, t / H.reach)) * H.lift;
          speed = 24;
          if (t >= H.reach && !this.landed) {
            this.impact("step", g);
            this.turnsLeft--;
          }
          this.endTurn(H.reach + H.settle);
        }
        if (this.body.z >= T.field.town) this.setMood("arrived");
        break;
      }
      case "hammer": {
        const s = this.arm ? 1 : -1;
        const g = this.goals[this.arm];
        const hit = H.raise + H.aim;
        if (t < hit) {
          this.toField(v.set(s * 32, 84, 50));
          v.y += Math.sin(t * 2.4) * 1.5;
          if (t <= dt * 1.5) this.from.copy(this.hands[this.arm]);
          g.lerpVectors(this.from, v, smooth(t / H.raise));
          speed = 10;
          height = 4 * smooth(t / H.raise);
        } else {
          const down = smooth((t - hit) / H.blow);
          this.toField(v.set(s * 32, 84, 50));
          g.lerpVectors(v, this.aim, down);
          speed = 34;
          height = -5 * down;
          quick = 8;
          if (down >= 1 && !this.landed) this.impact("hammer", this.aim);
          if (t > hit + H.blow + H.wait) {
            g.lerp(this.resting(this.arm, v), smooth((t - hit - H.blow - H.wait) / 1.2));
            speed = 5;
          }
          if (t > hit + H.blow + H.wait + 1.2) this.setMood("walk");
        }
        break;
      }
      case "sweep": {
        const s = this.arm ? 1 : -1;
        const ready = smooth(t / 1.4);
        const swing = smooth((t - 1.7) / 1.3);
        const back = smooth((t - 3.3) / 1.2);
        const a = s * (1.1 - 2 * swing);
        this.toField(v.set(Math.sin(a) * 74, 4, 8 + Math.cos(a) * 66));
        this.goals[this.arm].lerpVectors(this.resting(this.arm, this.from), v, ready * (1 - back));
        height = -5 * ready * (1 - back);
        if (back >= 1) this.setMood("walk");
        break;
      }
      case "rear": {
        const up = smooth((t - H.warn) / H.rise);
        const end = H.warn + H.rise + H.aim * 0.3;
        const down = smooth((t - end) / 0.35);
        // It crouches first, so there is time to hook the gate.
        height = -7 * smooth(t / H.warn) * (1 - up) + H.rear * up * (1 - down);
        quick = down > 0 ? 20 : 9;
        if (down >= 1 && !this.landed) this.impact("hammer", this.toField(v.set(0, 0, 24)));
        // Without its arms this is the only way it still gets forward.
        if (t >= end && this.crippled === 2) this.body.z += (H.stride * 0.5 * dt) / 1.6;
        if (t > end + 1.6) this.setMood("walk");
        break;
      }
      case "shake": {
        const power =
          t < T.giant.shakeWarn ? 0 : Math.sin((Math.PI * (t - T.giant.shakeWarn)) / T.giant.shake);
        height = Math.sin(t * 5.2) * 5 * power;
        quick = 10;
        if (t > T.giant.shakeWarn + T.giant.shake) this.setMood("walk");
        break;
      }
      case "kneel":
      case "rest":
      case "open": {
        const time = this.mood === "kneel" ? H.fallen : this.mood === "rest" ? H.rest : 1e9;
        const down = smooth(t / 1) * (1 - smooth((t - time + 1.4) / 1.4));
        // It tries to push itself up again and again. That is what tears the gate.
        const push = this.mood === "open" ? 0 : Math.sin(t * 1.9) * down;
        height = -13 * down + push * 5;
        quick = 6;
        if (t > 0.8 && !this.landed) this.impact("slam", this.toField(v.set(0, 0, 26)));
        if (t > time) this.setMood("walk");
        break;
      }
      case "blind":
        height = Math.sin(t * 2.6) * 4;
        if (t > T.giant.blind) this.setMood("walk");
        break;
      case "arrived":
        break;
      case "dead":
      case "asleep":
        // It sinks up to its shoulders. A breath only goes deeper, so nothing opens up below it.
        height = -60 - (this.mood === "asleep" ? 0.6 * (1 - Math.cos(t * 0.8)) : 0);
        quick = 3;
        for (const i of BOTH) this.toField(this.goals[i].set(i ? 54 : -54, 4, 50));
        break;
    }

    this.height += (height - this.height) * (1 - Math.exp(-quick * dt));
    for (const i of BOTH) this.hands[i].lerp(this.goals[i], 1 - Math.exp(-speed * dt));
    this.solve();
  }

  private solve() {
    this.body.y = this.height;
    const place = (box: Box, x: number, y: number, z: number) => {
      box.pos.set(x, y, z).add(this.body);
      box.quat.identity();
    };
    place(this.torso, 0, 46, 0);
    // Once it has sunk down for good, its head hangs in front and leaves the way in open.
    const bow = smooth((-this.height - 20) / 35);
    place(this.head, 0, 100 - 42 * bow, 12 + 22 * bow);
    place(this.root, 0, 11, -46);
    this.root.pos.y = Math.min(11, 11 + this.height * 0.2);
    for (const i of BOTH) {
      const s = i ? 1 : -1;
      place(this.shoulders[i], s * 40, 76, 0);
      shoulder.set(s * 42, 74, 2).add(this.body);
      const hand = this.hands[i];
      const far = hand.distanceTo(shoulder);
      const most = 2 * BONE - 1;
      if (far > most)
        hand
          .sub(shoulder)
          .multiplyScalar(most / far)
          .add(shoulder);
      // Elbows point outward, so its forearm never hides the shoulder from whoever rides the fist.
      joint(shoulder, hand, BONE, BONE, bend.set(s * 0.9, 0.4, -0.15), elbow);
      this.upper[i].setBone(shoulder, elbow, FRONT);
      this.fore[i].setBone(elbow, hand, this.frontOf(elbow, hand));
      this.hand[i].pos.copy(hand);
      this.hand[i].quat.identity();
    }
    for (const p of this.plates) p.follow();
  }
  /** Keeps the forearm from flipping over when it points straight ahead. */
  private frontOf(top: Vector3, bottom: Vector3) {
    return v.copy(top).sub(bottom).normalize().z < -0.95 ? UP : FRONT;
  }
}
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
