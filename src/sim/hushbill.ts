import { Matrix4, Quaternion, Vector3 } from "three";
import { Box, joint } from "./boxes";
import { Colossus, type Danger } from "./colossus";
import type { Fighter } from "./fighter";
import { type Mood, Plate, smooth } from "./giant";
import { T } from "./tuning";

const H = T.hushbill;
const BOTH = [0, 1] as const;
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);
const FRONT = new Vector3(0, 0, 1);
const BACK = new Vector3(0, 0, -1);
const NECK = 33;
const THIGH = 34;
const SHIN = 37;
/** From the middle of its head to the tip of its bill. */
const BILL = 62;
/** Seconds of the whole breath in. */
const IN = H.gulps * (H.gulp + H.between);

const v = new Vector3();
const top = new Vector3();
const bend = new Vector3();
const x = new Vector3();
const y = new Vector3();
const m = new Matrix4();
const tilt = new Quaternion();

/**
 * The giant on stilts. One breath is the clock for everything: the reed in its throat whistles, it
 * gulps in air and whoever stands loose, it falls silent, it stabs, and it walks while it breathes
 * out. Every gulp lifts its body, and a shutter that is held by a cable stays behind.
 */
export class Hushbill extends Colossus {
  readonly torso = new Box("torso", new Vector3(20, 19, 28));
  readonly rump = new Box("rump", new Vector3(17, 15, 21));
  /** The pumping station on its back. The way in is there. */
  readonly deck = new Box("deck", new Vector3(10, 5, 37));
  readonly cape = new Box("cape", new Vector3(19, 3.5, 21));
  readonly neck = BOTH.map((i) => new Box(`neck${i}`, new Vector3(8.5, NECK / 2, 8.5)));
  readonly head = new Box("head", new Vector3(10, 9, 11));
  readonly bill = new Box("bill", new Vector3(16, 3, 28));
  readonly jaw = new Box("jaw", new Vector3(13, 3, 27));
  readonly thigh = BOTH.map((i) => new Box(`thigh${i}`, new Vector3(7.5, THIGH / 2, 7.5)));
  readonly shin = BOTH.map((i) => new Box(`shin${i}`, new Vector3(7, SHIN / 2, 7)));
  readonly foot = BOTH.map((i) => new Box(`foot${i}`, new Vector3(15, 3.5, 23)));
  readonly parts: Box[];
  readonly plates: Plate[];
  readonly shutters: Plate[];
  readonly reed: Plate;
  readonly front = 152;

  /** How high the middle of its body is. */
  private height: number = H.tall;
  private pitch = 0;
  /** 0 is an empty lung, 1 a full one. */
  air = 0;
  /** How far its bill is open. */
  gape = 0.1;
  /** Where the tip of its bill is, and where it wants to be. */
  readonly tip = new Vector3();
  private readonly tipGoal = new Vector3();
  private readonly skull = new Vector3();
  private readonly skullGoal = new Vector3();
  private readonly feet = BOTH.map(
    (i) => new Vector3(i ? 22 : -22, 0, T.field.giantStart - 14 + (i ? 7 : -7)),
  );
  private readonly from = new Vector3();
  private stepping: 0 | 1 = 0;
  private stepsLeft: number = H.steps;
  private breaths = 0;
  /** The spot it stabs at. */
  readonly aim = new Vector3();
  private readonly prey = new Vector3();
  private hasPrey = false;
  /** Something that draws its next stab, whoever else is near. */
  bait: Vector3 | null = null;
  /** Seconds its bill is held down after the stab. */
  private pinned = 0;
  private swallowing = false;
  readonly gullet = { at: new Vector3(), ...H.gullet };

  constructor() {
    super();
    const shutter = (i: 0 | 1, n: number) =>
      new Plate(
        `shutter ${i}${n}`,
        "shutter",
        this.torso,
        new Vector3(i ? 20.8 : -20.8, -7, n ? 15 : -11),
        new Vector3(1.5, 10, 11),
        i,
      );
    this.shutters = [shutter(0, 0), shutter(1, 0), shutter(0, 1), shutter(1, 1)];
    this.reed = new Plate(
      "reed",
      "reed",
      this.torso,
      new Vector3(0, -5, 28.8),
      new Vector3(13, 11, 1.5),
      0,
    );
    this.plates = [...this.shutters, this.reed];
    this.parts = [
      this.torso,
      this.rump,
      this.deck,
      this.cape,
      ...this.neck,
      this.head,
      this.bill,
      this.jaw,
      ...this.thigh,
      ...this.shin,
      ...this.foot,
    ];
    this.follow();
    this.carry();
    this.tip.copy(this.tipGoal);
    this.skull.copy(this.skullGoal);
    this.from.copy(this.feet[0]);
    this.solve();
    this.remember();
  }

  get chest() {
    return this.reed;
  }
  get holds() {
    return this.shutters;
  }
  get ridge() {
    return this.deck;
  }
  get solids() {
    return [this.torso, this.rump, ...this.foot, this.bill, this.jaw, this.head];
  }
  get torn() {
    return this.shutters.filter((p) => p.broken).length;
  }
  /** With every second shutter gone it runs out of breath and falls. */
  get crippled() {
    return Math.floor(this.torn / 2);
  }
  get gives() {
    return this.low;
  }
  get canAct() {
    return this.mood === "walk" && this.stepsLeft <= 0;
  }
  tired(attacks: number) {
    return this.torn === 4 && attacks % 2 === 0;
  }
  reaches(p: Vector3) {
    return flat(p, this.body) < 160;
  }
  /** Its breath comes by itself. There is nothing to answer. */
  answer() {
    this.setMood("breathe");
  }
  jolts(part: Box, at: Vector3) {
    return /shin|foot|thigh/.test(part.name) && flat(part.pos, at) < 20;
  }
  get sweeper() {
    return null;
  }
  /** The bill that sticks in the mud can be run up. */
  ramp(part: Box) {
    return this.mood === "stab" && this.clock > H.fall && (part === this.bill || part === this.jaw);
  }
  gate(side: number, out: Vector3) {
    return this.toField(out.set(side * 52, 0, 12)).setY(0);
  }
  post(f: Fighter, angle: number, calm: boolean, out: Vector3) {
    const r = (calm ? 66 : 32) + f.brain.nerve * 26;
    const z = calm ? 84 + Math.abs(Math.cos(angle)) * 36 : 4 + Math.cos(angle) * r * 0.8;
    out.set(this.body.x + Math.sin(angle) * r, 0, this.body.z + z);
  }

  /** What part of the breath this is, for the screen and the sound. */
  get breath(): "whistle" | "in" | "hush" | "stab" | "out" {
    if (this.mood === "stab") return "stab";
    if (this.mood !== "breathe") return "out";
    return this.clock < H.whistle ? "whistle" : this.clock < H.whistle + IN ? "in" : "hush";
  }
  /** The spot it is about to stab, and whether the bill is already coming down. */
  get mark() {
    if (this.breath === "hush") return { at: this.aim, sure: false };
    return this.breath === "stab" && this.clock < H.fall ? { at: this.aim, sure: true } : null;
  }
  override danger(out: Danger) {
    if (super.danger(out)) return true;
    const breath = this.breath;
    const isHush = breath === "hush" && this.landed;
    if (!isHush && !(breath === "stab" && !this.landed)) return false;
    const age = isHush ? this.clock - H.whistle - IN : H.hush + this.clock;
    out.set(age, this.aim, T.hit.stab.radius, 60);
    return true;
  }
  override endangers(part: Box) {
    const breath = this.breath;
    if (!(breath === "hush" && this.landed) && !(breath === "stab" && !this.landed)) return false;
    return (
      part === this.bill ||
      part === this.jaw ||
      part === this.head ||
      part === this.neck[0] ||
      part === this.neck[1]
    );
  }
  override bulge(box: Box, out: Float64Array) {
    let plate: Plate | null = null;
    for (let k = 0; k < this.plates.length; k++)
      if (this.plates[k].box === box) plate = this.plates[k];
    if (plate) {
      // Torn covers lean out at the top.
      const tear = Math.min(1, plate.tear / plate.toughness);
      const lean = 0.8 + 3.6 * tear * tear;
      out.fill(0);
      if (plate === this.reed) out[5] = lean;
      else out[plate.side ? 3 : 0] = lean;
      return true;
    }
    if (box === this.torso) {
      // The lung swells with every breath.
      out[0] = out[3] = 2.4;
      out[1] = out[4] = 0.5 + this.air;
      out[2] = out[5] = this.air;
      return true;
    }
    if (box === this.bill || box === this.jaw) {
      // Skin stretches between the two halves of the open bill.
      out.fill(0);
      out[box === this.bill ? 1 : 4] = this.gape * 40;
      return true;
    }
    const shape =
      box === this.rump
        ? BULGE.rump
        : box === this.deck
          ? BULGE.deck
          : box === this.cape
            ? BULGE.cape
            : box === this.head
              ? BULGE.head
              : this.neck.includes(box)
                ? BULGE.neck
                : this.thigh.includes(box)
                  ? BULGE.thigh
                  : this.shin.includes(box)
                    ? BULGE.shin
                    : this.foot.includes(box)
                      ? BULGE.foot
                      : null;
    if (!shape) return false;
    out.set(shape);
    return true;
  }
  /** The gulp it takes right now: how far it is, 0 to 1, or -1 between two of them. */
  private get gulping() {
    const t = (this.clock - H.whistle) % (H.gulp + H.between);
    return this.breath === "in" && t < H.gulp ? t / H.gulp : -1;
  }
  override wind(at: Vector3, out: Vector3) {
    if (this.breath !== "in") return false;
    out.copy(this.gullet.at).sub(at).setY(0);
    const far = out.length();
    if (far > H.far || far < 0.5) return false;
    // Strong with every gulp, weaker between two of them.
    const pull = this.gulping >= 0 ? 1 : 0.45;
    out.multiplyScalar((H.wind * pull * (1 - far / H.far)) / far);
    return true;
  }

  setMood(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.landed = false;
    this.pinned = 0;
    if (mood === "breathe") {
      this.breaths++;
      this.events.push({ type: "breath", part: "whistle" });
    }
    if (mood === "kneel" || mood === "rest" || mood === "open") this.events.push({ type: "fall" });
    if (mood === "shake") this.events.push({ type: "roar" });
    if (mood === "walk") {
      this.stepsLeft = H.steps;
      this.nextStep();
    }
  }
  /** It remembers one of the people near it, and stabs at whoever that is when it falls silent. */
  override feel(fighters: Fighter[]) {
    if (this.mood !== "breathe") return;
    if (this.bait) {
      this.hasPrey = true;
      this.prey.copy(this.bait);
      return;
    }
    const near = fighters.filter((f) => f.alive && f.pos.y < 6 && this.stabs(f.pos));
    const people = near.filter((f) => f.driver === "person");
    const pool = people.length && this.breaths % 4 ? people : near;
    this.hasPrey = pool.length > 0;
    if (this.hasPrey) this.prey.copy(pool[this.breaths % pool.length].pos);
  }
  /** Its bill is stuck under a hand. It heaves to get free, and that tears what you hold. */
  pin(seconds: number) {
    this.pinned = seconds;
  }
  get isPinned() {
    return this.mood === "stab" && this.pinned > 0;
  }
  /** Something took its legs away. */
  trip() {
    if (!this.low && !this.lying) this.setMood("rest");
  }
  private stabs(p: Vector3) {
    return p.z > this.body.z - 16 && flat(p, this.body) < 112;
  }
  private nextStep() {
    this.stepping = this.stepping ? 0 : 1;
    this.from.copy(this.feet[this.stepping]);
    this.clock = 0;
    this.landed = false;
  }

  step(dt: number) {
    this.remember();
    this.events = [];
    this.clock += dt;
    const t = this.clock;
    let height: number = H.tall;
    let air = 0;
    let gape = 0.1;
    let pitch = 0;
    let quick = 2.2;
    let neck = 4;
    this.carry();

    switch (this.mood) {
      case "walk": {
        const f = this.feet[this.stepping];
        const k = smooth(t / H.swing);
        const ahead = this.feet[this.stepping ? 0 : 1].z + H.stride;
        v.set(this.stepping ? 22 : -22, 0, ahead);
        f.lerpVectors(this.from, v, k);
        f.y = Math.sin(Math.PI * Math.min(1, t / H.swing)) * 13;
        if (k >= 1 && !this.landed) {
          this.impact("step", f);
          this.stepsLeft--;
        }
        // The world may choose something else right after the last step.
        if (t > H.swing + H.settle) {
          if (this.stepsLeft > 0) this.nextStep();
          else if (t > H.swing + H.settle + 0.1) this.setMood("breathe");
        }
        if (this.body.z >= T.field.town) this.setMood("arrived");
        break;
      }
      case "breathe": {
        const since = t - H.whistle;
        const each = H.gulp + H.between;
        let full = 0;
        for (let n = 0; n < H.gulps; n++) full += smooth((since - n * each) / H.gulp);
        height += H.lift * full;
        air = full / H.gulps;
        quick = 14;
        pitch = -0.05 * air;
        if (this.gulping >= 0 && !this.swallowing)
          this.events.push({ type: "breath", part: "gulp" });
        this.swallowing = this.gulping >= 0;
        const open = smooth((t - 0.5) / 1.4) * (1 - smooth((since - IN) / 0.35));
        gape = 0.1 + 0.46 * open + (this.gulping >= 0 ? 0.1 : 0);
        // Its bill follows you slowly while it is open.
        const turn = Math.atan2(this.prey.x - this.body.x, this.prey.z - this.body.z);
        const to = this.hasPrey ? Math.min(0.5, Math.max(-0.5, turn)) : 0;
        this.reachTo(Math.sin(to) * 104, 5, Math.cos(to) * 104, 0);
        neck = 2.6;
        if (since > IN) {
          // Silence. It lifts its bill over the spot.
          if (!this.landed) {
            this.landed = true;
            this.events.push({ type: "breath", part: "hush" });
            if (!this.hasPrey) this.prey.set(this.body.x, 0, this.body.z + 92);
            this.aim.copy(this.prey).setY(0);
          }
          this.over(24);
          neck = 7;
        }
        if (since > IN + H.hush) this.setMood("stab");
        break;
      }
      case "stab": {
        const stuck = H.stuck + this.pinned;
        const back = smooth((t - H.fall - stuck) / 0.8);
        if (this.pinned > 0 && back <= 0) {
          const heave = ((t - H.fall) % H.heave) / H.heave;
          height += 2 * H.lift * smooth(heave / 0.45) * (1 - smooth((heave - 0.6) / 0.4));
        }
        height += H.lift * H.gulps * (1 - smooth(t / 2.4));
        air = 1 - smooth(t / 2.4);
        quick = 8;
        if (back <= 0) {
          this.over(-1);
          neck = 22;
        }
        if (t > H.fall && !this.landed) this.impact("stab", this.aim);
        if (t > H.fall + stuck + 0.8) this.setMood("walk");
        break;
      }
      case "shake": {
        const power =
          t < T.giant.shakeWarn ? 0 : Math.sin((Math.PI * (t - T.giant.shakeWarn)) / T.giant.shake);
        height += Math.sin(t * 7) * 4 * power;
        pitch = Math.sin(t * 5) * 0.14 * power;
        quick = 10;
        if (t > T.giant.shakeWarn + T.giant.shake) this.setMood("walk");
        break;
      }
      case "kneel":
      case "rest":
      case "open": {
        const time = this.mood === "kneel" ? H.fallen : this.mood === "rest" ? H.rest : 1e9;
        const down = smooth(t / 1) * (1 - smooth((t - time + 1.6) / 1.6));
        // It gasps. Every gasp heaves its chest up and the reed tears.
        const gasp = this.mood === "open" ? 0 : Math.sin(t * 2.1) * down;
        height += (26 - H.tall) * down + gasp * 4;
        air = 0.3 + 0.3 * gasp;
        pitch = 0.05 * down - 0.05 * gasp;
        gape = 0.25 + 0.1 * gasp;
        quick = 6;
        const s = this.kneels % 2 ? 1 : -1;
        v.set(s * 36, 10, 62);
        this.skullGoal.lerp(this.toField(v), down);
        v.set(s * 56, 4, 116);
        this.tipGoal.lerp(this.toField(v), down);
        if (t > 0.9 && !this.landed) this.impact("slam", v.copy(this.body).setY(0));
        if (t > time) this.setMood("walk");
        break;
      }
      case "blind":
        this.tipGoal.x += Math.sin(t * 3) * 26;
        this.skullGoal.x += Math.sin(t * 3) * 12;
        if (t > T.giant.blind) this.setMood("walk");
        break;
      case "arrived":
        break;
      case "dead":
      case "asleep":
        height = 16 + (this.mood === "asleep" ? 0.6 * (1 - Math.cos(t * 0.8)) : 0);
        this.skullGoal.copy(this.toField(v.set(0, 9, 74)));
        this.tipGoal.copy(this.toField(v.set(0, 4, 134)));
        quick = 3;
        break;
    }

    const k = 1 - Math.exp(-quick * dt);
    this.height += (height - this.height) * k;
    this.air += (air - this.air) * k;
    this.pitch += (pitch - this.pitch) * k;
    this.gape += (gape - this.gape) * (1 - Math.exp(-9 * dt));
    if (!this.lying) this.follow(1 - Math.exp(-2.6 * dt));
    const reach = 1 - Math.exp(-neck * dt);
    this.skull.lerp(this.skullGoal, reach);
    this.tip.lerp(this.tipGoal, reach);
    this.solve();
  }

  /** Its body hangs in front of its feet. */
  private follow(k = 1) {
    this.body.x += ((this.feet[0].x + this.feet[1].x) / 2 - this.body.x) * k;
    this.body.z += ((this.feet[0].z + this.feet[1].z) / 2 + 14 - this.body.z) * k;
    this.body.y = 0;
  }
  /** How it holds its head when nothing else happens: high, with its bill just over the water. */
  private carry() {
    this.reachTo(0, 9, 104, 4);
  }
  private reachTo(tx: number, ty: number, tz: number, high: number) {
    this.tipGoal.copy(this.toField(v.set(tx, ty, tz)));
    this.skullGoal.copy(this.toField(v.set(tx * 0.68, 52 + high, tz - 36)));
  }
  /** Its bill points straight down at the aim, this high above it. */
  private over(high: number) {
    this.tipGoal.copy(this.aim).setY(high);
    // The head stays on the side of the body.
    v.copy(this.body).sub(this.aim).setY(0);
    const lean = Math.min(22, v.length());
    this.skullGoal
      .copy(this.aim)
      .add(v.setLength(lean || 1))
      .setY(high + 56);
  }

  private solve() {
    tilt.setFromAxisAngle(SIDE, this.pitch);
    const put = (box: Box, px: number, py: number, pz: number, more = 0) => {
      box.pos.set(px, py, pz).applyQuaternion(tilt);
      box.pos.add(v.set(this.body.x, this.height, this.body.z));
      box.quat.setFromAxisAngle(SIDE, this.pitch + more);
    };
    put(this.torso, 0, 0, 10);
    put(this.rump, 0, 2, -32, 0.12);
    put(this.deck, 0, 22, -4);
    put(this.cape, 0, 16, -44, -0.25);

    // The neck: up and forward out of the chest, then down to the head.
    top
      .set(0, 11, 33)
      .applyQuaternion(tilt)
      .add(v.set(this.body.x, this.height, this.body.z));
    const far = this.skull.distanceTo(top);
    if (far > NECK * 2 - 1)
      this.skull
        .sub(top)
        .setLength(NECK * 2 - 1)
        .add(top);
    bend.set(0, 1, 0.35);
    joint(top, this.skull, NECK, NECK, bend, y);
    this.neck[0].setBone(y, top, FRONT);
    this.neck[1].setBone(y, this.skull, FRONT);

    // The bill always has the same length, whatever the neck does.
    const along = y.copy(this.tip).sub(this.skull).normalize();
    this.head.pos.copy(this.skull);
    x.copy(UP).cross(along);
    if (x.lengthSq() < 1e-4) x.copy(SIDE);
    x.normalize();
    m.makeBasis(x, v.copy(along).cross(x), along);
    this.head.quat.setFromRotationMatrix(m);
    for (const [box, sign] of [
      [this.bill, 1],
      [this.jaw, -1],
    ] as const) {
      box.quat.copy(this.head.quat).multiply(tilt.setFromAxisAngle(SIDE, -sign * this.gape));
      box.pos
        .set(0, sign * 3.2, 6 + box.half.z)
        .applyQuaternion(box.quat)
        .add(this.skull);
    }
    this.gullet.at
      .copy(this.skull)
      .addScaledVector(along, BILL * 0.85)
      .setY(0);

    for (const i of BOTH) {
      const s = i ? 1 : -1;
      top.set(this.body.x + s * 15, this.height - 8, this.body.z - 20);
      const ankle = v.copy(this.feet[i]);
      ankle.y += 4;
      joint(top, ankle, THIGH, SHIN, BACK, y);
      this.thigh[i].setBone(top, y, FRONT);
      this.shin[i].setBone(y, v.copy(this.feet[i]).setY(this.feet[i].y + 4), FRONT);
      this.foot[i].pos.copy(this.feet[i]);
      this.foot[i].pos.y += 3.5;
      this.foot[i].pos.z += 5;
      this.foot[i].quat.identity();
    }
    for (const p of this.plates) p.follow();
  }
}
/** How far the body reaches beyond its boxes: -x -y -z +x +y +z. */
const BULGE = {
  rump: [0.7, 0.7, 0, 0.7, 0, 0],
  deck: [0, 0.5, 2.3, 0, 12, 2.3],
  cape: [0, 19, 0.5, 0, 0, 0],
  head: [4, 2, 3, 4, 2, 2],
  neck: [2, 4, 3.5, 2, 4, 2],
  thigh: [1.8, 6, 0.7, 1.8, 5, 0.7],
  shin: [0.2, 2.7, 0.3, 0.2, 5, 0.3],
  foot: [0, 0, 0, 0, 3, 0],
};
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
