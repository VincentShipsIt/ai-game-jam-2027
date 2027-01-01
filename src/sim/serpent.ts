import { Vector3 } from "three";
import { type Axis, Box, joint } from "./boxes";
import { Colossus } from "./colossus";
import type { Fighter } from "./fighter";
import { type Mood, Plate, smooth } from "./giant";
import { T } from "./tuning";

/** One of the three arches it crawls on. Two bands of armour hold it together. */
interface Coil {
  part: Box;
  bands: [Plate, Plate];
  lift: number;
  /** How far it leans sideways while it throws itself at someone. */
  lean: number;
}

const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);
const S = T.serpent;
/** The body is a row of points, this far apart, behind the front of the giant. */
const GAP = 16.25;
const FIRST = 11.375;
const LINKS = 13;
/** Distance of each coil behind the front of the body. */
const COILS = [52, 117, 182] as const;
const TAIL = 182;
const NECK = 37;

const v = new Vector3();
const base = new Vector3();
const elbow = new Vector3();
const front = new Vector3();
const bend = new Vector3();

/**
 * The second giant: a long body without legs. It lifts one coil after the other and throws itself
 * forward. A coil that lies low can be hooked, and tears its own armour when it rises. The collar
 * over its wound only gives when it bites, gets stuck and has to pull its head free.
 */
export class Serpent extends Colossus {
  readonly torso = new Box("torso", new Vector3(14, 12, 17));
  readonly head = new Box("head", new Vector3(8, 6, 13));
  readonly neck = [
    new Box("neck0", new Vector3(8, NECK / 2 + 1, 8)),
    new Box("neck1", new Vector3(7, NECK / 2 + 1, 7)),
  ];
  readonly links = Array.from({ length: LINKS }, (_, i) => {
    const r = Math.min(9, 2.6 + (LINKS - 1 - i) * 2.4);
    return new Box(`link${i}`, new Vector3(r, 12.5, r));
  });
  readonly parts: Box[];
  readonly plates: Plate[];
  readonly coils: Coil[];
  readonly collar: Plate;
  readonly front = 118;
  private readonly points = Array.from({ length: LINKS + 1 }, () => new Vector3());

  readonly skull = new Vector3();
  private readonly skullGoal = new Vector3();
  readonly aim = new Vector3();
  /** The coil that moves now, in this crawl or in this attack. */
  turn = 2;
  /** Where the crawl goes on after an attack. */
  private wave = 2;
  private liftsLeft: number = S.liftsBetweenAttacks;
  private fromZ: number = T.field.giantStart;
  private whip = 0;
  private whipSide = 1;
  private writhe = 0;

  constructor() {
    super();
    this.coils = COILS.map((_, i) => {
      const part = this.links[2 + 4 * i];
      const band = (n: 0 | 1) =>
        new Plate(
          `band ${i}${n ? " front" : " back"}`,
          "coil",
          part,
          new Vector3(0, n ? -4.8 : 4.8, 0),
          new Vector3(10.4, 3.9, 10.4),
          n,
        );
      return { part, bands: [band(0), band(1)], lift: 0, lean: 0 };
    });
    this.collar = new Plate(
      "collar",
      "collar",
      this.neck[1],
      new Vector3(0, -2, 0),
      new Vector3(8.6, 8, 8.6),
      0,
    );
    this.plates = [...this.coils.flatMap((c) => c.bands), this.collar];
    this.parts = [this.torso, this.head, ...this.neck, ...this.links];
    this.raised(this.skull);
    this.solve();
    this.remember();
  }

  get chest() {
    return this.collar;
  }
  get holds() {
    return this.plates.slice(0, 6);
  }
  get solids() {
    return [this.torso, this.head, ...this.links];
  }
  get ridge() {
    return this.torso;
  }
  broken(i: number) {
    return this.coils[i].bands.every((p) => p.broken);
  }
  get crippled() {
    return [0, 1, 2].filter((i) => this.broken(i)).length;
  }
  get canAct() {
    return this.mood === "walk" && this.liftsLeft <= 0;
  }
  /** Seconds its head stays in the ground after this bite. */
  get stuckFor() {
    return this.mood === "kneel" || this.mood === "rest"
      ? S.fallen
      : S.stuck + S.stuckMore * this.crippled;
  }
  /** From the moment its head hits the ground until it is free again. */
  get stuck() {
    const bites = this.mood === "bite" || this.mood === "kneel" || this.mood === "rest";
    return bites && this.landed;
  }
  get gives() {
    return this.stuck || this.mood === "open";
  }
  override get low() {
    return this.stuck || this.mood === "open";
  }
  tired(attacks: number) {
    return this.crippled === 3 && attacks % 2 === 0;
  }
  reaches(p: Vector3) {
    const z = this.body.z - p.z;
    return z > -S.reach && z < 250 && Math.abs(p.x - this.body.x) < 62;
  }
  jolts(part: Box, at: Vector3) {
    return part.name.startsWith("link") && Math.hypot(part.pos.x - at.x, part.pos.z - at.z) < 16;
  }
  get sweeper() {
    return this.mood === "sweep" ? this.links[LINKS - 1] : null;
  }
  /** A broken coil stays down, so you can run up on it. */
  ramp(part: Box) {
    return this.coils.some((c, i) => c.part === part && this.broken(i));
  }
  /** A link lies along the ground, and only its flanks face open ground. */
  override topOf(part: Box): Axis {
    return this.links.includes(part) ? 2 : 1;
  }
  override sidesOf(part: Box): readonly Axis[] {
    return this.links.includes(part) ? [0] : [2, 0];
  }

  /** In the bend behind its chest, where the first coil leaves it. */
  gate(side: number, out: Vector3) {
    const { half } = this.torso;
    return this.torso.toWorld(out.set(side * (half.x + 6), 0, -half.z), out).setY(0);
  }

  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const r = (calm ? 60 : 25) + f.brain.nerve * 24;
    // One group for the head and one for each coil. Afterwards they all gather in front.
    const at = calm ? this.front - 30 : f.id % 4 ? 0 - COILS[(f.id % 4) - 1] : 24;
    const z = calm ? Math.abs(Math.cos(angle)) * 40 : Math.cos(angle) * 22;
    out.set(this.body.x + Math.sin(angle) * r, 0, this.body.z + at + z);
  }

  answer(target: Vector3, rand: () => number) {
    const behind = this.body.z - target.z;
    this.aim.copy(target);
    if (behind < -14) {
      this.setMood("bite");
      return;
    }
    this.whipSide = target.x > this.body.x ? 1 : -1;
    if (behind > TAIL + 14 || (behind > TAIL - 30 && rand() < 0.5)) {
      this.setMood("sweep");
      return;
    }
    // The nearest coil that can still rise comes down on them.
    const near = [0, 1, 2]
      .filter((i) => !this.broken(i) && Math.abs(COILS[i] - behind) < 40)
      .sort((i, j) => Math.abs(COILS[i] - behind) - Math.abs(COILS[j] - behind))[0];
    if (near === undefined) return;
    this.turn = near;
    this.setMood("crash");
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    if (mood === "kneel" || mood === "rest" || mood === "open") this.events.push({ type: "fall" });
    if (mood === "shake" || mood === "bite") this.events.push({ type: "roar" });
    if (mood === "kneel" || mood === "rest") this.toField(this.aim.set(0, 0, 50));
    if (mood === "walk") {
      this.liftsLeft = S.liftsBetweenAttacks;
      this.nextCoil();
    }
  }
  /** From the tail to the front, like a wave. */
  private nextCoil() {
    this.wave = (this.wave + 2) % 3;
    this.turn = this.wave;
    this.fromZ = this.body.z;
    this.clock = 0;
    this.landed = false;
  }

  private raised(out: Vector3) {
    return this.toField(out.set(0, 62, 32));
  }

  step(dt: number) {
    this.remember();
    this.events = [];
    this.clock += dt;
    const t = this.clock;
    const goal = this.raised(this.skullGoal);
    let speed = 2.6;
    let whip = 0;
    let writhe = 0;
    const lifts = [0, 0, 0];
    const leans = [0, 0, 0];

    switch (this.mood) {
      case "walk": {
        goal.x += Math.sin(t * 0.9 + this.turn * 2) * 9;
        if (this.broken(this.turn)) {
          if (t > S.drag && !this.landed) {
            this.landed = true;
            this.liftsLeft--;
          }
          if (t > S.drag && this.liftsLeft > 0) this.nextCoil();
          if (t > S.drag + 0.6) {
            this.liftsLeft = 1;
            this.nextCoil();
          }
        } else {
          const down = smooth((t - S.rise - S.hold) / S.fall);
          lifts[this.turn] = S.lift * smooth(t / S.rise) * (1 - down);
          this.body.z = this.fromZ + S.stride * smooth(t / (S.rise + S.hold + S.fall));
          if (down >= 1 && !this.landed) {
            this.impact("coil", this.coils[this.turn].part.pos);
            this.liftsLeft--;
          }
          const end = S.rise + S.hold + S.fall + S.settle;
          if (t >= end && this.liftsLeft > 0) this.nextCoil();
          // Nothing to attack: the world would normally choose here, so keep crawling.
          if (t >= end + 0.6) {
            this.liftsLeft = 1;
            this.nextCoil();
          }
        }
        if (this.body.z >= T.field.town) this.setMood("arrived");
        break;
      }
      case "crash": {
        const up = smooth(t / 1.7);
        const down = smooth((t - 2.1) / 0.3);
        const back = smooth((t - 3.5) / 1.2);
        lifts[this.turn] = (S.lift + 10) * up * (1 - down);
        leans[this.turn] = this.whipSide * 15 * up * (1 - back);
        if (down >= 1 && !this.landed) this.impact("stomp", this.coils[this.turn].part.pos);
        if (back >= 1) this.setMood("walk");
        break;
      }
      case "sweep": {
        const ready = smooth(t / 1.4);
        const swing = smooth((t - 1.7) / 1.1);
        const back = smooth((t - 3.4) / 1.2);
        whip = this.whipSide * (-0.9 + 2 * swing) * ready * (1 - back);
        if (back >= 1) this.setMood("walk");
        break;
      }
      case "bite":
      case "kneel":
      case "rest": {
        const fallen = this.mood !== "bite";
        const wind = fallen ? 0.5 : 1.35;
        const up = smooth(t / wind);
        const hit = wind + 0.34;
        if (t < wind) goal.lerp(this.toField(v.set(0, 72, 6)), fallen ? 0 : up);
        else {
          // Its head is in the ground. It wrenches from side to side, then pulls itself free.
          const free = smooth((t - hit - this.stuckFor) / S.pullFree);
          this.reach(v.copy(this.aim));
          v.x += Math.sin(t * 2.3) * 3.5;
          v.y = 5 + Math.max(0, Math.sin(t * 2.6)) * 5;
          goal.lerpVectors(v, this.raised(front), free);
          speed = free > 0 ? 7 : 16;
          if (t >= hit && !this.landed) this.impact("slam", this.reach(v.copy(this.aim)));
          if (free >= 1) this.setMood("walk");
        }
        break;
      }
      case "shake": {
        const power =
          t < T.giant.shakeWarn ? 0 : Math.sin((Math.PI * (t - T.giant.shakeWarn)) / T.giant.shake);
        writhe = 7 * power;
        goal.y += 8 * power;
        if (t > T.giant.shakeWarn + T.giant.shake) this.setMood("walk");
        break;
      }
      case "blind":
        goal.x += Math.sin(t * 2.6) * 22;
        goal.y -= 6 + Math.sin(t * 3.4) * 8;
        if (t > T.giant.blind) this.setMood("walk");
        break;
      case "open":
      case "dead":
      case "asleep":
        // Stretched out in the shallows with its head toward the town.
        this.toField(goal.set(0, 5, 62));
        speed = this.mood === "open" ? 9 : 4;
        break;
      case "arrived":
        break;
    }

    const k = 1 - Math.exp(-speed * dt);
    this.skull.lerp(goal, k);
    const quick = 1 - Math.exp(-14 * dt);
    for (const [i, c] of this.coils.entries()) {
      c.lift += (lifts[i] - c.lift) * quick;
      c.lean += (leans[i] - c.lean) * quick;
    }
    this.whip += (whip - this.whip) * quick;
    this.writhe = writhe;
    this.solve();
  }

  /** Keep a point on the ground within reach of its neck. */
  private reach(p: Vector3) {
    const dx = p.x - this.body.x;
    const dz = Math.max(14, p.z - this.body.z);
    const far = Math.hypot(dx, dz);
    const d = Math.min(S.reach, Math.max(34, far)) / far;
    return p.set(this.body.x + dx * d, 5, this.body.z + dz * d);
  }

  private solve() {
    // A sleeping giant only sinks as it breathes, so nothing opens up under it.
    const breath = this.mood === "asleep" ? 0.5 * (1 - Math.cos(this.clock * 0.8)) : 0;
    this.torso.pos.set(this.body.x, 11 - breath, this.body.z);
    this.torso.quat.identity();
    for (const [i, p] of this.points.entries()) {
      const s = FIRST + GAP * i;
      const wave = Math.sin(Math.PI / 2 + (Math.PI * (s - COILS[0])) / 65);
      let x = 10 * wave * smooth(s / 40);
      let y = Math.min(7, 1.5 + (LINKS - i) * 2.2) - breath;
      let z = -s;
      for (const [j, c] of this.coils.entries()) {
        const bump = Math.exp(-(((s - COILS[j]) / 19) ** 2));
        y += (4 + c.lift) * bump;
        x += c.lean * bump;
      }
      x += this.writhe * Math.sin(this.clock * 6 + s * 0.06);
      if (s > TAIL && this.whip) {
        const turn = this.whip * smooth((s - TAIL) / 20);
        const far = s - TAIL;
        x += Math.sin(turn) * far;
        z = -TAIL - Math.cos(turn) * far;
      }
      p.set(this.body.x + x, y, this.body.z + z);
    }
    for (const [i, link] of this.links.entries())
      link.setBone(this.points[i + 1], this.points[i], UP);

    base.set(this.body.x, 15 - breath, this.body.z + 8);
    const far = this.skull.distanceTo(base);
    if (far > 2 * NECK - 1)
      this.skull
        .sub(base)
        .multiplyScalar((2 * NECK - 1) / far)
        .add(base);
    // The neck always bends up and back, and keeps the same side up through the whole strike.
    joint(base, this.skull, NECK, NECK, bend.set(0, 1, -0.45), elbow);
    const bone = (box: Box, top: Vector3, bottom: Vector3) => {
      v.copy(top).sub(bottom).normalize();
      box.setBone(top, bottom, front.copy(SIDE).cross(v).normalize());
    };
    bone(this.neck[0], elbow, base);
    bone(this.neck[1], this.skull, elbow);
    this.head.pos.copy(this.skull);
    v.copy(this.skull).sub(elbow);
    this.head.quat.setFromAxisAngle(UP, Math.atan2(v.x, v.z) * 0.8);
    for (const p of this.plates) p.follow();
  }
}
