/**
 * The fight in the salt shaft. The hunter flies, clings and cuts with the same moves as outside
 * (`moves.ts`) and hangs on the same cable (`cable.ts`). This file says what those moves meet here.
 */
import { Vector3 } from "three";
import { type Box, type Face, faceNormal, rayBox } from "./boxes";
import { hang, haste, link, tame } from "./cable";
import * as cut from "./cutting";
import type { Fighter, Input } from "./fighter";
import { along, brake, drift, pace, steer, tick, walkOn } from "./footing";
import type { Bud, InsideEvent, Kind, Spirit } from "./inside";
import type { Act } from "./moves";
import {
  CORE,
  LEVELS,
  MOUTH,
  OUTLET,
  PASSAGE,
  type Pillar,
  type Place,
  ROOM,
  Shaft,
  type Solid,
} from "./shaft";
import {
  type Arena,
  GUARDS,
  Guard,
  placeUnder,
  postOf,
  rimOf,
  type Spit,
  spotOn,
  stagger,
  startle,
  think,
  took,
  toss,
} from "./shaft-guards";
import { feelOf, type Stage } from "./stages";
import { T } from "./tuning";
import type { Move } from "./weapons";
import type { Aim, Flow } from "./world";

export type ShaftEvent =
  | cut.CutEvent
  /** The last blow of a chain opened a seam in a guard. */
  | { type: "seam"; who: number; guard: Guard; at: Vector3 }
  /** A guard's shell cracks or comes loose. */
  | { type: "worn"; guard: Guard; to: Stage }
  /** A pillar comes down. `crushed` when a guard was under it. */
  | { type: "shatter"; at: Vector3; crushed: boolean };

/** What the fight needs from the hall around it. */
export interface Host {
  readonly fighters: Fighter[];
  readonly buds: Bud[];
  readonly starts: Vector3[];
  events: InsideEvent[];
  time: number;
  area: number;
}

interface Course {
  guard: Guard | null;
  pillar: Pillar | null;
  /** Where it ends, in the world, or beside a guard. */
  to: Vector3;
  way: Vector3;
  from: number;
  /** The ledge a rise ends on, or the wall. */
  onto: Solid | null;
  path: Vector3[];
  side: Vector3;
  sweep: cut.Sweep | null;
}

/** What the shaft remembers about one hunter. */
interface Hand {
  course: Course | null;
  passed: Map<Guard, number>;
  /** The guard the hook last bit into. */
  bitten: Guard | null;
  /** The guard last cut, and when. */
  last: { guard: Guard; time: number } | null;
  /** The guard whose blow just missed. */
  foe: Guard | null;
  /** The guard whose blow this hunter leapt away from. */
  fled: Guard | null;
  /** Clinging to a flier: where beside it. */
  grip: { guard: Guard; off: Vector3 } | null;
  /** Where a pull ends, the ground there, where the cable lets go, and the way to that. */
  seat: Vector3;
  onto: Solid | null;
  stop: Vector3;
  path: Vector3[];
  /** On the way over an edge. */
  vault: { path: Vector3[]; speed: number } | null;
  /** The side of a guard the pull was aimed at, kept for the whole pull. */
  side: Vector3;
  /** Carried out by the bud, along this path. */
  out: { path: Vector3[]; t: number } | null;
  /** Where the blow that is landing came from. */
  origin: Vector3;
}

const UP = new Vector3(0, 1, 0);
const STILL = new Vector3();
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const n = new Vector3();
const fwd = new Vector3();
const look = new Vector3();
const low = new Vector3();
const src = new Vector3();
const anchor = new Vector3();
const hip = new Vector3();
const n2 = new Vector3();
const probe = new Vector3();
const length = (from: Vector3, path: readonly Vector3[]) => {
  let sum = 0;
  let at = from;
  for (const p of path) {
    sum += at.distanceTo(p);
    at = p;
  }
  return sum;
};
const TURNS = [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI];
const BENDS = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
  [0.7, 0.7],
  [-0.7, 0.7],
];
const right = new Vector3();
const eye = (f: Fighter, out: Vector3) => out.copy(f.pos).setY(f.pos.y + 1.7);
const chest = (f: Fighter, out: Vector3) => out.copy(f.pos).setY(f.pos.y + 1.1);
const S = T.shaft;

export class ShaftFight implements Arena {
  readonly shaft = new Shaft();
  readonly guards: Guard[] = [];
  spits: Spit[] = [];
  private readonly hands = new Map<number, Hand>();
  /** Seconds since the first hunter came in. */
  clock = 0;
  /** The guard shown as next after one fell, and for how long still. */
  herald: { guard: Guard; left: number } | null = null;

  constructor(
    private readonly host: Host,
    readonly rand: () => number,
    make: (kind: Kind, at: Vector3) => Spirit,
    private readonly hurtHost: (f: Fighter, damage: number, from: Vector3 | null) => void,
  ) {
    for (const [breed, home, x, z] of GUARDS) {
      const place = home ? this.shaft.named(home) : null;
      const at = new Vector3(x, place ? place.top : LEVELS[3] + 6, z);
      if (breed === "spitter" && place) rimOf(place, at);
      this.guards.push(
        new Guard(make(breed === "spitter" ? "singer" : "dancer", at), breed, place, at, rand),
      );
    }
  }
  get fighters() {
    return this.host.fighters;
  }
  private emit(e: InsideEvent) {
    this.host.events.push(e);
  }
  private hand(f: Fighter) {
    let h = this.hands.get(f.id);
    if (!h) {
      h = {
        course: null,
        passed: new Map(),
        bitten: null,
        last: null,
        foe: null,
        fled: null,
        grip: null,
        seat: new Vector3(),
        onto: null,
        stop: new Vector3(),
        vault: null,
        path: [],
        side: new Vector3(),
        out: null,
        origin: new Vector3(),
      };
      this.hands.set(f.id, h);
    }
    return h;
  }
  /** Whether this hunter moves by the rules of the shaft. */
  owns(f: Fighter) {
    if (this.host.area === 1 || this.hands.get(f.id)?.out) return true;
    // Whoever comes through the mouth is inside already.
    return (
      this.host.area === 0 &&
      this.host.buds[0].open &&
      f.pos.z < ROOM.front &&
      f.pos.y > ROOM.floor - 1 &&
      Math.abs(f.pos.x) < MOUTH.half - 0.4 &&
      f.pos.y < MOUTH.top - 1.8
    );
  }
  get isOn() {
    return this.host.area === 1;
  }
  isCarried(f: Fighter) {
    return !!this.hands.get(f.id)?.out;
  }
  guardOf(box: Box | null | undefined) {
    return box?.name === "guard" ? (this.guards.find((g) => g.box === box) ?? null) : null;
  }
  /** The guard this hunter cut last, while that is recent. */
  recent(f: Fighter) {
    const last = this.hands.get(f.id)?.last;
    return last?.guard.alive && this.host.time - last.time < 3 ? last.guard : null;
  }
  /** The guard this hunter is fighting now: held, flown to, or cut a moment ago and still near. */
  fighting(f: Fighter) {
    const h = this.hands.get(f.id);
    const now = this.guardOf(f.hook?.box) ?? this.gripped(f) ?? h?.course?.guard;
    if (now?.alive) return now;
    const last = h?.last;
    if (!last?.guard.alive || this.host.time - last.time > 1.5) return null;
    return last.guard.pos.distanceTo(f.pos) < 16 ? last.guard : null;
  }
  rider(g: Guard) {
    return g.rider && this.gripped(g.rider) === g ? g.rider : null;
  }
  gripped(f: Fighter) {
    return f.state === "climb" ? (this.hands.get(f.id)?.grip?.guard ?? null) : null;
  }
  /** A fresh hunter, or one who was knocked away. */
  reset(f: Fighter) {
    const h = this.hand(f);
    h.course = h.grip = h.out = h.fled = h.vault = null;
    h.passed.clear();
    f.on = null;
    f.course = null;
    f.moves.drop();
    f.strike = 0;
  }

  // ---------------------------------------------------------------- the world

  step(dt: number) {
    const { shaft } = this;
    shaft.outlet.isThere = !this.host.buds[1].open;
    if (this.isOn) {
      this.clock += dt;
      if (this.herald) {
        this.herald.left -= dt;
        if (this.herald.left <= 0 || !this.herald.guard.alive) this.herald = null;
      }
      // The fold behind you closes once everybody is in.
      if (!shaft.mouth.isThere) {
        // Company still on the way is carried in after the first.
        for (const f of this.fighters)
          if (f.alive && f.pos.z > ROOM.front - 1 && !this.hand(f).out) this.follow(f);
        if (this.fighters.every((f) => !f.alive || f.pos.z < ROOM.front - 1))
          shaft.mouth.isThere = true;
      }
    }
    shaft.step(dt, (s) => this.isTaken(s));
    for (const c of shaft.dropped) this.emit({ type: "give", at: new Vector3(c.x, c.top, c.z) });
    for (const p of shaft.pillars) {
      if (p.state !== "falls") continue;
      const hit = this.guards.find(
        (g) =>
          g.alive &&
          Math.hypot(g.pos.x - p.home.x, g.pos.z - p.home.z) < S.pillar.reach * 0.7 &&
          p.tip < g.pos.y + g.box.half.y * 2 &&
          p.tip > g.pos.y - 2,
      );
      if (hit) shaft.shatter(p);
    }
    for (const p of shaft.burst) {
      const at = new Vector3(p.home.x, p.tip, p.home.z);
      let crushed = false;
      for (const g of this.guards) {
        if (!g.alive || Math.hypot(g.pos.x - at.x, g.pos.z - at.z) > S.pillar.reach) continue;
        if (at.y < g.pos.y - 3 || at.y > g.pos.y + 5) continue;
        crushed = true;
        this.harm(g, g.toughness * S.crush);
        if (g.alive) stagger(g, 2.6);
      }
      this.emit({ type: "shatter", at, crushed });
    }
    if (!this.isOn) {
      this.spits = [];
      return;
    }
    for (const g of this.guards) {
      think(this, g, dt);
      g.follow();
    }
    this.stepSpits(dt);
  }
  private isTaken(s: Solid) {
    const inside = (p: Vector3) => s.covers(p.x, p.z, 0.8) && p.y < s.max.y && p.y + 2.5 > s.min.y;
    return (
      this.fighters.some((f) => inside(f.pos)) || this.guards.some((g) => g.alive && inside(g.pos))
    );
  }

  private stepSpits(dt: number) {
    for (const s of this.spits) {
      s.life -= dt;
      if (s.isLob) {
        s.vel.y -= T.fighter.gravity * dt;
        s.pos.addScaledVector(s.vel, dt);
        if (s.life > 0) continue;
        s.by.hasHit = false;
        this.landed(s.at, 10);
        this.strike(s.by, s.at, 3.5, S.crust.damage * 0.8);
        this.spent(s.by, s.at);
        continue;
      }
      s.pos.addScaledVector(s.vel, dt);
      if (this.shaft.touching(s.pos, 0) || s.life <= 0) {
        s.life = 0;
        if (s.by.prey && s.near >= 0 && s.pos.distanceTo(s.by.prey.pos) < S.near + 4)
          this.evade(s.by.prey, s.by);
        continue;
      }
      for (const f of this.fighters) {
        if (!f.alive || s.life <= 0) continue;
        const d = chest(f, b).distanceTo(s.pos);
        s.near = Math.min(s.near, d);
        if (d < 1.2 && !f.safe) {
          s.life = 0;
          s.by.hasHit = true;
          this.hurt(f, S.spitter.damage, s.pos);
        } else if (d > s.near + 1 && s.near < S.near && f === s.by.prey) {
          s.near = -1;
          this.evade(f, s.by);
        }
      }
    }
    this.spits = this.spits.filter((s) => s.life > 0);
  }

  warn(g: Guard) {
    this.emit({ type: "warn", spirit: g.spirit });
  }
  landed(at: Vector3, size: number) {
    this.emit({ type: "land", at: at.clone(), size });
  }
  strike(g: Guard, at: Vector3, radius: number, damage: number, isGround = true) {
    for (const f of this.fighters) {
      if (!f.alive || g.hasHit) continue;
      const hit = isGround
        ? Math.hypot(f.pos.x - at.x, f.pos.z - at.z) < radius &&
          f.pos.y > at.y - 2 &&
          f.pos.y < at.y + 3.5
        : chest(f, b).distanceTo(at) < radius + 0.6 || this.gripped(f) === g;
      if (!hit || f.safe) continue;
      g.hasHit = true;
      this.hurt(f, damage, at);
    }
  }
  spent(g: Guard, at: Vector3) {
    const f = g.prey;
    if (!f || g.hasHit || !f.alive) return;
    if (f.pos.distanceTo(at) < S.near + 4 || f.pos.distanceTo(g.pos) < S.near + 4) this.evade(f, g);
  }
  private evade(f: Fighter, g: Guard) {
    // Only who leapt away from this blow may answer it.
    const h = this.hand(f);
    if (!cut.canEvade(f) || h.fled !== g) return;
    h.foe = g;
    h.fled = null;
    cut.evade(this.host.events, f);
  }
  private hurt(f: Fighter, damage: number, from: Vector3) {
    const stood = f.state === "ground";
    this.reset(f);
    this.hurtHost(f, damage, from);
    // On your feet a blow drives you back over the ground. It gives you no flight to cut from.
    if (stood && f.alive) {
      f.state = "ground";
      f.vel.setY(0);
      // Along the wall and back toward the open, never pinned against it.
      const wall = Math.min(
        ROOM.half - Math.abs(f.pos.x),
        f.pos.z - ROOM.back,
        ROOM.front - f.pos.z,
      );
      if (wall < 8) f.vel.normalize().lerp(b.set(-f.pos.x, 0, CORE - f.pos.z).normalize(), 0.7);
      f.vel.setLength(S.knock);
      f.isSliding = true;
    }
  }
  /** The guard whose blow is on its way to this hunter. */
  threat(f: Fighter): Guard | null {
    for (const g of this.guards) {
      if (!g.alive || !g.isComing || g.prey !== f) continue;
      if (g.doing === "shake") return g;
      if (g.breed === "spitter" || g.breed === "flier") {
        if (g.mood === "windup" || g.breed === "flier") return g;
        continue;
      }
      if (g.breed === "shell") {
        if (f.pos.distanceTo(g.pos) < 14) return g;
        continue;
      }
      const r = g.breed === "leaper" ? S.leaper.radius : S.crust.radius;
      if (
        Math.hypot(f.pos.x - g.aim.x, f.pos.z - g.aim.z) < r + 2.5 &&
        Math.abs(f.pos.y - g.aim.y) < 8
      )
        return g;
    }
    for (const s of this.spits)
      if (s.by.prey === f && (s.isLob ? f.pos.distanceTo(s.at) < 7 : s.pos.distanceTo(f.pos) < 30))
        return s.by;
    return null;
  }

  harm(g: Guard, amount: number) {
    if (!g.alive) return;
    const { was, now } = cut.wear(g, amount);
    if (now === "gone") {
      g.tear = g.toughness;
      g.broken = true;
      g.seam = false;
      g.doing = "";
      g.spirit.set("gone");
      g.follow();
      this.emit({ type: "gone", spirit: g.spirit, at: g.box.pos.clone() });
      const next = this.guards
        .filter((o) => o.alive)
        .sort(
          (p, q) => postOf(p) - postOf(q) || p.pos.distanceTo(g.pos) - q.pos.distanceTo(g.pos),
        )[0];
      this.herald = next ? { guard: next, left: S.herald } : null;
      return;
    }
    if (now !== was) this.emit({ type: "worn", guard: g, to: now });
  }
  private drop(f: Fighter) {
    this.hand(f).grip = null;
    f.on = null;
    f.state = "air";
    f.airTime = 0;
    f.vel.set(0, 4, 0);
  }

  // ---------------------------------------------------------------- aiming

  /** What a hook along `dir` would reach. Guards and the bud come before the stone behind them. */
  aimAt(
    from: Vector3,
    dir: Vector3,
    range: number,
    assist: number,
    skip?: Solid | null,
  ): Aim | null {
    const face: Face = { axis: 1, sign: 1 };
    const stone = this.shaft.cast(from, dir, range, face, skip);
    let best: Aim | null = null;
    let least = Infinity;
    const consider = (box: Box, help: number) => {
      const hit: Face = { axis: 2, sign: 1 };
      const t = rayBox(from, dir, box, range, hit);
      if (t >= 0 && (!stone || t < stone.t + 0.5)) {
        if (t - 100 < least) {
          least = t - 100;
          best = { box, plate: null, face: hit, point: box.pos.clone(), distance: t };
        }
        return;
      }
      if (assist <= 0) return;
      c.subVectors(box.pos, from);
      const d = c.length();
      const angle = c.divideScalar(d || 1).angleTo(dir);
      if (d > range || angle > help || angle >= least) return;
      if (!this.sees(from, box)) return;
      least = angle;
      best = { box, plate: null, face: hit, point: this.seenOn(from, box), distance: d };
    };
    for (const g of this.guards) if (g.alive) consider(g.box, assist * 1.3);
    const bud = this.host.buds[1];
    if (bud.open) consider(bud.box, assist * 1.8);
    if (best) return best;
    if (!stone) return null;
    return {
      box: stone.solid.box,
      plate: null,
      face,
      point: from.clone().addScaledVector(dir, stone.t),
      distance: stone.t,
    };
  }
  /** The point of a body that the hook goes into: its middle, or its top when that is hidden. */
  private seenOn(from: Vector3, box: Box) {
    const at = box.pos.clone();
    return this.shaft.clear(from, at, 0.05) ? at : at.setY(at.y + box.half.y * 0.9);
  }
  /** Some part of a body can be seen from here. */
  sees(from: Vector3, box: Box) {
    if (this.shaft.clear(from, box.pos, 0.05)) return true;
    return this.shaft.clear(from, a.copy(box.pos).setY(box.pos.y + box.half.y * 0.9), 0.05);
  }
  /** For the camera: only stone is in the way. */
  sight(from: Vector3, dir: Vector3, range: number): Aim | null {
    const face: Face = { axis: 1, sign: 1 };
    const hit = this.shaft.cast(from, dir, range, face);
    return hit
      ? {
          box: hit.solid.box,
          plate: null,
          face,
          point: from.clone().addScaledVector(dir, hit.t),
          distance: hit.t,
        }
      : null;
  }

  // ---------------------------------------------------------------- the hunter

  person(f: Fighter, input: Input, dt: number) {
    const F = T.fighter;
    const h = this.hand(f);
    const press = tick(f, input, dt);
    if (h.out) {
      this.carry(f, h, dt);
      return;
    }
    if (this.host.area === 0) {
      // The thick air behind the mouth takes the speed of the crossing, so you land at its foot.
      const keep = Math.exp(-S.arrive * dt);
      f.vel.x *= keep;
      f.vel.z *= keep;
      f.vel.y -= F.gravity * dt;
      f.airTime += dt;
      const met = this.shaft.move(f.pos, f.vel, dt, n);
      if (met && n.y > 0) this.land(f, met);
      return;
    }
    fwd.copy(input.look).setY(0);
    if (fwd.lengthSq() < 1e-4) fwd.set(Math.sin(f.facing), 0, Math.cos(f.facing));
    fwd.normalize();
    right.crossVectors(fwd, UP);

    // What the hook or the hands held is gone.
    const held = this.guardOf(f.hook?.box);
    if (held && !held.alive && f.moves.act?.move !== "wrench") {
      if (f.state === "zip" || f.state === "swing") f.letGo();
      else f.release();
    }
    if (h.grip && !h.grip.guard.alive) this.drop(f);
    if (f.hook?.isSet) {
      const g = this.guardOf(f.hook.box);
      if (!g?.alive || g.edge(f.pos, c).distanceTo(f.pos) > f.cutter.reach) f.release();
    }
    if (press.hook && !(f.hook && f.hook.flight > 0)) {
      f.moves.cancel();
      h.course = h.vault = null;
      this.throwHook(f, input);
    }
    if (f.hook && f.hook.flight > 0) {
      f.hook.flight -= dt;
      if (f.hook.flight <= 0) this.hookLands(f, input);
    }
    if (this.cutting(f, h, input, press.dodge, dt)) press.dodge = false;
    f.strike = f.moves.busy;
    if (this.travel(f, h, input, dt) || this.vaulting(f, h, dt)) return;
    switch (f.state) {
      case "ground":
        this.walk(f, input, press.dodge, dt);
        break;
      case "air":
        this.fly(f, input, dt);
        break;
      case "zip":
        this.zip(f, h, input, press.dodge, dt);
        break;
      case "swing":
        this.swing(f, h, input, dt);
        break;
      case "climb":
        this.climb(f, h, input, press.dodge, dt);
        break;
    }
    this.passing(f, h);
    // Who flies into the open way out by themselves is carried on as well.
    if (
      this.host.buds[1].open &&
      f.pos.z < ROOM.back + 2 &&
      Math.abs(f.pos.x) < OUTLET.half &&
      f.pos.y > OUTLET.low - 1 &&
      f.pos.y < OUTLET.high
    )
      this.leave(f, h);
  }

  private flow(f: Fighter, part: Flow) {
    cut.flow(this.host.events, f, part);
  }

  private throwHook(f: Fighter, input: Input) {
    const from = eye(f, new Vector3());
    const own = f.state === "climb" ? this.shaft.of(f.on?.box) : null;
    const seen = this.aimAt(from, input.look, f.rig.range, T.hook.assist, own);
    const near = f.hook ? null : cut.inReach(this.ground, f, input.look);
    // Beside a loose guard the hook goes into it, ready to wrench.
    if (
      near &&
      seen?.box.name !== "bud" &&
      cut.setsHook(near.target, this.guardOf(seen?.box), seen?.distance ?? 0)
    ) {
      f.hook = {
        flight: 0,
        box: near.target.box,
        plate: null,
        local: near.target.box.toLocal(near.at, new Vector3()),
        length: near.at.distanceTo(from),
        hanging: false,
        isSet: true,
      };
      this.emit({ type: "hook", who: f.id, at: near.at, plate: true });
      return;
    }
    if (!seen) {
      this.emit({ type: "miss", who: f.id });
      return;
    }
    if (f.state === "zip" || f.state === "swing") f.letGo();
    f.hook = {
      flight: Math.max(0.01, seen.distance / T.hook.speed),
      box: seen.box,
      plate: null,
      local: seen.box.toLocal(seen.point, new Vector3()),
      length: seen.distance,
      hanging: false,
    };
  }

  private hookLands(f: Fighter, input: Input) {
    const hook = f.hook!;
    const h = this.hand(f);
    hook.flight = 0;
    const at = hook.box.toWorld(hook.local, new Vector3());
    const g = this.guardOf(hook.box);
    const solid = this.shaft.of(hook.box);
    this.emit({ type: "hook", who: f.id, at, plate: !!g });
    if ((g && !g.alive) || (solid && !solid.isThere)) {
      f.release();
      return;
    }
    if (link(f)) this.flow(f, "chain");
    if (g) {
      h.bitten = g;
      startle(this, g, f.pos);
      // The light one comes off its ledge. Everything heavier pulls you in.
      if (g.yields(f.pos)) {
        this.yank(f, g);
        f.release();
        return;
      }
      this.pull(f, h);
      return;
    }
    if (hook.box.name === "bud" || !input.hook) {
      this.pull(f, h);
      return;
    }
    if (f.on) {
      faceNormal(f.on.face, f.on.box, n);
      f.vel.addScaledVector(n, 7);
    }
    if (cut.launch(f, at)) this.flow(f, "launch");
    this.unhold(f, h);
    cut.onCable(f, at);
  }
  private unhold(f: Fighter, h: Hand) {
    f.on = null;
    h.grip = null;
    f.dodge = 0;
  }
  /** Off its ledge and toward you. */
  private yank(f: Fighter, g: Guard) {
    a.subVectors(f.pos, g.pos);
    const dy = a.y;
    a.setY(0);
    const d = a.length();
    const up = dy > 0 ? Math.sqrt(2 * T.fighter.gravity * (dy + 3)) : 9;
    const t =
      (up + Math.sqrt(Math.max(0, up * up - 2 * T.fighter.gravity * dy))) / T.fighter.gravity;
    a.multiplyScalar(Math.min(30, Math.max(0, d - 3) / t) / (d || 1)).setY(up);
    toss(g, a);
    this.hand(f).last = { guard: g, time: this.host.time };
    this.harm(g, 4 * f.rig.haul);
  }
  /** Where the cable leaves the hunter. */
  private hip(p: Vector3, out: Vector3) {
    return out.set(p.x, p.y + 1, p.z);
  }
  /** Whether the cable from a body at `p` to the hook runs through open air. */
  isTaut(p: Vector3, hook: NonNullable<Fighter["hook"]>) {
    const at = hook.box.toWorld(hook.local, anchor);
    const solid = this.shaft.of(hook.box);
    const from = this.hip(p, hip);
    if (solid) {
      // Off the face it sits in.
      faceNormal(this.faceAt(solid, at), solid.box, n2);
      at.addScaledVector(n2, 0.05);
    }
    return this.shaft.clear(from, at, 0.05);
  }

  private pull(f: Fighter, h: Hand) {
    const hook = f.hook!;
    this.unhold(f, h);
    f.state = "zip";
    f.airTime = 0;
    const solid = this.shaft.of(hook.box);
    const g = this.guardOf(hook.box);
    h.onto = null;
    if (solid) {
      const at = hook.box.toWorld(hook.local, new Vector3());
      const seat = this.seatOn(solid, at, f.pos, h.seat);
      h.onto = seat;
      // Straight to the hook, so that the cable stays clear of stone.
      if (seat && seat.stuff !== "floor") this.lipOf(solid, at, f.pos, h.stop);
      else h.stop.copy(h.seat);
      if (seat && this.shaft.open(f.pos, h.seat) && this.cableHolds(f.pos, h.seat, hook))
        h.stop.copy(h.seat);
    } else if (g) {
      h.side.subVectors(this.beside(g, f.pos, h.seat), g.pos);
      h.stop.copy(h.seat);
    } else h.stop.copy(hook.box.pos).setY(hook.box.pos.y - 1);
    h.path = this.straight(f.pos, h.stop, hook);
  }
  /** Whether the cable stays in the open all the way between two spots. */
  private cableHolds(from: Vector3, to: Vector3, hook: NonNullable<Fighter["hook"]>) {
    for (let i = 1; i <= 8; i++)
      if (!this.isTaut(probe.lerpVectors(from, to, i / 8), hook)) return false;
    return true;
  }
  /** The way of a pull: straight, or by one point near the line from which the hook is seen. */
  private straight(from: Vector3, to: Vector3, hook: NonNullable<Fighter["hook"]>) {
    if (this.shaft.open(from, to)) return [to.clone()];
    const dir = to.clone().sub(from);
    const side = new Vector3().crossVectors(dir, UP).normalize();
    for (const r of [1, 2, 3.5, 5])
      for (const k of [0.15, 0.5, 0.85])
        for (const [x, y] of BENDS) {
          const via = from
            .clone()
            .addScaledVector(dir, k)
            .addScaledVector(side, x * r);
          via.y += y * r;
          if (!this.shaft.isOpen(via) || !this.shaft.isWay(from, [via, to])) continue;
          if (this.cableHolds(from, via, hook) && this.cableHolds(via, to, hook))
            return [via, to.clone()];
        }
    // As far along the line as the body gets.
    return [to.clone()];
  }
  /**
   * Where a pull to a point of stone ends: on top of a ledge when that is near, else beside it.
   * Returns the ground it ends on.
   */
  seatOn(s: Solid, at: Vector3, from: Vector3, out: Vector3): Solid | null {
    if (s.stuff === "floor") {
      this.shaft.nearest(at, out);
      out.y = s.top;
      return s;
    }
    // Whatever can be stood on is hooked to get on top of it.
    if (s.place) {
      spotOn(s.place, at, out, 1.6);
      if (at.y < s.min.y + 0.01 && s.stuff !== "salt") {
        const edge = this.outFrom(s.place, at, new Vector3());
        spotOn(s.place, edge, out, 1.6);
      }
      if (s.stuff === "salt") out.set(s.box.pos.x, s.top, s.box.pos.z);
      const under = this.shaft.under(out.x, out.z, out.y, 0.1);
      if (under?.top === out.y && !this.shaft.body(out)) return under;
      out.set(s.box.pos.x, s.top, s.box.pos.z);
      if (!this.shaft.body(out)) return s;
    }
    this.lipOf(s, at, from, out);
    return null;
  }
  /** The spot beside a point of stone where a body can be. */
  private lipOf(s: Solid, at: Vector3, from: Vector3, out: Vector3) {
    if (s.stuff === "pillar") {
      out.copy(s.box.pos).addScaledVector(b.subVectors(from, s.box.pos).setY(0).normalize(), 2.6);
      out.y = Math.max(s.min.y, Math.min(s.max.y - 2.5, at.y - 1));
      return this.shaft.nearest(out, out);
    }
    faceNormal(this.faceAt(s, at), s.box, n);
    out.copy(at).addScaledVector(n, n.y ? 0 : T.cut.off + 0.05);
    out.y = n.y < 0 ? at.y - 2.2 : n.y > 0 ? at.y : at.y - 1;
    if (n.y === 0 && s.place) out.y = Math.max(out.y, Math.min(s.top - 1.6, at.y + 3));
    return this.shaft.nearest(out, out);
  }
  private faceAt(s: Solid, at: Vector3): Face {
    let best: Face = { axis: 0, sign: 1 };
    let least = Infinity;
    for (const axis of [0, 1, 2] as const)
      for (const sign of [-1, 1] as const) {
        const d = Math.abs(at.getComponent(axis) - (sign > 0 ? s.max : s.min).getComponent(axis));
        if (d < least) {
          least = d;
          best = { axis, sign };
        }
      }
    return best;
  }

  private zip(f: Fighter, h: Hand, input: Input, leap: boolean, dt: number) {
    const hook = f.hook;
    if (!hook) {
      f.state = "air";
      return;
    }
    const g = this.guardOf(hook.box);
    const solid = this.shaft.of(hook.box);
    if (solid && !solid.isThere) {
      f.letGo();
      return;
    }
    if (g) {
      this.keepSide(g, h.side, f.pos, h.seat);
      h.path[h.path.length - 1].copy(h.seat);
    }
    const left = f.pos.distanceTo(h.path[h.path.length - 1]);
    a.subVectors(h.path[0], f.pos).normalize();
    if (Math.hypot(a.x, a.z) > 0.1) f.facing = Math.atan2(a.x, a.z);
    f.airTime += dt;
    if (leap && hook.box.name !== "bud") {
      f.moves.cancel();
      cut.leapOff(f, a);
      this.flow(f, "release");
      return;
    }
    const speed = haste(f.vel, a, dt);
    const met = this.shaft.follow(f.pos, f.vel, h.path, speed, dt, n);
    if (!h.path.length) {
      f.vel.copy(a).multiplyScalar(speed);
      this.arrive(f, h, input);
      return;
    }
    if (g && (left < 1 || (met && g.edge(f.pos, b).distanceTo(f.pos) < f.cutter.reach))) {
      // Close enough to fight from here.
      f.vel.copy(a).multiplyScalar(speed);
      this.arrive(f, h, input);
      return;
    }
    if (met) {
      const out = n.clone();
      if (solid && h.onto && left < 6 && this.vault(f, h, h.onto, h.seat)) return;
      f.vel.copy(a).multiplyScalar(speed * 0.5);
      this.touch(f, met, out);
      if (f.state === "zip") f.letGo();
      return;
    }
    f.vel.copy(a).multiplyScalar(speed);
    this.mind(f);
  }
  /** Stone came between the hunter and the hook: the cable lets go. */
  private mind(f: Fighter) {
    if (!f.hook || this.isTaut(f.pos, f.hook)) return false;
    f.moves.cancel();
    f.letGo();
    this.flow(f, "release");
    return true;
  }
  /** The nearest open air beside a place. */
  private outFrom(p: Place, from: Vector3, out: Vector3) {
    const ways: [number, number][] = [
      [p.x0 - 1.2, from.z],
      [p.x1 + 1.2, from.z],
      [from.x, p.z0 - 1.2],
      [from.x, p.z1 + 1.2],
    ];
    ways.sort(
      (m, k) => Math.hypot(m[0] - from.x, m[1] - from.z) - Math.hypot(k[0] - from.x, k[1] - from.z),
    );
    for (const [x, z] of ways) {
      out.set(x, from.y, z);
      if (this.shaft.isOpen(out)) return out;
    }
    return out.copy(from);
  }
  /** Stays on the chosen side of a guard while that side is still good. */
  private keepSide(g: Guard, side: Vector3, from: Vector3, out: Vector3) {
    out.addVectors(g.pos, side);
    const good = g.isAirborne
      ? this.shaft.isOpen(out)
      : this.shaft.floorAt(out.x, out.z, g.pos.y, 0.1) === g.pos.y &&
        Math.abs(side.y) < 0.01 &&
        !this.shaft.body(out);
    if (!good) side.subVectors(this.beside(g, from, out), g.pos);
    return out;
  }
  /** Where to be to fight a guard, coming from `from`. Always a spot with room for a body. */
  private beside(g: Guard, from: Vector3, out: Vector3) {
    const off = new Vector3(from.x - g.pos.x, 0, from.z - g.pos.z);
    if (off.lengthSq() < 0.01) off.set(0, 0, 1);
    off.normalize();
    // Near a wall, come at it from the open side, where there is air behind you.
    const wall = Math.min(ROOM.half - Math.abs(g.pos.x), g.pos.z - ROOM.back, ROOM.front - g.pos.z);
    if (wall < 14) {
      b.set(-g.pos.x, 0, (CORE - g.pos.z) * 0.5).normalize();
      off.lerp(b, Math.min(0.8, (14 - wall) / 8)).normalize();
    }
    const r = g.box.half.x + 1.6;
    if (g.isAirborne) {
      for (const lift of [-0.6, 0.1, 1.5])
        for (const turn of TURNS) {
          out
            .copy(off)
            .applyAxisAngle(UP, turn)
            .multiplyScalar(r + 0.6)
            .add(g.pos);
          out.y = g.pos.y + lift;
          if (this.shaft.isOpen(out, 0.6)) return out;
        }
      return this.shaft.nearest(out.copy(g.pos).addScaledVector(off, r), out);
    }
    // Not squeezed in between the guard and a wall, when there is another side.
    for (const room of [3, 0.4])
      for (const turn of TURNS) {
        out.copy(off).applyAxisAngle(UP, turn).multiplyScalar(r).add(g.pos);
        if (
          this.shaft.floorAt(out.x, out.z, g.pos.y, 0.1) === g.pos.y &&
          !this.shaft.body(out, room)
        )
          return out;
      }
    return this.shaft.nearest(out.copy(g.pos).addScaledVector(off, r), out);
  }

  /** The pull is over. The hunter stays where the body really is. */
  private arrive(f: Fighter, h: Hand, input: Input) {
    const hook = f.hook!;
    const g = this.guardOf(hook.box);
    if (hook.box.name === "bud") {
      this.leave(f, h);
      return;
    }
    const kick = g && cut.arrived(this.ground, f, g, g.edge(f.pos, new Vector3()));
    if (g && kick) {
      this.settle(f, h, g);
      f.hook = hook;
      this.set(f, h, kick, input);
      return;
    }
    const solid = this.shaft.of(hook.box);
    const point = hook.box.toWorld(hook.local, new Vector3());
    f.release();
    f.vel.set(0, 0, 0);
    if (g) {
      if (g.alive) this.settle(f, h, g);
      else this.drop(f);
      return;
    }
    if (!solid) return;
    if (h.onto?.isThere) {
      if (this.shaft.support(f.pos)) {
        this.stand(f);
        return;
      }
      if (this.vault(f, h, h.onto, h.seat)) return;
    }
    const face = this.faceAt(solid, point);
    if (face.axis === 1 || solid.stuff === "pillar" || solid.stuff === "salt") {
      // Under a ledge or at a pillar there is nothing to hold: hang in the air a moment.
      f.state = "air";
      f.airTime = 0;
      f.vel.set(0, 6, 0);
      return;
    }
    this.cling(f, solid, face);
  }
  /** Over an edge onto `to`, along a way tested first. False when there is none. */
  private vault(f: Fighter, h: Hand, onto: Solid, to: Vector3) {
    let path = this.shaft.over(f.pos, to);
    if (!path && onto.place) {
      // From underneath: out to the edge first.
      const side = this.outFrom(onto.place, f.pos, new Vector3());
      const up = this.shaft.over(side, to);
      if (up && this.shaft.open(f.pos, side)) path = [side, ...up];
    }
    path ??= this.shaft.route(f.pos, to);
    if (!path.length) return false;
    f.release();
    this.unhold(f, h);
    f.state = "air";
    f.airTime = 0;
    h.vault = { path, speed: Math.min(T.swing.fast, Math.max(S.vault, length(f.pos, path) / 0.5)) };
    this.flow(f, "vault");
    return true;
  }
  private vaulting(f: Fighter, h: Hand, dt: number) {
    const v = h.vault;
    if (!v) return false;
    if (f.state !== "air" || h.course) {
      h.vault = null;
      return false;
    }
    const met = this.shaft.follow(f.pos, f.vel, v.path, v.speed, dt, n);
    if (v.path.length && !met) return true;
    h.vault = null;
    f.vel.set(0, 0, 0);
    const under = this.shaft.support(f.pos);
    if (under) this.land(f, under);
    return true;
  }
  /** At the end of a flight to a guard: on the ground here, or holding on to a flier. */
  private settle(f: Fighter, h: Hand, g: Guard) {
    f.facing = Math.atan2(g.pos.x - f.pos.x, g.pos.z - f.pos.z);
    f.vel.set(0, 0, 0);
    if (g.flies) {
      const off = f.pos.clone().sub(g.pos);
      h.grip = { guard: g, off };
      g.rider = f;
      g.held.copy(off);
      const face: Face =
        Math.abs(off.x) > Math.abs(off.z)
          ? { axis: 0, sign: off.x > 0 ? 1 : -1 }
          : { axis: 2, sign: off.z > 0 ? 1 : -1 };
      f.on = { box: g.box, face, local: new Vector3() };
      f.state = "climb";
      return;
    }
    if (this.shaft.support(f.pos)) {
      this.stand(f);
      return;
    }
    f.state = "air";
    f.airTime = 0;
    f.vel.set(0, 5, 0);
  }
  private stand(f: Fighter) {
    f.state = "ground";
    f.on = null;
    f.links = 0;
    f.vel.y = 0;
    this.hand(f).grip = null;
  }
  /** Holds on to a face from where the body is. */
  private cling(f: Fighter, s: Solid, face: Face) {
    faceNormal(face, s.box, n);
    const p = f.pos.clone().addScaledVector(n, -T.cut.off);
    f.on = { box: s.box, face, local: s.box.toLocal(p, new Vector3()) };
    f.state = "climb";
    f.vel.set(0, 0, 0);
    f.links = 0;
    if (f.hook && f.hook.flight <= 0) f.release();
  }
  /** Flew into something. */
  private touch(f: Fighter, s: Solid, out: Vector3) {
    if (out.y > 0) {
      this.land(f, s);
      return;
    }
    if (out.y < 0 || s.stuff === "salt" || s.stuff === "pillar") {
      if (f.state !== "air") {
        f.letGo();
        f.vel.multiplyScalar(0.3);
      }
      return;
    }
    // The lip of a ledge: over it and on.
    if (s.place && s.top - f.pos.y < 2.6 && this.overLip(f, s, out)) return;
    const face: Face = out.x
      ? { axis: 0, sign: out.x > 0 ? 1 : -1 }
      : { axis: 2, sign: out.z > 0 ? 1 : -1 };
    f.release();
    this.cling(f, s, face);
  }
  private overLip(f: Fighter, s: Solid, out: Vector3) {
    const to = f.pos.clone().addScaledVector(out, -1.4).setY(s.top);
    to.clamp(s.min, s.max);
    to.x = Math.max(s.min.x + 0.5, Math.min(s.max.x - 0.5, to.x));
    to.z = Math.max(s.min.z + 0.5, Math.min(s.max.z - 0.5, to.z));
    if (this.shaft.body(to)) return false;
    const path = this.shaft.over(f.pos, to);
    if (!path) return false;
    const h = this.hand(f);
    h.course = null;
    return this.vault(f, h, s, to);
  }
  private land(f: Fighter, s: Solid) {
    if (!s.place) {
      // The top of a pillar or a knot: slide off.
      if (f.state !== "air") f.letGo();
      this.shaft.footing(s, f.pos, f.vel, 0.4);
      return;
    }
    f.release();
    this.stand(f);
    this.shaft.press(this.shaft.crustOf(s), T.inside.salt.land);
  }

  /** Someone left behind in the first hall is carried in through the mouth. */
  private follow(f: Fighter) {
    this.reset(f);
    f.release();
    f.state = "zip";
    const to = this.host.starts[1].clone();
    to.x += f.id * 2;
    const gate = new Vector3(0, ROOM.floor + 8, ROOM.front);
    this.hand(f).out = {
      t: 0,
      path: [f.pos.clone(), gate.clone().setZ(gate.z + 6), gate, to.clone().setY(to.y + 3), to],
    };
  }
  /** The bud carries you out through the opening behind it and down to the heart. */
  private leave(f: Fighter, h: Hand) {
    this.reset(f);
    f.release();
    f.state = "zip";
    const end = this.host.starts[2];
    h.out = {
      t: 0,
      path: [
        f.pos.clone(),
        this.host.buds[1].box.pos.clone().setY(this.host.buds[1].box.pos.y - 4),
        ...PASSAGE.map((p) => p.clone().setY(p.y - 1)),
        new Vector3(end.x + 6, 20, PASSAGE[4].z - 2),
        new Vector3(end.x + 4, end.y, end.z - 8),
      ],
    };
  }
  private carry(f: Fighter, h: Hand, dt: number) {
    const out = h.out!;
    out.t += dt / 2.4;
    const k = Math.min(1, out.t) * (out.path.length - 1);
    const i = Math.min(out.path.length - 2, Math.floor(k));
    const u = k - i;
    const P = (j: number) => out.path[Math.max(0, Math.min(out.path.length - 1, j))];
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    const spline = (q0: number, q1: number, q2: number, q3: number) =>
      0.5 *
      (2 * q1 +
        (q2 - q0) * u +
        (2 * q0 - 5 * q1 + 4 * q2 - q3) * u * u +
        (3 * q1 - q0 - 3 * q2 + q3) * u * u * u);
    b.set(
      spline(p0.x, p1.x, p2.x, p3.x),
      spline(p0.y, p1.y, p2.y, p3.y),
      spline(p0.z, p1.z, p2.z, p3.z),
    );
    f.vel.subVectors(b, f.pos).divideScalar(dt);
    f.pos.copy(b);
    f.facing = Math.PI;
    if (out.t < 1) return;
    h.out = null;
    f.pos.copy(out.path[out.path.length - 1]);
    f.vel.set(0, 0, 0);
    f.state = "ground";
    // Whoever is still in the shaft comes along.
    if (f.pos.z < ROOM.back)
      for (const o of this.fighters)
        if (o !== f && o.alive && !this.isCarried(o) && o.pos.z > ROOM.back)
          this.leave(o, this.hand(o));
  }

  private swing(f: Fighter, h: Hand, input: Input, dt: number) {
    const hook = f.hook;
    const solid = this.shaft.of(hook?.box);
    if (!hook || !solid?.isThere) {
      f.letGo();
      return;
    }
    f.airTime += dt;
    if (!input.hook) {
      if (f.airTime < T.swing.tap) this.pull(f, h);
      else {
        f.letGo();
        this.flow(f, "release");
      }
      return;
    }
    const at = hook.box.toWorld(hook.local, new Vector3());
    const keys = steer(input, fwd, right, new Vector3());
    const out = faceNormal(this.faceAt(solid, at), solid.box, new Vector3());
    const was = f.pos.clone();
    hang(f, at, STILL, out, keys, input.dodge, input.brace, 0, dt, T.cut.brisk);
    tame(f.vel, dt);
    if (Math.hypot(f.vel.x, f.vel.z) > 2) f.facing = Math.atan2(f.vel.x, f.vel.z);
    const step = f.pos.clone().sub(was).divideScalar(dt);
    f.pos.copy(was);
    const met = this.shaft.move(f.pos, step, dt, n);
    if (f.pos.distanceTo(at) < 2.6) {
      h.onto = this.seatOn(solid, at, f.pos, h.seat);
      this.arrive(f, h, input);
      return;
    }
    if (this.mind(f) || !met) return;
    const normal = n.clone();
    const into = f.vel.dot(normal);
    if (into < 0) f.vel.addScaledVector(normal, -into);
    if (normal.y > 0) {
      if (input.brace || (f.airTime > 0.5 && at.y < f.pos.y + 3)) this.land(f, met);
      return;
    }
    // Onto the stone when you steer or reel into it. Hands off, you hang against it.
    if (f.airTime > T.fighter.clear && normal.y === 0 && (keys.dot(normal) < -0.5 || input.dodge))
      this.touch(f, met, normal);
  }

  private walk(f: Fighter, input: Input, leap: boolean, dt: number) {
    const F = T.fighter;
    const want = steer(input, fwd, right, new Vector3());
    if (want.lengthSq() > 1) want.normalize();
    if (leap) {
      this.leap(f, want, null);
      return;
    }
    const busy = f.strike > 0 || f.moves.charge > 0;
    walkOn(f, want, input.brace, busy, dt);
    f.vel.y = 0;
    const speed = Math.hypot(f.vel.x, f.vel.z);
    if (speed > 1 && !busy) f.facing = Math.atan2(f.vel.x, f.vel.z);
    for (const g of this.guards) {
      if (!g.alive || g.isAirborne || Math.abs(g.pos.y - f.pos.y) > 2) continue;
      c.subVectors(f.pos, g.pos).setY(0);
      const room = g.box.half.x + 0.5;
      const d = c.length();
      if (d < room && d > 0.01)
        f.vel.addScaledVector(
          c.divideScalar(d),
          Math.min(8, (room - d) * 10) - Math.min(0, f.vel.dot(c)),
        );
    }
    this.shaft.move(f.pos, f.vel, dt, n);
    const under = this.shaft.support(f.pos);
    if (!under) {
      f.state = "air";
      f.airTime = 0;
      return;
    }
    if (speed > F.quiet + 1)
      this.shaft.press(this.shaft.crustOf(under), speed * T.inside.salt.run * dt);
  }

  private leap(f: Fighter, want: Vector3, wall: Vector3 | null) {
    const h = this.hand(f);
    const foe = this.threat(f);
    f.moves.leapt(true, !!foe);
    h.course = h.vault = null;
    h.fled = foe;
    if (f.hook?.isSet) f.release();
    if (foe) {
      // Clear of a blow: a flat bound, ready to come back.
      const way =
        want.lengthSq() > 0.01 ? a.copy(want) : wall ? a.copy(wall) : a.copy(fwd).negate();
      if (wall && way.dot(wall) < 0.3) way.addScaledVector(wall, 1);
      f.vel.copy(way).setY(0).normalize().multiplyScalar(S.flee.out).setY(S.flee.up);
    } else if (wall) {
      // Steering along the wall turns the kick that way.
      f.vel.copy(wall).multiplyScalar(S.kick.out).addScaledVector(want, 5).setY(S.kick.up);
      if (h.grip) f.vel.multiplyScalar(0.6);
    } else f.vel.copy(want).multiplyScalar(T.fighter.run).setY(S.leap);
    this.unhold(f, h);
    if (foe) f.dodge = T.fighter.dodgeTime;
    cut.takeOff(f);
    this.flow(f, "leap");
  }

  private fly(f: Fighter, input: Input, dt: number) {
    const flees = f.moves.isFleeing;
    const keys = steer(input, fwd, right, new Vector3());
    drift(f, input, fwd, right, dt);
    if (flees) brake(f, dt);
    const vx = f.vel.x;
    const vz = f.vel.z;
    const met = this.shaft.move(f.pos, f.vel, dt, n);
    if (!met) return;
    const out = n.clone();
    if (out.y > 0) {
      this.land(f, met);
      return;
    }
    if (out.y < 0 || flees) return;
    const into = -(vx * out.x + vz * out.z);
    const lip = !!met.place && met.top - f.pos.y < 2.6;
    // You catch a wall you fly or steer into.
    if (
      lip
        ? f.airTime > 0.1 && (into > 1 || keys.dot(out) < -0.3)
        : f.airTime > 0.2 && (into > 8 || keys.dot(out) < -0.5)
    )
      this.touch(f, met, out);
  }

  private climb(f: Fighter, h: Hand, input: Input, leap: boolean, dt: number) {
    const on = f.on;
    const want = steer(input, fwd, right, new Vector3());
    if (h.grip) {
      const { guard, off } = h.grip;
      if (leap) {
        this.leap(f, want, off.clone().setY(0).normalize());
        return;
      }
      // The flier only goes where there is room for whoever holds on.
      f.vel.addVectors(guard.pos, off).sub(f.pos).divideScalar(dt);
      this.shaft.move(f.pos, f.vel, dt, n);
      f.vel.set(0, 0, 0);
      f.facing = Math.atan2(-off.x, -off.z);
      return;
    }
    const s = this.shaft.of(on?.box);
    if (!on || !s?.isThere) {
      this.drop(f);
      return;
    }
    const normal = faceNormal(on.face, s.box, new Vector3());
    if (leap) {
      this.leap(f, want, normal);
      return;
    }
    f.facing = Math.atan2(-normal.x, -normal.z);
    if (input.brace) {
      f.vel.set(0, 0, 0);
      return;
    }
    pace(f, along(input, normal, fwd, right, want), normal, dt);
    const next = f.pos.clone().addScaledVector(f.vel, dt);
    // Over the top.
    if (input.y > 0 && s.place && next.y > s.top - 1.6 && this.overLip(f, s, normal)) return;
    if (this.shaft.body(next) && !(next.y < f.pos.y && this.shaft.support(f.pos))) {
      const below = this.shaft.move(next.copy(f.pos), b.copy(f.vel), dt, n);
      if (below && n.y > 0) {
        f.pos.copy(next);
        this.land(f, below);
        return;
      }
      f.vel.set(0, 0, 0);
      return;
    }
    // Is there still wall behind the hands?
    const probe = next
      .clone()
      .addScaledVector(normal, -0.9)
      .setY(next.y + 1);
    const behind = this.shaft.touching(probe, 0.05);
    if (!behind || behind.stuff === "salt" || behind.stuff === "pillar") {
      if (input.y < 0 && next.y < s.min.y) this.drop(f);
      f.vel.set(0, 0, 0);
      return;
    }
    on.box = behind.box;
    const p = next.clone().addScaledVector(normal, -T.cut.off);
    behind.box.toLocal(p, on.local);
    f.pos.copy(next);
  }

  // ---------------------------------------------------------------- cutting

  /** The guards, as the rules of cutting see them. */
  private readonly ground = this.guardsFor(this);
  private guardsFor(fight: ShaftFight): cut.Ground<Guard> {
    return {
      get events() {
        return fight.host.events;
      },
      get targets() {
        return fight.guards;
      },
      held: (f) => this.guardOf(f.hook?.box),
      // Whoever just missed you comes before whoever you cut last.
      last: (f) => {
        const h = this.hand(f);
        if ((f.moves.isClose || f.moves.act?.isClose) && h.foe?.alive) return h.foe;
        return h.last?.guard ?? null;
      },
      isOpen: () => true,
      edge: (g, p, out) => g.edge(p, out),
      seat: (g, from, out) => this.seatBy(g, from, out),
      isClear: (from, _at, g) => this.sees(look.copy(from).setY(from.y + 1.2), g.box),
      air: (f) => f.pos.y - Math.max(ROOM.floor, this.shaft.floorAt(f.pos.x, f.pos.z, f.pos.y)),
      canRise: (f) => this.canRise(f),
      threatens: (f) => !!this.threat(f),
      share: (f, g, move) => g.share(move, this.source(f, move)),
      isBitten: (f, g) => this.hand(f).bitten === g,
      slice: (f, g, amount) => this.slice(f, g, amount),
      holds: (f, g) => f.on?.box === g.box,
      struck: (f, g, move, share) => this.after(f, g, move, share),
      yields: (f, dir) => !!this.pillarAhead(f, dir),
    };
  }

  /** Where a move comes from, which decides what it meets on a guard. */
  private source(f: Fighter, move: Move) {
    const from = move === "counter" || move === "rise" ? this.hand(f).origin : f.pos;
    return src.set(from.x, from.y + 1.1, from.z);
  }

  /** About where a move to a guard ends. Quick, for choosing between guards. */
  private seatBy(g: Guard, from: Vector3, out: Vector3) {
    out.set(from.x - g.pos.x, 0, from.z - g.pos.z);
    const d = out.length();
    const r = Math.min(d, g.box.half.x + 1.6);
    return out.multiplyScalar(r / (d || 1)).add(g.pos);
  }

  /** A guard, a ledge or stone near enough to rise along. */
  private canRise(f: Fighter) {
    for (const g of this.guards)
      if (g.alive && g.edge(f.pos, b).distanceTo(f.pos) < f.cutter.reach + 8) return true;
    for (const s of this.shaft.solids) {
      if (!s.isThere || s.stuff === "floor") continue;
      if (b.copy(f.pos).clamp(s.min, s.max).distanceTo(f.pos) < 14) return true;
    }
    return false;
  }

  /** The body of a guard at `p`, for the camera. One the hunter is inside of does not count. */
  bodyAt(p: Vector3, pad: number, f: Fighter) {
    for (const g of this.guards) {
      if (!g.alive) continue;
      const { pos, half } = g.core;
      const within = (q: Vector3, r: number) =>
        Math.abs(q.x - pos.x) < half.x + r &&
        Math.abs(q.y - pos.y) < half.y + r &&
        Math.abs(q.z - pos.z) < half.z + r;
      if (within(p, Math.min(pad, 0.9)) && !within(chest(f, low), 0.3)) return g.core;
    }
    return null;
  }

  /** The guard a blow would meet. */
  inReach(f: Fighter, dir: Vector3, reach = f.cutter.reach): Guard | null {
    return cut.inReach(this.ground, f, dir, reach)?.target ?? null;
  }
  /** Where a dive, a sweep and a rising cut would carry this hunter now. */
  diveAt(f: Fighter, dir: Vector3) {
    return cut.diveAt(this.ground, f, dir);
  }
  sweepAt(f: Fighter, dir: Vector3) {
    return cut.sweepAt(this.ground, f, dir);
  }
  canDive(f: Fighter) {
    return this.ground.air(f) > T.cut.diveFrom;
  }
  pillarNear(f: Fighter, reach: number = f.cutter.reach): Pillar | null {
    const from = chest(f, c);
    for (const p of this.shaft.pillars) {
      if (p.state !== "hangs") continue;
      b.copy(from).clamp(p.solid.min, p.solid.max);
      if (b.distanceTo(from) <= reach) return p;
    }
    return null;
  }
  /** A hanging pillar under the crosshair, near enough to sweep past. */
  pillarAhead(f: Fighter, dir: Vector3): Pillar | null {
    const from = eye(f, new Vector3());
    for (const p of this.shaft.pillars) {
      if (p.state !== "hangs") continue;
      const to = from.clone().clamp(p.solid.min, p.solid.max);
      to.lerp(p.solid.box.pos, 0.5).sub(from);
      const d = to.length();
      if (d > f.cutter.pass.far || to.divideScalar(d || 1).angleTo(dir) > 0.25) continue;
      if (this.shaft.clear(from, p.solid.box.pos, 2.5)) return p;
    }
    return null;
  }

  private cutting(f: Fighter, h: Hand, input: Input, leap: boolean, dt: number) {
    const was = f.state;
    const used = cut.readMoves(
      this.ground,
      f,
      input,
      leap,
      dt,
      (act) => this.set(f, h, act, input),
      (act) => this.lands(f, h, act, input),
      () => {
        h.course = null;
      },
    );
    // Drawn in from afar to wrench.
    if (was !== "zip" && f.state === "zip") this.pull(f, h);
    return used;
  }

  private course(f: Fighter, guard: Guard | null): Course {
    return {
      guard,
      pillar: null,
      to: new Vector3(),
      way: new Vector3(),
      from: f.pos.y,
      onto: null,
      path: [],
      side: new Vector3(),
      sweep: null,
    };
  }
  private aimCourse(f: Fighter, g: Guard, k: Course) {
    k.side.subVectors(this.beside(g, f.pos, k.to), g.pos);
    return this.shaft.route(f.pos, k.to);
  }
  private loose(f: Fighter, h: Hand) {
    cut.letLoose(f);
    h.grip = null;
  }
  private isBlocked = (p: Vector3) => !this.shaft.isOpen(low.copy(p).setY(p.y - 1.2), 0.8, 2);

  private set(f: Fighter, h: Hand, act: Act, input: Input) {
    h.course = null;
    h.origin.copy(f.pos);
    if (act.move === "quick" || act.move === "heavy") {
      const g = this.inReach(f, input.look);
      if (g && f.state === "ground") f.facing = Math.atan2(g.pos.x - f.pos.x, g.pos.z - f.pos.z);
      return;
    }
    if (act.move === "dive") {
      const g = cut.diveAt(this.ground, f, input.look);
      const k = this.course(f, g);
      cut.plunge(input.look, k.way);
      h.course = k;
      if (g) k.path = this.aimCourse(f, g, k);
      this.loose(f, h);
    } else if (act.move === "pass") {
      const pillar = this.pillarAhead(f, input.look);
      const g = pillar ? null : cut.sweepAt(this.ground, f, input.look);
      if (!pillar && !g) {
        f.moves.arrive();
        return;
      }
      this.sweep(f, h, g, pillar, input);
    } else if (act.move === "counter") {
      const { target: g, stays } = cut.counterAt(this.ground, f, act, input.look);
      const k = this.course(f, g);
      h.course = k;
      if (!g || stays) {
        f.moves.arrive();
        if (f.state === "ground") f.dodge = 0;
        return;
      }
      k.path = this.aimCourse(f, g, k);
      this.loose(f, h);
    } else if (act.move === "rise") {
      h.course = this.riseFor(f, input);
      f.release();
    } else if (act.move === "wrench") {
      const g = this.guardOf(f.hook?.box);
      if (!g) return;
      h.course = this.course(f, g);
      // Kick off, away from the guard and up.
      f.vel.subVectors(f.pos, g.pos).setY(0);
      if (f.vel.lengthSq() < 0.5) f.vel.copy(fwd).negate();
      f.vel.normalize().setY(0.3);
      cut.openWay(f, f.vel, this.isBlocked);
      h.grip = null;
      cut.kickOff(f);
      this.flow(f, "leap");
    }
  }

  /** Lays out a flight past the side of a guard or a pillar. */
  private sweep(f: Fighter, h: Hand, g: Guard | null, pillar: Pillar | null, input: Input) {
    const box = g ? g.box : pillar!.solid.box;
    const k = this.course(f, g);
    k.pillar = pillar;
    const toward = new Vector3(box.pos.x - f.pos.x, 0, box.pos.z - f.pos.z);
    if (toward.lengthSq() < 0.25) toward.copy(fwd);
    toward.normalize();
    const across = new Vector3().crossVectors(toward, UP).normalize();
    const wide = box.half.x;
    const at = box.pos.clone();
    at.y = Math.max(-box.half.y * 0.5, Math.min(box.half.y * 0.5, f.pos.y - at.y)) + at.y;
    const floor = this.shaft.floorAt(at.x, at.z, at.y, 0);
    // Clear of the ground it stands on, also on the way down and out.
    if (Number.isFinite(floor)) at.y = Math.max(at.y, floor + 2.5);
    const keys = steer(input, fwd, right, new Vector3());
    k.sweep = cut.sweepWay(f, input, across, keys, at, wide, this.isBlocked);
    // Past its flank on the side the flight goes on to.
    const off = wide + 1.8;
    const flank = at.clone().addScaledVector(across, off);
    if (this.isBlocked(flank)) flank.copy(at).addScaledVector(across, -off);
    if (this.isBlocked(flank)) flank.copy(at).addScaledVector(toward, -off);
    this.shaft.nearest(flank, flank);
    k.way.copy(across);
    k.to.copy(flank);
    k.side.subVectors(flank, box.pos);
    k.path = this.shaft.route(f.pos, flank);
    h.course = k;
    this.loose(f, h);
  }

  /**
   * Where a rising cut goes. What you look at decides between a guard and a ledge above. With
   * neither there, it goes up along whatever is nearest, or straight up.
   */
  riseFor(f: Fighter, input: Input): Course {
    const g = cut.riseAt(this.ground, f, input.look);
    const ledge = this.ledgeAbove(f, input.look);
    const from = eye(f, new Vector3());
    const off = (p: Vector3) => p.clone().sub(from).normalize().angleTo(input.look);
    const toGuard = g ? off(g.edge(from, new Vector3()).lerp(g.box.pos, 0.5)) : Infinity;
    const toLedge = ledge ? off(ledge.at) : Infinity;
    const k = this.course(f, null);
    if (g && (toGuard <= toLedge || toGuard < 0.5)) {
      k.guard = g;
      // As high as a rise carries outside, so that a dive can follow.
      const high = f.cutter.rise.speed * f.cutter.rise.time * cut.RISE * 0.8;
      this.beside(g, f.pos, k.to);
      k.to.y = Math.max(f.pos.y, g.pos.y) + high;
      // Up and away from it, so that it stays in front and the dive comes in at a slant.
      const back = new Vector3(k.to.x - g.pos.x, 0, k.to.z - g.pos.z).normalize();
      const base = k.to.clone();
      for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
        k.to.copy(base).addScaledVector(b.copy(back).applyAxisAngle(UP, turn), S.rise.out);
        if (this.shaft.isOpen(k.to, 2, 3) && this.shaft.open(f.pos, k.to) && this.sees(k.to, g.box))
          break;
        k.to.copy(base);
      }
      // Clear of whatever is overhead.
      while (k.to.y > f.pos.y + 3 && !this.shaft.open(f.pos, k.to)) k.to.y -= 1;
      if (!this.shaft.open(f.pos, k.to) || !this.shaft.isOpen(k.to)) this.up(f, k.to, high);
    } else if (ledge) {
      k.onto = ledge.solid;
      k.to.copy(ledge.at);
      k.path = ledge.path;
      return k;
    } else this.up(f, k.to, 9);
    k.path = [k.to.clone()];
    return k;
  }
  /** As far straight up as there is air. */
  private up(f: Fighter, out: Vector3, high: number) {
    out.copy(f.pos).setY(f.pos.y + high);
    while (out.y > f.pos.y && !this.shaft.open(f.pos, out)) out.y = Math.max(f.pos.y, out.y - 0.5);
    return out;
  }
  /** The ledge a rising cut from here would end on, and the way there. */
  ledgeAbove(f: Fighter, look: Vector3) {
    let best: { solid: Solid; at: Vector3; path: Vector3[] } | null = null;
    let least = Infinity;
    const lx = look.x;
    const lz = look.z;
    const ll = Math.hypot(lx, lz) || 1;
    for (const s of this.shaft.solids) {
      if (!s.isThere || !s.place || s.stuff === "floor") continue;
      const up = s.top - f.pos.y;
      if (up < 1 || up > S.rise.high) continue;
      const p = s.place;
      const at = spotOn(p, f.pos, new Vector3(), 1.5);
      if (s.stuff === "salt") at.set(s.box.pos.x, s.top, s.box.pos.z);
      const dx = at.x - f.pos.x;
      const dz = at.z - f.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > S.rise.near + 1.5) continue;
      const facing = d > 0.5 ? (dx * lx + dz * lz) / (d * ll) : 1;
      if (facing < -0.2 && d > 4) continue;
      const score = d - facing * 5 + up * 0.3;
      if (score >= least || this.shaft.body(at)) continue;
      const path = this.riseWay(f.pos, at, s);
      if (!path) continue;
      least = score;
      best = { solid: s, at, path };
    }
    return best;
  }
  /** Out from under a ledge, up beside its edge and over it. */
  private riseWay(from: Vector3, at: Vector3, s: Solid) {
    const p = s.place!;
    const side = from.clone();
    const path: Vector3[] = [];
    if (p.x0 - 0.6 < from.x && from.x < p.x1 + 0.6 && p.z0 - 0.6 < from.z && from.z < p.z1 + 0.6) {
      this.outFrom(p, from, side);
      if (side.distanceTo(from) < 0.01) return null;
      path.push(side);
    }
    path.push(side.clone().setY(at.y + 0.8), at.clone().setY(at.y + 0.8), at.clone());
    return this.shaft.isWay(from, path) ? path : null;
  }

  private travel(f: Fighter, h: Hand, input: Input, dt: number) {
    const act = f.moves.act;
    const k = h.course;
    if (!act || !k || f.state !== "air") return false;
    if (act.move === "rise") {
      const left = Math.max(dt, act.time * cut.RISE - act.age + dt);
      // Quick off the mark and slower at the top, over the whole way in the time of the rise.
      const rest = length(f.pos, k.path);
      const ease = 1.5 - Math.min(1, act.age / (act.time * cut.RISE));
      const speed = Math.min(T.swing.most, (rest / left) * ease);
      const met = this.shaft.follow(f.pos, f.vel, k.path, speed, dt, n);
      if (k.guard) f.facing = Math.atan2(k.guard.pos.x - f.pos.x, k.guard.pos.z - f.pos.z);
      if (!cut.isRisen(act) && !met) return true;
      // A long way takes a moment more than the rise.
      if (k.path.length && !met && k.onto?.isThere && !input.strike)
        h.vault = { path: k.path, speed: T.swing.fast * 0.6 };
      h.course = null;
      f.airTime = 0;
      if (input.strike && this.canDive(f)) {
        // Still holding at the top: push off, and the hold becomes a dive from here.
        if (k.guard) f.vel.subVectors(f.pos, k.guard.pos).setY(0.3);
        else f.vel.copy(fwd).negate().setY(0.3);
        cut.openWay(f, f.vel, this.isBlocked).multiplyScalar(12);
        cut.followUp(f);
      } else if (this.shaft.support(f.pos)) {
        f.vel.set(0, 0, 0);
        this.land(f, this.shaft.support(f.pos)!);
      } else if (k.guard?.alive && k.guard.flies && k.guard.pos.distanceTo(f.pos) < 6) {
        this.settle(f, h, k.guard);
      } else f.vel.set(f.vel.x * 0.3, 5, f.vel.z * 0.3);
      return true;
    }
    if (!act.isCarried) return false;
    if (k.sweep) return this.sweeping(f, h, act, k, k.sweep, dt);
    const g = k.guard?.alive ? k.guard : null;
    if (k.guard && !g) {
      f.moves.arrive(0);
      h.course = null;
      f.vel.multiplyScalar(0.2);
      return false;
    }
    let met: Solid | null = null;
    let there = false;
    if (g) {
      this.keepSide(g, k.side, f.pos, k.to);
      if (!k.path.length) k.path.push(k.to.clone());
      k.path[k.path.length - 1].copy(k.to);
      cut.carryOn(f, act.move, k.path[0], k.way, dt);
      const speed = f.vel.length();
      met = this.shaft.follow(f.pos, f.vel, k.path, speed, dt, n);
      there = !k.path.length;
      if (met && g.edge(f.pos, b).distanceTo(f.pos) < f.cutter.reach) there = true;
    } else {
      cut.carryOn(f, act.move, null, k.way, dt);
      met = this.shaft.move(f.pos, f.vel, dt, n);
    }
    if (!there && !met) return true;
    const out = n.clone();
    const drop = k.from - f.pos.y;
    if (g && there) this.settle(f, h, g);
    else if (met) {
      f.vel.set(0, 0, 0);
      if (out.y > 0 && met.place) this.stand(f);
      const pillar = this.shaft.pillarOf(met);
      if (pillar) this.shaft.cut(pillar);
    }
    const landed = f.moves.arrive(drop);
    if (landed) {
      this.lands(f, h, landed, input);
      h.course = null;
    }
    return true;
  }

  private sweeping(f: Fighter, h: Hand, act: Act, k: Course, sweep: cut.Sweep, dt: number) {
    const g = k.guard?.alive ? k.guard : null;
    if (g) {
      b.addVectors(g.box.pos, k.side);
      if (this.shaft.isOpen(b)) k.to.copy(b);
    }
    while (k.path.length > 1 && f.pos.distanceTo(k.path[0]) < 1.2) k.path.shift();
    const strike = () => {
      if (g) {
        h.passed.set(g, f.moves.passes);
        cut.cutPast(this.ground, f, g, g.edge(f.pos, new Vector3()), sweep.speed, false);
      } else if (k.pillar) this.cutPillar(f, k.pillar, "pass", sweep.speed);
    };
    if (k.path.length > 1 && !act.hasLanded) {
      const d = f.pos.distanceTo(k.path[0]);
      f.vel.subVectors(k.path[0], f.pos).setLength(Math.min(sweep.speed, d / dt));
      f.airTime += dt;
    } else if (cut.sweepOn(f, act, sweep, k.to, k.way, dt)) strike();
    const met = this.shaft.move(f.pos, f.vel, dt, n);
    if (met || sweep.on <= 0) {
      if (!act.hasLanded && g && cut.sweepsShort(f, g.edge(f.pos, b).distanceTo(f.pos))) {
        act.hasLanded = true;
        strike();
      } else if (!act.hasLanded && k.pillar && met === k.pillar.solid) {
        act.hasLanded = true;
        strike();
      }
      h.course = null;
      cut.endSweep(this.host.events, f, act, !!met);
    }
    return true;
  }

  private cutPillar(f: Fighter, p: Pillar, move: Move, speed: number) {
    if (!this.shaft.cut(p)) return;
    f.moves.passCut(speed);
    const at = chest(f, new Vector3()).clamp(p.solid.min, p.solid.max);
    const weight = f.cutter.pass.weight;
    this.emit({
      type: "blow",
      who: f.id,
      move,
      at,
      on: "stone",
      weight,
      feel: "deep",
      speed,
      seam: false,
    });
  }

  private lands(f: Fighter, h: Hand, act: Act, input: Input) {
    const { move } = act;
    const { events } = this.host;
    const near = cut.met(this.ground, f, move, input.look, h.course?.guard);
    const g = near?.target;
    if (move === "wrench") {
      h.course = null;
      if (near) {
        cut.strike(this.ground, f, act, near.target, near.at);
        h.last = { guard: near.target, time: this.host.time };
        this.harm(near.target, near.target.toughness);
      }
      f.release();
      return;
    }
    const pillar = this.pillarNear(f, cut.reachOf(f, move));
    if (pillar && (!g || move === "dive" || this.pillarFirst(f, pillar, g, input.look))) {
      this.shaft.cut(pillar);
      const at = chest(f, new Vector3()).clamp(pillar.solid.min, pillar.solid.max);
      cut.strikeStone(events, f, act, at, "deep");
      if (!g) return;
    }
    if (near) {
      const share = cut.strike(this.ground, f, act, near.target, near.at);
      if (cut.cutInto(this.ground, f, act, near.target, share))
        this.emit({ type: "seam", who: f.id, guard: near.target, at: near.at });
      this.after(f, near.target, move, share);
      return;
    }
    const from = eye(f, new Vector3());
    if (move === "dive") {
      cut.strikeStone(events, f, act, f.pos.clone());
      // A dive breaks the salt it lands on.
      this.shaft.press(this.shaft.crustAt(f.pos.x, f.pos.z, f.pos.y), 1, true);
    } else if (move === "rise" && h.course?.onto) cut.strikeStone(events, f, act, from);
    else cut.whiff(events, f, move, from.addScaledVector(input.look, f.cutter.reach * 0.5));
  }
  private pillarFirst(f: Fighter, p: Pillar, g: Guard, dir: Vector3) {
    const from = chest(f, new Vector3());
    const toP = from.clone().clamp(p.solid.min, p.solid.max).sub(from).normalize().dot(dir);
    return toP > c.subVectors(g.box.pos, from).normalize().dot(dir);
  }

  private slice(f: Fighter, g: Guard, amount: number) {
    this.hand(f).last = { guard: g, time: this.host.time };
    g.sinceCut = 0;
    this.harm(g, amount);
  }

  /** What a cut does to a guard besides wearing it down. */
  private after(f: Fighter, g: Guard, move: Move, share: number) {
    if (g.blocks(this.source(f, move), move)) g.sinceBlocked = 0;
    took(g, move);
    if (!g.alive || feelOf(share) !== "deep") return;
    // A deep blow with weight behind it breaks off what the guard was winding up, until its aim
    // is set. The brute shrugs off all but an answer.
    const heavy =
      move === "counter" || move === "dive" || move === "heavy" || (move === "pass" && g.flies);
    const gives = move === "counter" || (g.breed !== "crust" && !g.isSet);
    if (heavy && gives && (g.mood === "windup" || g.doing === "crouch"))
      stagger(g, move === "counter" ? 1.3 : 0.9);
    // Weight throws the light ones back over their own ground.
    if (
      (move === "heavy" || move === "counter") &&
      (g.breed === "spitter" || g.breed === "leaper") &&
      !g.isAirborne &&
      g.isOpen
    ) {
      a.subVectors(g.pos, f.pos)
        .setY(0)
        .normalize()
        .multiplyScalar(g.breed === "spitter" ? 9 : 6);
      b.copy(g.pos).addScaledVector(a, 0.6);
      const stays = this.shaft.floorAt(b.x, b.z, g.pos.y, 0.1) === g.pos.y;
      if (!stays) a.multiplyScalar(0.15);
      toss(g, a.setY(6));
    }
  }

  private passing(f: Fighter, h: Hand) {
    const { moves } = f;
    cut.passing(this.ground, f, h.passed);
    if (!moves.isOut || (f.state !== "air" && f.state !== "swing")) return;
    const speed = f.vel.length();
    if (speed < f.cutter.pass.from) return;
    const p = this.pillarNear(f, 2.5);
    if (p) this.cutPillar(f, p, "pass", speed);
  }

  /** The place this hunter stands on. */
  placeOf(f: Fighter): Place | null {
    return f.state === "ground" ? placeUnder(this.shaft, f.pos) : null;
  }
}
