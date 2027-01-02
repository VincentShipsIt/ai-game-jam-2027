import { Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Fighter, Hook } from "../sim/fighter";
import type { Plate } from "../sim/giant";
import { T } from "../sim/tuning";

/**
 * What the cable of one hunter is doing, read from the rules. Everything that shows the cable, and
 * whatever may sound it later, asks here. It only reads the fighter.
 */
export type LineState =
  /** Wound up on the drum. */
  | "home"
  /** The hook is on its way out. */
  | "thrown"
  /** Out, with nothing pulling at it. */
  | "slack"
  /** It holds. */
  | "tight"
  /** The drum draws it in. */
  | "reeling"
  /** Let go, and on its way home. */
  | "back";

/** Seconds the hook takes to come home. */
export const BACK = 0.25;
/** Seconds the sign of a bite lasts. */
export const BITE = 0.3;
/** Seconds a hook takes that goes out with a move. The move itself is already under way. */
const FLICK = 0.07;
/** A dive flatter than this, as the share of its way that goes down, needs a pull to explain it. */
const STEEP = 0.75;
/** Nearer than this a move is a lunge and needs no cable. */
const LUNGE = 4;

type Course = NonNullable<Fighter["course"]>;

const v = new Vector3();
const w = new Vector3();
const drift = new Vector3();
const pick = new Vector3();

/** The point on the outside of a box nearest to `p`, kept off its edges by `inset`. */
function onto(box: Box, p: Vector3, inset: number, out: Vector3) {
  const h = box.half;
  box.toLocal(p, out);
  const dx = Math.abs(out.x) - h.x,
    dy = Math.abs(out.y) - h.y,
    dz = Math.abs(out.z) - h.z;
  const axis = dx >= dy && dx >= dz ? 0 : dy >= dz ? 1 : 2;
  for (let a = 0; a < 3; a++) {
    const half = h.getComponent(a),
      c = out.getComponent(a);
    out.setComponent(
      a,
      a === axis ? (c < 0 ? -half : half) : Math.max(-half * inset, Math.min(half * inset, c)),
    );
  }
  return out;
}

/** The same for armour: a flat plate is only hooked on its outer face. */
function into(plate: Plate, p: Vector3, out: Vector3) {
  const { box, local } = plate;
  const h = box.half;
  onto(box, p, 0.8, out);
  const axis = h.x < h.y && h.x < h.z ? 0 : h.y < h.z ? 1 : 2;
  if (h.getComponent(axis) > Math.max(h.x, h.y, h.z) / 3) return out;
  box.toLocal(p, out);
  for (let a = 0; a < 3; a++) {
    const half = h.getComponent(a);
    out.setComponent(
      a,
      a === axis
        ? local.getComponent(a) < 0
          ? -half
          : half
        : Math.max(-half * 0.8, Math.min(half * 0.8, out.getComponent(a))),
    );
  }
  return out;
}

/**
 * Where the cable holds that explains a move which carries the hunter. False when the move needs
 * none: a lunge, a steep fall, or a kick off the stone.
 */
export function holdOf(f: Fighter, out: { box: Box | null; local: Vector3 }) {
  const act = f.moves.act;
  const c = f.course;
  if (!act || !c?.box || f.state !== "air") return false;
  const { box, plate } = c;
  const goal = box.toWorld(c.local, v);
  if (act.move === "rise") {
    // Above, on the stone it runs up.
    const left = Math.max(0, act.time * 0.8 - act.age);
    w.copy(f.pos).setY(f.pos.y + f.cutter.rise.speed * left * 0.85 + 5);
    out.box = box;
    onto(box, w, 1, out.local);
    if (plate) {
      into(plate, w, pick);
      // On the plate while it reaches high enough, else on the stone above it.
      if (plate.box.toWorld(pick, goal).y > f.pos.y + 6) {
        out.box = plate.box;
        out.local.copy(pick);
      }
    }
    return out.box.toWorld(out.local, goal).y > f.pos.y + 3;
  }
  if (!act.isCarried) return false;
  const far = goal.distanceTo(f.pos);
  if (act.move === "pass" && plate && c.sweep) {
    // Ahead on the face, so that the cable pulls toward the plate and across it.
    const wide = Math.max(0, c.sweep.on - 10);
    const toward = drift.subVectors(goal, f.pos).normalize();
    const near = Math.min(1, far / 12);
    let best = 0.2;
    out.box = null;
    for (let i = 0; i <= 4; i++) {
      into(plate, w.copy(goal).addScaledVector(c.way, (wide * i) / 4), pick);
      const to = plate.box.toWorld(pick, w).sub(f.pos);
      const d = to.length();
      if (d < LUNGE) continue;
      to.divideScalar(d);
      const score = to.dot(toward) * near + to.dot(c.way) * (1.4 - near);
      if (score <= best) continue;
      best = score;
      out.box = plate.box;
      out.local.copy(pick);
    }
    return !!out.box;
  }
  if (far < LUNGE) return false;
  if (act.move === "dive" && (f.pos.y - goal.y) / far > STEEP) return false;
  if (act.move !== "dive" && act.move !== "counter") return false;
  if (plate) {
    out.box = plate.box;
    into(plate, goal, out.local);
  } else {
    out.box = box;
    onto(box, goal, 1, out.local);
  }
  return true;
}

export class Line {
  state: LineState = "home";
  /** Seconds in this state. */
  age = 0;
  /** Where it leaves the hunter, where the hook is now, and where the hook holds or will hold. */
  readonly from = new Vector3();
  readonly to = new Vector3();
  readonly anchor = new Vector3();
  /** The way from the hunter to the anchor. */
  readonly way = new Vector3(0, 1, 0);
  /** How much of the way out the hook is, 0 to 1. */
  out = 0;
  /** The tension the rules keep, 0 to 1. */
  tension = 0;
  /** How hard it pulls the hunter along, 0 to 1. */
  load = 0;
  /** Metres a second drawn in. Negative while cable runs out. */
  reel = 0;
  /** Seconds since the hook bit. */
  sinceBite = 9;
  /** True while it explains a move that carries the hunter. */
  isCarrying = false;
  /** What happened in this picture. */
  threw = false;
  bit = false;
  tightened = false;
  letGo = false;

  private held: Hook | Course | null = null;
  private done: Course | null = null;
  private readonly hold: { box: Box | null; local: Vector3 } = { box: null, local: new Vector3() };
  private flown = 0;
  private left = 0;
  private wasOut = 0;

  /** Out of the drum, whether it holds or not. */
  get isOut() {
    return this.state !== "home";
  }
  /** Bitten in. */
  get holds() {
    return this.state === "slack" || this.state === "tight" || this.state === "reeling";
  }
  /** Pulling. */
  get pulls() {
    return this.state === "tight" || this.state === "reeling";
  }

  private become(state: LineState) {
    if (state === this.state) return;
    const was = this.pulls;
    this.state = state;
    this.age = 0;
    if (!was && this.pulls) this.tightened = true;
  }

  /** `isInside` for the halls inside a giant. */
  constructor(private readonly isInside = false) {}

  step(f: Fighter, from: Vector3, dt: number) {
    this.threw = this.bit = this.tightened = this.letGo = false;
    this.age += dt;
    this.sinceBite += dt;
    this.from.copy(from);
    const hook = f.alive ? f.hook : null;
    const course = !hook && f.alive ? f.course : null;
    let now: Hook | Course | null = hook;
    if (course && course !== this.done) {
      if (course === this.held ? this.keeps(f) : holdOf(f, this.hold)) now = course;
      else this.done = course;
    }
    if (now !== this.held) {
      if (this.held) {
        this.letGo = true;
        this.left = BACK;
        this.wasOut = this.out;
        this.become("back");
      }
      this.held = now;
      if (now) {
        this.threw = true;
        this.flown = 0;
        this.become("thrown");
      }
    }
    this.isCarrying = !!now && now === course;
    this.tension = hook ? Math.min(1, Math.max(0, f.strain)) : 0;

    if (!now) {
      this.reel = 0;
      this.load = Math.max(0, this.load - dt * 6);
      if (this.state === "back") {
        this.left -= dt;
        if (this.left <= 0) {
          this.out = 0;
          this.become("home");
        } else {
          const k = this.left / BACK;
          this.out = this.wasOut * (1 - (1 - k) ** 2);
          this.reel = 40;
        }
      }
      this.place();
      return;
    }

    const box = hook ? hook.box : this.hold.box!;
    const local = hook ? hook.local : this.hold.local;
    box.toWorld(local, this.anchor);
    const d = this.way.subVectors(this.anchor, f.pos).length();
    this.way.divideScalar(d || 1);

    let next: LineState;
    let reel = 0;
    let load = 0;
    if (hook && hook.flight > 0) {
      next = "thrown";
      this.out = Math.max(0.04, 1 - (hook.flight * T.hook.speed) / Math.max(0.01, hook.length));
      reel = -60;
    } else if (!hook && this.flown < FLICK) {
      next = "thrown";
      this.flown += dt;
      this.out = Math.min(1, 0.25 + this.flown / FLICK);
      reel = -60;
    } else if (!hook) {
      next = "reeling";
      reel = Math.max(10, f.vel.dot(this.way));
      load = 1;
    } else {
      box.velocityAt(local, T.step, drift);
      const inward = v.subVectors(f.vel, drift).dot(this.way);
      const act = f.moves.act;
      if (f.state === "zip") {
        next = "reeling";
        reel = Math.max(10, inward);
        load = 1;
      } else if (act?.move === "wrench") {
        next = "tight";
        load = 1;
      } else if (f.state === "swing" || (f.state === "tether" && hook!.hanging)) {
        // Inside, the rules reel by themselves on everything but lamps and fish.
        const isDrawnIn =
          this.isInside &&
          f.state === "swing" &&
          hook!.box.name !== "lamp" &&
          hook!.box.name !== "fish";
        const wound = isDrawnIn ? Math.max(inward, T.swing.take) : f.reel;
        if (wound > 0.5) {
          next = "reeling";
          reel = wound;
          load = Math.min(1, 0.5 + wound / 40);
        } else if (f.reel < -0.5) {
          next = "slack";
          reel = f.reel;
        } else if (d < hook!.length - 0.6 || inward > 8) {
          // Flying toward the hook faster than the drum takes in.
          next = "slack";
          reel = Math.max(0, inward);
        } else {
          next = "tight";
          load = 0.35 + 0.5 * Math.min(1, f.vel.length() / T.swing.fast);
        }
      } else if (f.state === "tether") {
        // Standing: it holds while the giant pulls away or the hunter hauls.
        const isHeld = f.taut > 0 || f.strain > 0.08 || f.strike > 0 || inward < -1.5;
        next = isHeld ? "tight" : "slack";
        load = isHeld ? 0.4 + 0.6 * this.tension : 0;
        reel = f.strike > 0 ? 12 : 0;
      } else next = "slack";
    }
    if (next !== "thrown") {
      this.out = 1;
      if (this.state === "thrown") {
        this.bit = true;
        this.sinceBite = 0;
      }
    }
    this.become(next);
    this.reel = reel;
    this.load += (load - this.load) * (1 - Math.exp(-(load > this.load ? 30 : 8) * dt));
    this.place();
  }

  /** Wound up at once, without the way home. */
  stow() {
    this.held = null;
    this.left = this.out = this.load = this.reel = 0;
    this.become("home");
  }

  /** Does the cable of a move still pull? */
  private keeps(f: Fighter) {
    const act = f.moves.act;
    const c = f.course;
    if (!act || !c || f.state !== "air" || !this.hold.box) return false;
    if (act.move !== "rise" && !act.isCarried) return false;
    if (act.move !== "rise" && !c.sweep) return true;
    // Past the place it holds, the hunter flies on by the speed it has.
    const d = this.hold.box.toWorld(this.hold.local, v).sub(f.pos).length();
    const speed = f.vel.length();
    if (d < 1.5) return false;
    return speed < 1 || v.dot(f.vel) / (d * speed) > (act.move === "rise" ? -0.2 : 0.15);
  }

  /** Where it leaves the hunter, once the body is posed. */
  leave(from: Vector3) {
    this.from.copy(from);
    this.place();
  }

  private place() {
    this.to.lerpVectors(this.from, this.anchor, this.out);
  }
}

/** How the cable bends between its ends, in metres. */
export interface Bend {
  /** Down in the middle. Less than nothing bows upward. */
  hang: number;
  /** Sideways in the middle. */
  side: number;
  /** The height of the waves along it, how many there are, and where they are. */
  wave: number;
  turns: number;
  phase: number;
  tremble: number;
}

const UP = new Vector3(0, 1, 0);
const along = new Vector3(),
  across = new Vector3(),
  down = new Vector3(),
  p = new Vector3();

/** Lays the curve from `from` to `to` into `path`, three numbers a point. */
export function bend(from: Vector3, to: Vector3, b: Bend, path: Float32Array) {
  const rows = path.length / 3;
  const length = along.subVectors(to, from).length();
  along.divideScalar(length || 1);
  across.crossVectors(along, UP);
  if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
  across.normalize();
  down.crossVectors(along, across).normalize();
  for (let i = 0; i < rows; i++) {
    const u = i / (rows - 1);
    const arc = 4 * u * (1 - u);
    const bow = Math.sin(Math.PI * u);
    p.lerpVectors(from, to, u);
    if (b.hang) p.addScaledVector(down, arc * b.hang);
    if (b.side) p.addScaledVector(across, arc * b.side);
    if (b.wave)
      p.addScaledVector(across, bow * b.wave * Math.sin(u * b.turns * Math.PI * 2 - b.phase));
    if (b.tremble) p.addScaledVector(across, bow * b.tremble * Math.sin(u * Math.PI * 3));
    p.toArray(path, i * 3);
  }
}

/** The one clear arc a thrown cable flies out in. It flattens as the hook arrives. */
export function arcOf(length: number, out: number, b: Bend) {
  const open = Math.min(2.4, length * 0.07) * (1 - 0.6 * Math.min(1, out) ** 2);
  b.hang = -open * 0.6;
  b.side = open * 0.8;
  b.wave = 0;
  b.tremble = 0;
  return b;
}
