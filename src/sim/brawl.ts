/**
 * How creatures fight a hunter up close: they wait, circle, warn, rush, rest and stagger. The rooms
 * inside the giants and the shore use these same rules. Whoever owns the fight says who is there,
 * where the ground is and what a hit does.
 */
import { Vector3 } from "three";
import type { Fighter } from "./fighter";
import { T } from "./tuning";

export type Mood =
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

/** What makes one kind fight differently from another. Metres, seconds, health. */
export interface Build {
  readonly health: number;
  readonly speed: number;
  /** The distance it keeps while it circles. */
  readonly near: number;
  /** Seconds of warning before every attack. */
  readonly windup: number;
  readonly damage: number;
  readonly recover: number;
  /** It lets you come this close before it moves. */
  readonly wake: number;
  /** The rush: how fast, how long, and how near it hits. */
  readonly dash: number;
  readonly rush: number;
  readonly reach: number;
  /** Seconds off balance. */
  readonly stagger: number;
  /** The least seconds of rest after an attack. */
  readonly rest: number;
}

export class Brawler {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  facing = 0;
  health: number;
  readonly full: number;
  mood: Mood = "wait";
  move: Move = "lunge";
  clock = 0;
  readonly aim = new Vector3();
  readonly from = new Vector3();
  hasHit = false;
  /** Seconds until it wants to attack again. */
  patience = 0;
  combo = 0;
  constructor(
    readonly id: number,
    /** Those with the same number fight together. */
    readonly area: number,
    at: Vector3,
    readonly turn: 1 | -1,
    readonly build: Build,
  ) {
    this.pos.copy(at);
    this.full = this.health = build.health;
  }
  get alive() {
    return this.mood !== "gone" && this.mood !== "kneel" && this.mood !== "asleep";
  }
  set(mood: Mood) {
    this.mood = mood;
    this.clock = 0;
    this.hasHit = false;
  }
}

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);

/** Light enough to pull off its feet and into reach of the blade. */
export function haul(s: Brawler, to: Vector3) {
  a.copy(to).sub(s.pos).setY(0);
  const d = a.length();
  s.set("stagger");
  s.vel
    .copy(a.divideScalar(d || 1))
    .multiplyScalar(Math.max(0, d - 2.4) * 3.4)
    .setY(0);
}

/** What a blow takes. Off balance it hurts more. */
export const taken = (s: Brawler, damage: number) => damage * (s.mood === "stagger" ? 1.5 : 1);

/** A blow that did not end it. Only a heavy one stops a rush. `away` is a level unit vector. */
export function reel(s: Brawler, away: Vector3, heavy: boolean) {
  if (s.mood === "attack" && !heavy) return;
  if (s.mood !== "stagger") s.set("stagger");
  s.clock = Math.max(s.clock, s.build.stagger - (heavy ? 1.1 : 0.55));
  s.vel.copy(away).multiplyScalar(heavy ? T.inside.strike.throw : 3);
  if (heavy) s.vel.y = 5;
}

/** The fight of one place. */
export abstract class Brawl<B extends Brawler> {
  protected abstract get all(): readonly B[];
  protected abstract get hunters(): readonly Fighter[];
  protected abstract rand(): number;
  /** It begins to warn. */
  protected abstract warn(s: B): void;
  protected abstract hurt(f: Fighter, damage: number, from: Vector3): void;
  /** Height of the ground below a point. */
  protected abstract floorAt(x: number, z: number, y: number): number;

  /** Where its feet are after a step on the ground. */
  protected footing(p: Vector3, _dt: number) {
    return this.floorAt(p.x, p.z, p.y);
  }
  /** Picks the attack. */
  protected choose(s: B, _far: number) {
    s.move = "lunge";
    s.combo = 0;
  }
  /** Share of the usual warning. */
  protected haste(_s: B) {
    return 1;
  }
  /** The warning is over and the attack begins. */
  protected loose(_s: B, _target: Fighter | null) {}
  /** After a rush or a sweep. */
  protected next(s: B) {
    s.set("recover");
  }
  /** Came down on the ground. */
  protected landed(_s: B, _ground: number) {}
  /** After every step it moved. */
  protected moved(_s: B, _ground: number) {}

  think(s: B, dt: number) {
    if (!s.alive) return;
    const K = s.build;
    s.clock += dt;
    if (s.mood === "rise") {
      if (s.clock > 1.2) s.set("drift");
      return;
    }
    let target: Fighter | null = null;
    let d = Number.POSITIVE_INFINITY;
    for (const f of this.hunters) {
      if (!f.alive) continue;
      const far = flat(f.pos, s.pos);
      if (far < d) {
        d = far;
        target = f;
      }
    }
    if (s.mood === "wait") {
      // It lets you come close before it moves. It was here first.
      if (d < K.wake) s.set("drift");
      else return;
    }
    a.set(0, 0, 0);
    if (target) a.copy(target.pos).sub(s.pos).setY(0).normalize();
    switch (s.mood) {
      case "drift": {
        turnTo(s, 8, dt);
        s.patience -= dt;
        // Circle, keeping its own distance.
        const gap = d - K.near;
        b.copy(a).multiplyScalar(Math.max(-1, Math.min(1, gap * 0.5)));
        b.addScaledVector(c.set(a.z, 0, -a.x), s.turn * (Math.abs(gap) < 4 ? 0.75 : 0.25));
        // Do not crowd each other.
        for (const o of this.all)
          if (o !== s && o.alive && o.area === s.area) {
            const e = flat(o.pos, s.pos);
            if (e < 3.5 && e > 0.01)
              b.addScaledVector(c.copy(s.pos).sub(o.pos).setY(0).divideScalar(e), 0.9);
          }
        if (b.lengthSq() > 1) b.normalize();
        s.vel.lerp(b.multiplyScalar(K.speed), 1 - Math.exp(-6 * dt));
        if (target && s.patience <= 0 && d < K.near + 7 && this.busy(s) < T.inside.attackers) {
          this.choose(s, d);
          s.set("windup");
          this.warn(s);
        }
        break;
      }
      case "windup":
        s.vel.multiplyScalar(Math.exp(-7 * dt));
        turnTo(s, s.clock < K.windup * 0.75 ? 9 : 1, dt);
        if (s.clock < K.windup * this.haste(s)) break;
        s.from.copy(s.pos);
        if (target) s.aim.copy(target.pos);
        s.set("attack");
        this.loose(s, target);
        break;
      case "attack":
        this.attack(s, dt);
        break;
      case "recover":
        s.vel.multiplyScalar(Math.exp(-6 * dt));
        if (s.clock > K.recover) {
          s.patience = K.rest + this.rand() * 1.4;
          s.set("drift");
        }
        break;
      case "stagger":
        if (s.pos.y <= this.floorAt(s.pos.x, s.pos.z, s.pos.y) + 0.01)
          s.vel.multiplyScalar(Math.exp(-4 * dt));
        if (s.clock > K.stagger) {
          s.patience = 0.5 + this.rand();
          s.set("drift");
        }
        break;
    }
    this.walk(s, dt);
  }

  private busy(s: B) {
    let n = 0;
    for (const o of this.all)
      if (o.area === s.area && (o.mood === "windup" || o.mood === "attack")) n++;
    return n;
  }

  /** Hits whoever is this near and in front of it, once in an attack. */
  protected strike(s: B, reach: number, front: number) {
    if (s.hasHit) return;
    for (const f of this.hunters) {
      if (!f.alive || f.safe || Math.abs(f.pos.y - s.pos.y) > 3) continue;
      b.copy(f.pos).sub(s.pos).setY(0);
      if (b.length() > reach) continue;
      b.normalize();
      if (b.x * Math.sin(s.facing) + b.z * Math.cos(s.facing) < front) continue;
      s.hasHit = true;
      this.hurt(f, s.build.damage, s.pos);
    }
  }

  protected attack(s: B, _dt: number) {
    if (s.move === "shot") {
      if (s.clock > 0.3) s.set("recover");
      return;
    }
    if (s.move !== "lunge") return;
    s.vel.set(Math.sin(s.facing), 0, Math.cos(s.facing)).multiplyScalar(s.build.dash);
    this.strike(s, s.build.reach, -0.2);
    if (s.clock > s.build.rush) {
      s.vel.multiplyScalar(0.25);
      this.next(s);
    }
  }

  protected walk(s: B, dt: number) {
    // Nothing under its feet any more: it drops, whatever it was doing.
    if (this.floorAt(s.pos.x, s.pos.z, s.pos.y) < s.pos.y - 1.6)
      if (s.mood !== "stagger") s.set("stagger");
    const free = s.mood === "stagger";
    a.copy(s.pos).addScaledVector(s.vel, dt);
    const ground = this.floorAt(a.x, a.z, s.pos.y);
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
        this.landed(s, ground);
      }
    } else {
      s.pos.y = ground;
      s.vel.y = 0;
    }
    this.moved(s, ground);
  }
}

function turnTo(s: Brawler, rate: number, dt: number) {
  const want = Math.atan2(a.x, a.z) - s.facing;
  s.facing += Math.atan2(Math.sin(want), Math.cos(want)) * (1 - Math.exp(-rate * dt));
}
