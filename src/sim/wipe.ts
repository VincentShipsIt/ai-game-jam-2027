/** A hand that lies flat on the giant's own body and wipes along it. */
import { Matrix4, Quaternion, Vector3 } from "three";
import type { Box, Face } from "./boxes";
import { T } from "./tuning";

export const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** One way along one side of a part. Places and directions are in the space of that part. */
export interface Stroke {
  readonly box: Box;
  readonly face: Face;
  /** The middle of the hand at the end of the way. */
  readonly end: Vector3;
  /** The way it wipes, fingertips first, and the way out from the stone. */
  readonly way: Vector3;
  readonly out: Vector3;
  readonly turn: Quaternion;
  /** It begins this far before the end, and goes this far past it before it settles there. */
  readonly from: number;
  readonly beyond: number;
  /** Afterwards it stays where it is, over the wound. */
  readonly stays: boolean;
}

export function strokeOf(
  box: Box,
  face: Face,
  way: Vector3,
  end: Vector3,
  more: { from: number; beyond?: number; stays?: boolean },
): Stroke {
  const out = new Vector3().setComponent(face.axis, face.sign);
  const turn = new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(new Vector3().crossVectors(out, way), out, way),
  );
  return { box, face, end, way, out, turn, beyond: 0, stays: false, ...more };
}

export class Arm {
  stroke: Stroke | null = null;
  /** Seconds since it was announced. */
  clock = 0;
  /** From the ground, 0, to its place on the body, 1. */
  up = 0;
  /** How far it is lifted off the stone again. */
  private off = 0;
  isLeaving = false;
  /** It lay there already and only draws back. */
  private isAgain = false;
  /** An arm without its shoulder plate takes longer. */
  private lag = 1;

  begin(stroke: Stroke, lag: number) {
    this.isAgain = this.stroke?.box === stroke.box && !this.isLeaving && this.up >= 1;
    this.stroke = stroke;
    this.clock = this.off = 0;
    this.isLeaving = false;
    this.lag = lag;
  }
  drop() {
    if (this.stroke) this.isLeaving = true;
  }

  private get raise() {
    return T.wipe.raise * this.lag;
  }
  /** Seconds until it begins to wipe, or null when it does not announce anything. */
  get left() {
    if (!this.stroke || this.isLeaving || this.clock >= this.raise) return null;
    return this.raise - this.clock;
  }
  get isMoving() {
    const t = this.clock - this.raise;
    return !!this.stroke && !this.isLeaving && t >= 0 && t < T.wipe.slide;
  }
  get isDone() {
    if (!this.stroke || this.isLeaving) return false;
    return this.clock >= this.raise + T.wipe.slide + (this.stroke.beyond ? T.wipe.settle : 0);
  }
  get isResting() {
    return this.isDone && !!this.stroke?.stays;
  }

  step(dt: number) {
    const { stroke } = this;
    if (!stroke) return;
    const W = T.wipe;
    if (this.isLeaving) {
      // First off the stone and back out the way it came, then home. Never through the body.
      this.off = Math.min(1, this.off + dt / (W.leave / 2));
      if (this.off > 0.5) this.up = Math.max(0, this.up - dt / W.leave);
      if (this.up <= 0) this.stroke = null;
      return;
    }
    this.clock += dt;
    this.up = Math.min(1, this.up + dt / (this.raise * 0.7));
    if (this.isDone && !stroke.stays) this.drop();
  }

  /** How far the wipe has come, from 0 before it to 1 at its end. Back to 0 as the hand leaves. */
  get share() {
    if (!this.stroke) return 0;
    const slid = Math.max(0, Math.min(1, (this.clock - this.raise) / T.wipe.slide));
    return Math.min(slid, this.up);
  }

  /** How much a hand that stays is at its place, 0 to 1, also on its way there and back. */
  get hold() {
    return this.stroke?.stays ? smooth((this.up - 0.3) / 0.65) : 0;
  }
  /** The same while it wipes across the whole chest, past the middle. */
  get crosses() {
    return this.stroke?.beyond && !this.isDone ? this.hold : 0;
  }
  /**
   * How hard that hand presses on what lies under it, 0 to 1. It closes a loose plate along the
   * length of the hand: whoever clings there is pushed, and can keep up.
   */
  get press() {
    return this.hold * smooth((this.along + 24) / 12) * (1 - smooth(this.off));
  }

  /** How far its middle is past the end of the way. Negative before it. */
  get along() {
    const s = this.stroke;
    if (!s) return 0;
    const W = T.wipe;
    const t = this.clock;
    const back = -s.from - W.draw;
    if (t < this.raise) {
      const k = t / this.raise;
      // For all to see it draws back before it comes.
      return this.isAgain ? back * smooth(k / 0.8) : -s.from - W.draw * smooth((k - 0.6) / 0.4);
    }
    const slid = t - this.raise;
    if (slid < W.slide) return back + (s.beyond - back) * smooth(slid / W.slide);
    return s.beyond * (1 - smooth((slid - W.slide) / W.settle));
  }

  /** Where the middle of the hand is and how it is turned, when it is all the way on the body. */
  place(at: Vector3, turn: Quaternion) {
    const s = this.stroke!;
    const drawn = this.isAgain && this.clock < this.raise ? this.clock / this.raise : 0;
    const back = smooth(this.off) * (s.from + this.along);
    const lift = 12 * smooth(this.off) + 4 * Math.sin(Math.PI * drawn);
    at.copy(s.end)
      .addScaledVector(s.way, this.along - back)
      .addScaledVector(s.out, lift);
    s.box.toWorld(at, at);
    turn.copy(s.box.quat).multiply(s.turn);
  }

  /** Would it wipe over somebody who clings here? */
  meets(box: Box, face: Face) {
    const s = this.stroke;
    return !!s && s.box === box && s.face.axis === face.axis && s.face.sign === face.sign;
  }
}
