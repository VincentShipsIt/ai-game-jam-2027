import { Vector3 } from "three";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

/**
 * Plays like a person and not like the computer: sees everything a quarter of a second late, holds
 * a key all the way or not at all, never for less than a moment, and aims a little off.
 */
export type Device = "keyboard" | "controller" | "touch";
export const DEVICES: readonly Device[] = ["keyboard", "controller", "touch"];

interface Wish {
  /** To the right, and toward where you look. -1, 0 or 1. */
  x?: number;
  y?: number;
  up?: boolean;
  down?: boolean;
  hook?: boolean;
}
/** Seconds between seeing and doing, the shortest press, and how far the aim is off in radians. */
const HANDS = {
  keyboard: { late: 0.25, press: 0.09, off: 0.06 },
  controller: { late: 0.25, press: 0.1, off: 0.09 },
  touch: { late: 0.3, press: 0.12, off: 0.12 },
};

/** What the person sees of their place on the cable: from the hook, and how it changes. */
interface View {
  from: Vector3;
  vel: Vector3;
  time: number;
}

export class Person {
  readonly world: World;
  readonly me: Fighter;
  readonly look = new Vector3();
  readonly right = new Vector3();
  private readonly seen: View[] = [];
  private readonly keys = new Map<string, { on: boolean; since: number; stick: number }>();
  private readonly last = new Vector3();
  hookedFor = 0;

  constructor(
    map: number,
    seed: number,
    readonly device: Device = "keyboard",
    plate = false,
  ) {
    const world = new World(seed, map);
    const me = world.join()!;
    // It walks and strikes, but nobody can practise on a giant that shakes them off.
    const { giant } = world;
    const turnTo = giant.setMood.bind(giant) as (mood: string) => void;
    giant.setMood = (mood: string) => mood !== "shake" && turnTo(mood);
    // Blows and rings have tests of their own.
    Object.assign(world, { hurt: () => {} });
    this.world = world;
    this.me = me;
    // In the air beside the giant, on the side and at the distance this seed gives.
    const side = seed % 2 ? 1 : -1;
    const { torso } = world.giant;
    const target = plate
      ? world.giant.plates
          // You hang beside a plate on your own side. One on a top is only flown to.
          .filter((p) => !p.broken && p !== world.giant.chest && p.kind !== "crest")
          .filter((p) => map !== 0 || (p.box.pos.x - torso.pos.x) * side > 0)
          .sort((p, q) => q.box.pos.y - p.box.pos.y)[0].box.pos
      : torso.pos;
    me.pos.set(
      torso.pos.x + side * (torso.half.x + 24 + (seed % 4) * 4),
      Math.max(12, target.y - 10),
      target.z + (seed % 3) * 3 - 3,
    );
    me.state = "air";
    const off = HANDS[device].off * (seed % 2 ? 1 : -0.7);
    this.look
      .copy(target)
      .sub(me.pos)
      .setY(target.y + (plate ? 0 : 5) - me.pos.y - 1.7)
      .normalize()
      .applyAxisAngle(UP, plate ? 0 : off);
    this.right.copy(this.look).cross(UP).normalize();
  }

  /** The hook's place, or null when nobody hangs. */
  anchor(out = new Vector3()) {
    const h = this.me.hook;
    return h && h.flight <= 0 ? h.box.toWorld(h.local, out) : null;
  }
  get isHanging() {
    return this.me.state === "swing" || (this.me.state === "tether" && !!this.me.hook?.hanging);
  }
  /** From the hook to the person, now. */
  get offset() {
    const at = this.anchor();
    return at ? this.me.pos.clone().sub(at) : null;
  }
  /** What the eyes report: the world as it was a moment ago. */
  get view() {
    const until = this.world.time - HANDS[this.device].late;
    let view: View | undefined;
    for (const v of this.seen) if (v.time <= until) view = v;
    return view;
  }
  private key(name: string, want: number) {
    const now = this.world.time;
    const k = this.keys.get(name) ?? { on: false, since: -9, stick: 0 };
    this.keys.set(name, k);
    const isWanted = want !== 0;
    if (isWanted !== k.on && (!k.on || now - k.since >= HANDS[this.device].press)) {
      k.on = isWanted;
      k.since = now;
    }
    // A thumb stick needs a moment to get to the edge and back. A key does not.
    if (this.device === "keyboard") k.stick = k.on ? 1 : 0;
    else k.stick += Math.max(-0.14, Math.min(0.14, (k.on ? 1 : 0) - k.stick));
    return k.stick < 0.16 ? 0 : k.stick;
  }
  act(wish: Wish) {
    const { me, world } = this;
    const input: Input = { ...idle(), look: this.look };
    input.hook = wish.hook ?? true;
    input.x =
      this.key("right", Number((wish.x ?? 0) > 0)) - this.key("left", Number((wish.x ?? 0) < 0));
    input.y =
      this.key("on", Number((wish.y ?? 0) > 0)) - this.key("back", Number((wish.y ?? 0) < 0));
    input.dodge = this.key("up", Number(!!wish.up)) > 0.5;
    input.brace = this.key("down", Number(!!wish.down)) > 0.5;
    me.strain = 0;
    if (me.hook?.plate) me.hook.plate.tear = 0;
    world.send(me.id, input);
    world.step();
    const from = this.offset;
    if (!from || !this.isHanging) {
      this.seen.length = 0;
      this.hookedFor = 0;
      return;
    }
    this.hookedFor += T.step;
    const vel =
      this.hookedFor > T.step * 1.5
        ? from.clone().sub(this.last).divideScalar(T.step)
        : new Vector3();
    this.last.copy(from);
    this.seen.push({ from, vel, time: world.time });
    if (this.seen.length > 40) this.seen.shift();
  }
  wait(seconds: number, wish: Wish = {}) {
    for (let i = 0; i < seconds * 60; i++) this.act(wish);
  }
  /** Speed seen from the hook, so a walking giant does not count as movement. */
  get speed() {
    return this.seen.at(-1)?.vel.length() ?? 0;
  }
}
const UP = new Vector3(0, 1, 0);

/** Hands off the keys: seconds until at rest, and how far the height still changes afterwards. */
export function rest(p: Person, limit = 8) {
  let calm = 0;
  let time = 0;
  while (time < limit && calm < 0.5) {
    p.act({});
    time += T.step;
    if (!p.isHanging) return null;
    calm = p.speed < 1.2 ? calm + T.step : 0;
  }
  return calm >= 0.5 ? time - 0.5 : limit;
}

/** Tries to hang at a place seen from the hook. Seconds it took, or null when it never stayed there. */
export function reach(p: Person, to: Vector3, limit = 10) {
  let stayed = 0;
  for (let time = 0; time < limit; time += T.step) {
    const { view } = p;
    const wish: Wish = {};
    if (view) {
      const miss = to.clone().sub(view.from);
      // People let go a little early, because they know that they slide on.
      const x = miss.dot(p.right) - view.vel.dot(p.right) * 0.3;
      const y = miss.y - view.vel.y * 0.25;
      if (Math.abs(x) > 1.2) wish.x = Math.sign(x);
      if (y > 1.5) wish.up = true;
      if (y < -1.5) wish.down = true;
    }
    p.act(wish);
    const { offset } = p;
    if (!offset || !p.isHanging) return null;
    const miss = to.clone().sub(offset);
    const isThere = Math.abs(miss.dot(p.right)) < 2.5 && Math.abs(miss.y) < 3;
    stayed = isThere ? stayed + T.step : 0;
    if (stayed >= 1) return time - 1;
  }
  return null;
}

/** Places around the hook, in metres to the right and up from where the person came to rest. */
const SPOTS = [
  [6, 0],
  [-6, 0],
  [0, 6],
  [0, -6],
  [4, 4],
  [-4, -4],
] as const;
const middle = (a: number[]) => a.toSorted((x, y) => x - y)[a.length >> 1] ?? Number.NaN;

/** Everything a person wants from hanging on a cable, on one giant with one device. */
export function measure(map: number, device: Device, seeds: readonly number[]) {
  const rests: number[] = [];
  const heights: number[] = [];
  const stops: number[] = [];
  const steps: number[] = [];
  let hung = 0;
  let lost = 0;
  let tried = 0;
  let reached = 0;
  const hang = (seed: number, plate: boolean) => {
    const p = new Person(map, seed, device, plate);
    p.wait(0.5);
    return p;
  };
  for (const plate of [false, true])
    for (const seed of seeds) {
      // Two seconds with the hands off the keys.
      const still = hang(seed, plate);
      if (!still.isHanging) continue;
      hung++;
      const time = rest(still);
      const from = still.offset;
      if (time === null || !from) lost++;
      else {
        rests.push(time);
        still.wait(2);
        if (still.offset) heights.push(Math.abs(still.offset.y - from.y));
        else lost++;
      }
      // One second of swinging, then hands off.
      const swing = hang(seed, plate);
      rest(swing, 4);
      swing.wait(1, { x: 1 });
      const stop = rest(swing);
      if (stop === null) lost++;
      else stops.push(stop);
      // One short press.
      const tap = hang(seed, plate);
      rest(tap, 4);
      const start = tap.offset;
      tap.wait(0.15, { x: 1 });
      let far = 0;
      for (let i = 0; i < 120 && start; i++) {
        tap.act({});
        const { offset } = tap;
        if (offset) far = Math.max(far, Math.hypot(offset.x - start.x, offset.z - start.z));
      }
      if (start && tap.isHanging) steps.push(far);
      else lost++;
      for (const [x, y] of SPOTS) {
        const p = hang(seed, plate);
        rest(p, 3);
        const at = p.anchor();
        if (!p.offset || !at) {
          tried++;
          continue;
        }
        const to = p.offset.addScaledVector(p.right, x).setY(p.offset.y + y);
        at.add(to);
        // Only places where somebody could hang: below the hook, in the air, clear of the stone.
        const lean = Math.acos(-to.y / to.length());
        if (lean > 0.9 || at.y < 2 || p.world.touching(at, 1.5)) continue;
        tried++;
        if (reach(p, to) !== null) reached++;
      }
    }
  return {
    hung,
    lost,
    rest: middle(rests),
    height: middle(heights),
    stop: middle(stops),
    step: middle(steps),
    farthest: Math.max(...steps),
    tried,
    reached,
  };
}
