import { Vector3 } from "three";
import type { Fighter } from "./fighter";
import { T } from "./tuning";

const toward = new Vector3();
const turn = new Vector3();
const side = new Vector3();
const pace = new Vector3();
const goal = new Vector3();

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
 * drawn in faster than that. A negative `reel` lets it out.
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
  const out = Math.min(0, reel);
  h.length = Math.min(h.length, d) - out * dt;
  side.copy(steer).addScaledVector(toward, -steer.dot(toward));
  f.vel.addScaledVector(side, S.steer * dt);
  f.vel.y -= T.fighter.gravity * dt;
  turn.copy(f.vel).sub(drift);
  let inward = turn.dot(toward);
  if (inward < out) {
    f.vel.addScaledVector(toward, out - inward);
    turn.addScaledVector(toward, out - inward);
    inward = out;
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

/** True once the hands were off the keys long enough to come to rest. A fast swing glides on first. */
export const isCalm = (f: Fighter) =>
  f.calm >= T.swing.wait + T.swing.glide * Math.min(1, f.vel.length() / T.swing.fast);

/**
 * One step on the cable for a hunter with keys. Steer and you swing freely, as fast as you like.
 * Hands off, and you come to rest below the hook, a little to the side that `out` points to, so
 * you are clear of the stone it sits in. Only `up` and `down` change the length of the cable.
 */
export function hang(
  f: Fighter,
  at: Vector3,
  drift: Vector3,
  out: Vector3,
  steer: Vector3,
  up: boolean,
  down: boolean,
  least: number,
  dt: number,
  /** How briskly the reel starts upward. 1 is the careful reel; more gets going sooner. */
  brisk = 1,
) {
  const S = T.swing;
  const h = f.hook!;
  const isSteering = steer.lengthSq() > 0.04;
  f.calm = isSteering ? 0 : f.calm + dt;
  toward.copy(at).sub(f.pos);
  const d = toward.length();
  toward.divideScalar(d || 1);
  turn.copy(f.vel).sub(drift);
  const want = up === down ? 0 : up ? (d > least ? S.reel : 0) : d < f.rig.range ? -S.pay : 0;
  const isReleased = !want;
  // Speed across the cable: how much of a swing this already is.
  const speed = Math.sqrt(Math.max(0, turn.lengthSq() - turn.dot(toward) ** 2));
  if (!want) {
    f.reel -= Math.sign(f.reel) * Math.min(Math.abs(f.reel), 200 * dt);
    f.wound = 0;
  } else {
    f.wound += dt;
    if (f.reel * want <= 0)
      f.reel = want > 0 ? Math.min(S.reel, Math.max(S.step * brisk, turn.dot(toward))) : -S.step;
    if (f.wound > (want > 0 ? S.hold / brisk : S.hold) || speed > S.flow)
      f.reel += Math.sign(want) * Math.min(Math.abs(want - f.reel), S.wind * dt);
  }
  if (!isCalm(f)) {
    let along = 0;
    f.isSinking = false;
    side.copy(steer);
    if (isSteering) {
      side.normalize();
      along = turn.dot(side);
      f.push = along < -2 && speed < S.flow ? 0 : f.push + dt;
      // Turning back is as quick as setting off.
      if (along < 0) f.vel.addScaledVector(side, Math.min(-along, S.counter * dt));
    }
    // How much of a real swing this is. Until then you step sideways without dropping.
    const swing = Math.min(1, Math.max(0, (f.push - S.press) / S.build, speed / S.flow - 0.5));
    const nudge = along < S.stroll ? S.nudge : 0;
    side.copy(steer).multiplyScalar((nudge + (S.steer - nudge) * swing) / S.steer);
    f.vel.y += T.fighter.gravity * (1 - swing) * dt;
    ride(f, at, drift, side, f.reel, dt, isReleased && f.reel > 0);
    return;
  }
  f.push = 0;
  // At rest means at rest beside the hook, so a walking giant takes you along.
  pace.copy(drift).clampLength(0, S.toss);
  turn.copy(f.vel).sub(pace);
  goal.set(0, 0, 0);
  if (f.reel > 0) goal.copy(toward).multiplyScalar(f.reel);
  else if (f.reel < 0) goal.y = f.reel;
  side
    .copy(out)
    .setY(0)
    .multiplyScalar(Math.min(1, S.clear / d))
    .setY(-1)
    .normalize();
  const along = side.dot(toward);
  const lean = Math.acos(Math.max(-1, Math.min(1, -along)));
  f.isSinking = lean > S.lean[f.isSinking ? 0 : 1];
  if (f.isSinking && f.reel <= 0) {
    side.addScaledVector(toward, -along).normalize();
    goal.addScaledVector(side, Math.min(S.sink, (lean - S.lean[0]) * d * 3 + 1));
  }
  turn.sub(goal);
  const left = turn.length();
  const drag = S.drag + S.snug * Math.max(0, 1 - left / S.flow);
  turn.setLength(Math.max(0, left * (1 - drag * dt) - S.rest * dt));
  f.vel.copy(pace).add(goal).add(turn);
  f.pos.addScaledVector(f.vel, dt);
  toward.copy(f.pos).sub(at);
  const now = toward.length();
  const most = f.reel < 0 ? f.rig.range : h.length + 0.05;
  if (now > most) f.pos.copy(at).addScaledVector(toward.divideScalar(now), h.length);
  else h.length = now;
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
