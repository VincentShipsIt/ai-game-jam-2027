/** How a hunter walks, drifts through the air and climbs, wherever the fight is. */
import { Vector3 } from "three";
import { tame } from "./cable";
import type { Fighter, Input } from "./fighter";
import { T } from "./tuning";

const UP = new Vector3(0, 1, 0);
const b = new Vector3();
const up = new Vector3();
const across = new Vector3();

/** Which buttons were pressed in this step, while the clocks of the hunter run on. */
export function tick(f: Fighter, input: Input, dt: number) {
  const F = T.fighter;
  const press = {
    hook: input.hook && !f.held.hook,
    strike: input.strike && !f.held.strike,
    dodge: input.dodge && !f.held.dodge,
    call: input.call && !f.held.call,
  };
  f.held = { hook: input.hook, strike: input.strike, dodge: input.dodge, call: input.call };
  f.dodge = Math.max(0, f.dodge - dt);
  f.dodgeWait = Math.max(0, f.dodgeWait - dt);
  f.strike = Math.max(0, f.strike - dt);
  f.transferWait = Math.max(0, f.transferWait - dt);
  f.loose += dt;
  f.sinceHurt += dt;
  if (f.sinceHurt > F.regenDelay) f.health = Math.min(100, f.health + F.regen * dt);
  return press;
}

/** Where the keys point on level ground. */
export const steer = (input: Input, fwd: Vector3, right: Vector3, out: Vector3) =>
  out.set(0, 0, 0).addScaledVector(fwd, input.y).addScaledVector(right, input.x);

/** One step on foot toward `want`. */
export function walkOn(f: Fighter, want: Vector3, isQuiet: boolean, isBusy: boolean, dt: number) {
  const F = T.fighter;
  want.multiplyScalar(isQuiet ? F.quiet : isBusy ? F.run * 0.45 : F.run);
  b.copy(want).sub(f.vel).setY(0);
  // Landed fast: slide out of it instead of stopping dead.
  f.isSliding &&= !isQuiet && Math.hypot(f.vel.x, f.vel.z) > F.run;
  const max = (f.isSliding ? T.swing.slide : F.accel) * dt;
  if (b.length() > max) b.setLength(max);
  f.vel.add(b);
}

/** One step of free flight: the keys push and turn, and weight pulls down. */
export function drift(f: Fighter, input: Input, fwd: Vector3, right: Vector3, dt: number) {
  const F = T.fighter;
  f.airTime += dt;
  f.vel
    .addScaledVector(fwd, input.y * F.airAccel * dt)
    .addScaledVector(right, input.x * F.airAccel * dt);
  bank(f, input, fwd, right, dt);
  f.vel.y -= F.gravity * dt;
  tame(f.vel, dt);
}

/** In fast flight the keys turn your path instead of only pushing at it. */
function bank(f: Fighter, input: Input, fwd: Vector3, right: Vector3, dt: number) {
  const speed = Math.hypot(f.vel.x, f.vel.z);
  if (speed < T.swing.flow || Math.hypot(input.x, input.y) < 0.2) return;
  steer(input, fwd, right, b);
  const turned = Math.atan2(b.x, b.z) - Math.atan2(f.vel.x, f.vel.z);
  const left = Math.atan2(Math.sin(turned), Math.cos(turned));
  // Straight back is a brake, not a turn.
  if (Math.abs(left) > 2.4) return;
  const most = T.swing.turn * dt;
  f.vel.applyAxisAngle(UP, Math.max(-most, Math.min(most, left)));
}

/** Fleeing a blow, you brake in the air, ready to strike back. */
export function brake(f: Fighter, dt: number) {
  const keep = Math.exp(-T.moves.brake * dt);
  f.vel.x *= keep;
  f.vel.z *= keep;
  f.vel.y += T.fighter.gravity * T.moves.hang * dt;
}

/** Where the keys point on a face. On a wall, forward means up. On top, it means where you look. */
export function along(input: Input, face: Vector3, fwd: Vector3, right: Vector3, out: Vector3) {
  if (face.y > 0.55) out.copy(fwd).multiplyScalar(input.y).addScaledVector(right, input.x);
  else {
    up.copy(UP).addScaledVector(face, -UP.dot(face)).normalize();
    across.copy(up).cross(face).normalize();
    if (across.dot(right) < 0) across.negate();
    out.copy(up).multiplyScalar(input.y).addScaledVector(across, input.x);
  }
  out.addScaledVector(face, -out.dot(face));
  if (out.lengthSq() > 1) out.normalize();
  return out;
}

/** Speed along the stone: a climb, or a run that wears off when you arrived faster than that. */
export function pace(f: Fighter, want: Vector3, face: Vector3, dt: number) {
  const S = T.swing;
  const usual = face.y > 0.55 ? T.fighter.climbTop : T.fighter.climbWall;
  const isDriven = want.lengthSq() > 0.01;
  f.vel.addScaledVector(face, -f.vel.dot(face));
  const speed = f.vel.length();
  if (speed < usual + 0.5) return f.vel.copy(want).multiplyScalar(isDriven ? usual : 0);
  if (isDriven) f.vel.addScaledVector(want, speed * 3.5 * dt);
  const worn = (isDriven ? S.wear : S.stop) + Math.max(0, f.vel.y / speed) * S.climbing;
  return f.vel.setLength(Math.max(0, speed - worn * dt));
}
