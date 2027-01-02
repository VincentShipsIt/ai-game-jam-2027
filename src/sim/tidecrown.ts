import { Quaternion, Vector3 } from "three";
import { Box, faceNormal, joint } from "./boxes";
import { Colossus } from "./colossus";
import type { Fighter } from "./fighter";
import { type Mood, Plate, type PlateKind, smooth } from "./giant";
import { faceOf } from "./route";
import {
  DEG,
  type Frame,
  frame,
  HEAD,
  hornOf,
  JOINTS,
  LEG,
  LEGS,
  layBone,
  MOST,
  mount,
  NECK,
  neckOf,
  PLATES,
  type Point,
  STANCES,
  type Stance,
  type StanceName,
  TRUNK,
  type TrunkName,
  trunkOf,
  X,
  Y,
} from "./tidecrown-body";
import { T } from "./tuning";

const C = T.tidecrown;
/** Seconds from one foot leaving the ground to the same foot leaving it again. */
const CYCLE = 4 * (C.swing + C.settle);
/** It turns about the middle between its four feet. */
const MIDDLE = -12;
/** A leg reaches no further than this, so that its knee always keeps a bend. */
const REACH = LEG.upper + LEG.shin - 0.6;

const v = new Vector3();
const w = new Vector3();
const hip = new Vector3();
const knee = new Vector3();
const ankle = new Vector3();
const bend = new Vector3();
const across = new Vector3();
const probe = frame();
const here = new Vector3();
/** The ground its feet tread, in its own space. */
const GROUND = {
  side: 37,
  front: 50,
  back: -76,
  lying: { side: 56, front: 84, back: -70 },
};

export type PlateRole = keyof typeof C.plates;
/** The nearest kind the common rules know. Where each plate looks follows from its shape. */
const KIND: Record<PlateRole, PlateKind> = {
  breast: "chest",
  leg: "leg",
  hip: "shoulder",
  hump: "shoulder",
  collar: "collar",
};

export class Shell extends Plate {
  override readonly toughness: number;
  constructor(
    name: string,
    readonly role: PlateRole,
    part: Box,
    at: Point,
    half: Point,
    side: 0 | 1,
  ) {
    super(name, KIND[role], part, new Vector3(...at), new Vector3(...half), side);
    this.toughness = C.plates[role];
  }
  override outward(from: Vector3, out: Vector3) {
    faceNormal(faceOf(this)!, this.box, out).setY(0);
    if (out.lengthSq() < 0.05) out.subVectors(from, this.box.pos).setY(0);
    return out.normalize();
  }
}

export interface Leg {
  readonly isFront: boolean;
  /** 1 on its left, -1 on its right. */
  readonly side: 1 | -1;
  readonly thigh: Box;
  readonly shin: Box;
  readonly foot: Box;
  readonly joint: Vector3;
  /** Where the foot stands under the body at rest. */
  readonly home: Vector3;
  /** The middle of the sole, and the way the foot points. Both stay while it carries weight. */
  readonly at: Vector3;
  yaw: number;
  /** Seconds this foot has been in the air, or -1 while it stands. */
  swung: number;
  readonly from: Vector3;
  readonly to: Vector3;
  fromYaw: number;
  toYaw: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (a: number, most: number) => Math.max(-most, Math.min(most, a));
const toward = (a: number, b: number, most: number) => a + clamp(b - a, most);
const flat = (p: Vector3, r: Vector3) => Math.hypot(p.x - r.x, p.z - r.z);

/**
 * The horned storm beast on four legs. Its left horn, the storm horn, lies back over the shoulder.
 * Its right one, the plough horn, points forward. It walks one foot at a time, and a foot that
 * carries weight stays exactly where it came down.
 */
export class Tidecrown extends Colossus {
  readonly torso = trunkBox("torso");
  readonly hump = trunkBox("hump");
  readonly back = trunkBox("back");
  readonly hips = trunkBox("hips");
  readonly neck = new Box("neck", new Vector3(NECK.half, (NECK.long + NECK.root) / 2, NECK.half));
  readonly head = new Box("head", HEAD.half.clone());
  private readonly horns = [...hornOf("storm"), ...hornOf("plough")];
  /** Root, middle and tip of each horn. */
  readonly storm = this.horns.slice(0, 3).map((h) => h.box);
  readonly plough = this.horns.slice(3).map((h) => h.box);
  /** Right front, left front, right hind, left hind. */
  readonly legs: Leg[] = (["front", "hind"] as const).flatMap((n) =>
    ([-1, 1] as const).map((side) => makeLeg(n, side)),
  );
  readonly foot = this.legs.map((l) => l.foot);
  readonly parts: Box[];
  readonly plates: Shell[];
  readonly chest: Shell;
  readonly holds: Shell[];
  readonly front = 112;

  /** Where it looks. 0 is toward the town, positive to its left. */
  heading = 0;
  /** Metres a second forward, and radians a second to its left. */
  pace = 0;
  turning = 0;
  /** A heading it is told to take. Without one it winds its own way to the town. */
  course: number | null = null;
  /** How it holds itself now. */
  readonly stance: Stance = { ...STANCES.walk };
  /** The stance it is in or on its way to. */
  held: StanceName = "walk";

  private readonly was: Stance = { ...STANCES.walk };
  private gone = 1;
  private takes = 1;
  private walked = 0;
  private age = 0;
  private gaze = 0;
  private lean = 0;
  private splay = 0;
  /** Which foot of `ORDER` steps next, and the seconds until it may. */
  private next = 0;
  private beat = 0;
  private isGoing = false;
  private aim = { pace: 0, turn: 0 };
  private isFalling = false;
  private stays = 0;
  /** Plates whose loss has brought it down already. */
  private readonly paid = new Set<Shell>();
  private readonly ground = frame();
  private readonly trunk = frame();
  private readonly skull = frame();
  private readonly seats = (Object.keys(TRUNK) as TrunkName[]).map((n) => ({
    box: this[n],
    at: new Vector3(...TRUNK[n].at),
    turn: new Quaternion().setFromAxisAngle(X, TRUNK[n].pitch * DEG),
  }));

  constructor() {
    super();
    this.parts = [
      this.torso,
      this.hump,
      this.back,
      this.hips,
      this.neck,
      this.head,
      ...this.storm,
      ...this.plough,
      ...this.legs.flatMap((l) => [l.thigh, l.shin, l.foot]),
    ];
    this.plates = PLATES.map(([name, on, at, half]) => {
      const part = this.parts.find((p) => p.name === on)!;
      const role = name.split(" ").at(-1) as PlateRole;
      const side = name.startsWith("left") || name.startsWith("storm") ? 1 : 0;
      return new Shell(name, role, part, at, half, side);
    });
    this.chest = this.plates[0];
    this.holds = this.plates.filter((p) => p.role === "leg" || p.role === "hip");
    this.stand();
  }

  get ridge() {
    return this.hump;
  }
  /** Near the front of the hump, where it can be seen from before the head. */
  override split(out: Vector3) {
    return this.hump.toWorld(out.set(0, this.hump.half.y, 6), out);
  }
  /** Every part stops whoever walks into it, through `keepsClear`. */
  get solids(): Box[] {
    return [];
  }
  override get keepsClear() {
    return true;
  }
  override get isDirect() {
    return true;
  }
  override get start() {
    return T.field.giantStart + C.start;
  }
  /** The tips of the horns carry nobody. */
  override bears(part: Box) {
    return part !== this.storm[2] && part !== this.plough[2];
  }

  private get causes() {
    return this.holds.filter((p) => p.broken);
  }
  get crippled() {
    return this.causes.length;
  }
  get gives() {
    return this.low && this.held === "open";
  }
  get canAct() {
    return this.mood === "walk" && this.walked > C.tire;
  }
  tired() {
    return this.crippled > 0;
  }
  reaches(p: Vector3) {
    return flat(p, this.body) < 160;
  }
  /** It has no attack of its own yet. */
  answer() {
    this.walked = 0;
  }
  jolts(part: Box, at: Vector3) {
    const leg = this.legOf(part);
    return !!leg && flat(leg.foot.pos, at) < 1;
  }
  legOf(part: Box) {
    return this.legs.find((l) => l.thigh === part || l.shin === part || l.foot === part);
  }
  get sweeper() {
    return null;
  }
  ramp() {
    return false;
  }

  /**
   * What a spared giant can do to it later. `pin` holds its horns to the ground, `trip` takes its
   * legs away.
   */
  pin(seconds: number) {
    if (this.mood === "open" || this.lying) return;
    this.goDown("kneel", seconds);
  }
  trip() {
    if (!this.low && !this.lying) this.setMood("rest");
  }

  /** From its own space on the ground to the shore. */
  out(p: Vector3) {
    return p.applyAxisAngle(Y, this.heading).add(this.body);
  }
  /** From the shore into its own space. */
  into(p: Vector3, out: Vector3) {
    return out.subVectors(p, this.body).applyAxisAngle(Y, -this.heading);
  }
  override exit(out: Vector3) {
    return this.out(out.set(0, 0, this.front));
  }
  gate(side: number, out: Vector3) {
    return this.out(out.set(side * 78, 0, 30)).setY(0);
  }
  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const { nerve } = f.brain;
    this.into(f.pos, here);
    const k = (Math.sin(angle) + 1) / 2;
    // Each keeps to the flank they are on, outside the feet. Some wait before the breast.
    if (calm) out.set(Math.sin(angle) * (70 + nerve * 30), 0, 128 + Math.abs(Math.cos(angle)) * 30);
    else if (f.id % 5 === 0) out.set(Math.sin(angle) * 40, 0, GROUND.front + 8 + nerve * 22);
    else out.set((here.x < 0 ? -1 : 1) * (GROUND.side + 6 + nerve * 20), 0, -80 + k * 130);
    this.out(this.round(here, out));
  }
  /** Bends the way from `a` to `b`, both in its own space, round the ground its feet tread. */
  round(a: Vector3, b: Vector3) {
    const G = this.lying ? GROUND.lying : GROUND;
    const isIn = (p: Vector3) => Math.abs(p.x) < G.side && p.z < G.front && p.z > G.back;
    const side = a.x < 0 ? -1 : 1;
    if (isIn(a)) {
      // Out the nearest way.
      const ways = [G.side - Math.abs(a.x), G.front - a.z, a.z - G.back];
      const least = Math.min(...ways);
      if (least === ways[0]) return b.set(side * (G.side + 6), 0, a.z);
      return b.set(a.x, 0, least === ways[1] ? G.front + 6 : G.back - 6);
    }
    let crosses = false;
    for (let i = 1; i < 12 && !crosses; i++) crosses = isIn(w.lerpVectors(a, b, i / 12));
    if (!crosses) return b;
    const end = a.z + b.z > G.front + G.back ? G.front + 8 : G.back - 8;
    const isBeside = a.z < G.front + 2 && a.z > G.back - 2;
    if (isBeside) return b.set(side * (G.side + 8), 0, end);
    const near = a.z > 0 ? G.front + 8 : G.back - 8;
    const to = Math.abs(b.x) < 1 ? side : Math.sign(b.x);
    return b.set(to * (G.side + 8), 0, near);
  }
  /** The company keeps off the ground its feet tread, and lets go of a cable that holds it there. */
  override feel(fighters: Fighter[]) {
    for (const f of fighters) {
      if (f.driver !== "computer" || (f.state !== "ground" && f.state !== "tether")) continue;
      this.into(f.pos, here);
      if (Math.abs(here.x) > GROUND.side || here.z > GROUND.front || here.z < GROUND.back) continue;
      if (f.state === "tether") {
        f.release();
        f.state = "ground";
        f.brain.plate = null;
      }
      this.out(this.round(here, f.brain.goal));
      f.brain.think = Math.max(f.brain.think, 0.5);
    }
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    if (mood === "kneel") {
      const cause = this.causes.find((p) => !this.paid.has(p));
      if (cause) this.paid.add(cause);
      // A bare front leg folds under it. A bare hip throws its head up.
      this.goDown(cause?.role === "leg" ? "kneel" : "open", C.fallen, "kneel");
    } else if (mood === "rest") this.goDown("open", C.rest, "rest");
    else if (mood === "open") this.goDown("open", Number.POSITIVE_INFINITY, "open");
    else if (mood === "dead" || mood === "asleep") this.take("lie", C.fall);
    else if (mood === "shake") {
      this.events.push({ type: "roar" });
      this.take("high", 1);
    } else if (mood === "arrived") this.take("high", 2);
    else if (mood === "blind") this.take("high", 1.2);
    else if (mood === "walk") {
      this.walked = 0;
      this.take("walk", 1.5);
    }
  }
  private goDown(how: "kneel" | "open", seconds: number, mood: Mood = "kneel") {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    this.stays = seconds;
    this.events.push({ type: "fall" });
    this.take(how, C.fall);
  }

  /** Goes over into another stance in `seconds`, from wherever it is now. */
  take(how: StanceName, seconds: number) {
    Object.assign(this.was, this.stance);
    this.held = how;
    this.gone = 0;
    this.takes = seconds;
    this.isFalling = STANCES[how].drop > this.stance.drop + 3;
  }
  /** Stands in a stance at once, feet under the body. For looking at one and for tests. */
  stand(how: StanceName = "walk") {
    Object.assign(this.stance, STANCES[how]);
    Object.assign(this.was, this.stance);
    this.held = how;
    this.gone = 1;
    this.pace = this.turning = this.gaze = this.lean = this.beat = this.next = 0;
    this.isGoing = false;
    this.splay = how === "lie" ? 1 : 0;
    for (const l of this.legs) {
      this.out(l.at.copy(l.home));
      l.yaw = this.heading;
      l.swung = -1;
    }
    this.solve();
    this.remember();
  }

  step(dt: number) {
    this.remember();
    this.events = [];
    this.clock += dt;
    this.age += dt;
    const t = this.clock;
    let pace = 0;
    let turn = 0;
    let gaze = 0;

    switch (this.mood) {
      case "walk": {
        this.walked += dt;
        const off = wrap(this.wanted() - this.heading);
        turn = clamp(off * 0.8, C.turn);
        // The harder it turns, the shorter its steps forward, so that every foot keeps up.
        pace = C.pace * (1 - (0.75 * Math.abs(turn)) / C.turn);
        gaze = clamp((off / DEG) * 0.8, 12);
        if (this.body.z >= T.field.town) this.setMood("arrived");
        break;
      }
      case "kneel":
      case "rest":
      case "open":
        if (t > C.fall * 0.8 && !this.landed) this.impact("slam", this.out(v.set(0, 0, 30)));
        if (t > this.stays - C.rise && this.held !== "walk") this.take("walk", C.rise);
        if (t > this.stays) this.setMood("walk");
        break;
      case "shake":
        if (t > T.giant.shakeWarn + T.giant.shake) this.setMood("walk");
        break;
      case "blind":
        gaze = Math.sin(t * 2.4) * 10;
        if (t > T.giant.blind) this.setMood("walk");
        break;
    }

    this.aim.pace = pace;
    this.aim.turn = turn;
    this.pace = toward(this.pace, pace, C.gather * dt * (pace ? 1 : 2));
    this.turning = toward(this.turning, turn, C.turn * dt);
    this.ease(dt);
    this.gaze += (gaze - this.gaze) * (1 - Math.exp(-1.5 * dt));
    this.splay = toward(this.splay, this.lying ? 1 : 0, dt / C.fall);
    this.move(dt);
    this.stepFeet(dt);
    this.solve();
  }

  /** The way it wants to go: winding toward the town, and straight again near it. */
  private wanted() {
    if (this.course !== null) return this.course;
    const room = smooth((T.field.town - 120 - this.body.z) / 150);
    const bendTo = C.weave * Math.sin((this.age / C.wind) * Math.PI * 2);
    return (bendTo - clamp(this.body.x / 120, 0.4)) * room;
  }

  private ease(dt: number) {
    if (this.gone >= 1) return;
    this.gone = Math.min(1, this.gone + dt / this.takes);
    // Going down it gathers speed and lands hard. Everything else eases in and out.
    const k = this.isFalling ? this.gone * this.gone : smooth(this.gone);
    const goal = STANCES[this.held];
    for (const j of JOINTS) this.stance[j] = this.was[j] + (goal[j] - this.was[j]) * k;
  }

  /** Carries the body on over its feet, no further than the standing legs reach. */
  private move(dt: number) {
    if (!this.pace && !this.turning) return;
    const { x, z } = this.body;
    const was = this.heading;
    const before = this.stretch();
    carry(this.body, was, this.pace * dt, this.turning * dt);
    this.heading = was + this.turning * dt;
    const after = this.stretch();
    if (after > REACH && after > before) {
      this.body.set(x, 0, z);
      this.heading = was;
    }
  }
  /** The longest way from a hip to the ankle of a standing foot. */
  private stretch() {
    this.place(this.body, this.heading, probe);
    let most = 0;
    for (const l of this.legs) {
      if (l.swung >= 0) continue;
      hip.copy(l.joint).applyQuaternion(probe.quat).add(probe.pos);
      most = Math.max(most, hip.distanceTo(ankleOf(l.at, l.yaw, ankle)));
    }
    return most;
  }
  private place(at: Vector3, heading: number, out: Frame) {
    this.ground.pos.copy(at);
    this.ground.quat.setFromAxisAngle(Y, heading);
    return trunkOf(this.ground, this.stance, this.lean, out);
  }

  private stepFeet(dt: number) {
    const goes = this.mood === "walk";
    if (goes && !this.isGoing) {
      // Setting off, the foot left furthest behind goes first.
      let least = Number.POSITIVE_INFINITY;
      for (const [n, i] of ORDER.entries()) {
        const l = this.legs[i];
        const lead = this.into(l.at, v).z - l.home.z;
        if (lead < least - 0.5) {
          least = lead;
          this.next = n;
        }
      }
    }
    this.isGoing = goes;
    this.beat -= dt;
    let lean = 0;
    for (const l of this.legs) {
      if (l.swung < 0) continue;
      l.swung += dt;
      const k = Math.min(1, l.swung / C.swing);
      // Up first, then over, then straight down: the sole never scrapes.
      const over = smooth((k - 0.12) / 0.76);
      const high = C.lift * Math.min(1, 0.4 + flat(l.from, l.to) / 14);
      l.at.lerpVectors(l.from, l.to, over);
      l.at.y = high * Math.sin(Math.PI * k);
      l.yaw = l.fromYaw + wrap(l.toYaw - l.fromYaw) * over;
      lean = l.side * 1.2 * Math.sin(Math.PI * k);
      if (k < 1) continue;
      l.at.copy(l.to);
      l.yaw = l.toYaw;
      l.swung = -1;
      this.events.push({ type: "impact", kind: "step", at: l.at.clone() });
    }
    this.lean += (lean - this.lean) * (1 - Math.exp(-4 * dt));
    if (this.beat > 0 || this.legs.some((l) => l.swung >= 0)) return;
    if (goes) this.lift(this.legs[ORDER[this.next]], true);
    else if (this.mood === "arrived") {
      // Come to a stop, it gathers its feet under itself.
      const l = this.legs.find((o) => flat(o.at, this.out(v.copy(o.home))) > 3);
      if (l) this.lift(l, false);
    }
  }

  /** Lifts a foot toward where it will stand in the middle of its next time on the ground. */
  private lift(l: Leg, walks: boolean) {
    const ahead = walks ? C.swing + (CYCLE - C.swing) / 2 : 0;
    const turn = this.aim.turn * ahead;
    const at = carry(v.copy(this.body), this.heading, this.aim.pace * ahead, turn);
    l.toYaw = this.heading + turn;
    l.to.copy(l.home).applyAxisAngle(Y, l.toYaw).add(at);
    l.from.copy(l.at);
    l.fromYaw = l.yaw;
    l.swung = 0;
    this.beat = C.swing + C.settle;
    if (walks) this.next = (this.next + 1) % 4;
  }

  private solve() {
    const s = this.stance;
    const now = shown;
    for (const j of JOINTS) now[j] = s[j];
    now.yaw = clamp(s.yaw + this.gaze, MOST.yaw);
    now.roll = clamp(s.roll, MOST.roll);
    // Spared, it breathes. A breath only sinks, so no gap opens under the belly.
    if (this.mood === "asleep") now.drop += 0.5 * (1 - Math.cos(this.clock * 0.8));
    this.ground.pos.copy(this.body);
    this.ground.quat.setFromAxisAngle(Y, this.heading);
    trunkOf(this.ground, now, this.lean, this.trunk);
    for (const { box, at, turn } of this.seats) mount(this.trunk, at, turn, box);
    neckOf(this.trunk, now, this.neck, this.skull);
    mount(this.skull, HEAD.at, null, this.head);
    for (const h of this.horns) mount(this.skull, h.seat.pos, h.seat.quat, h.box);

    const splay = smooth(this.splay);
    for (const l of this.legs) {
      hip.copy(l.joint).applyQuaternion(this.trunk.quat).add(this.trunk.pos);
      ankleOf(l.at, l.yaw, ankle);
      const way = l.isFront ? LEGS.front.bend : LEGS.hind.bend;
      // Lying down, the knees fold out to the sides.
      bend.set(l.side * 1.6 * splay, 0.5 * splay, way * (1 - 0.6 * splay));
      bend.applyAxisAngle(Y, this.heading);
      joint(hip, ankle, LEG.upper, LEG.shin, bend, knee);
      across.crossVectors(w.subVectors(ankle, hip), bend).multiplyScalar(-way).normalize();
      layBone(l.thigh, hip, knee, across);
      layBone(l.shin, knee, ankle, across);
      l.foot.pos.copy(l.at).y += LEG.footHalf.y;
      l.foot.quat.setFromAxisAngle(Y, l.yaw);
    }
    for (const p of this.plates) p.follow();
  }
}

const shown: Stance = { ...STANCES.walk };
/** Left hind, left front, right hind, right front: the walk of a heavy four-legged animal. */
const ORDER = [3, 1, 2, 0];

function trunkBox(n: TrunkName) {
  return new Box(n, new Vector3(...TRUNK[n].half));
}
function makeLeg(n: keyof typeof LEGS, side: 1 | -1): Leg {
  const i = side > 0 ? 1 : 0;
  const { joint: j, foot } = LEGS[n];
  return {
    isFront: n === "front",
    side,
    thigh: new Box(`${n} thigh${i}`, LEG.upperHalf.clone()),
    shin: new Box(`${n} shin${i}`, LEG.shinHalf.clone()),
    foot: new Box(`${n} foot${i}`, LEG.footHalf.clone()),
    joint: new Vector3(side * j[0], j[1], j[2]),
    home: new Vector3(side * foot[0], 0, foot[1]),
    at: new Vector3(),
    yaw: 0,
    swung: -1,
    from: new Vector3(),
    to: new Vector3(),
    fromYaw: 0,
    toYaw: 0,
  };
}
function ankleOf(at: Vector3, yaw: number, out: Vector3) {
  out.set(0, LEG.footHalf.y + LEG.ankle.y, LEG.ankle.z);
  return out.applyAxisAngle(Y, yaw).add(at);
}
/** Moves a place on the ground forward and turns it about the middle between the feet. */
function carry(at: Vector3, heading: number, far: number, turn: number) {
  at.x += Math.sin(heading) * (far + MIDDLE);
  at.z += Math.cos(heading) * (far + MIDDLE);
  at.x -= Math.sin(heading + turn) * MIDDLE;
  at.z -= Math.cos(heading + turn) * MIDDLE;
  return at;
}
