import { PerspectiveCamera, Vector2, Vector3 } from "three";
import { type Box, faceNormal } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Plate } from "../sim/giant";
import { World } from "../sim/world";
import { Boom, type Shot } from "./boom";
import { UP } from "./shapes";
import { Stones } from "./stones";
import { targetOutside } from "./target";

const v = new Vector3();
const w = new Vector3();
const back = new Vector3();
const right = new Vector3();
const chest = new Vector3();
const spot = new Vector3();

/** The lens needs this much air around it. The sculpted stone bulges a little out of its boxes. */
const LENS = 0.9;
/** A hand or foot this close to the view already makes the camera move in, before it arrives. */
const SOON = 2.4;
/** Other ways around the hunter when the view straight from behind is blocked: sideways, upward. */
const WAYS = [
  [0.4, 0],
  [-0.4, 0],
  [0.7, 0.05],
  [-0.7, 0.05],
  [0, 0.3],
  [0.45, 0.3],
  [-0.45, 0.3],
] as const;
/** How close to the water the lens may come. */
const LOW = 0.6;
/** The picture gets wider, up to this angle, before the hunter leaves it. */
const WIDEST = 84;
const deg = Math.PI / 180;
/** The middle of the hunter above the feet. */
const WAIST = 0.95;
/** Further than this in one step, the rules set the hunter somewhere else. */
const ELSEWHERE = 8;
/**
 * A heavy hit pushes the picture down once: this many pixels of 720, and back within 8 pictures.
 * Lighter hits than `HEAVY` push nothing.
 */
const PUSH = 6;
const PUSH_TIME = 8 / 60;
const HEAVY = 0.5;

/** What the camera must not enter. The battle outside and the hall inside both offer this. */
export type Solid = Pick<World, "aimAt" | "touching"> & {
  giant?: { plates: Plate[]; parts?: Box[]; isDirect?: boolean };
  friends?: readonly { parts: readonly Box[] }[];
  outcome?: string;
};

/** The stone or the armour that is closer than `air` to this point. */
export function near(world: Solid, p: Vector3, air: number): Box | null {
  const part = world.touching(p, air);
  if (part) return part;
  for (const { box, broken } of world.giant?.plates ?? []) {
    if (broken) continue;
    const at = box.toLocal(p, w);
    if (
      Math.abs(at.x) < box.half.x + air &&
      Math.abs(at.y) < box.half.y + air &&
      Math.abs(at.z) < box.half.z + air
    )
      return box;
  }
  return null;
}

/**
 * The camera of the hunt. Its rules, in this order, and a lower one never breaks a higher one:
 *  1. The player's hand gives the direction. Nothing else turns the view.
 *  2. The hunter is in the picture and not behind stone. The lens moves for that, the view does not turn.
 *  3. The horizon is level.
 *  4. The target is in the picture, as far as moving the lens can do it.
 */
export class ChaseCamera {
  readonly lens = new PerspectiveCamera(62, 1, 0.3, 2600);
  private readonly eyeAt = new Vector3();
  private want = 7;
  /** Extra height while you stand on a part, so its edge does not hide you. */
  private lift = 0;
  /** The way around the hunter that it is turning to, and where it is now. */
  private readonly goal = { side: 0, up: 0 };
  private side = 0;
  private up = 0;
  /** What is really used. It moves in before something arrives and eases back out after. */
  private distance = 7;
  /** How long the hunter has been under a foot or a hand, in seconds. */
  private covered = 0;
  /** People who ask their system for less motion get no widening with speed and no push. */
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  /** Where the lens points. */
  readonly seen = new Vector3(0, 0, -1);
  /** Seconds since the player turned the view. */
  idle = Number.POSITIVE_INFINITY;
  /** Where the aim lies in the picture while the lens still comes over from another camera. */
  readonly shift = new Vector2();

  private readonly boom = new Boom();
  private readonly stones = new Stones();
  private readonly stood = new Vector3(0, -99, 0);
  private readonly shot: Shot = {
    at: new Vector3(),
    vel: new Vector3(),
    ahead: new Vector3(0, 0, -1),
    right: new Vector3(1, 0, 0),
    up: new Vector3(0, 1, 0),
    wide: 1,
    tall: 1,
    far: 8,
    most: 8,
    target: null,
  };

  private beyond(look: Vector3, out: Vector3) {
    return out
      .copy(chest)
      .setY(chest.y + 1)
      .addScaledVector(right, 1.1)
      .addScaledVector(look, 60);
  }

  private ride(world: Solid, me: Fighter, look: Vector3, dt: number) {
    const { lens, boom, shot, stones } = this;
    const flies = me.state === "air" || me.state === "swing" || me.state === "zip";
    const rush =
      flies || me.state === "climb" ? Math.min(1, Math.max(0, me.vel.length() - 14) / 50) : 0;
    // Pressed between a steep look and the ground, only a wider picture still holds the hunter.
    const tight = Math.max(0, Math.min(1, (3 - boom.reach) / 1.5));
    const wide = Math.max(62 + (this.isCalm ? 0 : rush * 14), 62 + tight * 20);
    lens.fov += (wide - lens.fov) * (1 - Math.exp(-(tight ? 8 : 3) * dt));
    lens.updateProjectionMatrix();

    shot.at.copy(me.pos).setY(me.pos.y + WAIST);
    if (me.pos.distanceTo(this.stood) > ELSEWHERE) {
      boom.reset();
      shot.vel.copy(me.vel);
    }
    this.stood.copy(me.pos);
    shot.vel.lerp(me.vel, 1 - Math.exp(-10 * dt));
    shot.ahead.copy(look);
    shot.right.crossVectors(look, UP).normalize();
    shot.up.crossVectors(shot.right, look);
    shot.tall = Math.tan((lens.fov * deg) / 2);
    shot.wide = shot.tall * lens.aspect;
    // Farther in flight and beside the giant, closer on the ground.
    shot.far = me.onGiant ? 11 : flies || me.hook ? 10 : 7.5;
    shot.target = world instanceof World ? (targetOutside(world, me, look)?.box ?? null) : null;
    shot.most = shot.far * 1.4;
    stones.gather(world, shot.at, 30);
    boom.follow(stones, shot, dt);

    lens.position.copy(boom.lens);
    this.seen.copy(look);
    this.shift.set(0, 0);
    lens.lookAt(w.copy(lens.position).add(look));
    this.push(dt);
  }

  /** How hard the last heavy hit was, 0 to 1, and how long ago. */
  private hit = 0;
  private since = PUSH_TIME;
  private push(dt: number) {
    if (this.since >= PUSH_TIME) return;
    this.since += dt;
    const k = Math.min(1, this.since / PUSH_TIME);
    const pixels = PUSH * this.hit * Math.sin(Math.PI * k);
    this.lens.rotateX((pixels / 360) * Math.tan((this.lens.fov * deg) / 2));
  }

  /** Something hit this hard, where 1 is a plate that breaks. Of several the hardest one counts. */
  bump(amount: number) {
    if (this.isCalm || amount < HEAVY) return;
    const hit = Math.min(1, amount);
    if (this.since < PUSH_TIME && hit <= this.hit) return;
    this.hit = hit;
    this.since = 0;
  }

  /**
   * Where the lens is at this distance. Close by it looks over the shoulder, further out from
   * above it. Looking up at a giant it stays low over the water instead of sinking into it.
   */
  private place(side: number, up: number, d: number, out: Vector3) {
    out.copy(back).applyAxisAngle(UP, side);
    out.y += up;
    out.normalize().multiplyScalar(d).add(chest);
    out.addScaledVector(right, 1.1 * Math.min(1, d / 2.5));
    const low = Math.min(out.y, chest.y - 0.4);
    out.y += (1 + this.lift) * Math.min(1, d / 4);
    out.y = Math.max(out.y, low, LOW);
    return out;
  }

  /** How far back it can go this way with free air all along. */
  private room(world: Solid, side: number, up: number, air: number) {
    const step = 0.4;
    for (let d = 0.4; d < this.want; d += step) {
      // Beside a foot the hunter has less air than that, so the first steps ask for less.
      const need = Math.min(air, 0.15 + d * 0.25);
      if (near(world, this.place(side, up, d, spot), need)) return d - step;
    }
    return this.want;
  }

  /** The hunter lies under a foot or a hand. Go out to where the whole thing can be seen. */
  private outside(world: Solid, side: number, up: number) {
    for (let d = 5; d < 34; d += 1)
      if (
        !near(world, this.place(side, up, d, spot), 2) &&
        !near(world, this.place(side, up, d - 3, spot), 0.5)
      )
        return d;
    return 34;
  }

  /** Turn to the way with the most air. Straight behind is best for aiming, so it wins ties. */
  private choose(rate: (side: number, up: number) => number, enough: number, dt: number) {
    let best = Math.min(enough, rate(0, 0)) + (this.goal.side || this.goal.up ? 0 : 0.8);
    let side = 0;
    let up = 0;
    if (best < enough)
      for (const way of WAYS) {
        const same = way[0] === this.goal.side && way[1] === this.goal.up;
        const score =
          Math.min(enough, rate(way[0], way[1])) -
          Math.abs(way[0]) * 1.5 -
          way[1] * 3 +
          (same ? 0.8 : 0);
        if (score <= best) continue;
        best = score;
        side = way[0];
        up = way[1];
      }
    this.goal.side = side;
    this.goal.up = up;
    const ease = 1 - Math.exp(-6 * dt);
    this.side += (side - this.side) * ease;
    this.up += (up - this.up) * ease;
  }

  follow(world: Solid, me: Fighter, look: Vector3, dt: number) {
    if (world.giant?.parts) this.ride(world, me, look, dt);
    else this.trail(world, me, look, dt);
  }

  private trail(world: Solid, me: Fighter, look: Vector3, dt: number) {
    const lens = this.lens;
    const hanging = me.state === "tether" && me.hook?.hanging;
    const flies = me.state === "air" || me.state === "swing" || me.state === "zip";
    // 0 up to a fast run, 1 in the fastest flight.
    const rush =
      flies || me.state === "climb" ? Math.min(1, Math.max(0, me.vel.length() - 14) / 50) : 0;
    const far = hanging ? 19 : flies ? 7.5 : me.onGiant ? 11 : me.hook ? 8.5 : 7.5;
    this.want += (far - this.want) * (1 - Math.exp(-4 * dt));
    const onTop = me.state === "climb" && me.on?.face.axis === 1 && me.on.face.sign > 0;
    this.lift += ((onTop ? 3.6 : 0) - this.lift) * (1 - Math.exp(-4 * dt));
    v.copy(me.pos).setY(me.pos.y + 1.3);
    const under = !me.on && !!near(world, v, 0);
    this.covered = under ? this.covered + dt : 0;
    if (me.on) v.addScaledVector(faceNormal(me.on.face, me.on.box, w), 0.9);
    if (this.eyeAt.distanceTo(v) > 30) this.eyeAt.copy(v);
    // At speed it has to keep up, or the hunter shrinks to a dot far ahead.
    this.eyeAt.lerp(v, 1 - Math.exp(-(20 + rush * 30) * dt));
    // Up on a hand in one step: following smoothly would lead through the stone.
    if (near(world, this.eyeAt, 0.3) && !near(world, v, 0.3)) this.eyeAt.copy(v);
    chest.copy(this.eyeAt);
    // Looking up steeply: come close and low, so the hunter still stands in front of the sky.
    const over = Math.asin(Math.min(1, look.y)) - 36 * deg;
    if (over > 0 && !me.onGiant)
      this.want = Math.min(this.want, Math.max(1.8, 0.7 / Math.tan(over)));
    right.copy(look).cross(UP).normalize();
    back.copy(look).negate();

    if (under && (me.state === "down" || this.covered > 0.4)) {
      this.choose((side, up) => 40 - this.outside(world, side, up), 35, dt);
      const out = this.outside(world, this.side, this.up);
      this.distance += (out - this.distance) * (1 - Math.exp(-4 * dt));
    } else {
      this.choose((side, up) => this.room(world, side, up, LENS), this.want * 0.6, dt);
      let hard = this.room(world, this.side, this.up, LENS);
      const hit = world.aimAt(
        chest,
        v
          .copy(this.place(this.side, this.up, hard, spot))
          .sub(chest)
          .normalize(),
        hard,
        0,
      );
      if (hit) hard = Math.min(hard, Math.max(0.4, hit.distance - 0.8));
      // Flying past a corner takes a moment. Stay out here, where the outline shows through the
      // stone, instead of diving into the coat and back.
      if (me.state !== "ground" && me.state !== "down" && hard < 2)
        for (let more = 0; more < 15; more += 1.5) {
          const stay = Math.max(3, this.distance) + more;
          if (near(world, this.place(this.side, this.up, stay, spot), LENS)) continue;
          hard = stay;
          break;
        }
      const soon = Math.max(Math.min(hard, 4.5), this.room(world, this.side, this.up, SOON));
      const rate = soon < this.distance ? 9 : 5;
      this.distance += (Math.min(hard, soon) - this.distance) * (1 - Math.exp(-rate * dt));
      this.distance = Math.min(this.distance, hard);
    }
    this.place(this.side, this.up, Math.max(0.4, this.distance), lens.position);
    // Pressed against the stone from every side. Any air is better than a view from within.
    const inside = near(world, lens.position, 0.3);
    if (inside) {
      const local = inside.toLocal(lens.position, v.clone());
      let least = Number.POSITIVE_INFINITY;
      // Out through the nearest side, but never down: under a hand there is only the sea.
      for (const axis of [0, 1, 2] as const)
        for (const sign of [1, -1]) {
          const half = inside.half.getComponent(axis);
          const way = half + 0.5 - sign * local.getComponent(axis);
          if (way >= least) continue;
          inside.toWorld(w.copy(local).setComponent(axis, sign * (half + 0.5)), spot);
          if (spot.y < LOW) continue;
          least = way;
          lens.position.copy(spot);
        }
    }
    lens.position.y = Math.max(LOW, lens.position.y);
    this.seen.copy(look);

    // Widen the picture until the hunter fits. The crosshair stays exactly where you aim.
    v.copy(chest).sub(lens.position);
    const ahead = Math.max(0.3, v.dot(look));
    const beside = Math.abs(v.dot(right)) / ahead / lens.aspect;
    const below = Math.abs(v.dot(w.copy(right).cross(look))) / ahead;
    const fits = (2 * Math.atan(Math.max(beside, below) / 0.8)) / deg;
    const usual = me.dodge > 0 ? 68 : 62 + (this.isCalm ? 0 : rush * 14);
    const fov = Math.min(WIDEST, Math.max(usual, fits));
    lens.fov += (fov - lens.fov) * (1 - Math.exp(-7 * dt));
    lens.updateProjectionMatrix();

    lens.lookAt(this.beyond(look, w));
    this.push(dt);
  }
}
