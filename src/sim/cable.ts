import { Vector3 } from "three";
import type { Fighter } from "./fighter";
import { T } from "./tuning";

const toward = new Vector3();
const turn = new Vector3();
const side = new Vector3();

/** Fast is fine, endless is not: above a good swing the air holds you back. */
export function tame(vel: Vector3, dt: number) {
  const S = T.swing;
  const speed = vel.length();
  if (speed > S.most) vel.setLength(S.most);
  else if (speed > S.fast) vel.multiplyScalar(1 - S.air * dt);
}

/**
 * One step on a tight cable. The anchor moves with the giant, so a rising arm takes you along.
 * `steer` pushes across the cable, `reel` is how fast it is drawn in. With `held`, it is never
 * drawn in faster than that, which brings you gently to the end of the cable.
 */
export function ride(
  f: Fighter,
  at: Vector3,
  drift: Vector3,
  steer: Vector3,
  reel: number,
  dt: number,
  held = false,
) {
  const S = T.swing;
  const h = f.hook!;
  toward.copy(at).sub(f.pos);
  const d = toward.length();
  toward.divideScalar(d || 1);
  // The reel takes in every bit of slack, so the cable is tight the moment you move away.
  h.length = Math.min(h.length, d);
  side.copy(steer).addScaledVector(toward, -steer.dot(toward));
  f.vel.addScaledVector(side, S.steer * dt);
  f.vel.y -= T.fighter.gravity * dt;
  turn.copy(f.vel).sub(drift);
  let inward = turn.dot(toward);
  if (inward < 0) {
    f.vel.addScaledVector(toward, -inward);
    turn.addScaledVector(toward, -inward);
    inward = 0;
  }
  if (inward < reel) f.vel.addScaledVector(toward, Math.min(reel - inward, S.winch * dt));
  else if (held) f.vel.addScaledVector(toward, reel - inward);
  // A shorter cable turns faster, like a skater who pulls in the arms.
  turn.addScaledVector(toward, -inward);
  f.vel.addScaledVector(turn, (0.6 * inward * dt) / Math.max(S.near, d));
  tame(f.vel, dt);
  f.pos.addScaledVector(f.vel, dt);
  toward.copy(f.pos).sub(at);
  const now = toward.length();
  if (now > h.length) f.pos.copy(at).addScaledVector(toward.divideScalar(now), h.length);
}

/** Speed along the cable of a straight pull. It builds up, and keeps what you brought along. */
export const haste = (vel: Vector3, dir: Vector3, dt: number) =>
  Math.min(T.hook.zip, Math.max(T.swing.start, vel.dot(dir)) + T.swing.winch * dt);

/** Counts the link and gives the push for a hook thrown soon after letting go of the last one. */
export function link(f: Fighter) {
  const S = T.swing;
  if (f.state !== "air" || f.loose > S.chain) return false;
  f.links++;
  f.vel.setLength(f.vel.length() + S.boost * (1 - f.loose / S.chain));
  return true;
}
