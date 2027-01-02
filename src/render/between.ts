import { type Quaternion, Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Colossus } from "../sim/colossus";
import type { Fighter } from "../sim/fighter";
import { Keelpicker } from "../sim/keelpicker";
import { T } from "../sim/tuning";
import type { World } from "../sim/world";

/** Whoever moves further than this in one step, in metres, was put there and did not go there. */
const JUMP = 6;

/** A number of the rules that runs on evenly, like the radius of a ring. */
interface Run {
  get(): number;
  set(to: number): void;
  was: number;
  now: number;
}

/**
 * The rules move everything 60 times a second. A screen may show far more pictures than that. While
 * one picture is drawn, this puts every body on its way between the last two steps, and back where
 * the rules left it before they run again. They never see these places.
 */
export class Between {
  private readonly spots: Vector3[] = [];
  private readonly turns: Quaternion[] = [];
  private readonly boxes: Box[] = [];
  private readonly runs: Run[] = [];
  private readonly people: Fighter[] = [];
  /** Where each was before the last step, and where that step left it. */
  private spotWas: Float64Array = new Float64Array(0);
  private spotNow: Float64Array = new Float64Array(0);
  private turnWas: Float64Array = new Float64Array(0);
  private turnNow: Float64Array = new Float64Array(0);
  private faceWas: Float64Array = new Float64Array(0);
  private faceNow: Float64Array = new Float64Array(0);
  /** The box of the step before, kept so far behind that its speed stays true. */
  private boxWas: Float64Array = new Float64Array(0);
  private isSet = false;
  private isIn = false;

  /** Call this right before each step of the rules. */
  before(world: World) {
    this.gather(world);
    this.spotWas = room(this.spotWas, this.spots.length * 3);
    this.turnWas = room(this.turnWas, this.turns.length * 4);
    for (const [i, p] of this.spots.entries()) p.toArray(this.spotWas, i * 3);
    for (const [i, q] of this.turns.entries()) q.toArray(this.turnWas, i * 4);
    this.faceWas = room(this.faceWas, this.people.length);
    for (const [i, f] of this.people.entries()) this.faceWas[i] = f.facing;
    for (const r of this.runs) r.was = r.get();
    this.isSet = true;
  }

  /** Another world, or another part of the hunt: nothing to come from. */
  forget() {
    this.isSet = false;
  }

  /** Draws one picture `share` of the way from the step before to the last one. */
  show(world: World, share: number, draw: () => void) {
    if (!this.isSet || share >= 1) return draw();
    world.settle();
    this.enter(share);
    try {
      draw();
    } finally {
      this.leave();
    }
  }

  private enter(share: number) {
    if (this.isIn) throw new Error("Already between two steps");
    this.isIn = true;
    const { spotWas, turnWas } = this;
    this.spotNow = room(this.spotNow, this.spots.length * 3);
    this.turnNow = room(this.turnNow, this.turns.length * 4);
    this.boxWas = room(this.boxWas, this.boxes.length * 3);
    for (const [i, b] of this.boxes.entries()) b.prevPos.toArray(this.boxWas, i * 3);
    for (const [i, p] of this.spots.entries()) {
      p.toArray(this.spotNow, i * 3);
      was.fromArray(spotWas, i * 3);
      if (was.distanceToSquared(p) < JUMP * JUMP) p.lerpVectors(was, p, share);
    }
    // The places of the boxes come first among the spots, in the same order.
    for (const [i, b] of this.boxes.entries())
      b.prevPos.add(b.pos).sub(was.fromArray(this.spotNow, i * 3));
    for (const [i, q] of this.turns.entries()) {
      q.toArray(this.turnNow, i * 4);
      const k = i * 4;
      const dot =
        q.x * turnWas[k] + q.y * turnWas[k + 1] + q.z * turnWas[k + 2] + q.w * turnWas[k + 3];
      const a = (dot < 0 ? -1 : 1) * (1 - share);
      q.set(
        turnWas[k] * a + q.x * share,
        turnWas[k + 1] * a + q.y * share,
        turnWas[k + 2] * a + q.z * share,
        turnWas[k + 3] * a + q.w * share,
      ).normalize();
    }
    for (const r of this.runs) {
      r.now = r.get();
      r.set(r.was + (r.now - r.was) * share);
    }
    this.faceNow = room(this.faceNow, this.people.length);
    for (const [i, f] of this.people.entries()) {
      this.faceNow[i] = f.facing;
      // The short way round.
      const turned = f.facing - this.faceWas[i];
      f.facing -= Math.atan2(Math.sin(turned), Math.cos(turned)) * (1 - share);
    }
  }

  private leave() {
    for (const [i, p] of this.spots.entries()) p.fromArray(this.spotNow, i * 3);
    for (const [i, q] of this.turns.entries()) q.fromArray(this.turnNow, i * 4);
    for (const [i, b] of this.boxes.entries()) b.prevPos.fromArray(this.boxWas, i * 3);
    for (const [i, f] of this.people.entries()) f.facing = this.faceNow[i];
    for (const r of this.runs) r.set(r.now);
    this.isIn = false;
  }

  private gather(world: World) {
    const { spots, turns, boxes, runs, people } = this;
    spots.length = turns.length = boxes.length = runs.length = people.length = 0;
    const box = (b: Box) => {
      boxes.push(b);
      turns.push(b.quat);
    };
    const giant = (g: Colossus) => {
      for (const b of g.parts) box(b);
      for (const p of g.plates) box(p.box);
    };
    giant(world.giant);
    for (const f of world.friends) {
      giant(f.actor);
      for (const b of f.parts) box(b);
      turns.push(f.quat);
    }
    for (const b of boxes) spots.push(b.pos);
    for (const g of [world.giant, ...world.friends.map((f) => f.actor)]) {
      spots.push(g.body);
      if (!(g instanceof Keelpicker)) continue;
      spots.push(g.hub);
      runs.push(run(g, "curl"), run(g, "yaw"));
    }
    for (const f of world.friends) spots.push(f.at);
    for (const f of world.fighters) {
      spots.push(f.pos);
      people.push(f);
      // A hook that bites this step is there. Only one in flight is under way.
      if (f.hook && f.hook.flight > T.step) runs.push(run(f.hook, "flight"));
    }
    for (const r of world.rings) runs.push(run(r, "radius"));
  }
}

const was = new Vector3();
const room = (a: Float64Array, size: number): Float64Array =>
  a.length >= size ? a : new Float64Array(Math.ceil(size * 1.5));
function run<K extends string>(of: Record<K, number>, key: K): Run {
  return {
    get: () => of[key],
    set: (to) => {
      of[key] = to as Record<K, number>[K];
    },
    was: 0,
    now: 0,
  };
}
