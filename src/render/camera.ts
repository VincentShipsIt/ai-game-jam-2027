import { PerspectiveCamera, Vector2, Vector3 } from "three";
import { type Box, faceNormal } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Giant, type Plate } from "../sim/giant";
import { Keelpicker } from "../sim/keelpicker";
import type { World } from "../sim/world";
import { UP } from "./shapes";

const v = new Vector3();
const w = new Vector3();
const back = new Vector3();
const right = new Vector3();
const chest = new Vector3();
const spot = new Vector3();
const body = new Vector3();
const swung = new Vector3();
const probe = new Vector3();
const turned = new Vector3();
/** How far the lens stays from a hunter who clings to cut. */
const CLING = 11;
/** Closer than this, the lens looks for another way out. */
const CRAMPED = 5;
const AROUND = [
  [0, 0.2],
  [0.8, 0.2],
  [-0.8, 0.2],
  [0, -0.6],
  [0, 0.8],
  [1.2, -0.3],
  [-1.2, -0.3],
  [1.2, 0.6],
  [-1.2, 0.6],
  [0, -1.4],
  [0, 1.6],
] as const;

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
const hookAt = new Vector3();
const framed = new Vector3();
const upward = new Vector3();
const base = new Vector3();
const side = new Vector3();
/**
 * The share of the picture in which hunter and hook both stay. The lens aims a little inside it,
 * because it follows with a delay.
 */
const KEEP = 0.8;
const LEAD = 0.9;
/** The most the lens turns toward the hook. */
const TOWARD = 0.5;
/** Seconds in which it eases over, and back once the hook is let go. */
const EASE = 0.14;
const LET_GO = 0.6;

/** Eases `at` toward `to` without a jolt: it gathers speed and comes to rest. */
function glide(at: { x: number; v: number }, to: number, time: number, dt: number) {
  const o = 2 / time;
  const k = o * dt;
  const fall = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
  const off = at.x - to;
  const push = (at.v + o * off) * dt;
  at.v = (at.v - o * push) * fall;
  at.x = to + (off + push) * fall;
}

/**
 * The direction that shows the fight best right now, or null when the player should decide alone.
 * Hanging from a plate: look straight into it, a little from the side, with open air behind you.
 */
export function bestLook(me: Fighter, out: Vector3, clinging?: Vector3): Vector3 | null {
  // Clinging to cut, the view only comes round when it has turned away from the face.
  if (clinging && me.state === "climb" && me.on) {
    faceNormal(me.on.face, me.on.box, v);
    return clinging.dot(v) > -0.2 ? intoFace(me, out) : null;
  }
  const h = me.hook;
  if (me.state !== "tether" || !h?.hanging || !h.plate) return null;
  h.plate.outward(me.pos, out);
  return out.negate().applyAxisAngle(UP, 0.2).setY(0.16).normalize();
}

/** Clinging to cut: look into the face you hold, a little from the side and from above. */
function intoFace(me: Fighter, out: Vector3) {
  if (!me.on) return null;
  faceNormal(me.on.face, me.on.box, out);
  if (out.y > 0.55) return null;
  if (Math.hypot(out.x, out.z) < 0.3) return null;
  const down = Math.max(-0.5, Math.min(0.1, -out.y * 0.6 - 0.12));
  return out.setY(0).normalize().negate().applyAxisAngle(UP, 0.35).setY(down).normalize();
}

/** As steep as the camera looks up when nobody steers it. Steeper, and the hunter is lost below. */
const STEEP = 15 * deg;

/**
 * Where the camera looks while the computer plays: at what the hunter pulls, else at the giant.
 * `out` starts as the last direction, which decides when the target is straight overhead.
 */
export function watchLook(world: World, me: Fighter, out: Vector3) {
  const last = w.copy(out).setY(0).normalize();
  const g = world.giant;
  if (bestLook(me, out)) return out;
  if (g.isDirect && world.outcome === "fighting") {
    const isRunning = Math.hypot(me.vel.x, me.vel.z) > 14;
    if (me.state === "climb" && me.on && !isRunning) {
      if (intoFace(me, out)) return out;
      // On top of a part: on toward the body, looking down at the fight.
      out.copy(g.torso.pos).sub(me.pos).setY(0);
      if (out.length() < 12) out.copy(last);
      return out.normalize().setY(-0.3).normalize();
    }
    if (me.state === "air" && (me.moves.act || me.moves.isFleeing) && me.cut) {
      out.copy(me.cut.plate.box.pos).sub(me.pos);
      const pitch = Math.max(-0.5, Math.min(0.3, out.y / (out.length() || 1)));
      out.setY(0);
      if (out.length() < 3) out.copy(last);
      return out.normalize().setY(pitch).normalize();
    }
  }
  if (!me.hook?.plate && me.state !== "ground" && Math.hypot(me.vel.x, me.vel.z) > 14) {
    // In flight, look where it goes, with the giant at the side of the picture.
    v.copy(g.torso.pos).sub(me.pos).setY(0).normalize();
    out.copy(me.vel).setY(0).normalize().addScaledVector(v, 0.45).normalize();
    return out.setY(0.06).normalize();
  }
  if (g instanceof Giant && me.on && g.ramp(me.on.box))
    out.copy(g.plates[4 + g.attackSide].box.pos).sub(me.pos);
  else if (me.onGiant) return out.set(0.95, 0.12, -0.8).normalize();
  else if (me.state === "tether" && me.hook) me.hook.box.toWorld(me.hook.local, out).sub(me.pos);
  else out.copy(g instanceof Keelpicker ? g.hub : g.torso.pos).sub(me.pos);
  const pitch = Math.min(STEEP, Math.atan2(out.y, Math.hypot(out.x, out.z)));
  out.setY(0);
  // Right under it the direction would spin with every step, so stay with the last one.
  if (out.length() < 12) out.copy(last);
  return out.normalize().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
}

/** What the camera must not enter. The battle outside and the hall inside both offer this. */
export type Solid = Pick<World, "aimAt" | "touching"> & {
  giant?: { plates: Plate[]; isDirect?: boolean };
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

/** Follows the player from behind and stays out of the giant. */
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
  private shake = 0;
  /** People who ask their system for less motion get no widening with speed and hardly any shake. */
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  /** How far the lens has swung out to the open side of what the hunter clings to, 0 to 1. */
  private cling = 0;
  private readonly open = new Vector3(0, 0, 1);
  private readonly swung = new Vector3();
  private readonly aim = new Vector3();
  private reach = CLING;
  private isDirect = false;
  /** Where the lens really points. It differs from the look only when swung out to see the hunter. */
  readonly seen = new Vector3(0, 0, -1);
  get isSwung() {
    return this.cling > 0.01;
  }
  /** Where the cable holds, when the picture knows better than the rules. */
  tether: Vector3 | null | undefined = undefined;
  /** Seconds since the player turned the view. Their hand always wins. */
  idle = Number.POSITIVE_INFINITY;
  /** How far the lens is turned toward the hook: sideways and up. */
  private readonly lean = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
  /**
   * Where the aim lies in the picture while the lens is turned toward the hook, -1 to 1. Turning
   * is only picture: what the player aims at and steers by stays.
   */
  readonly shift = new Vector2();

  /** The point the lens looks at from where it stands. */
  private ahead(look: Vector3, right: Vector3, out: Vector3) {
    return out
      .copy(chest)
      .setY(chest.y + 1 - 1.6 * this.cling)
      .addScaledVector(right, 1.1)
      .addScaledVector(look, 60);
  }

  /**
   * Turns the lens toward the hook when it would leave the middle of the picture, never so far
   * that the hunter does. While the player turns the view it gives way.
   */
  private frame(me: Fighter, look: Vector3, dt: number) {
    const { lens, lean } = this;
    let at = this.tether;
    if (at === undefined)
      at = me.hook && me.state !== "climb" ? me.hook.box.toWorld(me.hook.local, hookAt) : null;
    const isFree = this.idle > 0.6;
    let x = 0,
      y = 0;
    if (at && isFree && me.state !== "climb" && me.state !== "ground") {
      base.subVectors(this.ahead(look, right, base), lens.position).normalize();
      side.crossVectors(base, UP).normalize();
      upward.crossVectors(side, base);
      const tall = Math.tan((lens.fov * deg) / 2) * KEEP * LEAD;
      const rx = Math.atan(tall * lens.aspect),
        ry = Math.atan(tall);
      const to = hookAt.subVectors(at, lens.position);
      const deep = to.dot(base);
      const ax = Math.atan2(to.dot(side), deep),
        ay = Math.atan2(to.dot(upward), Math.max(1e-3, deep));
      // Far behind, turning after it would only lose the way ahead.
      const fade = 1 - Math.min(1, Math.max(0, (Math.abs(ax) - 1.6) / 0.8));
      x = Math.sign(ax) * Math.min(TOWARD, Math.max(0, Math.abs(ax) - rx)) * fade;
      y = Math.sign(ay) * Math.min(TOWARD, Math.max(0, Math.abs(ay) - ry)) * fade;
      to.subVectors(chest, lens.position);
      const near = Math.max(0.3, to.dot(base));
      const hx = Math.atan2(to.dot(side), near),
        hy = Math.atan2(to.dot(upward), near);
      x = x > 0 ? Math.max(0, Math.min(x, hx + rx)) : Math.min(0, Math.max(x, hx - rx));
      y = y > 0 ? Math.max(0, Math.min(y, hy + ry)) : Math.min(0, Math.max(y, hy - ry));
    }
    const time = !isFree || at ? EASE : LET_GO;
    glide(lean.x, x, time, dt);
    glide(lean.y, y, time, dt);
    if (Math.abs(lean.x.x) + Math.abs(lean.y.x) < 1e-4) return look;
    framed.copy(look).applyAxisAngle(UP, -lean.x.x);
    // Never over the top.
    const steep = Math.asin(Math.max(-1, Math.min(1, framed.y)));
    const lift = Math.max(Math.min(0, -1.4 - steep), Math.min(Math.max(0, 1.4 - steep), lean.y.x));
    framed.applyAxisAngle(upward.crossVectors(framed, UP).normalize(), lift);
    return framed.normalize();
  }

  bump(amount: number, max = 1.5) {
    if (this.isCalm && this.isDirect) return;
    this.shake = Math.min(max, this.shake + amount * (this.isCalm ? 0.25 : 1));
  }

  /**
   * Beside a hunter who clings to cut: the lens stays on the open side of the face, however the
   * player looks, and turns just enough to keep the hunter in the picture. It glides there and
   * never jumps.
   */
  private hold(world: Solid, me: Fighter, look: Vector3, dt: number) {
    const { position } = this.lens;
    const on = me.state === "climb" ? me.on : null;
    const target = body.copy(me.pos).setY(me.pos.y + 1.3);
    const want = on && me.vel.length() < 16 ? 1 : 0;
    if (on) {
      faceNormal(on.face, on.box, v);
      if (this.cling < 0.01) this.open.copy(v);
      else this.open.lerp(v, 1 - Math.exp(-8 * dt)).normalize();
    }
    const isNew = this.cling < 0.01;
    // Covered by stone there is no open way from the hunter. The usual view handles that.
    const isCovered = this.cling > 0 && !!near(world, target, 0);
    const rate = want && !isCovered ? 8 : isCovered ? 20 : 4;
    this.cling += ((isCovered ? 0 : want) - this.cling) * (1 - Math.exp(-rate * dt));
    if (this.cling < 0.01 && !want) {
      this.cling = 0;
      return look;
    }
    const isTop = this.open.y > 0.55;
    // Out from the face, leaning toward where the player would have the lens.
    const lean = swung.copy(look).negate();
    const into = lean.dot(this.open);
    const least = isTop ? 0.45 : 0.55;
    if (into < least) lean.addScaledVector(this.open, least - into).normalize();
    if (!isTop) lean.y = Math.max(-0.35, Math.min(0.5, lean.y + 0.05));
    lean.normalize();
    // Something else in the way: the way out with the most air. The one in use is kept if it serves.
    let room = this.free(world, target, lean);
    if (room < CRAMPED) {
      const kept = isNew ? 0 : this.free(world, target, this.aim);
      if (kept > room + 1 && this.aim.dot(this.open) > 0.1) {
        room = kept;
        lean.copy(this.aim);
      }
      if (room < CRAMPED)
        for (const [turn, lift] of AROUND) {
          probe.copy(this.open).applyAxisAngle(UP, turn);
          probe.y += lift;
          probe.normalize();
          if (probe.dot(this.open) < 0.2) continue;
          const r = this.free(world, target, probe);
          if (r <= room + 1.5) continue;
          room = r;
          lean.copy(probe);
        }
    }
    this.aim.copy(lean);
    if (isNew) {
      // Start from where the lens is.
      this.swung.copy(position).sub(target);
      this.reach = Math.min(CLING, this.swung.length());
      this.swung.normalize();
    }
    const d0 = this.free(world, target, this.swung);
    this.swung.lerp(this.aim, 1 - Math.exp(-(d0 < 3 ? 14 : 6) * dt)).normalize();
    const d = this.free(world, target, this.swung);
    this.reach += (d - this.reach) * (1 - Math.exp(-(d < this.reach ? 18 : 4) * dt));
    // Never further out than the open way from the hunter reaches.
    this.reach = Math.min(this.reach, d + 0.5);
    const at = probe.copy(target).addScaledVector(this.swung, Math.max(1.8, this.reach));
    at.y = Math.max(LOW, at.y);
    const usual = spot.copy(position);
    position.lerp(at, this.cling);
    if (near(world, position, 0.2)) {
      // The way between the two places crosses a corner: draw in toward the hunter, if that helps.
      if (isCovered) position.copy(usual);
      else for (let i = 0; i < 12 && near(world, position, 0.2); i++) position.lerp(target, 0.2);
    }
    // Turn toward the hunter only as far as needed to keep them inside the frame.
    const toHunter = v.copy(target).sub(position).normalize();
    const off = look.angleTo(toHunter);
    const most = 0.3;
    turned.copy(look);
    if (off > most) {
      const k = Math.min(1, ((off - most) / off) * (off > 1.2 ? 1.3 : 1));
      turned.lerp(toHunter, k * this.cling);
      if (turned.lengthSq() < 0.01) turned.copy(toHunter);
      turned.normalize();
    }
    return turned;
  }
  private free(world: Solid, from: Vector3, way: Vector3) {
    for (let d = 1; d <= CLING; d += 0.75) {
      spot.copy(from).addScaledVector(way, d);
      if (spot.y < LOW || near(world, spot, Math.min(LENS, d * 0.2))) return d - 0.75;
    }
    return CLING;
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
    this.isDirect = !!world.giant?.isDirect;
    if (this.isDirect && world.outcome === "fighting") {
      look = this.hold(world, me, look, dt);
      if (this.cling > 0) {
        right.copy(look).cross(UP).normalize();
        chest.lerp(body, this.cling);
      }
    } else this.cling = 0;
    this.seen.copy(look);
    this.shift.set(0, 0);
    const turnedTo = world.giant ? this.frame(me, look, dt) : look;
    const isTurned = turnedTo !== look;
    if (isTurned) {
      this.ahead(look, right, base);
      look = turnedTo;
      right.copy(look).cross(UP).normalize();
    }

    // Widen the picture until the hunter fits. The crosshair stays exactly where you aim.
    v.copy(chest).sub(lens.position);
    const ahead = Math.max(0.3, v.dot(look));
    const beside = Math.abs(v.dot(right)) / ahead / lens.aspect;
    const below = Math.abs(v.dot(w.copy(right).cross(look))) / ahead;
    const fits = (2 * Math.atan(Math.max(beside, below) / 0.8)) / deg;
    const usual = me.dodge > 0 ? 68 : 62 + (this.isCalm ? 0 : rush * 14);
    const fov = Math.min(WIDEST, Math.max(usual, fits));
    // In a fight on the body it widens at once rather than lose the hunter.
    const widen = this.isDirect && fov > lens.fov ? 16 : 7;
    lens.fov += (fov - lens.fov) * (1 - Math.exp(-widen * dt));
    lens.updateProjectionMatrix();

    this.shake = Math.max(0, this.shake - dt * 1.9);
    const s = this.shake * this.shake;
    lens.position.x += (Math.random() - 0.5) * s;
    lens.position.y += (Math.random() - 0.5) * s;
    lens.lookAt(this.ahead(look, right, w));
    if (isTurned) {
      lens.updateMatrixWorld();
      base.project(lens);
      this.shift.set(base.x, base.y);
    }
    lens.rotateZ((Math.random() - 0.5) * s * 0.03);
  }
}
