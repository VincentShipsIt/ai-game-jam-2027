import { PerspectiveCamera, Vector2, Vector3 } from "three";
import { type Box, faceNormal } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Giant, type Plate } from "../sim/giant";
import { Keelpicker } from "../sim/keelpicker";
import type { World } from "../sim/world";
import { Beat } from "./beat";
import { Boom } from "./boom";
import { UP } from "./shapes";

const v = new Vector3();
const w = new Vector3();
const back = new Vector3();
const right = new Vector3();
const chest = new Vector3();
const body = new Vector3();
const spot = new Vector3();
const turned = new Vector3();
const goalFix = new Vector2();
const aimAt = new Vector3();

/** Carries a turn along with a movement `by` toward `to`. */
function along(at: { x: number }, by: number, to: number) {
  if (to && by * to > 0 && (to - at.x) * by > 0)
    at.x += Math.sign(by) * Math.min(Math.abs(by), Math.abs(to - at.x));
}

/** Gives back what of a turn would push the hunter, who lies at `h`, out of the frame. */
function yieldTo(at: { x: number }, h: number, m: number, cap: number) {
  const kept = at.x > 0 ? Math.max(0, Math.min(at.x, h + m)) : Math.min(0, Math.max(at.x, h - m));
  at.x += Math.max(-cap, Math.min(cap, kept - at.x));
}

/**
 * The least turn, from `x` and `y` on, of a view at heading `ly` and tilt `lp` that brings the
 * direction `v` inside a frame that reaches `rx` sideways and `ry` up and down, as angles. `ox` is
 * how far round `v` lies from that view.
 */
function within(
  v: Vector3,
  ly: number,
  lp: number,
  ox: number,
  rx: number,
  ry: number,
  out: Vector2,
  x = 0,
  y = 0,
) {
  // Far off, start near enough for the frame to be found.
  if (Math.abs(ox - x) > 1.4) x = ox - Math.sign(ox - x) * 1.4;
  for (let i = 0; i < 4; i++) {
    const h = ly + x,
      t = Math.max(-1.45, Math.min(1.45, lp + y));
    const ch = Math.cos(h),
      sh = Math.sin(h),
      ct = Math.cos(t),
      st = Math.sin(t);
    const flat = v.x * sh + v.z * ch;
    const ahead = flat * ct + v.y * st;
    const left = v.x * ch - v.z * sh;
    const up = v.y * ct - flat * st;
    const ax = Math.atan2(left, ahead),
      ay = Math.atan2(up, Math.max(1e-3, ahead));
    const ex = ax - Math.max(-rx, Math.min(rx, ax)),
      ey = ay - Math.max(-ry, Math.min(ry, ay));
    if (Math.abs(ex) + Math.abs(ey) < 1e-4) break;
    x += ex / Math.max(0.4, ct);
    y += ey;
  }
  return out.set(x, y);
}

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
/**
 * The middle 80% of the picture, in which the middle of the drawn hunter stays. The body swings
 * around what the arm follows: it hangs, curls up and turns head first. So a ball is kept inside,
 * not a point. Its centre lies this far above the feet, and the drawn middle never leaves it.
 */
const MIDDLE = 0.8;
const WAIST = 0.8;
const ROOM = 0.75;
/** The fastest the view turns to keep that ball inside, in radians a second. */
const SWIFT = 6;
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
/** The fastest it turns, in radians a second, so that no step of it looks like a cut. */
const SWIFTEST = 2.4;

/** The widest angle from the middle of the picture at which the ball around the hunter fits. */
const roomy = (half: number, far: number) =>
  Math.max(0, Math.atan(half * MIDDLE) - Math.asin(Math.min(1, ROOM / far)));

/** Eases `at` toward `to` without a jolt: it gathers speed and comes to rest. */
function glide(
  at: { x: number; v: number },
  to: number,
  time: number,
  dt: number,
  most = Number.POSITIVE_INFINITY,
) {
  const o = 2 / time;
  to = at.x + Math.max(-most * time, Math.min(most * time, to - at.x));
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
 * Follows the player from behind and stays out of the giant. Outside, one arm carries the lens.
 * The halls inside, whose walls are no boxes, keep the older way of following.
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
  private shake = 0;
  /** People who ask their system for less motion get no widening with speed and hardly any shake. */
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  /** How far the lens has swung out to the open side of what the hunter clings to, 0 to 1. */
  private cling = 0;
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
  private ahead(look: Vector3, out: Vector3) {
    return out.copy(this.lens.position).addScaledVector(look, 60);
  }

  private beyond(look: Vector3, out: Vector3) {
    return out
      .copy(chest)
      .setY(chest.y + 1)
      .addScaledVector(right, 1.1)
      .addScaledVector(look, 60);
  }

  /**
   * Turns the lens toward the hook when it would leave the middle of the picture, never so far
   * that the hunter does. While the player turns the view it gives way. For the hunter it gives way
   * as fast as the view may turn for them: `most` is what is left of that in this step.
   */
  private frame(me: Fighter, look: Vector3, dt: number, most: Vector2) {
    const { lens, lean } = this;
    let at = this.tether;
    if (at === undefined)
      at = me.hook && me.state !== "climb" ? me.hook.box.toWorld(me.hook.local, hookAt) : null;
    const isFree = this.idle > 0.6;
    const holds = !!at && isFree && me.state !== "climb" && me.state !== "ground";
    let x = 0,
      y = 0;
    if (holds || Math.abs(lean.x.x) + Math.abs(lean.y.x) > 1e-4) {
      base.subVectors(this.ahead(look, base), lens.position).normalize();
      side.crossVectors(base, UP).normalize();
      upward.crossVectors(side, base);
      const full = Math.tan((lens.fov * deg) / 2);
      const tall = full * KEEP * LEAD;
      const rx = Math.atan(tall * lens.aspect),
        ry = Math.atan(tall);
      const to = hookAt.subVectors(body, lens.position);
      const far = to.length();
      const near = Math.max(0.3, to.dot(base));
      const hx = Math.atan2(to.dot(side), near),
        hy = Math.atan2(to.dot(upward), near);
      const mx = roomy(full * lens.aspect, far),
        my = roomy(full, far);
      const sx = mx * LEAD,
        sy = my * LEAD;
      if (holds && at) {
        to.subVectors(at, lens.position);
        const deep = to.dot(base);
        const ax = Math.atan2(to.dot(side), deep),
          ay = Math.atan2(to.dot(upward), Math.max(1e-3, deep));
        // Far behind, turning after it would only lose the way ahead.
        const fade = 1 - Math.min(1, Math.max(0, (Math.abs(ax) - 1.6) / 0.8));
        x = Math.sign(ax) * Math.min(TOWARD, Math.max(0, Math.abs(ax) - rx)) * fade;
        y = Math.sign(ay) * Math.min(TOWARD, Math.max(0, Math.abs(ay) - ry)) * fade;
        x = x > 0 ? Math.max(0, Math.min(x, hx + sx)) : Math.min(0, Math.max(x, hx - sx));
        y = y > 0 ? Math.max(0, Math.min(y, hy + sy)) : Math.min(0, Math.max(y, hy - sy));
      }
      // On the way back too the hunter keeps their place in the picture.
      const isOut = Math.abs(hx - lean.x.x) > mx || Math.abs(hy - lean.y.x) > my;
      const time = !isFree || holds || isOut ? EASE : LET_GO;
      glide(lean.x, x, time, dt, SWIFTEST);
      glide(lean.y, y, time, dt, SWIFTEST);
      yieldTo(lean.x, hx, mx, most.x);
      yieldTo(lean.y, hy, my, most.y);
    }
    if (Math.abs(lean.x.x) + Math.abs(lean.y.x) < 1e-4) return look;
    framed.copy(look).applyAxisAngle(UP, -lean.x.x);
    // Never over the top.
    const steep = Math.asin(Math.max(-1, Math.min(1, framed.y)));
    const lift = Math.max(Math.min(0, -1.4 - steep), Math.min(Math.max(0, 1.4 - steep), lean.y.x));
    framed.applyAxisAngle(upward.crossVectors(framed, UP).normalize(), lift);
    return framed.normalize();
  }

  private readonly boom = new Boom();
  private readonly beat = new Beat();
  /** How far the view is turned away from the look to keep the hunter in the picture. */
  private readonly fix = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
  private readonly held = new Vector2();
  /** How far the view may still turn for the hunter in this step: sideways, and up or down. */
  private readonly rest = new Vector2();
  /** Heading and tilt of the look in the last step. */
  private readonly faced = new Vector2();

  private ride(world: Solid, me: Fighter, look: Vector3, dt: number) {
    const { lens, boom, fix } = this;
    const hanging = me.state === "tether" && me.hook?.hanging;
    const flies = me.state === "air" || me.state === "swing" || me.state === "zip";
    const rush =
      flies || me.state === "climb" ? Math.min(1, Math.max(0, me.vel.length() - 14) / 50) : 0;
    this.isDirect = !!world.giant?.isDirect;
    const fights = this.isDirect && world.outcome === "fighting";
    const usual = me.dodge > 0 ? 68 : 62 + (this.isCalm ? 0 : rush * 14);
    // First of all, so that everything below reckons with the picture that is drawn.
    lens.fov += (usual - lens.fov) * (1 - Math.exp(-7 * dt));
    lens.updateProjectionMatrix();
    const over = Math.asin(Math.min(1, look.y)) - 36 * deg;
    // The distance at which the hunter takes this share of the picture's height.
    const tall = Math.tan((lens.fov * deg) / 2);
    const sized = (share: number) => 0.9 / (share * tall);
    let far = hanging
      ? sized(0.13)
      : fights && me.state === "climb"
        ? 11
        : flies
          ? 8
          : me.onGiant
            ? 11
            : me.hook
              ? 8.5
              : 7.5;
    // Looking up steeply: come close and low, so the hunter still stands in front of the sky.
    if (over > 0 && !me.onGiant) far = Math.min(far, Math.max(3, 0.7 / Math.tan(over)));
    // The hunter takes between an eighth and a quarter of the picture's height.
    far = Math.min(far, sized(0.125));
    // Except while the giant strikes its own hand away: then both hands are in the picture.
    const g = world.giant;
    const isClear = (at: Vector3) => at.y > LOW && !near(world, at, LENS);
    const free = (from: Vector3, way: Vector3, most: number) =>
      world.aimAt(from, way, most, 0)?.distance ?? most;
    const shot = { me, look, tall, aspect: lens.aspect, now: lens.position, isClear, free };
    const aside = fights && g instanceof Giant && this.beat.watch(g, shot, dt) ? this.beat : null;
    if (aside) far = aside.far;
    const asked = look;
    boom.follow(world, me, look, far, Math.min(far, sized(0.24)), fights, dt, aside);
    this.cling = boom.cling;
    chest.copy(boom.at);
    lens.position.copy(boom.lens);

    // Turn toward the hunter only as far as needed to keep them inside the frame.
    body.copy(chest).setY(me.pos.y + WAIST);
    v.subVectors(body, lens.position);
    const away = v.length();
    v.divideScalar(away);
    const most = 0.78 - 0.25 * this.cling;
    const ly = Math.atan2(look.x, look.z),
      lp = Math.asin(Math.max(-1, Math.min(1, look.y)));
    const raw = Math.atan2(v.x, v.z) - ly;
    // Unwrapped around where the view is, so that it never flips from one side to the other.
    const ox = fix.x.x + Math.atan2(Math.sin(raw - fix.x.x), Math.cos(raw - fix.x.x));
    const oy = Math.asin(Math.max(-1, Math.min(1, v.y))) - lp;
    const rx = roomy(tall * lens.aspect, away),
      ry = roomy(tall, away);
    const sx = Math.min(Math.atan(tall * lens.aspect * most), rx * LEAD),
      sy = Math.min(Math.atan(tall * most), ry * LEAD);
    within(v, ly, lp, ox, sx, sy, goalFix);
    // What the arm moved by itself, the view moves along with while it holds the hunter.
    const mx = Math.atan2(Math.sin(ox - this.held.x), Math.cos(ox - this.held.x)),
      my = oy - this.held.y;
    // No faster than this does all of it together turn the view. Undoing what the look has just
    // turned by itself does not turn the view, so that comes on top. Looking steeply up or down,
    // a turn of the heading moves the view by less.
    const { faced } = this;
    const spun = Math.abs(Math.atan2(Math.sin(ly - faced.x), Math.cos(ly - faced.x)));
    const mostX = (SWIFT * dt) / Math.max(0.2, Math.cos(lp + fix.y.x)) + spun,
      mostY = SWIFT * dt + Math.abs(lp - faced.y);
    faced.set(ly, lp);
    const fromX = fix.x.x,
      fromY = fix.y.x;
    if ((this.idle > 0.6 || this.isSwung) && Math.abs(mx) < 0.3 && Math.abs(my) < 0.3) {
      along(fix.x, mx, goalFix.x);
      along(fix.y, my, goalFix.y);
    }
    this.held.set(ox, oy);
    glide(fix.x, goalFix.x, 0.12, dt, SWIFT);
    glide(fix.y, goalFix.y, 0.12, dt, SWIFT);
    within(v, ly, lp, ox, rx, ry, goalFix, fix.x.x, fix.y.x);
    fix.x.x = Math.max(fromX - mostX, Math.min(fromX + mostX, goalFix.x));
    fix.y.x = Math.max(fromY - mostY, Math.min(fromY + mostY, goalFix.y));
    const slow = SWIFTEST * dt;
    this.rest.set(
      Math.max(slow, mostX - Math.abs(fix.x.x - fromX)),
      Math.max(slow, mostY - Math.abs(fix.y.x - fromY)),
    );
    if (Math.abs(fix.x.x) > Math.PI) fix.x.x -= Math.sign(fix.x.x) * Math.PI * 2;
    const isFixed = Math.abs(fix.x.x) + Math.abs(fix.y.x) > 1e-3;
    const ny = ly + fix.x.x,
      np = Math.max(-1.45, Math.min(1.45, lp + fix.y.x));
    if (isFixed)
      look = turned.set(Math.sin(ny) * Math.cos(np), Math.sin(np), Math.cos(ny) * Math.cos(np));
    this.seen.copy(look);
    this.shift.set(0, 0);
    // Beside a wall the aim follows the view. Elsewhere the crosshair shows where the aim lies.
    this.ahead(this.isSwung ? look : asked, aimAt);
    right.copy(look).cross(UP).normalize();
    const turnedTo = this.frame(me, look, dt, this.rest);
    const isTurned = turnedTo !== look || (isFixed && !this.isSwung);
    this.shake = Math.max(0, this.shake - dt * 1.9);
    const s = this.shake * this.shake;
    lens.position.x += (Math.random() - 0.5) * s;
    lens.position.y += (Math.random() - 0.5) * s;
    lens.lookAt(this.ahead(turnedTo, w));
    if (isTurned) {
      lens.updateMatrixWorld();
      aimAt.project(lens);
      this.shift.set(
        Math.max(-0.95, Math.min(0.95, aimAt.x)),
        Math.max(-0.95, Math.min(0.95, aimAt.y)),
      );
    }
    lens.rotateZ((Math.random() - 0.5) * s * 0.03);
  }

  bump(amount: number, max = 1.5) {
    if (this.isCalm && this.isDirect) return;
    this.shake = Math.min(max, this.shake + amount * (this.isCalm ? 0.25 : 1));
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

    this.shake = Math.max(0, this.shake - dt * 1.9);
    const s = this.shake * this.shake;
    lens.position.x += (Math.random() - 0.5) * s;
    lens.position.y += (Math.random() - 0.5) * s;
    lens.lookAt(this.beyond(look, w));
    lens.rotateZ((Math.random() - 0.5) * s * 0.03);
  }
}
