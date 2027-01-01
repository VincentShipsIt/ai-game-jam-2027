import { Vector3 } from "three";
import { Box, type Face, random, rayBox } from "./boxes";
import { haste, ride } from "./cable";
import { Fighter, type Input, idle } from "./fighter";
import { Plate } from "./giant";
import { BED, Lung } from "./lung";
import { LANDING, Salt } from "./salt";
import { Street } from "./street";
import { T } from "./tuning";
import { type Aim, eye, type Ring } from "./world";

/** Level ground. Round ones use `hx` as their radius. */
export interface Floor {
  x: number;
  z: number;
  hx: number;
  hz: number;
  top: number;
  round?: boolean;
  /** Ankle-deep water instead of stone. */
  wet?: boolean;
  /** Part of the rules only. It is drawn by whoever moves it. */
  moves?: boolean;
}
/** A flower bud high on a rib. It opens, and can be hooked, once its guards are gone. */
export interface Bud {
  box: Box;
  area: number;
  open: boolean;
}
export interface Shot {
  id: number;
  pos: Vector3;
  vel: Vector3;
  life: number;
}

export type Kind = "dancer" | "singer" | "guardian";
export type SpiritMood =
  | "asleep"
  | "rise"
  | "wait"
  | "drift"
  | "windup"
  | "attack"
  | "recover"
  | "stagger"
  | "kneel"
  | "gone";
export type Move = "lunge" | "shot" | "sweep" | "leap";

/** A defender. Driftwood, shell and bronze, and it only wants you to leave. */
export class Spirit {
  readonly box: Box;
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  facing = 0;
  health: number;
  readonly full: number;
  mood: SpiritMood = "wait";
  move: Move = "lunge";
  clock = 0;
  readonly aim = new Vector3();
  readonly from = new Vector3();
  plates: Plate[] = [];
  hasHit = false;
  /** Seconds until it wants to attack again. */
  patience = 0;
  combo = 0;
  constructor(
    readonly id: number,
    readonly kind: Kind,
    readonly area: number,
    at: Vector3,
    readonly turn: 1 | -1,
    readonly wave = 0,
  ) {
    // Later waves lie under the water until the ones before them are gone.
    if (wave > 0) this.mood = "asleep";
    const big = kind === "guardian";
    this.box = new Box(kind, big ? new Vector3(1.3, 2.9, 1.3) : new Vector3(0.75, 1.15, 0.75));
    this.pos.copy(at);
    this.full = this.health = T.inside[kind].health;
    if (big)
      this.plates = ([0, 1] as const).map(
        (i) =>
          new Plate(
            `guardian plate ${i}`,
            "guardian",
            this.box,
            new Vector3(i ? 1.5 : -1.5, 1.5, 0),
            new Vector3(0.9, 0.9, 1.1),
            i,
          ),
      );
    this.follow();
    this.box.remember();
  }
  get alive() {
    return this.mood !== "gone" && this.mood !== "kneel" && this.mood !== "asleep";
  }
  get bare() {
    return this.plates.every((p) => p.broken);
  }
  follow() {
    this.box.remember();
    this.box.pos.copy(this.pos).setY(this.pos.y + this.box.half.y);
    this.box.quat.setFromAxisAngle(UP, this.facing);
    for (const p of this.plates) {
      p.box.remember();
      p.follow();
    }
  }
  set(mood: SpiritMood) {
    this.mood = mood;
    this.clock = 0;
    this.hasHit = false;
  }
}

export type InsideEvent =
  | { type: "area"; area: number }
  | { type: "breath"; isIn: boolean }
  | { type: "strike"; who: number; at: Vector3; hit: boolean; heavy: boolean }
  | { type: "haul"; who: number; at: Vector3; caught: boolean }
  | { type: "hook"; who: number; at: Vector3; plate: boolean }
  | { type: "miss"; who: number }
  | { type: "warn"; spirit: Spirit }
  | { type: "gone"; spirit: Spirit; at: Vector3 }
  | { type: "rip"; plate: Plate; at: Vector3 }
  | { type: "snap"; who: number }
  | { type: "hurt"; who: number; damage: number }
  | { type: "fell"; who: number }
  | { type: "takeover"; who: number }
  | { type: "bloom"; bud: Bud }
  | { type: "rise" }
  | { type: "groan" }
  | { type: "sway" }
  | { type: "land"; at: Vector3; size: number }
  | { type: "kneel" }
  | { type: "cut"; left: number }
  | { type: "loose"; at: Vector3; good: string; amount: number }
  | { type: "flood" }
  | { type: "out" }
  | { type: "end"; choice: "take" | "spare" }
  /** Salt that broke away. */
  | { type: "give"; at: Vector3 }
  | { type: "lost" };

const UP = new Vector3(0, 1, 0);
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const n = new Vector3();
const fwd = new Vector3();
const STILL = new Vector3();
const right = new Vector3();

/** Where each part of the way starts. A new hunter of the company enters there. */
const STARTS = [new Vector3(0, 0, 2), new Vector3(0, 6, -100), new Vector3(0, 2, -172)];
export const HEART = new Vector3(0, 17, -224);
export const CHAMBER = { x: 0, z: -203, radius: 36, top: 2 };

/** What is special about the second stretch, one for each giant. */
export type Way = "salt" | "street" | "lung" | null;
export const WAYS: readonly Way[] = ["salt", "street", "lung"];

/**
 * The country inside the giant: two guarded stretches, then the heart and its guardian. Like the
 * battle outside it holds only rules, runs in fixed steps and replays exactly from a seed.
 */
export class Inside {
  readonly floors: Floor[] = [
    { x: 0, z: -27, hx: 21, hz: 33, top: 0, wet: true },
    { x: -9, z: -22, hx: 5, hz: 4, top: 1.1 },
    { x: 10, z: -38, hx: 5.5, hz: 4.5, top: 1.4 },
    { x: 0, z: -56, hx: 9, hz: 5, top: 2.2 },
    { x: 0, z: -116, hx: 17, hz: 21, top: 6 },
    { x: -8, z: -112, hx: 4, hz: 4, top: 7.3 },
    { x: 0, z: -133, hx: 7, hz: 5, top: 7.6 },
    {
      x: CHAMBER.x,
      z: CHAMBER.z,
      hx: CHAMBER.radius,
      hz: CHAMBER.radius,
      top: 2,
      round: true,
      wet: true,
    },
  ];
  readonly buds: Bud[] = [
    { box: new Box("bud", new Vector3(1.6, 1.6, 1.6)), area: 0, open: false },
    { box: new Box("bud", new Vector3(1.6, 1.6, 1.6)), area: 1, open: false },
  ];
  readonly salt: Salt | null;
  readonly street: Street | null;
  readonly lung: Lung | null;
  readonly heart = new Box("heart", new Vector3(5.5, 7, 5.5));
  readonly spirits: Spirit[] = [];
  readonly fighters: Fighter[];
  shots: Shot[] = [];
  rings: Ring[] = [];
  events: InsideEvent[] = [];
  time = 0;
  area = 0;
  outcome: "fighting" | "take" | "spare" | "lost" | "out" = "fighting";
  /** Sideways lean of the whole hall, in radians. */
  lean = 0;
  /** Counts down to the next time the giant heaves. Below zero it is leaning. */
  swayIn = 11;
  private swaySide: 1 | -1 = 1;
  cuts = 0;
  /** 0 to 1 while someone lays down the lance at the heart. */
  mercy = 0;
  private ids = 0;
  protected readonly rand: () => number;
  protected readonly inputs = new Map<number, Input>();
  private readonly chain = new Map<number, { count: number; left: number }>();

  constructor(
    seed: number,
    people: number,
    /** Everyone who still stands outside. Each of them can follow you in. */
    public company: number,
    way: Way = null,
  ) {
    this.rand = random(seed);
    this.salt = way === "salt" ? new Salt() : null;
    // The salt takes the place of the rock. Only the landing and the stones stay.
    if (this.salt) this.floors[4] = { ...LANDING };
    // The street has no stones either: its own walls take turns as the floor.
    this.street = way === "street" ? new Street() : null;
    if (this.street) this.floors.splice(4, 3, { ...LANDING });
    this.lung = way === "lung" ? new Lung() : null;
    if (this.lung) this.floors.splice(4, 3, { ...LANDING }, BED, ...this.lung.folds);
    this.build();
    for (const s of [...this.buds.map((x) => x.box), this.heart]) s.remember();
    this.fighters = Array.from({ length: people }, (_, i) => {
      const f = new Fighter(i);
      f.driver = "person";
      this.place(f);
      f.pos.x += i * 2;
      return f;
    });
  }
  /** Where a hunter starts in each part. */
  get starts() {
    return STARTS;
  }
  /** Falling below this height means the deep has you. */
  protected get deep() {
    return -11;
  }
  protected add(kind: Kind, area: number, x: number, z: number, wave = 0) {
    const s = new Spirit(
      this.spirits.length,
      kind,
      area,
      new Vector3(x, this.floorAt(x, z, 99), z),
      this.rand() < 0.5 ? 1 : -1,
      wave,
    );
    s.patience = 0.8 + this.rand() * 2;
    this.spirits.push(s);
  }
  protected build() {
    const add = this.add.bind(this);
    this.buds[0].box.pos.set(0, 17, -79);
    this.buds[1].box.pos.set(0, 20, -152);
    this.heart.pos.copy(HEART);
    add("dancer", 0, -5, -24);
    add("dancer", 0, 6, -30);
    add("dancer", 0, -9, -45);
    add("dancer", 0, 9, -48);
    add("singer", 0, 0, -56);
    add("dancer", 0, -12, -36, 1);
    add("dancer", 0, 12, -42, 1);
    add("dancer", 0, -3, -30, 1);
    add("singer", 0, 9, -56, 1);
    add("dancer", 1, -6, -116);
    add("dancer", 1, 7, -120);
    add("dancer", 1, 0, -126);
    add("singer", 1, -10, -130);
    add("singer", 1, 4, -133);
    add("dancer", 1, -9, -106, 1);
    add("dancer", 1, 9, -108, 1);
    add("dancer", 1, -2, -118, 1);
    add("dancer", 1, 10, -124, 1);
    add("singer", 1, 6, -133, 1);
    add("guardian", 2, 0, CHAMBER.z - 8);
  }

  get guardian() {
    return this.spirits.find((s) => s.kind === "guardian")!;
  }
  get choosing() {
    return this.guardian?.mood === "kneel" && this.outcome === "fighting";
  }
  send(id: number, input: Input) {
    this.inputs.set(id, input);
  }

  protected place(f: Fighter) {
    f.pos.copy(this.starts[this.area]);
    f.vel.set(0, 0, 0);
    f.state = "ground";
    f.health = 100;
    f.facing = Math.PI;
    f.sinceHurt = 99;
    f.release();
  }

  /** Height of the ground below a point, or minus infinity over the deep. */
  floorAt(x: number, z: number, y: number) {
    let top = Number.NEGATIVE_INFINITY;
    for (const f of this.floors) {
      if (f.top > y + 0.75 || f.top < top) continue;
      const inside = f.round
        ? Math.hypot(x - f.x, z - f.z) < f.hx
        : Math.abs(x - f.x) < f.hx && Math.abs(z - f.z) < f.hz;
      if (inside) top = f.top;
    }
    const { salt, street } = this;
    if (salt && salt.top > top && salt.top <= y + 0.75 && salt.holds(x, z)) top = salt.top;
    // There is nothing under the houses, so their ground counts from any height.
    return street?.holds(z) ? Math.max(top, street.floorAt(x)) : top;
  }

  /**
   * Where the feet are after this step. A raised stone here, or `ahead` where they go, lifts
   * them onto it: quickly, but not at once.
   */
  private footing(p: Vector3, dt: number, ahead?: Vector3) {
    const { height, rise } = T.inside.step;
    let top = this.floorAt(p.x, p.z, p.y + height);
    const speed = ahead ? Math.hypot(ahead.x, ahead.z) : 0;
    if (ahead && speed > 1)
      top = Math.max(top, this.floorAt(p.x + ahead.x / speed, p.z + ahead.z / speed, p.y + height));
    return top > p.y ? Math.min(top, p.y + rise * dt) : this.floorAt(p.x, p.z, p.y);
  }

  /** What a hook or a blade pointed along `dir` would reach. */
  aimAt(
    from: Vector3,
    dir: Vector3,
    range: number = T.hook.range,
    assist: number = T.hook.assist,
  ): Aim | null {
    let best: Aim | null = null;
    let bestAngle = Number.POSITIVE_INFINITY;
    const face: Face = { axis: 0, sign: 1 };
    const test = (box: Box, plate: Plate | null, help: number) => {
      const t = rayBox(from, dir, box, range, face);
      if (t >= 0) {
        if (bestAngle > 0 || t < best!.distance) {
          bestAngle = 0;
          best = {
            box,
            plate,
            face: { ...face },
            point: new Vector3().copy(from).addScaledVector(dir, t),
            distance: t,
          };
        }
        return;
      }
      if (assist <= 0) return;
      a.copy(box.pos).sub(from);
      const d = a.length();
      const angle = a.divideScalar(d || 1).angleTo(dir);
      if (d > range || angle > help || angle > bestAngle) return;
      bestAngle = angle;
      best = { box, plate, face: { axis: 2, sign: 1 }, point: box.pos.clone(), distance: d };
    };
    for (const s of this.spirits) {
      if (!s.alive || s.area !== this.area) continue;
      if (this.lung?.hides(from, s.box.pos)) continue;
      for (const p of s.plates) if (!p.broken) test(p.box, p, assist);
      test(s.box, null, assist * 0.9);
    }
    for (const bud of this.buds) if (bud.open) test(bud.box, null, assist * 1.6);
    if (this.area === 1) for (const box of this.street?.lamps ?? []) test(box, null, assist);
    for (const f of this.lung?.fish ?? []) if (f.flies) test(f.box, null, assist);
    for (const box of this.targets()) test(box, null, assist);
    return best;
  }

  /** More things a hook can catch. */
  protected targets(): Box[] {
    return [];
  }
  /** A hook caught something that is neither a defender nor a bud. True when it was handled. */
  protected caught(_f: Fighter, _box: Box): boolean {
    return false;
  }
  /** A strike swings toward `fwd`. Returns where it hit something other than a defender. */
  protected struck(_f: Fighter, _toward: Vector3, _damage: number): Vector3 | null {
    return null;
  }

  /** For the camera: the hall is open, only the heart and the houses are in the way. */
  touching(p: Vector3, pad: number): Box | null {
    return p.distanceTo(HEART) < 6 + pad
      ? this.heart
      : (this.street?.near(p, pad) ?? this.lung?.near(p, pad) ?? null);
  }

  step() {
    const dt = T.step;
    this.events = [];
    if (this.outcome !== "fighting") return;
    this.time += dt;
    this.sway(dt);
    this.salt?.step(dt);
    if (this.street && this.area === 1) this.roll(this.street, dt);
    if (this.lung && this.area === 1) this.breathe(this.lung, dt);
    for (const f of this.fighters) this.person(f, this.inputs.get(f.id) ?? idle(), dt);
    for (const s of this.spirits) {
      if (s.area === this.area) this.think(s, dt);
      s.follow();
    }
    for (const { x, z } of this.salt?.dropped ?? [])
      this.events.push({ type: "give", at: new Vector3(x, this.salt!.top, z) });
    this.stepShots(dt);
    this.stepRings(dt);
    this.progress();
    if (this.choosing) this.decide(dt);
  }

  /** The street turns under everyone who stands in it. */
  private roll(street: Street, dt: number) {
    const { isWarning, isTurning } = street;
    street.step(dt);
    if (street.isWarning && !isWarning) this.events.push({ type: "groan" });
    if (street.isTurning && !isTurning) this.events.push({ type: "sway" });
    for (const f of this.fighters) {
      if (f.state === "down" || !street.reaches(f.pos.z)) continue;
      const isPlanted = !!this.inputs.get(f.id)?.brace;
      const hits =
        f.state === "ground" && street.holds(f.pos.z) && street.ride(f.pos, isPlanted, dt);
      street.keep(f.pos, f.vel);
      if (hits && !f.safe) this.hurt(f, T.inside.street.damage, null);
    }
    for (const s of this.spirits) {
      if (s.mood === "gone" || !street.reaches(s.pos.z)) continue;
      street.keep(s.pos, s.vel);
      if (!street.holds(s.pos.z)) continue;
      const floor = street.floorAt(s.pos.x);
      const stands = s.pos.y < floor + 0.5;
      const hits = stands && street.ride(s.pos, false, dt);
      street.keep(s.pos, s.vel);
      if (stands) s.pos.y = street.floorAt(s.pos.x);
      if (hits && s.alive) s.set("stagger");
    }
  }

  /** Wind on everyone who stands or flies in the lung, and walls where the floor folds. */
  private breathe(lung: Lung, dt: number) {
    const L = T.inside.lung;
    const { isWarning, isIn } = lung;
    lung.step(dt);
    if (lung.isWarning && !isWarning) this.events.push({ type: "groan" });
    if (isIn !== lung.isIn) this.events.push({ type: "breath", isIn: lung.isIn });
    const back = BED.z - BED.hz;
    const step = T.inside.step.height + 0.75;
    for (const f of this.fighters) {
      if (f.state === "down" || Math.abs(f.pos.z - BED.z) > BED.hz) continue;
      const isPlanted = !!this.inputs.get(f.id)?.brace;
      // It never pushes somebody over the edge who still has both feet on the ground.
      if (f.state === "ground" && !isPlanted && f.pos.z > back + 2)
        f.pos.z -= L.drift * lung.wind * dt;
      if (f.state === "air") f.vel.z = Math.max(f.vel.z - L.gust * lung.wind * dt, -L.fish);
      lung.keep(f.pos, f.vel, f.state === "ground" ? step : 0.5);
    }
    for (const s of this.spirits) {
      if (!s.alive || s.area !== 1) continue;
      const isThrown = s.mood === "stagger";
      if (isThrown) s.pos.z -= L.thrown * lung.wind * dt;
      else if (s.pos.z > back + 2) s.pos.z -= L.drift * 0.4 * lung.wind * dt;
      lung.keep(s.pos, s.vel, step);
    }
  }

  protected sway(dt: number) {
    const S = T.inside.sway;
    // The street and the lung move on their own clock. Both at once would be a mess.
    if ((this.street || this.lung) && this.area === 1) this.swayIn = S.every;
    const before = this.swayIn;
    this.swayIn -= dt;
    if (before > S.warn && this.swayIn <= S.warn) this.events.push({ type: "groan" });
    if (before > 0 && this.swayIn <= 0) {
      this.swaySide = this.rand() < 0.5 ? -1 : 1;
      this.events.push({ type: "sway" });
    }
    let goal = 0;
    if (this.swayIn < 0) {
      goal = Math.sin(Math.min(1, -this.swayIn / S.time) * Math.PI) * S.lean * this.swaySide;
      if (-this.swayIn >= S.time) this.swayIn = S.every * (0.8 + this.rand() * 0.5);
    }
    // At the heart everything holds still while you choose.
    if (this.choosing) goal = 0;
    this.lean += (goal - this.lean) * (1 - Math.exp(-7 * dt));
  }
  /** How fast the ground slides sideways right now. */
  private get slide() {
    return (this.lean / T.inside.sway.lean) * T.inside.sway.push;
  }

  protected progress() {
    const left = this.spirits.some((s) => s.area === this.area && s.alive);
    if (!left) {
      const next = this.spirits.filter((s) => s.area === this.area && s.mood === "asleep");
      for (const s of next) s.set("rise");
      if (next.length > 0) {
        this.events.push({ type: "rise" });
        return;
      }
    }
    const bud = this.buds.find((x) => x.area === this.area);
    if (!left && bud && !bud.open) {
      bud.open = true;
      this.events.push({ type: "bloom", bud });
    }
    const next = this.area + 1;
    if (
      next < this.starts.length &&
      this.fighters.some((f) => f.state === "ground" && f.pos.z < this.starts[next].z + 6)
    ) {
      this.area = next;
      for (const f of this.fighters) f.health = Math.min(100, f.health + 40);
      this.events.push({ type: "area", area: next });
    }
  }

  private decide(dt: number) {
    const H = T.inside.heart;
    const mercy = this.fighters.some(
      (f) => f.alive && flat(f.pos, HEART) < H.reach && this.inputs.get(f.id)?.brace,
    );
    this.mercy = mercy ? this.mercy + dt / H.spare : Math.max(0, this.mercy - dt);
    if (this.mercy >= 1) this.end("spare");
  }
  private end(choice: "take" | "spare") {
    this.outcome = choice;
    this.events.push({ type: "end", choice });
  }

  // ---------------------------------------------------------------- hunters

  protected person(f: Fighter, input: Input, dt: number) {
    const F = T.fighter;
    if (f.state === "down") {
      f.downFor += dt;
      if (f.downFor < 1.8) return;
      if (this.company <= 1) {
        this.outcome = "lost";
        this.events.push({ type: "lost" });
        return;
      }
      this.company--;
      this.place(f);
      // The others step back to let the newcomer in.
      for (const s of this.spirits) s.patience = Math.max(s.patience, 1.6);
      this.events.push({ type: "takeover", who: f.id });
      return;
    }
    const press = {
      hook: input.hook && !f.held.hook,
      strike: input.strike && !f.held.strike,
      dodge: input.dodge && !f.held.dodge,
    };
    f.held = { hook: input.hook, strike: input.strike, dodge: input.dodge, call: input.call };
    f.dodge = Math.max(0, f.dodge - dt);
    f.dodgeWait = Math.max(0, f.dodgeWait - dt);
    f.strike = Math.max(0, f.strike - dt);
    f.sinceHurt += dt;
    if (f.sinceHurt > F.regenDelay) f.health = Math.min(100, f.health + F.regen * dt);
    const chain = this.chain.get(f.id);
    if (chain) chain.left -= dt;
    fwd.copy(input.look).setY(0).normalize();
    right.copy(fwd).cross(UP);

    if (press.hook && !f.hook) this.throwHook(f, input);
    if (f.hook && f.hook.flight > 0) {
      f.hook.flight -= dt;
      if (f.hook.flight <= 0) this.hookLands(f, input);
    }
    if (f.state === "tether") {
      this.pull(f, input, press.strike, dt);
      return;
    }
    if (press.strike && f.strike <= 0 && f.state !== "zip" && f.state !== "swing") this.hit(f);
    if (f.state === "swing" && this.swing(f, input, dt)) return;
    if (f.state === "zip") {
      this.zip(f, dt);
      return;
    }

    a.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    if (a.lengthSq() > 1) a.normalize();
    if (f.state === "ground") {
      if (press.dodge && f.dodgeWait <= 0) {
        f.dodge = F.dodgeTime;
        f.dodgeWait = F.dodgeCooldown;
        if (a.lengthSq() < 0.01) a.copy(fwd).negate();
        f.vel.copy(a.normalize()).multiplyScalar(F.dodgeSpeed);
      } else if (f.dodge <= 0) {
        // The lance is planted while the giant leans. Otherwise you walk softly, as outside.
        const soft = this.swayIn < 0 ? 0 : F.quiet;
        a.multiplyScalar(input.brace ? soft : f.strike > 0 ? F.run * 0.4 : F.run);
        b.copy(a).sub(f.vel).setY(0);
        const max = F.accel * dt;
        if (b.length() > max) b.setLength(max);
        f.vel.add(b);
      }
      f.vel.y = 0;
      if (Math.hypot(f.vel.x, f.vel.z) > 1) f.facing = Math.atan2(f.vel.x, f.vel.z);
      f.pos.addScaledVector(f.vel, dt);
      if (!input.brace) f.pos.x += this.slide * dt;
      const floor = this.footing(f.pos, dt, f.vel);
      const speed = Math.hypot(f.vel.x, f.vel.z);
      if (speed > F.quiet + 1 && floor === this.salt?.top)
        this.salt.press(f.pos.x, f.pos.z, speed * T.inside.salt.run * dt);
      if (floor < f.pos.y - 0.9) {
        f.state = "air";
        f.airTime = 0;
      } else f.pos.y = floor;
    } else {
      f.airTime += dt;
      f.vel.addScaledVector(a, F.airAccel * 1.4 * dt);
      f.vel.y -= F.gravity * dt;
      f.pos.addScaledVector(f.vel, dt);
      const floor = this.floorAt(f.pos.x, f.pos.z, f.pos.y + 0.4);
      if (f.vel.y <= 0 && f.pos.y <= floor) {
        f.pos.y = floor;
        f.state = "ground";
        if (floor === this.salt?.top) this.salt.press(f.pos.x, f.pos.z, T.inside.salt.land);
      }
      if (f.pos.y < this.deep) this.fallen(f);
    }
    for (const s of this.spirits) {
      if (!s.alive || s.area !== this.area || f.dodge > 0) continue;
      a.copy(f.pos).sub(s.pos).setY(0);
      const room = s.kind === "guardian" ? 2 : 1.2;
      const d = a.length();
      if (d < room && d > 0.01) f.pos.addScaledVector(a.divideScalar(d), room - d);
    }
  }

  /** The deep gives you back, but not for free. */
  private fallen(f: Fighter) {
    const health = f.health;
    this.place(f);
    f.health = health;
    this.hurt(f, T.inside.fall, null);
  }

  protected hurt(f: Fighter, damage: number, from: Vector3 | null) {
    if (f.state === "down") return;
    f.health -= damage;
    f.sinceHurt = 0;
    f.release();
    this.chain.delete(f.id);
    this.events.push({ type: "hurt", who: f.id, damage });
    if (f.health <= 0) {
      f.state = "down";
      f.downFor = 0;
      this.events.push({ type: "fell", who: f.id });
      return;
    }
    if (!from) return;
    f.vel.copy(f.pos).sub(from).setY(0).normalize().multiplyScalar(11).setY(4.5);
    f.state = "air";
    f.airTime = 0;
  }

  private throwHook(f: Fighter, input: Input) {
    const from = eye(f, b).clone();
    const aim = this.aimAt(from, input.look, f.rig.range);
    if (!aim) {
      this.events.push({ type: "miss", who: f.id });
      return;
    }
    f.hook = {
      flight: aim.distance / T.hook.speed,
      box: aim.box,
      plate: aim.plate,
      local: aim.box.toLocal(aim.point, new Vector3()),
      length: aim.distance,
      hanging: false,
    };
    f.strain = 0;
  }

  private hookLands(f: Fighter, input: Input) {
    const h = f.hook!;
    h.flight = 0;
    const at = h.box.toWorld(h.local, new Vector3());
    this.events.push({ type: "hook", who: f.id, at, plate: !!h.plate });
    if (["bud", "lamp", "fish"].includes(h.box.name)) {
      // A bud always carries you across. Lamps and fish are there to hang from.
      f.state = input.hook && h.box.name !== "bud" ? "swing" : "zip";
      h.length = f.pos.distanceTo(at);
      f.airTime = 0;
      return;
    }
    if (h.plate && !h.plate.broken && input.hook && f.state === "ground") {
      f.state = "tether";
      h.length = f.pos.distanceTo(at);
      return;
    }
    if (this.caught(f, h.box)) {
      f.release();
      return;
    }
    const s = this.spirits.find((x) => x.box === h.box);
    if (s?.alive && s.kind !== "guardian") {
      // Light enough to pull off its feet and into reach of the blade.
      a.copy(f.pos).sub(s.pos).setY(0);
      const d = a.length();
      s.set("stagger");
      s.vel
        .copy(a.divideScalar(d || 1))
        .multiplyScalar(Math.max(0, d - 2.4) * 3.4)
        .setY(0);
    }
    f.release();
  }

  /** Under a bud you swing as outside. From a lamp or a fish you hang. False once it turned into something else. */
  private swing(f: Fighter, input: Input, dt: number) {
    const S = T.swing;
    const h = f.hook;
    f.airTime += dt;
    if (!h || !input.hook) {
      if (h && f.airTime < S.tap) f.state = "zip";
      else f.letGo();
      return false;
    }
    a.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    const fish = this.lung?.fish.find((x) => x.box === h.box);
    if (fish && (!fish.flies || h.box.pos.z < BED.z - BED.hz + 8)) {
      // It leaves over the edge. Let go in time, with the speed for a few steps.
      f.letGo();
      f.vel.z = Math.max(f.vel.z, -5);
      return false;
    }
    const isHanging = !!fish || h.box.name === "lamp";
    const drift = fish?.vel ?? STILL;
    let reel: number = input.dodge ? S.reel : a.lengthSq() > 0.04 ? S.take : S.idle;
    if (isHanging) {
      // You come to rest below it, instead of whirling around it.
      const H = T.inside.hang;
      reel = h.length > H.length ? H.lift : 0;
      // The cable is short enough, so the way up ends here.
      c.copy(h.box.pos).sub(f.pos).normalize();
      f.vel.sub(drift);
      if (!reel) f.vel.addScaledVector(c, -Math.max(0, f.vel.dot(c)));
      f.vel.multiplyScalar(Math.exp(-H.calm * dt)).add(drift);
      a.multiplyScalar(H.steer);
    }
    ride(f, h.box.pos, drift, a, reel, dt);
    if (Math.hypot(f.vel.x, f.vel.z) > 2) f.facing = Math.atan2(f.vel.x, f.vel.z);
    const floor = this.floorAt(f.pos.x, f.pos.z, f.pos.y + 1) + 0.4;
    if (f.pos.y < floor) {
      f.pos.y = floor;
      f.vel.y = Math.max(0, f.vel.y);
    }
    if (!isHanging && f.pos.distanceTo(h.box.pos) < 3) f.state = "zip";
    return f.state === "swing";
  }

  private zip(f: Fighter, dt: number) {
    const h = f.hook;
    if (!h) {
      f.state = "air";
      return;
    }
    a.copy(h.box.pos).sub(f.pos);
    const d = a.length();
    a.divideScalar(d || 1);
    f.facing = Math.atan2(a.x, a.z);
    const speed = haste(f.vel, a, dt);
    if (d < speed * dt + 2) {
      // The bud flings you on toward the next terrace. A lamp only lets you hop over it.
      if (h.box.name === "bud") f.vel.set(a.x * 4, 8, -18);
      else f.vel.copy(a).multiplyScalar(6).setY(6);
      f.release();
      f.state = "air";
      f.airTime = 0;
      return;
    }
    f.vel.copy(a).multiplyScalar(speed);
    f.pos.addScaledVector(f.vel, dt);
  }

  private hit(f: Fighter) {
    const S = T.inside.strike;
    const link = this.chain.get(f.id);
    const count = link && link.left > 0 ? (link.count + 1) % 3 : 0;
    this.chain.set(f.id, { count, left: S.chain });
    const heavy = count === 2;
    f.strike = S.time * (heavy ? 1.5 : 1);
    f.facing = Math.atan2(fwd.x, fwd.z);
    f.vel.addScaledVector(fwd, 5);
    let hit = false;
    const at = eye(f, new Vector3()).addScaledVector(fwd, 2.4);
    for (const s of this.spirits) {
      if (!s.alive || s.area !== this.area) continue;
      a.copy(s.pos).sub(f.pos);
      if (Math.abs(a.y) > 3.5) continue;
      a.setY(0);
      const d = a.length() - s.box.half.x;
      if (d > S.reach || a.normalize().dot(fwd) < S.width) continue;
      hit = true;
      at.copy(s.box.pos);
      this.wound(s, S.damage[count], heavy);
    }
    const other = this.struck(f, fwd, S.damage[count]);
    if (other) {
      hit = true;
      at.copy(other);
    }
    if (this.choosing && f.pos.distanceTo(c.copy(HEART).setY(f.pos.y)) < T.inside.heart.reach) {
      a.copy(HEART).sub(f.pos).setY(0).normalize();
      if (a.dot(fwd) > 0.3) {
        hit = true;
        at.copy(HEART).setY(11);
        this.cuts++;
        f.strike = 0.9;
        this.events.push({ type: "cut", left: T.inside.heart.cuts - this.cuts });
        if (this.cuts >= T.inside.heart.cuts) this.end("take");
      }
    }
    this.events.push({ type: "strike", who: f.id, at, hit, heavy });
  }

  private wound(s: Spirit, damage: number, heavy: boolean) {
    const big = s.kind === "guardian";
    if (big && !s.bare) s.health -= damage * T.inside.guardian.armour;
    else s.health -= damage * (s.mood === "stagger" ? 1.5 : 1);
    // Its armour has to come off before it gives in.
    if (big && !s.bare) s.health = Math.max(s.full * 0.55, s.health);
    if (s.health <= 0) {
      if (big) {
        s.set("kneel");
        s.vel.set(0, 0, 0);
        this.shots = [];
        this.events.push({ type: "kneel" });
      } else this.lose(s);
      return;
    }
    if (big) return;
    if (s.mood !== "attack" || heavy) {
      if (s.mood !== "stagger") s.set("stagger");
      s.clock = Math.max(s.clock, T.inside.stagger - (heavy ? 1.1 : 0.55));
      s.vel.copy(a).multiplyScalar(heavy ? T.inside.strike.throw : 3);
      if (heavy) s.vel.y = 5;
    }
  }
  private lose(s: Spirit) {
    s.set("gone");
    this.events.push({ type: "gone", spirit: s, at: s.box.pos.clone() });
  }

  /** The same rule as outside: hold the plate, and let it tear itself off. */
  private pull(f: Fighter, input: Input, haul: boolean, dt: number) {
    const h = f.hook;
    const p = h?.plate;
    if (!h || !p || p.broken || !input.hook || f.dodge > 0) {
      f.release();
      f.state = "ground";
      return;
    }
    const H = T.hook;
    const at = h.box.toWorld(h.local, a);
    h.box.velocityAt(h.local, dt, c);
    n.copy(at).sub(f.pos).setY(0);
    const d = n.length();
    n.divideScalar(d || 1);
    f.facing = Math.atan2(n.x, n.z);
    const speed = c.setY(0).length();
    const pulled = speed * T.inside.guardian.tearPerMetre;
    b.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    const ease = Math.max(0, b.dot(n));
    f.pos.addScaledVector(b, 4 * dt);
    if (d > h.length + 1) f.pos.addScaledVector(n, Math.min(d - h.length, 22 * dt));
    if (d < h.length) h.length = Math.max(5, d);
    if (!input.brace) f.pos.x += this.slide * dt;
    const floor = this.footing(f.pos, dt);
    if (floor < f.pos.y - 0.9) {
      f.release();
      f.state = "air";
      return;
    }
    f.pos.y = floor;
    f.taut = pulled > H.taut ? f.taut + dt : 0;
    let torn = pulled * (1 - 0.4 * ease) * dt;
    if (haul && f.strike <= 0) {
      const caught = f.taut > 0 && f.taut < H.catchTime;
      f.strike = H.haulTime;
      f.strain += (caught ? H.catchStrain : H.haulStrain) * f.rig.strain;
      torn += (caught ? H.catchTear : H.haulTear) * f.rig.haul;
      this.events.push({ type: "haul", who: f.id, at: at.clone(), caught });
    }
    p.tear += torn;
    f.strain = Math.max(
      0,
      f.strain + pulled * H.strain * f.rig.strain * 0.8 * dt - (H.ease + ease * H.easeIn) * dt,
    );
    if (p.tear >= p.toughness) {
      p.tear = p.toughness;
      p.broken = true;
      this.events.push({ type: "rip", plate: p, at: p.box.pos.clone() });
      for (const x of this.fighters)
        if (x.hook?.plate === p) {
          x.release();
          x.state = "ground";
        }
      const s = this.guardian;
      s.set("stagger");
      s.vel.set(0, 0, 0);
      return;
    }
    if (f.strain < 1) return;
    this.events.push({ type: "snap", who: f.id });
    f.health = Math.max(5, f.health - H.snapDamage);
    f.sinceHurt = 0;
    f.vel.copy(n).multiplyScalar(-12).setY(5);
    f.release();
    f.state = "air";
    f.airTime = 0;
  }

  // ---------------------------------------------------------------- defenders

  private think(s: Spirit, dt: number) {
    if (!s.alive) return;
    const K = T.inside[s.kind];
    s.clock += dt;
    if (s.mood === "rise") {
      if (s.clock > 1.2) s.set("drift");
      return;
    }
    let target: Fighter | null = null;
    let d = Number.POSITIVE_INFINITY;
    for (const f of this.fighters) {
      if (!f.alive) continue;
      const far = flat(f.pos, s.pos);
      if (far < d) {
        d = far;
        target = f;
      }
    }
    if (s.mood === "wait") {
      // It lets you come close before it moves. It was here first.
      if (d < (s.kind === "guardian" ? 30 : 22)) s.set("drift");
      else return;
    }
    a.set(0, 0, 0);
    if (target) a.copy(target.pos).sub(s.pos).setY(0).normalize();
    const turnTo = (rate: number) => {
      const want = Math.atan2(a.x, a.z) - s.facing;
      s.facing += Math.atan2(Math.sin(want), Math.cos(want)) * (1 - Math.exp(-rate * dt));
    };
    switch (s.mood) {
      case "drift": {
        turnTo(8);
        s.patience -= dt;
        // Circle like a dancer, keeping its own distance.
        const gap = d - K.near;
        b.copy(a).multiplyScalar(Math.max(-1, Math.min(1, gap * 0.5)));
        b.addScaledVector(c.set(a.z, 0, -a.x), s.turn * (Math.abs(gap) < 4 ? 0.75 : 0.25));
        // Do not crowd each other.
        for (const o of this.spirits)
          if (o !== s && o.alive && o.area === s.area) {
            const e = flat(o.pos, s.pos);
            if (e < 3.5 && e > 0.01)
              b.addScaledVector(c.copy(s.pos).sub(o.pos).setY(0).divideScalar(e), 0.9);
          }
        if (b.lengthSq() > 1) b.normalize();
        s.vel.lerp(b.multiplyScalar(K.speed), 1 - Math.exp(-6 * dt));
        const busy = this.spirits.filter(
          (o) => o.area === s.area && (o.mood === "windup" || o.mood === "attack"),
        ).length;
        if (target && s.patience <= 0 && busy < T.inside.attackers && d < K.near + 7) {
          s.move =
            s.kind === "singer"
              ? "shot"
              : s.kind === "dancer"
                ? "lunge"
                : d > 11 || this.rand() < 0.35
                  ? "leap"
                  : this.rand() < 0.5
                    ? "lunge"
                    : "sweep";
          s.combo = s.kind === "guardian" && s.bare ? 2 : s.kind === "guardian" ? 1 : 0;
          s.set("windup");
          this.events.push({ type: "warn", spirit: s });
        }
        break;
      }
      case "windup": {
        s.vel.multiplyScalar(Math.exp(-7 * dt));
        turnTo(s.clock < K.windup * 0.75 ? 9 : 1);
        if (s.clock < K.windup * (s.kind === "guardian" && s.bare ? 0.75 : 1)) break;
        s.from.copy(s.pos);
        if (target) s.aim.copy(target.pos);
        s.set("attack");
        if (s.move === "shot" && target) {
          const from = s.box.pos.clone().setY(s.pos.y + 1.9);
          const vel = eye(target, new Vector3()).sub(from).normalize();
          this.shots.push({
            id: this.ids++,
            pos: from,
            vel: vel.multiplyScalar(T.inside.singer.shot),
            life: 3.5,
          });
        }
        break;
      }
      case "attack":
        this.attack(s, K.damage, dt);
        break;
      case "recover":
        s.vel.multiplyScalar(Math.exp(-6 * dt));
        if (s.clock > K.recover) {
          s.patience = (s.kind === "guardian" ? 0.5 : 1.2) + this.rand() * 1.4;
          s.set("drift");
        }
        break;
      case "stagger":
        if (s.pos.y <= this.floorAt(s.pos.x, s.pos.z, s.pos.y) + 0.01)
          s.vel.multiplyScalar(Math.exp(-4 * dt));
        if (s.clock > T.inside.stagger * (s.kind === "guardian" ? 1.7 : 1)) {
          s.patience = 0.5 + this.rand();
          s.set("drift");
        }
        break;
    }
    this.moveSpirit(s, dt);
  }

  private attack(s: Spirit, damage: number, dt: number) {
    const G = T.inside.guardian;
    const big = s.kind === "guardian";
    const strike = (reach: number, front: number) => {
      if (s.hasHit) return;
      for (const f of this.fighters) {
        if (!f.alive || f.safe || Math.abs(f.pos.y - s.pos.y) > 3) continue;
        b.copy(f.pos).sub(s.pos).setY(0);
        if (b.length() > reach) continue;
        b.normalize();
        if (b.x * Math.sin(s.facing) + b.z * Math.cos(s.facing) < front) continue;
        s.hasHit = true;
        this.hurt(f, damage, s.pos);
      }
    };
    const next = () => {
      if (s.combo > 0 && s.move !== "leap") {
        s.combo--;
        s.move = s.move === "lunge" ? "sweep" : "lunge";
        s.set("windup");
        s.clock = T.inside.guardian.windup * 0.45;
      } else s.set("recover");
    };
    switch (s.move) {
      case "shot":
        if (s.clock > 0.3) s.set("recover");
        break;
      case "lunge": {
        const time = big ? 0.5 : 0.36;
        s.vel
          .set(Math.sin(s.facing), 0, Math.cos(s.facing))
          .multiplyScalar(T.inside.dancer.dash * (big ? 1.15 : 1));
        strike(big ? 3.4 : 2.2, -0.2);
        if (s.clock > time) {
          s.vel.multiplyScalar(0.25);
          next();
        }
        break;
      }
      case "sweep":
        // A full turn: the blade passes everything around it.
        s.facing += dt * 15 * s.turn;
        s.vel.multiplyScalar(Math.exp(-3 * dt));
        if (s.clock > 0.08) strike(G.reach, -1);
        if (s.clock > 0.42) next();
        break;
      case "leap": {
        const k = Math.min(1, s.clock / G.leap);
        a.lerpVectors(s.from, s.aim, k);
        s.pos.x = a.x;
        s.pos.z = a.z;
        s.pos.y = CHAMBER.top + Math.sin(k * Math.PI) * 9;
        s.vel.set(0, 0, 0);
        if (k < 1) break;
        strike(4, -1);
        this.rings.push({
          id: this.ids++,
          at: s.pos.clone(),
          radius: 3,
          max: G.ring,
          damage: damage * 0.7,
        });
        this.events.push({ type: "land", at: s.pos.clone(), size: 26 });
        s.set("recover");
        break;
      }
    }
  }

  private moveSpirit(s: Spirit, dt: number) {
    if (s.move === "leap" && s.mood === "attack") return;
    // Nothing under its feet any more: it drops, whatever it was doing.
    if (s.kind !== "guardian" && this.floorAt(s.pos.x, s.pos.z, s.pos.y) < s.pos.y - 1.6)
      if (s.mood !== "stagger") s.set("stagger");
    const free = s.mood === "stagger";
    a.copy(s.pos).addScaledVector(s.vel, dt);
    const slides = s.kind !== "guardian";
    if (slides) a.x += this.slide * (free ? 1 : 0.35) * dt;
    const ground = this.floorAt(a.x, a.z, s.pos.y);
    if (s.kind === "guardian") {
      const r = Math.hypot(a.x - CHAMBER.x, a.z - CHAMBER.z);
      const max = CHAMBER.radius - 3;
      if (r > max) {
        a.x = CHAMBER.x + ((a.x - CHAMBER.x) * max) / r;
        a.z = CHAMBER.z + ((a.z - CHAMBER.z) * max) / r;
      }
      s.pos.copy(a).setY(CHAMBER.top);
      return;
    }
    // On its feet it never steps off the edge. Knocked off balance, it can fall.
    if (!free && ground < s.pos.y - 1.6) {
      s.vel.multiplyScalar(0.2);
      return;
    }
    s.pos.x = a.x;
    s.pos.z = a.z;
    // Off balance they go where they are thrown, so only those on their feet step up.
    const up = free ? ground : this.footing(s.pos, dt);
    if (up > s.pos.y && s.vel.y <= 0) {
      s.pos.y = up;
      s.vel.y = 0;
    } else if (s.pos.y > ground + 0.01 || s.vel.y > 0) {
      s.vel.y -= T.fighter.gravity * dt;
      s.pos.y = Math.max(ground, s.pos.y + s.vel.y * dt);
      if (s.pos.y <= ground) {
        s.vel.y = 0;
        // Defenders are light on their feet. Thrown, they land as hard as anyone.
        if (ground === this.salt?.top)
          this.salt.press(s.pos.x, s.pos.z, T.inside.salt.thrown, true);
      }
    } else {
      s.pos.y = ground;
      s.vel.y = 0;
    }
    if (s.pos.y < -9) this.lose(s);
  }

  private stepShots(dt: number) {
    for (const shot of this.shots) {
      shot.life -= dt;
      shot.pos.addScaledVector(shot.vel, dt);
      if (this.lung?.inside(shot.pos)) shot.life = 0;
      for (const f of this.fighters) {
        if (!f.alive || f.safe || shot.life <= 0) continue;
        if (eye(f, b).sub(shot.pos).length() > 1.1) continue;
        shot.life = 0;
        this.hurt(f, T.inside.singer.damage, shot.pos);
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  private stepRings(dt: number) {
    for (const r of this.rings) {
      const before = r.radius;
      r.radius += T.hit.ringSpeed * 0.6 * dt;
      for (const f of this.fighters) {
        if (!f.alive || f.pos.y > CHAMBER.top + 1.2 || f.lastRing === r.id) continue;
        const d = flat(f.pos, r.at);
        if (d < before - 0.6 || d > r.radius) continue;
        f.lastRing = r.id;
        if (!f.safe) this.hurt(f, r.damage, r.at);
      }
    }
    this.rings = this.rings.filter((r) => r.radius < r.max);
  }
}

const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
