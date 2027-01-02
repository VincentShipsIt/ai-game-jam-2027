/**
 * A person at a mouse. They want what the computer player wants, but see it 250 to 330 ms late,
 * turn the view by hand, too far and back again, glance around, lose the target and pause. Two
 * halves: `Mind` decides what to look at and which keys to press, `Hand` moves the mouse there.
 * The hand only knows the picture, so the same hunt can be looked at through another camera.
 */
import { type PerspectiveCamera, Vector3 } from "three";
import { random } from "../../src/sim/boxes";
import { type Fighter, type Input, idle } from "../../src/sim/fighter";

const DT = 1 / 60;
/** Radians for one count of the mouse, as in `Controls`. */
const COUNT = 0.0022;
const deg = Math.PI / 180;
const UP = new Vector3(0, 1, 0);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What the person looks for in one picture. */
export interface Gaze {
  /** `at` a place, a glance `aside` by an angle, or `rest` with the hand still. */
  kind: "at" | "aside" | "rest";
  at: Vector3;
  aside: number;
  /** The cross has to be on it, for a throw. */
  isFine: boolean;
}

/** The mouse. Each picture it gives how far the view turns: right and down are positive. */
export class Hand {
  x = 0;
  y = 0;
  private readonly rand: () => number;
  private late = 0;
  private rest = 0;
  private move: { t: number; time: number; x: number; y: number } | null = null;
  private done = 0;
  private restX = 0;
  private restY = 0;
  private from = 0;
  private last: Gaze["kind"] = "at";

  constructor(seed: number) {
    this.rand = random(seed * 31 + 7);
  }

  /** `yaw` and `pitch` are where the cross points now. */
  step(gaze: Gaze, yaw: number, pitch: number, lens: PerspectiveCamera) {
    this.x = this.y = 0;
    if (gaze.kind !== this.last) {
      if (gaze.kind === "aside") this.from = yaw;
      this.last = gaze.kind;
      this.late = 0;
    }
    if (gaze.kind === "rest") {
      this.move = null;
      return;
    }
    const { move } = this;
    if (move) {
      move.t = Math.min(move.time, move.t + DT);
      const k = move.t / move.time;
      // The smoothest way a hand goes from rest to rest.
      const share = k ** 3 * (10 - 15 * k + 6 * k * k);
      this.turn(move.x * (share - this.done), move.y * (share - this.done));
      this.done = share;
      if (k >= 1) {
        this.move = null;
        this.rest = 0.07 + this.rand() * 0.08;
      }
      return;
    }
    this.rest -= DT;
    let toYaw: number, toPitch: number;
    if (gaze.kind === "aside") {
      toYaw = this.from + gaze.aside;
      toPitch = -0.05;
    } else {
      const d = new Vector3().subVectors(gaze.at, lens.position).normalize();
      toYaw = Math.atan2(d.x, d.z);
      toPitch = Math.max(-1.05, Math.min(1.2, Math.asin(d.y)));
    }
    const dx = -wrap(toYaw - yaw) * (Math.cos(pitch) < 0.3 ? 0.4 : 1),
      dy = -(toPitch - pitch);
    const off = Math.hypot(dx, dy);
    if (off < (gaze.isFine ? 1.2 : 9) * deg) {
      this.late = 0;
      return;
    }
    // Nobody starts at once. Once at it, the next correction comes quickly.
    if (this.late === 0) this.late = this.rest > -0.1 ? 0.05 : 0.25 + this.rand() * 0.08;
    this.late -= DT;
    if (this.late > 0 || this.rest > 0) return;
    this.late = 0;
    const gain = off > 15 * deg ? 1.02 + this.rand() * 0.24 : 0.92 + this.rand() * 0.16;
    this.move = {
      t: 0,
      time: 0.11 + 0.085 * Math.log2(1 + off / (4 * deg)),
      x: dx * gain,
      y: dy * gain + (this.rand() - 0.5) * 0.05 * off,
    };
    this.done = 0;
  }

  /** A mouse moves in whole counts. */
  private turn(x: number, y: number) {
    this.restX += x / COUNT;
    this.restY += y / COUNT;
    const nx = Math.round(this.restX),
      ny = Math.round(this.restY);
    this.restX -= nx;
    this.restY -= ny;
    this.x = nx * COUNT;
    this.y = ny * COUNT;
  }
}

interface Wish {
  input: Input;
  at: Vector3;
  isNew: boolean;
}

/** What the person wants to see and do. */
export class Mind {
  readonly gaze: Gaze = { kind: "at", at: new Vector3(0, 20, -60), aside: 0, isFine: false };
  private readonly rand: () => number;
  private readonly seen: Wish[] = [];
  private readonly steady = new Vector3(0, 0, -1);
  private held = 0;
  private late = 0.29;
  private nextLate = 3;
  private glance = 5;
  private lose = 14;
  private pause = 21;
  private mood: "play" | "aside" | "lost" | "pause" = "play";
  private left = 0;
  private aside = 0;
  /** Seconds the throw may still wait for the cross. */
  private wants = 0;
  private press = 0;
  private sinceThrow = 9;

  constructor(seed: number) {
    this.rand = random(seed * 977 + 3);
  }
  private between(a: number, b: number) {
    return a + (b - a) * this.rand();
  }

  /**
   * `wish` is what the computer player would send now, `at` the place it looks at. `cross` is the
   * direction of the cross from the lens.
   */
  step(me: Fighter, eye: Vector3, wish: Input, at: Vector3, lens: Vector3, cross: Vector3): Input {
    this.nextLate -= DT;
    if (this.nextLate < 0) {
      this.nextLate = this.between(2, 5);
      this.late = this.between(0.25, 0.33);
    }
    this.seen.push({ input: wish, at: at.clone(), isNew: wish.hook });
    const back = Math.round(this.late / DT);
    while (this.seen.length > back + 2) this.seen.shift();
    const old = this.seen[Math.max(0, this.seen.length - 1 - back)];
    const was = this.seen[Math.max(0, this.seen.length - 2 - back)];
    this.changeMood(me);

    // A look that lasts only a moment is a direction for the legs, not for the eyes.
    const way = new Vector3().subVectors(old.at, eye).normalize();
    this.held = way.angleTo(this.steady) < 20 * deg ? this.held + DT : 0;
    this.steady.copy(way);
    const { gaze } = this;
    if (this.held > 0.12 || old.input.hook) gaze.at.copy(old.at);

    const input = idle();
    if (this.mood === "pause") {
      gaze.kind = "rest";
      this.wants = 0;
      // Only the finger that holds the cable stays where it is.
      input.hook = !!me.hook && old.input.hook;
      return input;
    }
    gaze.kind = this.mood === "aside" ? "aside" : this.mood === "lost" ? "rest" : "at";
    gaze.aside = this.aside;

    // Keys go the way the computer wanted to go, seen from this view.
    const { look, x, y } = old.input;
    const f = new Vector3(look.x, 0, look.z).normalize(),
      r = new Vector3().crossVectors(f, UP);
    const go = f.multiplyScalar(y).addScaledVector(r, x);
    const vf = new Vector3(cross.x, 0, cross.z).normalize(),
      vr = new Vector3().crossVectors(vf, UP);
    const kx = go.dot(vr),
      ky = go.dot(vf);
    input.x = Math.abs(kx) > 0.38 ? Math.sign(kx) : 0;
    input.y = Math.abs(ky) > 0.38 ? Math.sign(ky) : 0;
    input.dodge = old.input.dodge;
    input.brace = old.input.brace;
    input.strike = old.input.strike;
    input.call = old.input.call;

    this.sinceThrow += DT;
    this.press -= DT;
    this.wants -= DT;
    if (me.hook) {
      this.wants = 0;
      input.hook = old.input.hook || this.press > 0;
    } else {
      if (old.input.hook && !was.input.hook && this.wants <= 0 && this.sinceThrow > 0.45)
        this.wants = 1.1;
      if (this.wants > 0 && this.mood === "play") {
        const off = way.subVectors(gaze.at, lens).normalize().angleTo(cross);
        if (off < 2.2 * deg || this.wants < DT * 2) {
          this.press = 0.08;
          this.wants = 0;
          this.sinceThrow = 0;
        }
      }
      input.hook = this.press > 0;
    }
    gaze.isFine = this.wants > 0;
    return input;
  }

  private changeMood(me: Fighter) {
    this.left -= DT;
    if (this.mood !== "play") {
      if (this.left <= 0) this.mood = "play";
      return;
    }
    this.glance -= DT;
    this.lose -= DT;
    this.pause -= DT;
    if (this.pause < 0) {
      this.mood = "pause";
      this.left = this.between(1, 2);
      this.pause = this.between(20, 35);
    } else if (this.lose < 0 && me.state !== "ground") {
      this.mood = "lost";
      this.left = this.between(0.8, 1.4);
      this.lose = this.between(18, 30);
    } else if (this.glance < 0 && this.wants <= 0) {
      this.mood = "aside";
      this.left = this.between(0.9, 1.3);
      this.glance = this.between(7, 14);
      this.aside = this.between(50, 110) * deg * (this.rand() < 0.5 ? 1 : -1);
    }
  }
}
