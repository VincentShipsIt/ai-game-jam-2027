import { Vector3 } from "three";
import { type Box, type Face, faceNormal, nearestFace, random, rayBox } from "./boxes";
import { hang, haste, link, tame } from "./cable";
import type { Colossus } from "./colossus";
import { Fighter, type Input, idle } from "./fighter";
import { type Friend, type FriendEvent, friendOf } from "./friend";
import { PLAIN_RIG } from "./gear";
import { Giant, type Plate } from "./giant";
import { Hushbill } from "./hushbill";
import { Keelpicker } from "./keelpicker";
import { NO_PERKS, type Perks } from "./town";
import { T } from "./tuning";

export interface Ring {
  id: number;
  at: Vector3;
  radius: number;
  max: number;
  damage: number;
}

export type WorldEvent =
  | { type: "impact"; at: Vector3; size: number }
  | { type: "hook"; at: Vector3; plate: boolean }
  | { type: "miss" }
  | { type: "rip"; plate: Plate; at: Vector3 }
  | { type: "mend"; plate: Plate }
  | { type: "breath"; part: "whistle" | "gulp" | "hush" }
  | { type: "snap"; who: number }
  | { type: "hurt"; who: number; damage: number }
  | { type: "fell"; who: number; at: Vector3 }
  | { type: "haul"; who: number; at: Vector3; caught: boolean }
  /** A blow lands. `swing` counts the blows of a chain, and `heavy` is the last one. */
  | { type: "strike"; who: number; at: Vector3; hit: boolean; swing?: number; heavy?: boolean }
  /** Cut a plate in flight. */
  | { type: "pass"; who: number; at: Vector3; speed: number }
  /** A plate cracks (1) or comes loose (2). */
  | { type: "crack"; plate: Plate; stage: number }
  /** Its hand came down on its own body. */
  | { type: "slap"; at: Vector3 }
  | { type: "thrown"; who: number }
  | { type: "flow"; who: number; part: Flow; speed: number }
  | { type: "roar" }
  | { type: "knees" }
  | { type: "call" }
  /** A giant you spared on an earlier map. */
  | ({ type: "friend" } & FriendEvent)
  /** A giant that hunts by sound turns toward this noise. */
  | { type: "heard"; at: Vector3; loud: number; fresh: boolean }
  | { type: "takeover"; who: number }
  /** Someone found a way into the body on the shore. */
  | { type: "enter"; who: number }
  /** Someone walked through the portal. */
  | { type: "onward"; who: number }
  | { type: "won" }
  | { type: "lost"; why: "town" | "company" };

/** What a fast hunter just did. The sound and the picture follow it. */
export type Flow = "launch" | "chain" | "release" | "run" | "vault" | "leap" | "land";

export interface Aim {
  box: Box;
  plate: Plate | null;
  face: Face;
  point: Vector3;
  distance: number;
}

const UP = new Vector3(0, 1, 0);
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const n = new Vector3();
const fwd = new Vector3();
const right = new Vector3();

/**
 * One battle. It holds every rule, needs no graphics and advances in fixed steps, so the same
 * code can run in the browser, in a test or on a server that hosts one instance of the hunt.
 */
export class World {
  readonly giant: Colossus;
  readonly fighters: Fighter[] = [];
  /** The giants you spared. Each answers the horn once, and only in the last hunt. */
  readonly friends: Friend[] = [];
  rings: Ring[] = [];
  events: WorldEvent[] = [];
  time = 0;
  reserves: number = T.company.reserves;
  /** "calm": the giant lies on the shore, dead or spared, and people walk and climb it as they like. */
  outcome: "fighting" | "won" | "lost" | "calm" = "fighting";
  callLeft = 0;
  callWait = 0;
  private perks: Perks = NO_PERKS;
  private ringId = 0;
  private onBody = 0;
  private ringWait = 0;
  private attacks = 0;
  private readonly rand: () => number;
  private readonly inputs = new Map<number, Input>();

  /** Set from outside, once everyone has gathered enough. */
  portalOpen = false;
  /** Seconds the company has been bringing goods to the portal. */
  private carried = 0;
  private readonly side: number;

  /** `map` picks the giant: 0 is Breakpalm, 1 is Keelpicker, 2 is Hushbill. */
  constructor(
    seed = 1,
    readonly map = 0,
    size: number = T.company.size,
  ) {
    this.side = seed % 2 ? 1 : -1;
    this.giant = map === 2 ? new Hushbill() : map === 1 ? new Keelpicker() : new Giant();
    this.rand = random(seed);
    for (let i = 0; i < size; i++) {
      const f = new Fighter(i);
      this.place(f, true);
      f.brain.nerve = this.rand();
      this.fighters.push(f);
    }
  }

  /** What the town gives. It may grow during the hunt, when a building is finished. */
  supply(perks: Perks) {
    this.reserves += perks.reserves - this.perks.reserves;
    this.perks = perks;
  }

  /** Brings the giants spared on these maps into the last hunt. */
  invite(maps: number[]) {
    if (!(this.giant instanceof Hushbill)) return;
    for (const map of maps) {
      const friend = friendOf(map);
      if (friend && !this.friends.some((f) => f.map === map)) this.friends.push(friend);
    }
  }
  /** The one that would come if you called now. They never come both at once. */
  get nextFriend() {
    if (this.friends.some((f) => f.state === "coming" || f.state === "helping")) return null;
    return this.friends.find((f) => f.state === "away") ?? null;
  }
  private stepFriends(dt: number) {
    if (!(this.giant instanceof Hushbill)) return;
    for (const f of this.friends) {
      f.step(this.giant, dt);
      for (const e of f.events.splice(0)) this.events.push({ type: "friend", ...e });
    }
  }
  /** Everything a hook bites into and nobody walks through. */
  private *stones() {
    yield* this.giant.parts;
    for (const f of this.friends) yield* f.parts;
  }

  /** A person takes over a computer fighter. Returns null when every slot has a person. */
  join(): Fighter | null {
    const f =
      this.fighters.find((x) => x.driver === "computer" && x.alive) ??
      this.fighters.find((x) => x.driver === "computer");
    if (!f) return null;
    f.driver = "person";
    f.release();
    f.brain.plate = null;
    this.inputs.set(f.id, idle());
    return f;
  }
  /** The person leaves and the computer carries on with the same fighter. */
  leave(id: number) {
    const f = this.fighters[id];
    f.driver = "computer";
    f.rig = PLAIN_RIG;
    f.release();
    if (f.state === "tether") f.state = "air";
    this.inputs.delete(id);
  }
  send(id: number, input: Input) {
    if (this.fighters[id]?.driver === "person") this.inputs.set(id, input);
  }

  private place(f: Fighter, start = false) {
    const g = this.giant.body.z;
    const z = start
      ? T.field.playerStart + this.rand() * 34
      : Math.min(T.field.town - 10, g + 130 + this.rand() * 30);
    f.pos.set((this.rand() - 0.5) * 130, 0, z);
    f.vel.set(0, 0, 0);
    f.state = "ground";
    f.health = 100;
    f.on = null;
    f.facing = Math.PI;
    f.sinceHurt = 99;
    f.release();
  }

  /** What a hook thrown from `from` toward `dir` would catch. */
  aimAt(
    from: Vector3,
    dir: Vector3,
    range: number = T.hook.range,
    assist: number = T.hook.assist,
  ): Aim | null {
    let best: Aim | null = null;
    const face: Face = { axis: 0, sign: 1 };
    const test = (box: Box, plate: Plate | null) => {
      const t = rayBox(from, dir, box, range, face);
      if (t >= 0 && (!best || t < best.distance))
        best = {
          box,
          plate,
          face: { ...face },
          point: new Vector3().copy(from).addScaledVector(dir, t),
          distance: t,
        };
    };
    for (const p of this.stones()) test(p, null);
    for (const p of this.giant.plates) if (!p.broken) test(p.box, p);
    const hit = best as Aim | null;
    if (hit?.plate || assist <= 0) return hit;
    // A little help: a plate just beside the crosshair wins over bare stone.
    let helped: Aim | null = null;
    let closest = assist;
    for (const p of this.giant.plates) {
      if (p.broken) continue;
      a.copy(p.box.pos).sub(from);
      const dist = a.length();
      if (dist > range) continue;
      const along = a.dot(dir);
      b.copy(from).addScaledVector(dir, along);
      p.box.toLocal(b, c);
      c.clamp(n.copy(p.box.half).negate(), p.box.half);
      p.box.toWorld(c, b);
      a.copy(b).sub(from);
      const d = a.length();
      const angle = a.divideScalar(d || 1).angleTo(dir);
      if (angle > closest) continue;
      // The plate has to be visible from here.
      const wall = this.firstPart(from, a, d - 0.5);
      if (wall) continue;
      closest = angle;
      helped = {
        box: p.box,
        plate: p,
        face: nearestFace(c, p.box.half),
        point: b.clone(),
        distance: d,
      };
    }
    return helped ?? hit;
  }

  /** Stone just beside the crosshair, for a throw in full flight that would miss. */
  grabAt(from: Vector3, dir: Vector3, range: number): Aim | null {
    for (const wide of [0.5, 1])
      for (let i = 0; i < 8; i++) {
        const turned = (i / 8) * Math.PI * 2;
        a.copy(dir).cross(UP).normalize();
        b.copy(a).cross(dir);
        const way = new Vector3()
          .copy(dir)
          .addScaledVector(a, Math.cos(turned) * wide * T.swing.assist)
          .addScaledVector(b, Math.sin(turned) * wide * T.swing.assist)
          .normalize();
        const aim = this.aimAt(from, way, range, 0);
        if (aim) return aim;
      }
    return null;
  }

  private firstPart(from: Vector3, dir: Vector3, range: number) {
    for (const p of this.stones()) if (rayBox(from, dir, p, range) >= 0) return p;
    return undefined;
  }

  /** The hunt is over. The body, dead or spared, stays on the map, and the hunt becomes a place to explore. */
  rest(spared = false) {
    this.outcome = "calm";
    this.rings = [];
    this.callLeft = 0;
    this.giant.lieDown(spared ? "asleep" : "dead");
    for (const f of this.fighters) {
      this.place(f);
      f.brain.plate = null;
      f.brain.think = 0;
      if (f.driver === "computer") f.pos.x = (this.rand() - 0.5) * 2 * T.field.halfWidth;
      else this.stepOut(f);
    }
  }
  /** Stand in front of the open chest, looking up at what you brought down. */
  stepOut(f: Fighter) {
    f.pos.set(this.giant.body.x, 0, this.giant.body.z + this.giant.front);
    f.vel.set(0, 0, 0);
    f.state = "ground";
    f.on = null;
    f.release();
  }
  /** The way into the body: a split on its back that can only be reached by climbing. */
  mouth(out: Vector3) {
    return this.giant.split(out);
  }

  /** The company runs the last stretch to the portal with what it found in the body. */
  fillPortal() {
    const C = T.carry;
    const gate = this.portal(new Vector3());
    const way = b.set(this.giant.body.x, 0, this.giant.body.z + this.giant.front).sub(gate);
    const far = way.setY(0).length() - C.ahead - C.near;
    way.normalize();
    const crew = this.fighters.filter((f) => f.driver === "computer").slice(0, C.people);
    for (const [i, f] of crew.entries()) {
      f.release();
      f.vel.set(0, 0, 0);
      f.state = "ground";
      f.isCarrying = true;
      f.pos.copy(gate).addScaledVector(way, C.near + (far * i) / (C.people - 1));
      f.pos.x += way.z * ((i % 3) - 1) * C.wide;
      f.pos.z -= way.x * ((i % 3) - 1) * C.wide;
      f.brain.goal.copy(gate);
      f.brain.think = C.most;
    }
    this.carried = 0;
  }
  /** How much of it is there, from 0 to 1. */
  get filled() {
    return 1 - this.fighters.filter((f) => f.isCarrying).length / T.carry.people;
  }
  private unload(dt: number) {
    this.carried += dt;
    for (const f of this.fighters) {
      if (!f.isCarrying) continue;
      if (flat(f.pos, f.brain.goal) > T.carry.drop && this.carried < T.carry.most) continue;
      f.isCarrying = false;
      f.brain.think = 1;
    }
  }

  /** The foot of the portal. It hides on one of the two sides of the body. */
  portal(out: Vector3) {
    return this.giant.gate(this.side, out);
  }

  step() {
    const dt = T.step;
    this.events = [];
    if (this.outcome === "calm") {
      this.time += dt;
      if (this.giant.mood === "asleep") this.giant.step(dt);
      this.unload(dt);
      for (const f of this.fighters) {
        if (f.driver === "person") {
          this.stepPerson(f, this.inputs.get(f.id) ?? idle(), dt);
          if (f.state === "climb" && f.pos.distanceTo(this.mouth(a)) < T.body.reach)
            this.events.push({ type: "enter", who: f.id });
          if (this.portalOpen && f.pos.distanceTo(this.portal(a)) < T.portal.reach)
            this.events.push({ type: "onward", who: f.id });
        } else this.stepComputer(f, dt);
      }
      return;
    }
    if (this.outcome !== "fighting") {
      this.giant.step(dt);
      return;
    }
    this.time += dt;
    this.callLeft = Math.max(0, this.callLeft - dt);
    this.callWait = Math.max(0, this.callWait - dt);
    this.giant.step(dt);
    this.stepFriends(dt);
    this.hearGiant();
    this.stepRings(dt);
    for (const f of this.fighters) {
      if (f.state === "down") this.stepDown(f, dt);
      else if (f.driver === "person") this.stepPerson(f, this.inputs.get(f.id) ?? idle(), dt);
      else this.stepComputer(f, dt);
    }
    if (this.giant.spills)
      for (const f of this.fighters) if (f.driver === "person" && f.onGiant) this.throwOff(f, 15);
    this.blow(dt);
    this.sweepHits();
    this.listen(dt);
    this.remind();
    this.giant.feel(this.fighters, this.callLeft > 0);
    this.decide(dt);
    if (this.giant.mood === "arrived") this.finish("lost", "town");
  }

  private finish(outcome: "won" | "lost", why: "town" | "company" = "town") {
    if (this.outcome !== "fighting") return;
    this.outcome = outcome;
    this.events.push(outcome === "won" ? { type: "won" } : { type: "lost", why });
  }

  private hearGiant() {
    for (const e of this.giant.events) {
      if (e.type === "roar") this.events.push({ type: "roar" });
      else if (e.type === "fall") this.events.push({ type: "knees" });
      else if (e.type === "mend" || e.type === "breath") this.events.push(e);
      else if (e.type === "slap") this.slapped(e.at);
      else {
        const h = T.hit[e.kind];
        this.events.push({ type: "impact", at: e.at, size: h.ring });
        this.rings.push({
          id: this.ringId++,
          at: e.at,
          radius: h.radius,
          max: h.ring,
          damage: h.ringDamage,
        });
        for (const f of this.fighters)
          if (f.alive && f.pos.y < 3 && !f.safe && flat(f.pos, e.at) < h.radius)
            this.hurt(f, h.damage, e.at, 24);
        // Walking shakes nobody off a giant you are meant to stick to. Only a stomp does.
        const isCalm = e.kind === "step" && this.giant.isDirect;
        if (!isCalm && e.kind !== "slam" && e.kind !== "stab" && e.kind !== "knuckle")
          this.jolt(e.at);
      }
    }
  }

  /** Its own hand. Whoever is gone in time lets it break its own armour. */
  private slapped(at: Vector3) {
    const S = T.hit.slap;
    this.events.push({ type: "slap", at });
    for (const f of this.fighters)
      if (f.alive && f.driver === "person" && f.pos.distanceTo(at) < S.radius)
        this.hurt(f, S.damage, at, 22);
    for (const p of this.giant.plates)
      if (!p.broken && this.edge(p, at, b).distanceTo(at) < S.radius * 0.7) this.tear(p, S.tear);
  }

  /** A step shakes whoever hangs on that leg without bracing. */
  private jolt(at: Vector3) {
    for (const f of this.fighters) {
      if (f.state !== "climb" || !f.on || f.driver !== "person") continue;
      if (!this.giant.jolts(f.on.box, at)) continue;
      if (!this.inputs.get(f.id)?.brace) this.throwOff(f, 9);
    }
  }

  private stepRings(dt: number) {
    for (const r of this.rings) {
      const before = r.radius;
      r.radius += T.hit.ringSpeed * dt;
      for (const f of this.fighters) {
        if (!f.alive || f.pos.y > 1.5 || f.onGiant) continue;
        const d = flat(f.pos, r.at);
        if (d < before - 1 || d > r.radius || f.lastRing === r.id) continue;
        f.lastRing = r.id;
        if (!f.safe) this.hurt(f, r.damage, r.at, 11);
      }
    }
    this.rings = this.rings.filter((r) => r.radius < r.max);
  }

  /** Its breath drags along whoever has not planted the lance or hooked something. */
  private blow(dt: number) {
    const { gullet } = this.giant;
    if (!gullet) return;
    for (const f of this.fighters) {
      if (f.state !== "ground" && f.state !== "air") continue;
      const planted =
        f.driver === "person" ? !!this.inputs.get(f.id)?.brace : f.brain.nerve < T.company.brave;
      if ((planted && f.state === "ground") || f.safe || !this.giant.wind(f.pos, a)) continue;
      f.pos.addScaledVector(a, dt);
      if (f.sinceHurt > 0.8 && f.pos.y < 12 && flat(f.pos, gullet.at) < gullet.radius)
        this.hurt(f, gullet.damage, gullet.at, 30);
    }
  }

  private sweepHits() {
    const hand = this.giant.sweeper;
    if (!hand) return;
    hand.velocityAt(a.set(0, 0, 0), T.step, b);
    if (b.length() < 22 || hand.pos.y > 12) return;
    for (const f of this.fighters)
      if (f.alive && f.pos.y < 9 && !f.safe && !f.onGiant && f.sinceHurt > 0.8)
        if (flat(f.pos, hand.pos) < this.giant.sweep.radius)
          this.hurt(f, this.giant.sweep.damage, hand.pos, 26);
  }

  private decide(dt: number) {
    const g = this.giant;
    const people = this.fighters.filter((f) => f.driver === "person" && f.alive);
    this.onBody = people.some((f) => f.onGiant) ? this.onBody + dt : Math.max(0, this.onBody - dt);
    if (g.mood === "walk" && g.crippled > g.kneels) {
      g.kneels++;
      g.setMood("kneel");
      return;
    }
    if (!g.canAct) return;
    if (g.answerRiders(people, this.onBody)) {
      if (g.isDirect) this.onBody = 0;
      return;
    }
    if (this.onBody > T.giant.patienceOnBody) {
      this.onBody = 0;
      g.setMood("shake");
      return;
    }
    this.attacks++;
    if (g.tired(this.attacks)) {
      g.setMood("rest");
      return;
    }
    const target = this.pickTarget(people);
    if (target) g.answer(target, this.rand);
  }

  /** A noise only counts when it is louder than what the giant still remembers. */
  private noise(at: Vector3, loud: number, who: number, call = false) {
    const g = this.giant;
    if (!g.listens) return;
    const near = loud / (1 + flat(at, g.body) / T.noise.half);
    const h = g.heard;
    // The same one again only has to keep it up. Another one has to drown it out.
    if (near < h.loud * (who === h.who ? 1 : 1.2)) return;
    const moved = flat(at, h.at) > 12 || who !== h.who;
    if (call || this.ringWait <= 0 || (moved && loud >= 1 && this.ringWait < T.noise.ring / 2)) {
      this.ringWait = T.noise.ring;
      this.events.push({ type: "heard", at: at.clone().setY(0), loud, fresh: true });
    }
    h.at.copy(at).setY(0);
    h.loud = near;
    h.who = who;
    h.call = call;
  }

  private listen(dt: number) {
    const h = this.giant.heard;
    this.ringWait -= dt;
    h.loud *= 0.5 ** (dt / T.noise.forget);
    if (!this.giant.listens) h.loud = 0;
    for (const f of this.fighters) {
      if (f.state !== "ground") continue;
      const loud =
        f.driver === "computer" ? T.noise.company : f.dodge > 0 ? T.noise.dodge : T.noise.run;
      // Anything faster than a quiet walk splashes.
      if (Math.hypot(f.vel.x, f.vel.z) > T.fighter.quiet + 1) this.noise(f.pos, loud, f.id);
    }
  }

  /** While it remembers a person's noise, a ring marks the spot it will strike at. */
  private remind() {
    const h = this.giant.heard;
    const person = this.fighters.some((f) => f.id === h.who && f.driver === "person");
    if (!person || h.loud < 0.15 || this.ringWait > 0) return;
    this.ringWait = T.noise.ring;
    const loud = h.call ? T.noise.call / 2 : T.noise.run;
    this.events.push({ type: "heard", at: h.at.clone(), loud, fresh: false });
  }

  private pickTarget(people: Fighter[]): Vector3 | null {
    const g = this.giant;
    if (g.listens) return g.heard.loud > 0.02 && g.reaches(g.heard.at) ? b.copy(g.heard.at) : null;
    const pool =
      this.callLeft > 0 || this.rand() < 0.3 || people.length === 0
        ? this.fighters.filter((f) => f.alive && f.driver === "computer")
        : people;
    const near = pool.filter((f) => f.pos.y < 6 && this.giant.reaches(f.pos));
    const pick = near[Math.floor(this.rand() * near.length)];
    return pick ? b.copy(pick.pos) : null;
  }

  private hurt(f: Fighter, damage: number, from: Vector3, push: number) {
    f.health -= damage;
    f.sinceHurt = 0;
    f.loose = 99;
    f.release();
    f.on = null;
    this.events.push({ type: "hurt", who: f.id, damage });
    if (f.health <= 0) {
      f.state = "down";
      f.downFor = 0;
      this.events.push({ type: "fell", who: f.id, at: f.pos.clone() });
      return;
    }
    a.copy(f.pos).sub(from).setY(0).normalize();
    f.vel
      .copy(a)
      .multiplyScalar(push)
      .setY(push * 0.42);
    f.state = "air";
    f.airTime = 0;
  }

  private throwOff(f: Fighter, damage: number) {
    const face = f.on ? faceNormal(f.on.face, f.on.box, n) : n.set(0, 0, 1);
    f.on = null;
    f.release();
    f.vel.copy(face).multiplyScalar(13).addScaledVector(UP, 7);
    f.pos.addScaledVector(face, 1);
    f.state = "air";
    f.airTime = 0;
    f.health = Math.max(5, f.health - damage);
    f.sinceHurt = 0;
    this.events.push({ type: "thrown", who: f.id });
  }

  private stepDown(f: Fighter, dt: number) {
    f.downFor += dt;
    f.pos.y = Math.max(0, f.pos.y - 20 * dt);
    if (f.driver === "person") {
      // Carry on as the nearest computer fighter: the company is everyone's second life.
      if (f.downFor < 2) return;
      const next = this.fighters
        .filter((x) => x.driver === "computer" && x.alive)
        .sort((p, q) => flat(p.pos, f.pos) - flat(q.pos, f.pos))[0];
      if (next) {
        a.copy(f.pos);
        f.pos.copy(next.pos);
        f.vel.set(0, 0, 0);
        f.health = 100;
        f.state = "ground";
        f.sinceHurt = 99;
        f.facing = next.facing;
        next.pos.copy(a);
        next.release();
        next.state = "down";
        next.downFor = 0;
        this.events.push({ type: "takeover", who: f.id });
      } else this.finish("lost", "company");
      return;
    }
    if (f.downFor > T.company.respawn && this.reserves > 0) {
      this.reserves--;
      this.place(f);
    }
  }

  // ---------------------------------------------------------------- people

  private stepPerson(f: Fighter, input: Input, dt: number) {
    const F = T.fighter;
    const press = {
      hook: input.hook && !f.held.hook,
      strike: input.strike && !f.held.strike,
      dodge: input.dodge && !f.held.dodge,
      call: input.call && !f.held.call,
    };
    f.held = { hook: input.hook, strike: input.strike, dodge: input.dodge, call: input.call };
    f.dodge = Math.max(0, f.dodge - dt);
    f.dodgeWait = Math.max(0, f.dodgeWait - dt);
    f.strike = Math.max(0, f.strike - dt);
    f.transferWait = Math.max(0, f.transferWait - dt);
    f.loose += dt;
    f.sinceHurt += dt;
    if (f.sinceHurt > F.regenDelay) f.health = Math.min(100, f.health + F.regen * dt);

    if (press.call && this.callWait <= 0) {
      this.callLeft = T.call.time;
      this.callWait = T.call.cooldown - this.perks.cooldown;
      this.events.push({ type: "call" });
      if (this.giant instanceof Hushbill && !this.giant.low)
        // It comes from the other side, where you can see it.
        this.nextFriend?.answer(f.pos.x > this.giant.body.x ? -1 : 1, this.giant);
      this.noise(f.pos, T.noise.call, f.id, true);
    }
    if (press.hook && f.state !== "tether") this.throwHook(f, input);
    if (f.hook && f.hook.flight > 0) {
      f.hook.flight -= dt;
      if (f.hook.flight <= 0) this.hookLands(f);
    } else if (f.hook && !input.hook && f.state === "tether") {
      if (f.hook.hanging) {
        f.letGo();
        this.flow(f, "release");
      } else {
        f.state = "ground";
        f.release();
      }
    }
    if (
      !this.giant.isDirect &&
      press.strike &&
      f.strike <= 0 &&
      f.state !== "zip" &&
      f.state !== "swing" &&
      f.state !== "tether"
    )
      this.hit(f, input);
    if (this.giant.isDirect) this.cutting(f, input, press.strike, dt);

    fwd.copy(input.look).setY(0).normalize();
    right.copy(fwd).cross(UP);
    switch (f.state) {
      case "ground":
        this.walk(f, input, press.dodge, dt);
        break;
      case "air":
        this.fly(f, input, dt);
        break;
      case "zip":
        this.zip(f, press.dodge, dt);
        break;
      case "swing":
        this.swing(f, input, dt);
        break;
      case "climb":
        this.climb(f, input, press.dodge, dt);
        break;
      case "tether":
        this.pull(f, input, press.strike, dt);
        break;
    }
    const w = T.field.halfWidth;
    f.pos.x = Math.min(w, Math.max(-w, f.pos.x));
    if (this.giant.isDirect) this.passing(f);
  }

  // ---------------------------------------------------------------- cutting

  /** Blows, one after the other for as long as the button is held. */
  private cutting(f: Fighter, input: Input, press: boolean, dt: number) {
    const w = f.cutter;
    f.sinceBlow += dt;
    const isFlying = f.state === "air" || f.state === "swing" || f.state === "zip";
    f.isOut = input.strike && isFlying;
    if (f.landsIn > 0) {
      f.landsIn -= dt;
      if (f.landsIn <= 0) this.lands(f, input);
    }
    if (f.state === "down") return;
    // On the cable of a plate the blades pull you in: fly to it, and cut when you arrive.
    if (press && f.state === "tether" && f.hook?.plate) {
      // The cable has just pulled tight: this press is a haul, and the giant helps you.
      if (f.taut > 0 && f.taut < T.hook.catchTime && f.strike <= 0) return;
      if (this.edge(f.hook.plate, f.pos, b).distanceTo(f.pos) > w.reach) {
        f.vel.set(0, 0, 0);
        f.state = "zip";
        f.on = null;
        f.strain = 0;
        this.flow(f, "launch");
        return;
      }
    }
    if (!input.strike || f.strike > 0 || f.state === "zip") return;
    // At speed the blades cut by themselves. Blows are for when you are there.
    if (isFlying && f.vel.length() > w.pass.from) return;
    if (!press && !this.inReach(f, input.look)) return;
    if (f.sinceBlow > w.window) f.chain = 0;
    const blow = w.chain[f.chain % w.chain.length];
    f.strike = blow.time;
    f.landsIn = blow.lands;
    f.sinceBlow = -blow.time;
    if (f.state === "climb" && input.brace) f.grip = Math.max(0, f.grip - T.cut.grip);
  }

  /** The plate a blow would meet now, for the screen. */
  plateNear(f: Fighter, look: Vector3) {
    return this.inReach(f, look)?.plate ?? null;
  }
  /** The nearest plate a blow would meet. Generous: it only has to be near, not under the crosshair. */
  private inReach(f: Fighter, look: Vector3): { plate: Plate; at: Vector3 } | null {
    const from = eye(f, new Vector3());
    let best: { plate: Plate; at: Vector3 } | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (const plate of this.giant.plates) {
      if (plate.broken) continue;
      const at = this.edge(plate, from, new Vector3());
      const d = at.distanceTo(from);
      if (d > f.cutter.reach) continue;
      // What you look at comes first.
      const score = d - 4 * b.copy(at).sub(from).normalize().dot(look);
      if (score >= least) continue;
      least = score;
      best = { plate, at };
    }
    return best;
  }

  /** The point of a plate that is nearest to `p`. */
  private edge(plate: Plate, p: Vector3, out: Vector3) {
    const { box } = plate;
    box.toLocal(p, out).clamp(n.copy(box.half).negate(), box.half);
    return box.toWorld(out, out);
  }

  private lands(f: Fighter, input: Input) {
    const w = f.cutter;
    const swing = f.chain % w.chain.length;
    const blow = w.chain[swing];
    f.landsIn = 0;
    f.chain++;
    const heavy = !!blow.heavy;
    const near = this.inReach(f, input.look);
    const aim = near ? null : this.aimAt(eye(f, a), input.look, w.reach);
    const at =
      near?.at ?? aim?.point ?? eye(f, new Vector3()).addScaledVector(input.look, w.reach * 0.5);
    this.events.push({ type: "strike", who: f.id, at, hit: !!near || !!aim, swing, heavy });
    if (near || aim) this.noise(f.pos, T.noise.strike, f.id);
    if (near) this.slice(f, near.plate, blow.cut);
    else if (aim?.box === this.giant.head) {
      this.giant.lightHits += heavy ? 3 : 1;
      if (this.giant.lightHits < 14 || this.giant.low) return;
      this.giant.lightHits = 0;
      this.giant.setMood("blind");
    }
  }

  /** In flight with the blades out: what you pass is cut, and you do not slow down. */
  private passing(f: Fighter) {
    if (!f.isOut) return;
    const { pass } = f.cutter;
    for (const p of this.giant.plates) {
      if (p.broken || this.time - (f.passed.get(p) ?? -9) < pass.again) continue;
      const at = this.edge(p, b2.copy(f.pos).setY(f.pos.y + 1), new Vector3());
      if (at.distanceTo(b2) > pass.reach) continue;
      p.box.velocityAt(p.box.toLocal(at, c), T.step, b);
      const speed = b.sub(f.vel).length();
      if (speed < pass.from) continue;
      f.passed.set(p, this.time);
      this.events.push({ type: "pass", who: f.id, at, speed });
      this.slice(f, p, Math.min(pass.most, speed * pass.perSpeed));
    }
  }

  private slice(f: Fighter, plate: Plate, cut: number) {
    f.cut = { plate, time: this.time };
    this.tear(plate, cut, plate === this.giant.chest && !this.giant.gives ? T.cut.standing : 1);
  }

  private throwHook(f: Fighter, input: Input) {
    const from = eye(f, a).clone();
    const aim =
      this.aimAt(from, input.look, f.rig.range) ??
      (f.state === "ground" ? null : this.grabAt(from, input.look, f.rig.range));
    if (!aim) {
      this.events.push({ type: "miss" });
      return;
    }
    // Thrown again on the way: keep flying until the new one bites.
    if (f.state === "zip") f.letGo();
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

  private hookLands(f: Fighter) {
    const h = f.hook!;
    h.flight = 0;
    if (h.plate?.broken) {
      f.release();
      return;
    }
    const at = h.box.toWorld(h.local, new Vector3());
    this.events.push({ type: "hook", at, plate: !!h.plate });
    if (link(f)) this.flow(f, "chain");
    if (h.plate) {
      if (!f.held.hook) {
        // A quick tap on a plate is a pull toward it, like on stone.
        f.state = "zip";
        f.on = null;
        return;
      }
      h.hanging = f.state !== "ground";
      h.length = f.pos.distanceTo(at);
      f.airTime = 0;
      if (h.hanging && f.on) {
        faceNormal(f.on.face, f.on.box, n);
        f.pos.addScaledVector(n, 1.5);
        f.vel.copy(n).multiplyScalar(6);
      }
      f.on = null;
      f.state = "tether";
    } else {
      if (f.held.hook) this.launch(f, at);
      else f.state = "zip";
      f.on = null;
    }
  }

  private flow(f: Fighter, part: Flow) {
    this.events.push({ type: "flow", who: f.id, part, speed: f.vel.length() });
  }

  /** Off your feet and onto the cable, with the speed you have. */
  private launch(f: Fighter, at: Vector3) {
    const S = T.swing;
    if (f.on) {
      faceNormal(f.on.face, f.on.box, n);
      f.vel.add(this.toss(f.on.box, f.on.local, c)).addScaledVector(n, 7);
      f.pos.addScaledVector(n, 1.5);
    }
    if (f.state !== "air") {
      f.vel.addScaledVector(b.copy(at).sub(f.pos).normalize(), S.launch);
      f.vel.y += S.lift;
      this.flow(f, "launch");
    }
    f.hook!.length = f.pos.distanceTo(at);
    f.state = "swing";
    f.airTime = 0;
  }

  /** Holding on to stone: a swing on a real arc around the hook. */
  private swing(f: Fighter, input: Input, dt: number) {
    const S = T.swing;
    const h = f.hook;
    if (!h) {
      f.state = "air";
      return;
    }
    // A new hook is on its way while the old one is gone: keep flying.
    f.airTime += dt;
    if (!input.hook) {
      if (f.airTime < S.tap) {
        f.state = "zip";
        return;
      }
      f.letGo();
      this.flow(f, "release");
      return;
    }
    const at = h.box.toWorld(h.local, a);
    h.box.velocityAt(h.local, dt, c);
    b.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    // The open wound draws you in by itself. Anywhere else only your keys move you.
    const isWay = this.outcome === "fighting" && this.giant.chest.broken && this.isWound(at);
    faceNormal(nearestFace(h.local, h.box.half), h.box, n);
    if (isWay) f.wound = S.hold;
    hang(f, at, c, n, b, input.dodge || isWay, input.brace && !isWay, 0, dt);
    if (Math.hypot(f.vel.x, f.vel.z) > 2) f.facing = Math.atan2(f.vel.x, f.vel.z);
    // Skim over the water instead of crashing into it.
    if (f.pos.y < 0.4) {
      f.pos.y = 0.4;
      f.vel.y = Math.max(0, f.vel.y);
    }
    if (f.pos.distanceTo(at) < 2.2) {
      this.arrive(f, at);
      return;
    }
    const box = f.airTime > T.fighter.clear ? this.touching(f.pos, 0.9) : null;
    if (!box) return;
    const face = nearestFace(box.toLocal(f.pos, c), box.half);
    faceNormal(face, box, n);
    b.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    // Onto the stone when you steer or reel into it. Hands off, or just past it, you hang against it.
    const means =
      b.dot(n) < -0.5 ||
      (b.lengthSq() > 0.04 && -f.vel.dot(n) > S.flow) ||
      (input.dodge && b2.copy(at).sub(f.pos).normalize().dot(n) < -0.7);
    if (means) this.attach(f, box, c, face);
    else this.lean(f, box, 0.9);
  }

  /** Stone in the way of someone on the cable: stay outside it and lose the speed into it. */
  private lean(f: Fighter, box: Box, pad: number) {
    const face = nearestFace(box.toLocal(f.pos, b), box.half);
    b.setComponent(face.axis, face.sign * (box.half.getComponent(face.axis) + pad));
    box.toWorld(b, f.pos);
    faceNormal(face, box, b);
    const into = f.vel.dot(b);
    if (into < 0) f.vel.addScaledVector(b, -into * 1.3);
  }

  /** At the hook itself: into the wound, or onto the stone it sits in. */
  private arrive(f: Fighter, at: Vector3) {
    const h = f.hook!;
    if (this.outcome === "fighting" && this.giant.chest.broken && this.isWound(at)) {
      f.pos.copy(at);
      this.finish("won");
      return;
    }
    const part = h.plate ? h.plate.part : h.box;
    part.toLocal(at, c);
    this.attach(f, part, c, nearestFace(c, part.half));
  }

  private hit(f: Fighter, input: Input) {
    f.strike = T.fighter.strikeTime;
    const aim = this.aimAt(eye(f, a), input.look, T.fighter.strikeReach);
    const at = aim?.point ?? eye(f, new Vector3()).addScaledVector(input.look, 3);
    this.events.push({ type: "strike", who: f.id, at, hit: !!aim });
    if (aim) this.noise(f.pos, T.noise.strike, f.id);
    if (!aim) return;
    if (aim.plate) this.tear(aim.plate, T.fighter.strikeTear);
    else if (aim.box === this.giant.head) {
      this.giant.lightHits++;
      if (this.giant.lightHits >= 6 && !this.giant.low) {
        this.giant.lightHits = 0;
        this.giant.setMood("blind");
      }
    }
  }

  /** Armour made for blades is tougher, so a cable has to tear more of it. */
  private get heave() {
    return this.giant.isDirect ? T.cut.heave : 1;
  }

  private tear(
    p: Plate,
    pull: number,
    share = p === this.giant.chest && !this.giant.gives ? T.hook.chestStanding : 1,
  ) {
    if (p.broken) return;
    const stage = () => T.cut.stages.filter((s) => p.tear >= s * p.toughness).length;
    const was = stage();
    p.tear += pull * this.perks.tear * share;
    if (p.tear < p.toughness && stage() > was)
      this.events.push({ type: "crack", plate: p, stage: stage() });
    if (p.tear < p.toughness) return;
    p.tear = p.toughness;
    p.broken = true;
    this.events.push({ type: "rip", plate: p, at: p.box.pos.clone() });
    for (const f of this.fighters) {
      if (f.hook?.plate !== p) continue;
      f.release();
      if (f.state === "tether") {
        f.letGo();
        f.airTime = 0;
        // In full swing you fly on. Braced against the armour, it throws you clear.
        if (f.vel.length() > T.swing.flow) f.vel.y = Math.max(f.vel.y, 0) + 5;
        else f.vel.set(f.vel.x * 0.5, 8, f.vel.z * 0.5 + 9);
      }
    }
    if (p === this.giant.chest) this.giant.setMood("open");
  }

  private walk(f: Fighter, input: Input, dodge: boolean, dt: number) {
    const F = T.fighter;
    a.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    if (a.lengthSq() > 1) a.normalize();
    if (dodge && f.dodgeWait <= 0) {
      f.dodge = F.dodgeTime;
      f.dodgeWait = F.dodgeCooldown;
      if (a.lengthSq() < 0.01) a.copy(fwd).negate();
      f.vel.copy(a.normalize()).multiplyScalar(F.dodgeSpeed);
    } else if (f.dodge <= 0) {
      a.multiplyScalar(input.brace ? F.quiet : f.strike > 0 ? F.run * 0.45 : F.run);
      b.copy(a).sub(f.vel).setY(0);
      // Landed fast: slide out of it instead of stopping dead.
      f.isSliding &&= !input.brace && Math.hypot(f.vel.x, f.vel.z) > F.run;
      const max = (f.isSliding ? T.swing.slide : F.accel) * dt;
      if (b.length() > max) b.setLength(max);
      f.vel.add(b);
    }
    f.vel.y = 0;
    if (Math.hypot(f.vel.x, f.vel.z) > 1) f.facing = Math.atan2(f.vel.x, f.vel.z);
    f.pos.addScaledVector(f.vel, dt);
    f.pos.y = 0;
    this.keepOut(f);
  }

  /** What rests on the ground is solid. Some of it can be run up, which starts a climb. */
  private keepOut(f: Fighter) {
    if (this.outcome === "calm") {
      this.keepOff(f);
      return;
    }
    for (const box of this.giant.solids) {
      box.toLocal(b.copy(f.pos).setY(1), c);
      if (
        Math.abs(c.x) > box.half.x + 0.6 ||
        Math.abs(c.y) > box.half.y + 0.9 ||
        Math.abs(c.z) > box.half.z + 0.6
      )
        continue;
      if (this.giant.ramp(box) && f.driver === "person" && f.dodge <= 0) {
        c.y = box.half.y;
        this.attach(f, box, c, { axis: 1, sign: 1 });
        return;
      }
      // Out through the nearest side.
      const x = box.half.x + 0.6 - Math.abs(c.x);
      const z = box.half.z + 0.6 - Math.abs(c.z);
      if (x < z) c.x += Math.sign(c.x || 1) * x;
      else c.z += Math.sign(c.z || 1) * z;
      box.toWorld(c, b);
      f.pos.x = b.x;
      f.pos.z = b.z;
    }
  }

  /** The body is one big obstacle. Slide along it, or hook it to get up. */
  private keepOff(f: Fighter) {
    const solid = (x: number, z: number) => !!this.touching(b.set(x, 1.2, z), 0.5);
    const { x, z } = f.pos;
    if (!solid(x, z)) return;
    const wasX = x - f.vel.x * T.step;
    const wasZ = z - f.vel.z * T.step;
    if (!solid(x, wasZ)) f.pos.z = wasZ;
    else if (!solid(wasX, z)) f.pos.x = wasX;
    else if (!solid(wasX, wasZ)) {
      f.pos.x = wasX;
      f.pos.z = wasZ;
    } else {
      // A breathing flank can press against someone who stands still.
      // Step to the nearest free spot, starting with the one away from its face.
      for (let i = 0; i < 160; i++) {
        const turn = (i % 8) * (Math.PI / 4);
        const far = 0.1 * (1 + Math.floor(i / 8));
        f.pos.x = x + Math.sin(turn) * far;
        f.pos.z = z + Math.cos(turn) * far;
        if (!solid(f.pos.x, f.pos.z)) return;
      }
    }
  }

  private fly(f: Fighter, input: Input, dt: number) {
    const F = T.fighter;
    f.airTime += dt;
    f.vel
      .addScaledVector(fwd, input.y * F.airAccel * dt)
      .addScaledVector(right, input.x * F.airAccel * dt);
    this.bank(f, input, dt);
    f.vel.y -= F.gravity * dt;
    tame(f.vel, dt);
    f.pos.addScaledVector(f.vel, dt);
    if (f.airTime > F.clear) {
      const box = this.touching(f.pos, 0.9);
      if (box) {
        box.toLocal(f.pos, c);
        this.attach(f, box, c, nearestFace(c, box.half));
        return;
      }
    }
    if (f.pos.y <= 0) {
      f.pos.y = 0;
      const speed = -f.vel.y;
      if (speed > F.fallSafe) {
        f.health = Math.max(5, f.health - (speed - F.fallSafe) * 2);
        f.sinceHurt = 0;
        this.events.push({ type: "hurt", who: f.id, damage: speed - F.fallSafe });
      }
      f.state = "ground";
      f.links = 0;
      // Knocked down is not landed.
      f.isSliding = f.loose <= f.airTime + F.clear && Math.hypot(f.vel.x, f.vel.z) > F.run + 2;
      if (f.isSliding) this.flow(f, "land");
    }
  }

  /** In fast flight the keys turn your path instead of only pushing at it. */
  private bank(f: Fighter, input: Input, dt: number) {
    const speed = Math.hypot(f.vel.x, f.vel.z);
    if (speed < T.swing.flow || Math.hypot(input.x, input.y) < 0.2) return;
    b.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    const turned = Math.atan2(b.x, b.z) - Math.atan2(f.vel.x, f.vel.z);
    const left = Math.atan2(Math.sin(turned), Math.cos(turned));
    // Straight back is a brake, not a turn.
    if (Math.abs(left) > 2.4) return;
    const most = T.swing.turn * dt;
    f.vel.applyAxisAngle(UP, Math.max(-most, Math.min(most, left)));
  }

  touching(p: Vector3, pad: number, skip?: Box): Box | null {
    for (const box of this.stones()) {
      if (box === skip) continue;
      box.toLocal(p, c);
      if (
        Math.abs(c.x) < box.half.x + pad &&
        Math.abs(c.y) < box.half.y + pad &&
        Math.abs(c.z) < box.half.z + pad
      )
        return box;
    }
    return null;
  }

  private attach(f: Fighter, box: Box, local: Vector3, face: Face) {
    const at = local.clone().clamp(n.copy(box.half).negate(), box.half);
    at.setComponent(face.axis, face.sign * box.half.getComponent(face.axis));
    f.on = { box, face: { axis: face.axis, sign: face.sign }, local: at };
    f.state = "climb";
    this.carry(f);
    f.transferWait = 0.3;
    if (f.hook && f.hook.flight <= 0) f.release();
  }

  /** What the giant adds when you jump off it: its own speed there, up to a limit. */
  private toss(box: Box, local: Vector3, out: Vector3) {
    return box.velocityAt(local, T.step, out).clampLength(0, T.swing.toss);
  }

  /** Arriving fast turns into a run along the stone. What drove you into it helps you along it. */
  private carry(f: Fighter) {
    const S = T.swing;
    const on = f.on!;
    const input = this.inputs.get(f.id);
    // Only your own speed counts. A hand that sweeps into you is no run.
    if (f.vel.length() < S.flow || !input || input.brace) {
      f.vel.set(0, 0, 0);
      return;
    }
    f.vel.sub(on.box.velocityAt(on.local, T.step, b));
    const face = faceNormal(on.face, on.box, new Vector3());
    const into = Math.max(0, -f.vel.dot(face));
    f.vel.addScaledVector(face, -f.vel.dot(face)).multiplyScalar(0.9);
    this.along(input, face, b);
    f.vel.addScaledVector(b, into * 0.5);
    if (f.vel.length() > S.run) f.vel.setLength(S.run);
    if (f.vel.length() > T.fighter.climbTop) this.flow(f, "run");
  }

  /** Where the keys point on a face. On a wall, forward means up. On top, it means where you look. */
  private along(input: Input, face: Vector3, out: Vector3) {
    if (face.y > 0.55) out.copy(fwd).multiplyScalar(input.y).addScaledVector(right, input.x);
    else {
      b2.copy(UP).addScaledVector(face, -UP.dot(face)).normalize();
      across.copy(b2).cross(face).normalize();
      if (across.dot(right) < 0) across.negate();
      out.copy(b2).multiplyScalar(input.y).addScaledVector(across, input.x);
    }
    out.addScaledVector(face, -out.dot(face));
    if (out.lengthSq() > 1) out.normalize();
    return out;
  }

  private zip(f: Fighter, leap: boolean, dt: number) {
    const h = f.hook;
    if (!h) {
      f.state = "air";
      return;
    }
    const at = h.box.toWorld(h.local, a);
    b.copy(at).sub(f.pos);
    const d = b.length();
    b.divideScalar(d || 1);
    f.facing = Math.atan2(b.x, b.z);
    if (leap) {
      f.vel.copy(b.multiplyScalar(Math.max(26, f.vel.length() * 0.85))).addScaledVector(UP, 9);
      f.letGo();
      f.airTime = 0;
      this.flow(f, "release");
      return;
    }
    const speed = haste(f.vel, b, dt);
    if (d < speed * dt + 1.5) {
      this.arrive(f, at);
      return;
    }
    f.vel.copy(b).multiplyScalar(speed);
    f.pos.addScaledVector(f.vel, dt);
  }

  /** Is this point on the open chest? */
  isWound(p: Vector3) {
    const chest = this.giant.chest;
    chest.box.toLocal(p, c);
    return (
      Math.abs(c.x) < chest.box.half.x + 1 &&
      Math.abs(c.y) < chest.box.half.y + 1 &&
      Math.abs(c.z) < chest.box.half.z + 2.7
    );
  }

  private climb(f: Fighter, input: Input, leap: boolean, dt: number) {
    const F = T.fighter;
    const on = f.on;
    if (!on) {
      f.state = "air";
      return;
    }
    const g = this.giant;
    faceNormal(on.face, on.box, n);
    const flatTop = n.y > 0.55;
    if (leap) {
      // Kicking off keeps your run, and a rising arm throws you.
      f.vel
        .add(this.toss(on.box, on.local, b))
        .addScaledVector(n, flatTop ? 3 : F.leap)
        .addScaledVector(UP, F.leap);
      f.vel.addScaledVector(fwd, input.y * F.leap).addScaledVector(right, input.x * F.leap);
      f.pos.addScaledVector(n, 1.2);
      f.on = null;
      f.state = "air";
      f.airTime = 0;
      f.loose = 0;
      this.flow(f, "leap");
      return;
    }
    const shaking = g.mood === "shake" && g.clock > T.giant.shakeWarn;
    if (input.brace && f.grip > 0) {
      f.vel.set(0, 0, 0);
      if (shaking) f.grip = Math.max(0, f.grip - dt);
    } else {
      f.grip = Math.min(F.grip, f.grip + dt * 1.5);
      if (shaking) {
        this.throwOff(f, 10);
        return;
      }
      if (this.pace(f, input, flatTop, dt).lengthSq() > 0.0001) {
        a.copy(f.vel).multiplyScalar(dt);
        f.facing = flatTop ? Math.atan2(a.x, a.z) : Math.atan2(-n.x, -n.z);
        on.box.toWorld(on.local, b).add(a);
        on.box.toLocal(b, on.local);
        on.local.setComponent(on.face.axis, on.face.sign * on.box.half.getComponent(on.face.axis));
        for (const ax of [0, 1, 2] as const) {
          const h = on.box.half.getComponent(ax);
          const p = on.local.getComponent(ax);
          if (ax === on.face.axis || Math.abs(p) <= h) continue;
          const next: Face = { axis: ax, sign: p > 0 ? 1 : -1 };
          if (f.vel.length() > T.swing.vault && this.overEdge(f, next)) return;
          on.face = next;
          on.local.setComponent(ax, on.face.sign * h);
          break;
        }
        on.local.clamp(c.copy(on.box.half).negate(), on.box.half);
        if (f.transferWait <= 0) {
          // Walked into another part: step across onto it.
          on.box.toWorld(on.local, b).addScaledVector(n, 0.8);
          const next = this.touching(b, 0.1, on.box);
          if (next) {
            next.toLocal(b, c);
            f.vel.add(on.box.velocityAt(on.local, dt, b));
            this.attach(f, next, c, nearestFace(c, next.half));
          }
        }
      }
    }
    if (f.on) f.on.box.toWorld(f.on.local, f.pos);
    if (f.pos.y < 0.1) {
      f.pos.y = 0;
      f.on = null;
      f.state = "ground";
    } else if (this.outcome === "fighting" && g.chest.broken && this.isWound(f.pos))
      this.finish("won");
  }

  /** Speed along the stone: a climb, or a run that wears off when you arrived faster than that. */
  private pace(f: Fighter, input: Input, flatTop: boolean, dt: number) {
    const S = T.swing;
    const usual = flatTop ? T.fighter.climbTop : T.fighter.climbWall;
    this.along(input, n, a);
    const isDriven = a.lengthSq() > 0.01;
    f.vel.addScaledVector(n, -f.vel.dot(n));
    const speed = f.vel.length();
    if (speed < usual + 0.5) return f.vel.copy(a).multiplyScalar(isDriven ? usual : 0);
    if (isDriven) f.vel.addScaledVector(a, speed * 3.5 * dt);
    const worn = (isDriven ? S.wear : S.stop) + Math.max(0, f.vel.y / speed) * S.climbing;
    return f.vel.setLength(Math.max(0, speed - worn * dt));
  }

  /** A fast run meets an edge. Up over the top it vaults on, anywhere else it flies. */
  private overEdge(f: Fighter, next: Face) {
    const on = f.on!;
    if (faceNormal(next, on.box, b).y > 0.55) {
      const speed = f.vel.length();
      f.vel.addScaledVector(n, -speed).addScaledVector(b, -f.vel.dot(b));
      f.vel.setLength(speed * 0.9);
      this.flow(f, "vault");
      return false;
    }
    f.vel.add(this.toss(on.box, on.local, c)).addScaledVector(n, 5);
    f.vel.y += 6;
    on.box.toWorld(on.local, f.pos).addScaledVector(n, 1.2);
    f.on = null;
    f.letGo();
    f.airTime = 0;
    this.flow(f, "leap");
    return true;
  }

  /** Holding a plate. The giant does the work; you decide how long to hold on. */
  private pull(f: Fighter, input: Input, haul: boolean, dt: number) {
    const h = f.hook;
    if (!h?.plate) {
      f.state = "air";
      return;
    }
    const H = T.hook;
    const at = h.box.toWorld(h.local, a);
    h.box.velocityAt(h.local, dt, c);
    n.copy(at).sub(f.pos);
    const d = n.length();
    n.divideScalar(d || 1);
    f.facing = Math.atan2(n.x, n.z);
    // Moving toward the plate eases the cable, moving away strains it.
    b.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);
    const toward = b.dot(c.y === 0 && c.x === 0 ? n : b2.copy(n).setY(0).normalize());
    let pulled: number;
    if (h.hanging) {
      pulled = c.length() * H.tearHanging;
      f.airTime += dt;
      b.copy(right).multiplyScalar(input.x);
      hang(f, at, c, h.plate.outward(f.pos, b2), b, input.dodge, input.brace, H.near, dt);
      const box = this.touching(f.pos, 0.6);
      if (box) this.lean(f, box, 0.6);
      if (f.pos.y < 0) {
        f.pos.y = 0;
        h.hanging = false;
        h.length = f.pos.distanceTo(at);
      }
    } else {
      pulled = Math.max(0, c.dot(n)) * H.tearPerMetre;
      if (d > h.length) {
        // Dragged across the flats.
        const slip = Math.min(d - h.length, 14 * dt);
        f.pos.addScaledVector(b2.copy(n).setY(0).normalize(), slip);
        h.length += (d - h.length) * 0.6 * dt;
      } else h.length = Math.max(d, 6);
      if (toward > 0.2) f.pos.addScaledVector(b2.copy(n).setY(0).normalize(), toward * 5 * dt);
      f.pos.y = 0;
      this.keepOut(f);
      if (f.state !== "tether") return;
      if (d > f.rig.range * 1.5) {
        f.release();
        f.state = "ground";
        return;
      }
    }
    // The moment the giant pulls the cable tight is the best moment to haul.
    f.taut = pulled > H.taut ? f.taut + dt : 0;
    if (haul && f.strike <= 0) {
      const caught = f.taut > 0 && f.taut < H.catchTime;
      f.strike = H.haulTime;
      f.strain += (caught ? H.catchStrain : H.haulStrain) * f.rig.strain;
      this.events.push({ type: "haul", who: f.id, at: at.clone(), caught });
      this.noise(f.pos, T.noise.haul, f.id);
      this.tear(h.plate, (caught ? H.catchTear : H.haulTear) * f.rig.haul * this.heave);
      if (!f.hook) return;
    }
    const ease = Math.max(0, toward);
    const lean = Math.max(0, -toward);
    const torn = pulled * (1 - 0.45 * ease) * (1 + 0.35 * lean) + 1.2 + lean * 2.5;
    this.tear(h.plate, torn * this.heave * dt);
    if (!f.hook) return;
    f.strain +=
      pulled * H.strain * f.rig.strain * (1 + 0.4 * lean) * dt -
      (H.ease + ease * H.easeIn) * dt * (pulled > 6 ? 0.55 : 1);
    f.strain = Math.max(0, f.strain);
    if (f.strain < 1) return;
    this.events.push({ type: "snap", who: f.id });
    f.health = Math.max(5, f.health - H.snapDamage);
    f.sinceHurt = 0;
    f.vel.copy(n).multiplyScalar(-16).addScaledVector(UP, 8);
    f.release();
    f.state = "air";
    f.airTime = 0;
  }

  // ---------------------------------------------------------------- computer fighters

  private stepComputer(f: Fighter, dt: number) {
    const mind = f.brain;
    const g = this.giant;
    f.sinceHurt += dt;
    f.dodge = Math.max(0, f.dodge - dt);
    if (f.sinceHurt > T.fighter.regenDelay)
      f.health = Math.min(100, f.health + T.fighter.regen * dt);
    mind.think -= dt;
    if (f.state === "air") {
      f.vel.y -= T.fighter.gravity * dt;
      f.pos.addScaledVector(f.vel, dt);
      if (f.pos.y <= 0) {
        f.pos.y = 0;
        f.state = "ground";
      }
      return;
    }
    if (f.state !== "ground" && f.state !== "tether") {
      f.on = null;
      f.state = "air";
      return;
    }
    if (mind.think <= 0) {
      mind.think = 0.5 + this.rand() * 0.7;
      if (f.state === "ground") {
        const calm = this.outcome === "calm";
        const open = calm ? [] : g.holds.filter((p) => !p.broken);
        let best: Plate | null = null;
        let far: number = this.callLeft > 0 ? 60 : 36;
        for (const p of open) {
          const d = flat(p.box.pos, f.pos);
          const taken = this.fighters.filter((x) => x.brain.plate === p).length;
          const room = T.company.maxAiHooksPerPlate * (this.callLeft > 0 ? 2 : 1);
          if (d < far && taken < room) {
            best = p;
            far = d;
          }
        }
        if (best && this.rand() < (this.callLeft > 0 ? 0.9 : 0.35)) {
          mind.plate = best;
          f.state = "tether";
          f.hook = {
            flight: 0,
            box: best.box,
            plate: best,
            local: new Vector3((this.rand() - 0.5) * 8, (this.rand() - 0.5) * 10, best.box.half.z),
            length: 0,
            hanging: false,
          };
          mind.think = 2.5 + this.rand() * 3;
        } else {
          const angle = (f.id * 2.4 + this.time * 0.04) % (Math.PI * 2);
          g.post(f, angle, calm, mind.goal);
        }
      } else {
        f.state = "ground";
        f.release();
        mind.plate = null;
      }
    }
    if (f.state === "tether") {
      const h = f.hook;
      if (!h?.plate || h.plate.broken) {
        f.release();
        mind.plate = null;
        f.state = "ground";
        return;
      }
      h.box.toWorld(h.local, a);
      h.box.velocityAt(h.local, dt, c);
      b.copy(a).sub(f.pos);
      const d = b.length();
      b.divideScalar(d || 1);
      f.facing = Math.atan2(b.x, b.z);
      if (h.plate.tear < h.plate.toughness * T.company.aiLimit)
        this.tear(h.plate, Math.max(0, c.dot(b)) * T.company.aiTear * this.heave * dt);
      if (d > 50) mind.think = 0;
      return;
    }
    mind.plate = null;
    // Brave fighters react late to a ring. That is why some of them fall.
    for (const r of this.rings) {
      const gap = flat(f.pos, r.at) - r.radius;
      if (gap > 0 && gap < 3.5 && f.dodge <= 0 && f.lastRing !== r.id) {
        f.lastRing = this.rand() < 0.9 ? r.id : f.lastRing;
        f.dodge = T.fighter.dodgeTime;
      }
    }
    b.copy(mind.goal).sub(f.pos).setY(0);
    const d = b.length();
    const run = f.isCarrying ? T.carry.speed : T.fighter.run * (0.86 + mind.nerve * 0.16);
    const speed = d > 3 ? run : 0;
    b.divideScalar(d || 1).multiplyScalar(f.dodge > 0 ? 20 : speed);
    f.vel.lerp(b, 1 - Math.exp(-7 * dt)).setY(0);
    f.pos.addScaledVector(f.vel, dt);
    f.pos.y = 0;
    if (speed > 0) f.facing = Math.atan2(f.vel.x, f.vel.z);
    this.keepOut(f);
  }
}

const b2 = new Vector3();
const across = new Vector3();
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
export const eye = (f: Fighter, out: Vector3) => out.copy(f.pos).setY(f.pos.y + 1.7);
