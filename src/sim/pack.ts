/**
 * The small monsters on the shore. They fight by the same rules as the defenders inside the giants
 * (`brawl.ts`). This file says where they come from, when they wake and flee, and what the moves of
 * the hunter do to them. Nobody has to fight them to reach the giant.
 */
import { Vector3 } from "three";
import { Box, random } from "./boxes";
import { Brawl, Brawler, type Build, haul, isOpen, type Mood, reel, taken, turnTo } from "./brawl";
import type { Fighter, Input } from "./fighter";
import { Keelpicker } from "./keelpicker";
import { type Felled, isSmall, type SmallKind, sourceOf } from "./monsters";
import type { Act, Stance } from "./moves";
import { T } from "./tuning";
import type { Move } from "./weapons";
import type { Aim, World } from "./world";

const P = T.pack;
export type PackKind = keyof typeof P.kinds;
const FIRST: PackKind = "small-timber";
const UP = new Vector3(0, 1, 0);

/** All that a picture needs to know of one. */
export interface Figure {
  readonly pos: Vector3;
  readonly facing: number;
  readonly mood: Mood;
  /** Seconds in this mood. */
  readonly age: number;
}

export type PackEvent =
  /** One begins to warn. */
  | { type: "warn"; who: number; at: Vector3 }
  /** A blow met `count` of them, and `felled` of those are down. */
  | {
      type: "hit";
      who: number;
      move: Move;
      at: Vector3;
      weight: number;
      deep: boolean;
      count: number;
      felled: number;
    }
  /** One thrown by a heavy blow knocked another over. */
  | { type: "bowled"; who: number; at: Vector3; felled: boolean }
  /** A rush went past the hunter, who got away in time. */
  | { type: "dodged"; who: number }
  | { type: "caught"; who: number; at: Vector3 };

const BUILDS = new Map<string, { kind: SmallKind; build: Build }>();
for (const [id, numbers] of Object.entries(P.kinds)) {
  const kind = sourceOf(id);
  if (!isSmall(kind)) throw new Error(`No small monster is called ${id}`);
  // No blow takes more than the server believes possible.
  BUILDS.set(id, { kind, build: { ...numbers, wake: P.wake, most: numbers.health / kind.blows } });
}

export class Critter extends Brawler implements Figure {
  readonly box: Box;
  /** Its own place in the group. */
  readonly home: Vector3;
  /** How many more it bowls over while it flies. */
  bowls = 0;
  /** The hunter its rush is meant for. */
  prey: Fighter | null = null;
  /** Its rush was dodged. */
  wasDodged = false;
  /** Who threw it. */
  thrower: Fighter | null = null;
  constructor(
    id: number,
    readonly group: Group,
    at: Vector3,
    turn: 1 | -1,
  ) {
    super(id, group.id, at, turn, group.build);
    this.home = at.clone();
    this.box = new Box("critter", new Vector3(0.8, 0.5, 0.8));
    this.follow();
    this.box.remember();
  }
  follow() {
    this.box.remember();
    this.box.pos.copy(this.pos).setY(this.pos.y + this.box.half.y);
    this.box.quat.setFromAxisAngle(UP, this.facing);
  }
}

/** Where and when a group comes. */
export interface Placing {
  at: Vector3;
  /** Seconds of the hunt. Now when left out. */
  time?: number;
  /** 8 to 12 when left out. */
  count?: number;
  kind?: PackKind;
  /** They come for the hunter at once, wherever they are. */
  hunts?: boolean;
  /** Their rushes hurt nobody. */
  harmless?: boolean;
}

export class Group {
  readonly members: Critter[] = [];
  readonly at: Vector3;
  /** The hunter they fight. */
  foe: Fighter | null = null;
  hasCome = false;
  /** Blows that met them, light and strong, and how many of them fell. */
  readonly blows = { light: 0, strong: 0 };
  felled = 0;
  constructor(
    readonly id: number,
    readonly kind: SmallKind,
    readonly build: Build,
    readonly placing: Placing,
    readonly time: number,
    readonly count: number,
  ) {
    this.at = placing.at.clone().setY(0);
  }
  get standing() {
    return this.members.filter((m) => m.alive);
  }
  get left() {
    if (!this.hasCome) return this.count;
    let n = 0;
    for (const m of this.members) if (m.alive) n++;
    return n;
  }
  /** All of them felled or driven off. */
  get isDone() {
    return this.left === 0;
  }
  /** Those still there run off. */
  leave() {
    this.hasCome = true;
    this.foe = null;
    for (const m of this.members) if (m.alive) m.set("flee");
  }
}

/** A move that carries the hunter to them. */
interface Carry {
  readonly act: Act;
  target: Critter | null;
  readonly to: Vector3;
  readonly from: number;
}
interface Hands {
  carry: Carry | null;
  /** The way an answer that carried the hunter goes on. */
  readonly way: Vector3;
  answered: number;
  /** Seconds until the hunter is steady again after a rush hit. */
  reels: number;
  /** Seconds before the next of them begins to warn. */
  breath: number;
  /** Seconds left in which an answer shields the hunter. */
  shield: number;
  /** The one whose rush was dodged last. */
  dodged: Critter | null;
  /** Moves of its own, in a fight that has none. */
  owns: boolean;
  /** Who was cut in this flight past. */
  readonly passed: Set<Critter>;
  pass: number;
}

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
const away = (from: Vector3, to: Vector3, out: Vector3) => {
  out.set(to.x - from.x, 0, to.z - from.z);
  return out.lengthSq() < 1e-6 ? out.set(0, 0, -1) : out.normalize();
};

export class Pack extends Brawl<Critter> {
  readonly groups: Group[] = [];
  readonly members: Critter[] = [];
  /** What happened in the last step. */
  readonly events: PackEvent[] = [];
  private readonly dice: () => number;
  private readonly people: Fighter[] = [];
  private readonly hands = new Map<number, Hands>();
  private readonly count: Record<string, number> = {};
  private readonly came: Record<string, number> = {};
  private readonly limbs: Box[] = [];
  /** How many of the usual groups have been placed. */
  private usual = 0;
  private gone = 0;
  private readonly side: number;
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

  constructor(
    private readonly world: World,
    seed: number,
    private readonly knock: (f: Fighter, damage: number, from: Vector3, push: number) => void,
  ) {
    super();
    // Dice of their own, so that the giant does what it would do without them.
    this.dice = random((seed ^ 0x5bd1e995) + 77);
    this.side = this.dice() < 0.5 ? 1 : -1;
  }

  /** How many of each kind fell to a hunter in this hunt. */
  get felled(): Felled {
    return { ...this.count };
  }
  get alive() {
    let n = 0;
    for (const m of this.members) if (m.alive) n++;
    return n;
  }

  /** Leaves out the groups that come in every hunt, for whoever places their own. */
  clear() {
    this.usual = Number.POSITIVE_INFINITY;
    this.groups.length = this.members.length = 0;
    this.hands.clear();
    // Those already felled still count toward what one hunt holds.
    for (const id in this.came) this.came[id] = this.count[id] ?? 0;
  }

  /** A group at this spot, from this time on. Null when no more of that kind come in one hunt. */
  place(placing: Placing): Group | null {
    const id = placing.kind ?? FIRST;
    const { kind, build } = BUILDS.get(id)!;
    const [least, most] = P.size;
    const asked = placing.count ?? least + Math.floor(this.dice() * (most - least + 1));
    const count = Math.min(asked, kind.most - (this.came[id] ?? 0));
    if (count <= 0) return null;
    this.came[id] = (this.came[id] ?? 0) + count;
    const group = new Group(this.groups.length, kind, build, placing, placing.time ?? 0, count);
    this.groups.push(group);
    if (group.time <= this.world.time) this.come(group);
    return group;
  }

  private come(group: Group) {
    group.hasCome = true;
    const rises = group.time > 0;
    const turn = this.dice() * Math.PI * 2;
    for (let i = 0; i < group.count; i++) {
      // Spread like seeds in a flower, so that none stands in another.
      const r = P.spread * Math.sqrt((i + 0.5) / group.count);
      const t = turn + i * 2.4;
      const at = new Vector3(group.at.x + Math.sin(t) * r, 0, group.at.z + Math.cos(t) * r);
      const m = new Critter(this.members.length, group, at, this.dice() < 0.5 ? 1 : -1);
      m.facing = turn + i;
      m.patience = 0.3 + this.dice() * 1.5;
      if (rises) {
        m.set("rise");
        m.clock = m.age = -i * 0.06;
      }
      m.follow();
      m.box.remember();
      group.members.push(m);
      this.members.push(m);
    }
  }

  // ---------------------------------------------------------------- where they come

  private populate(dt: number) {
    const me = this.people[0];
    const g = this.world.giant;
    if (this.usual === 0) {
      if (!me) return;
      this.usual = 1;
      this.place({ at: this.beside(me.pos) });
    } else if (this.usual === 1 && this.groups[0]?.isDone) {
      this.gone += dt;
      if (this.gone < P.later) return;
      this.usual = 2;
      const side = (me?.pos.x ?? 0) - g.body.x < 0 ? -1 : 1;
      const z = Math.min(
        T.field.town - 40,
        Math.max(g.body.z + P.clear + 30, (me?.pos.z ?? 0) + P.shore),
      );
      const x = Math.max(-150, Math.min(150, g.body.x + side * P.out));
      this.place({ at: this.free(new Vector3(x, 0, z)), time: this.world.time });
    }
  }

  /** Beside the straight way from here to the giant, on the side that way does not bend to. */
  private beside(from: Vector3) {
    const g = this.world.giant.body;
    const way = away(from, g, new Vector3());
    const across = new Vector3(-way.z, 0, way.x);
    const off = from.x - g.x;
    // Far out it is the outer side. Nearer the middle, where paths bend outward, the inner one.
    const outer =
      Math.abs(off) < 1 ? this.side : Math.abs(off) > 40 ? Math.sign(off) : -Math.sign(off);
    if (across.x * outer < 0) across.negate();
    const at = from.clone().addScaledVector(way, P.ahead).addScaledVector(across, P.beside).setY(0);
    // Far enough from the giant that there is time to fight them before it comes.
    const room = flat(at, g);
    if (room < P.clear) at.addScaledVector(away(g, at, a), P.clear - room);
    return this.free(at);
  }
  /** Not under a pier. */
  private free(at: Vector3) {
    const g = this.world.giant;
    if (g instanceof Keelpicker)
      for (const pier of g.piers) {
        const x = at.x - pier.at.x;
        if (Math.abs(x) < 16 && Math.abs(at.z - pier.at.z) < 26)
          at.x = pier.at.x + (x < 0 ? -16 : 16);
      }
    return at;
  }

  // ---------------------------------------------------------------- every step

  step(dt: number) {
    const { world } = this;
    this.events.length = 0;
    this.people.length = 0;
    for (const f of world.fighters) if (f.driver === "person") this.people.push(f);
    this.populate(dt);
    if (!this.groups.length) return;
    this.isGathered = false;
    for (const group of this.groups) {
      if (!group.hasCome) {
        if (world.time >= group.time) this.come(group);
        else continue;
      }
      if (group.left) this.watch(group);
    }
    for (const m of this.members) {
      if (m.mood === "gone") continue;
      if (m.mood === "fall") this.lie(m, dt);
      else if (m.mood === "flee") this.flee(m, dt);
      else this.think(m, dt);
      if (m.bowls > 0) this.bowl(m);
      m.follow();
    }
    for (const f of this.people) this.pass(f);
  }

  /** The hunt is over. */
  end(dt: number) {
    this.events.length = 0;
    for (const group of this.groups) if (group.left) group.leave();
    for (const m of this.members) {
      if (m.mood === "fall") this.lie(m, dt);
      else if (m.mood === "flee") this.flee(m, dt);
    }
  }

  private isGathered = false;
  /** What of the giants is near the ground. */
  private gather() {
    if (this.isGathered) return;
    this.isGathered = true;
    this.limbs.length = 0;
    for (const box of this.world.giant.parts) this.addLimb(box);
    for (const f of this.world.friends) for (const box of f.parts) this.addLimb(box);
  }
  private addLimb(box: Box) {
    if (box.pos.y - Math.max(box.half.x, box.half.y, box.half.z) < 8) this.limbs.push(box);
  }
  /** Distance on the ground to the nearest limb, up to `most`. */
  private limb(p: Vector3, most: number) {
    let least = most;
    for (const box of this.limbs) {
      const { half } = box;
      if (flat(box.pos, p) - half.length() > least) continue;
      box.toLocal(c.set(p.x, 1, p.z), c);
      const y = Math.abs(c.y) - half.y;
      const x = Math.abs(c.x) - half.x;
      const z = Math.abs(c.z) - half.z;
      least = Math.min(least, Math.hypot(Math.max(0, x), Math.max(0, y), Math.max(0, z)));
    }
    return least;
  }

  private watch(group: Group) {
    if (this.isTrodden(group)) {
      group.leave();
      return;
    }
    const { foe } = group;
    if (foe && (!foe.alive || foe.driver !== "person" || !this.stays(group, foe))) group.foe = null;
    if (group.foe) return;
    for (const f of this.people)
      if (f.alive && f.state === "ground" && (group.placing.hunts || this.rouses(group, f))) {
        group.foe = f;
        return;
      }
  }
  /** The giant steps near. */
  private isTrodden(group: Group) {
    this.gather();
    for (const m of group.members) {
      if (!m.alive) continue;
      if (this.limb(m.pos, P.shy) < P.shy) return true;
      for (const r of this.world.rings) if (flat(r.at, m.pos) < r.max) return true;
    }
    return false;
  }
  private stays(group: Group, f: Fighter) {
    if (group.placing.hunts) return true;
    if (f.onGiant || f.state === "swing") return false;
    // They follow a while, and give up when the hunter leaves them behind.
    const d = flat(f.pos, group.at);
    if (d < P.leash) return true;
    return d < P.leash * 2 && group.members.some((m) => m.alive && flat(m.pos, f.pos) < 14);
  }
  /** Whoever walks up to them or stops beside them. Whoever runs past is left alone. */
  private rouses(group: Group, f: Fighter) {
    const d = flat(f.pos, group.at);
    if (d > group.build.wake) return false;
    if (d < P.spread + 1) return true;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    if (speed < T.fighter.quiet + 1) return true;
    const x = group.at.x - f.pos.x;
    const z = group.at.z - f.pos.z;
    // Running: only when the way leads into their middle.
    return f.vel.x * x + f.vel.z * z > 0 && Math.abs(f.vel.x * z - f.vel.z * x) / speed < P.spread;
  }

  private lie(m: Critter, dt: number) {
    m.clock += dt;
    m.age += dt;
    this.slide(m, dt);
    if (m.clock > P.lie) m.set("gone");
  }
  private flee(m: Critter, dt: number) {
    m.clock += dt;
    m.age += dt;
    away(this.world.giant.body, m.pos, a);
    turnTo(m, 10, dt, a);
    m.vel.lerp(a.multiplyScalar(m.build.speed * 1.6), 1 - Math.exp(-8 * dt));
    m.pos.addScaledVector(m.vel, dt).setY(0);
    if (m.clock > P.flee) m.set("gone");
  }
  private slide(m: Critter, dt: number) {
    if (m.pos.y <= 0.01) m.vel.multiplyScalar(Math.exp(-4 * dt));
    m.pos.x += m.vel.x * dt;
    m.pos.z += m.vel.z * dt;
    if (m.pos.y > 0 || m.vel.y > 0) {
      m.vel.y -= T.fighter.gravity * dt;
      m.pos.y = Math.max(0, m.pos.y + m.vel.y * dt);
      if (m.pos.y === 0) m.vel.y = 0;
    }
  }

  // ---------------------------------------------------------------- their side of the fight

  protected get all() {
    return this.members;
  }
  protected get hunters() {
    if (!this.struck) return this.people;
    this.one[0] = this.struck;
    return this.one;
  }
  protected rand() {
    return this.dice();
  }
  protected floorAt() {
    return 0;
  }
  protected override target(s: Critter) {
    return s.group.foe;
  }
  protected override wakes(_s: Critter, target: Fighter | null) {
    return !!target;
  }
  protected override idle(s: Critter, dt: number) {
    const d = flat(s.pos, s.home);
    if (d < 1.5) {
      s.vel.set(0, 0, 0);
      s.set("wait");
      return true;
    }
    away(s.pos, s.home, a);
    turnTo(s, 8, dt, a);
    s.vel.lerp(a.multiplyScalar(s.build.speed), 1 - Math.exp(-6 * dt));
    return true;
  }
  protected warn(s: Critter) {
    s.prey = s.group.foe;
    s.wasDodged = false;
    if (s.prey) this.events.push({ type: "warn", who: s.prey.id, at: s.pos.clone() });
  }
  protected override mayAttack(s: Critter) {
    // A moment of breath after one was dodged.
    const foe = s.group.foe;
    if (foe && this.of(foe).breath > 0) return false;
    let busy = 0;
    for (const o of this.members) {
      if (o.prey !== s.group.foe || (o.mood !== "windup" && o.mood !== "attack")) continue;
      // One after the other, so that each rush can be read and dodged.
      if (o.mood === "windup" && o.clock < P.between) return false;
      busy++;
    }
    return busy < T.inside.attackers;
  }
  protected override moved(s: Critter) {
    const w = T.field.halfWidth;
    s.pos.x = Math.min(w, Math.max(-w, s.pos.x));
    // Bodies do not stand in the hunter.
    const f = s.group.foe;
    if (!f || f.pos.y > 1.5 || f.dodge > 0) return;
    const d = flat(s.pos, f.pos);
    if (d < 1.3) s.pos.addScaledVector(away(f.pos, s.pos, a), 1.3 - d);
  }
  protected hurt(f: Fighter, damage: number, from: Vector3) {
    // They cost time. The hunt itself is only lost to the giant.
    this.knock(f, Math.max(0, Math.min(damage, f.health - P.spare)), from, P.push);
    const h = this.of(f);
    h.dodged = null;
    h.reels = P.reels;
  }
  protected override strike(s: Critter, reach: number, front: number) {
    const f = s.prey;
    if (!f || s.hasHit) return;
    const h = this.of(f);
    const isFree = !s.group.placing.harmless && (f.state === "ground" || f.state === "air");
    if (isFree && !h.carry && h.shield <= 0 && !s.wasDodged) {
      // Only the one it went for.
      this.struck = f;
      super.strike(s, reach, front);
      this.struck = null;
    }
    if (s.hasHit || s.wasDodged || s.clock < 0.1) return;
    // Past the hunter, or through where they stood: the moment to answer is now.
    const along =
      (f.pos.x - s.pos.x) * Math.sin(s.facing) + (f.pos.z - s.pos.z) * Math.cos(s.facing);
    if (along < 0 || (f.safe && flat(f.pos, s.pos) < reach + 2)) this.dodged(s, f);
  }
  private dodged(s: Critter, f: Fighter) {
    if (s.wasDodged || !f.alive || f.sinceHurt < 0.5) return;
    if (!f.moves.hasLeapt || flat(f.pos, s.pos) > P.answer) return;
    s.wasDodged = true;
    f.moves.missed();
    const h = this.of(f);
    h.dodged = s;
    h.breath = P.breath;
    this.events.push({ type: "dodged", who: f.id });
  }
  private struck: Fighter | null = null;
  private readonly one: Fighter[] = [];
  protected override next(s: Critter) {
    super.next(s);
    const f = s.prey;
    s.prey = null;
    if (f && s.hasHit) {
      // It got its bite and hops back out of reach.
      s.vel.copy(away(f.pos, s.pos, a)).multiplyScalar(P.bounce);
      return;
    }
    if (!f?.alive) return;
    // It rushed past and lies open for a moment.
    s.set("stagger");
    s.isOpen = true;
    s.clock = s.build.stagger - s.build.recover;
    this.dodged(s, f);
  }

  // ---------------------------------------------------------------- the hunter's side

  private of(f: Fighter) {
    let h = this.hands.get(f.id);
    if (!h) {
      h = {
        carry: null,
        way: new Vector3(),
        answered: 0,
        shield: 0,
        breath: 0,
        reels: 0,
        dodged: null,
        owns: false,
        passed: new Set(),
        pass: -1,
      };
      this.hands.set(f.id, h);
    }
    return h;
  }

  /** The nearest one within `far`. */
  nearest(p: Vector3, far: number): Critter | null {
    let best: Critter | null = null;
    let least = far;
    for (const m of this.members) {
      if (!m.alive) continue;
      const d = flat(m.pos, p);
      if (d < least) {
        least = d;
        best = m;
      }
    }
    return best;
  }
  /** True while a group fights this hunter. */
  fights(f: Fighter) {
    for (const g of this.groups) if (g.foe === f && g.left) return true;
    return false;
  }

  /** The one a hook would catch, when it comes before `other`. */
  aimAt(from: Vector3, dir: Vector3, range: number, assist: number, other: Aim | null) {
    if (!assist || from.y > 8 || !this.members.length) return other;
    if (this.world.outcome !== "fighting") return other;
    let best: Critter | null = null;
    let least: number = P.assist;
    let far = 0;
    for (const m of this.members) {
      if (!m.alive) continue;
      a.copy(m.box.pos).sub(from);
      const d = a.length();
      if (d > Math.min(range, P.hook) || (other && d > other.distance)) continue;
      const angle = a.divideScalar(d || 1).angleTo(dir);
      // Against the giant behind it, or before the fight began, only a throw at it counts.
      if (angle >= least) continue;
      if ((other || !m.group.foe) && angle * d > (other ? 1 : 2.5)) continue;
      least = angle;
      best = m;
      far = d;
    }
    if (!best) return other;
    const aim: Aim = {
      box: best.box,
      plate: null,
      face: { axis: 2, sign: 1 },
      point: best.box.pos.clone(),
      distance: far,
    };
    return aim;
  }

  /** A hook landed. True when it caught one of them. */
  caught(f: Fighter) {
    const box = f.hook!.box;
    if (box.name !== "critter") return false;
    const m = this.members.find((x) => x.box === box);
    if (m?.alive) {
      m.group.foe ??= f;
      m.bowls = 0;
      haul(m, f.pos);
      this.events.push({ type: "caught", who: f.id, at: m.box.pos.clone() });
      f.facing = Math.atan2(m.pos.x - f.pos.x, m.pos.z - f.pos.z);
    }
    if (f.state === "swing" || f.state === "zip") f.letGo();
    else f.release();
    return true;
  }

  /** Those a sweep meets, the nearest first. */
  private met(f: Fighter, look: Vector3, reach: number, most: number, width: number = P.width) {
    b.set(look.x, 0, look.z).normalize();
    const found: Critter[] = [];
    for (const m of this.members) {
      if (!m.alive || f.pos.y - m.pos.y > 4) continue;
      const d = flat(m.pos, f.pos);
      if (d > reach) continue;
      if (d > 1.8 && away(f.pos, m.pos, a).dot(b) < width) continue;
      found.push(m);
    }
    found.sort((p, q) => flat(p.pos, f.pos) - flat(q.pos, f.pos));
    if (found.length) found.length = Math.min(found.length, most, found[0].group.kind.atOnce);
    return found;
  }

  /** True when it fell. */
  private wound(f: Fighter, m: Critter, damage: number, from: Vector3, heavy: boolean) {
    m.group.foe ??= f;
    m.health -= taken(m, damage);
    away(from, m.pos, a);
    if (m.health > 1e-6) {
      reel(m, a, heavy);
      return false;
    }
    m.health = 0;
    m.group.felled++;
    const { id } = m.group.kind;
    this.count[id] = (this.count[id] ?? 0) + 1;
    m.set("fall");
    m.vel
      .copy(a)
      .multiplyScalar(heavy ? (m.build.throw ?? 17) : 8)
      .setY(heavy ? 5 : 6);
    return true;
  }

  private tell(f: Fighter, move: Move, m: Critter, weight: number, deep: boolean) {
    const e = {
      type: "hit" as const,
      who: f.id,
      move,
      at: m.box.pos.clone().setY(m.box.pos.y + 0.4),
      weight,
      deep,
      count: 0,
      felled: 0,
    };
    m.group.blows[move === "quick" ? "light" : "strong"]++;
    this.events.push(e);
    return e;
  }

  /** A blow of the hunter lands. True when it met one of them. */
  lands(f: Fighter, act: Act, look: Vector3): boolean {
    if (!this.members.length || f.on || act.move === "wrench") return false;
    if (act.move === "dive") return this.scatter(f, act);
    if (act.move === "heavy") return this.hurl(f, act, look);
    const isAnswer = act.move === "counter";
    const h = this.of(f);
    if (h.answered === act.id) look = h.way;
    const met = this.met(
      f,
      look,
      P.reach + (isAnswer ? 2 : 0),
      Infinity,
      isAnswer ? -0.3 : P.width,
    );
    if (!met.length) return false;
    const first = met[0];
    f.facing = Math.atan2(first.pos.x - f.pos.x, first.pos.z - f.pos.z);
    const e = this.tell(f, act.move, first, act.weight, isAnswer || isOpen(first));
    e.count = met.length;
    for (const m of met) {
      if (this.wound(f, m, isAnswer ? P.strong : P.light, f.pos, isAnswer)) e.felled++;
      // An answer knocks them over where they stand, within reach of the next blow.
      else if (isAnswer) m.vel.multiplyScalar(0.15);
    }
    return true;
  }

  /** One flies into the others. */
  private hurl(f: Fighter, act: Act, look: Vector3) {
    const [m] = this.met(f, look, P.reach + 1, 1);
    if (!m) return false;
    f.facing = Math.atan2(m.pos.x - f.pos.x, m.pos.z - f.pos.z);
    const e = this.tell(f, "heavy", m, act.weight, true);
    e.count = 1;
    const way = away(f.pos, m.pos, new Vector3());
    // Toward one that stands behind it.
    let best = 0.5;
    const aim = way.clone();
    for (const o of this.members) {
      if (o === m || !o.alive || flat(o.pos, m.pos) > 12) continue;
      const k = away(m.pos, o.pos, a).dot(way);
      if (k > best) {
        best = k;
        aim.copy(a);
      }
    }
    const from = m.pos.clone().sub(aim);
    // Half a wind-up is enough for all it can take.
    const share = Math.min(1, Math.max(0, (act.weight - 0.5) * 4));
    if (this.wound(f, m, P.light + (P.strong - P.light) * share, from, true)) e.felled++;
    m.thrower = f;
    m.bowls = m.group.kind.atOnce - 1;
    return true;
  }
  private bowl(m: Critter) {
    if (Math.hypot(m.vel.x, m.vel.z) < 6 || (m.mood !== "stagger" && m.mood !== "fall")) {
      m.bowls = 0;
      return;
    }
    const f = m.thrower;
    if (!f) return;
    for (const o of this.members) {
      if (o === m || !o.alive || o.bowls > 0 || flat(o.pos, m.pos) > P.bowl) continue;
      if (o.mood === "stagger" && o.age < 0.5) continue;
      const felled = this.wound(f, o, P.strong, m.pos, true);
      this.events.push({ type: "bowled", who: f.id, at: o.box.pos.clone(), felled });
      o.vel.multiplyScalar(0.45);
      if (--m.bowls <= 0) return;
    }
  }

  private scatter(f: Fighter, act: Act) {
    if (f.pos.y > 2) return false;
    const met = this.members
      .filter((m) => m.alive && flat(m.pos, f.pos) < P.scatter)
      .sort((p, q) => flat(p.pos, f.pos) - flat(q.pos, f.pos));
    if (!met.length) return false;
    const e = this.tell(f, "dive", met[0], act.weight, true);
    const { atOnce } = met[0].group.kind;
    e.count = Math.min(atOnce, met.length);
    for (const [i, m] of met.entries()) {
      if (i < atOnce) {
        if (this.wound(f, m, P.strong, f.pos, true)) e.felled++;
        else m.vel.multiplyScalar(0.25);
      } else {
        m.group.foe ??= f;
        reel(m, away(f.pos, m.pos, a), true);
        m.vel.multiplyScalar(0.6);
      }
    }
    return true;
  }

  /** Cut in flight past them. */
  private pass(f: Fighter) {
    if (!f.moves.isOut || f.pos.y > 6) return;
    const h = this.of(f);
    if (h.pass !== f.moves.passes) {
      h.pass = f.moves.passes;
      h.passed.clear();
    }
    for (const m of this.members) {
      if (!m.alive || h.passed.has(m) || flat(m.pos, f.pos) > P.reach) continue;
      if (h.passed.size >= m.group.kind.atOnce) return;
      h.passed.add(m);
      f.moves.passCut(f.vel.length());
      const e = this.tell(f, "pass", m, f.cutter.pass.weight, true);
      e.count = 1;
      if (this.wound(f, m, P.strong, f.pos, true)) e.felled++;
    }
  }

  /** A move begins. True when it is meant for them, and the giant has no say in it. */
  begins(f: Fighter, act: Act, look: Vector3) {
    if (!this.members.length) return false;
    const h = this.of(f);
    h.carry = null;
    if (h.reels > 0) {
      f.moves.spend();
      return true;
    }
    if (act.move === "counter") {
      if (f.state !== "ground" && f.pos.y > 3) return false;
      const dodged = h.dodged?.alive && flat(h.dodged.pos, f.pos) < P.answer ? h.dodged : null;
      const target = dodged ?? this.met(f, look, P.answer, 1, 0.5)[0] ?? null;
      if (!target || (!dodged && !target.group.foe)) return false;
      h.dodged = null;
      f.dodge = 0;
      h.shield = act.isClose ? P.shield : 0;
      h.carry = { act, target, to: new Vector3(), from: f.pos.y };
      return true;
    }
    if (act.move === "dive") {
      // Only a dive that looks down at them.
      const target = look.y < -0.3 ? this.below(f, look) : null;
      if (!target) return false;
      f.release();
      f.on = null;
      f.state = "air";
      f.dodge = 0;
      // Into the middle of those around it.
      const to = new Vector3();
      let n = 0;
      for (const m of this.members)
        if (m.alive && flat(m.pos, target.pos) < 6) {
          to.add(m.pos);
          n++;
        }
      h.carry = { act, target, to: to.divideScalar(n).setY(0), from: f.pos.y };
      return true;
    }
    if (act.move === "quick" || act.move === "heavy") {
      const [m] = this.met(f, look, P.reach + 1, 1);
      if (m && f.state === "ground") {
        f.facing = Math.atan2(m.pos.x - f.pos.x, m.pos.z - f.pos.z);
        f.vel.addScaledVector(away(f.pos, m.pos, a), 4);
      }
    }
    return false;
  }
  /** The one a dive from here comes down on. */
  private below(f: Fighter, look: Vector3) {
    let best: Critter | null = null;
    let least = 0.6;
    for (const m of this.members) {
      if (!m.alive) continue;
      a.copy(m.pos).sub(f.pos);
      const d = a.length();
      if (d > f.cutter.dive.far) continue;
      const angle = a.divideScalar(d || 1).angleTo(look) * Math.min(1, d / 20);
      if (angle < least) {
        least = angle;
        best = m;
      }
    }
    return best;
  }

  /**
   * After the moves of this step were read. In a fight without moves they are read here. True when
   * a move meant for them carried the hunter.
   */
  steer(f: Fighter, input: Input, hasMoves: boolean, leap: boolean, dt: number) {
    if (!this.members.length || this.world.outcome !== "fighting") return false;
    const h = this.of(f);
    const { moves } = f;
    h.shield -= dt;
    h.breath -= dt;
    if (h.reels > 0) {
      h.reels -= dt;
      if (input.strike || moves.act || moves.isOut) moves.spend();
    }
    if (!hasMoves) this.own(f, h, input, leap, dt);
    const k = h.carry;
    if (!k) return false;
    const { act } = k;
    if (moves.act !== act || !act.isCarried) {
      h.carry = null;
      return false;
    }
    const isDive = act.move === "dive";
    // A dive comes down where it was aimed.
    if (!isDive && k.target?.alive) k.to.copy(k.target.pos).setY(0);
    if (!isDive) {
      away(f.pos, k.to, h.way);
      k.to.addScaledVector(h.way, -Math.min(2.2, flat(f.pos, k.to)));
    }
    a.copy(k.to).sub(f.pos);
    const d = a.length();
    const speed = isDive ? f.cutter.dive.speed : f.cutter.counter.speed;
    if (Math.hypot(a.x, a.z) > 0.1) f.facing = Math.atan2(a.x, a.z);
    if (d > speed * dt) {
      f.vel.copy(a).multiplyScalar(speed / d);
      f.pos.addScaledVector(f.vel, dt);
      if (isDive) f.airTime += dt;
      return true;
    }
    f.pos.copy(k.to).setY(0);
    f.vel.set(0, 0, 0);
    f.state = "ground";
    f.links = 0;
    f.left = null;
    h.carry = null;
    h.answered = act.id;
    const landed = moves.arrive(k.from);
    if (landed) this.land(f, landed, input.look);
    return true;
  }

  private land(f: Fighter, act: Act, look: Vector3) {
    if (!this.lands(f, act, look))
      this.world.events.push({ type: "whiff", who: f.id, move: act.move, at: f.pos.clone() });
  }

  /** True while the moves of this hunter are read here, in a fight that has none of its own. */
  owns(f: Fighter) {
    if (!this.members.length || this.world.outcome !== "fighting") return false;
    return !!this.hands.get(f.id)?.owns || this.isNear(f);
  }
  private isNear(f: Fighter) {
    if (f.hook || (f.state !== "ground" && f.state !== "air")) return false;
    if (this.fights(f)) return true;
    return !!this.nearest(f.pos, f.pos.y < 4 ? P.reach + 4 : P.scatter * 2);
  }
  private own(f: Fighter, h: Hands, input: Input, leap: boolean, dt: number) {
    const { moves } = f;
    const isNear = !!h.carry || this.isNear(f);
    if (!isNear && !moves.act) {
      if (h.owns) moves.drop();
      h.owns = false;
      return;
    }
    h.owns = true;
    if (leap && f.state === "ground" && f.dodgeWait <= 0) {
      moves.leapt(false);
      h.carry = null;
    }
    const s = this.stance;
    s.footing = f.state === "air" ? "air" : "firm";
    s.canDive = f.pos.y > T.cut.diveFrom && f.vel.y < 0;
    const landed = moves.step(input.strike, leap, s, dt);
    s.canDive = false;
    if (moves.started && !this.begins(f, moves.started, input.look)) moves.arrive();
    if (landed) this.land(f, landed, input.look);
    // Long enough for the picture to show a heavy blow as one.
    f.strike =
      moves.act && moves.act.move !== "quick" ? moves.busy + (moves.busy ? 0.2 : 0) : moves.busy;
  }
}
