/**
 * Which opponent the hunter holds on to. It takes the nearest one in view by itself, lets go when
 * the hunter runs away, and on a press goes to the next or lets go. It only says who: reaching and
 * timing stay with the player.
 */
import type { Vector3 } from "three";
import { T } from "./tuning";

const L = T.duel.lock;

export class Lock<O extends { readonly pos: Vector3; readonly alive: boolean }> {
  on: O | null = null;
  /** Let go by hand. It stays off until the next press. */
  private isOff = false;
  /** Let go by running away. It comes back once the hunter turns to one again. */
  private ranOff = false;
  private away = 0;
  private round = 0;

  reset() {
    this.on = null;
    this.isOff = this.ranOff = false;
    this.away = this.round = 0;
  }

  /**
   * `look` is where the view points, `steer` where the keys push, both level. `pressed` is a fresh
   * press of the target key.
   */
  step(
    from: Vector3,
    look: Vector3,
    steer: Vector3,
    pressed: boolean,
    all: readonly O[],
    dt: number,
  ) {
    if (this.on && !this.on.alive) this.on = null;
    if (pressed) {
      const next = this.next(from, look, all);
      this.on = next;
      this.isOff = !next;
      this.ranOff = false;
      this.away = 0;
      return;
    }
    if (this.on) {
      const x = this.on.pos.x - from.x;
      const z = this.on.pos.z - from.z;
      const d = Math.hypot(x, z) || 1;
      const push = Math.hypot(steer.x, steer.z);
      const flees = push > 0.5 && (steer.x * x + steer.z * z) / (push * d) < -0.6 && d > L.near;
      this.away = flees ? this.away + dt : Math.max(0, this.away - dt);
      if (this.away > L.flee || d > L.far) {
        this.on = null;
        this.ranOff = true;
        this.away = 0;
      }
      return;
    }
    if (this.isOff) return;
    const seen = this.nearest(from, look, all, this.ranOff ? L.near : L.far);
    if (!seen) return;
    if (this.ranOff) {
      // Coming back: walking toward it, or standing close.
      const x = seen.pos.x - from.x;
      const z = seen.pos.z - from.z;
      if (steer.x * x + steer.z * z < 0) return;
    }
    this.on = seen;
    this.ranOff = false;
  }

  private nearest(from: Vector3, look: Vector3, all: readonly O[], far: number) {
    let best: O | null = null;
    let least = far;
    for (const o of all) {
      if (!o.alive) continue;
      const d = gap(from, o.pos);
      if (d >= least || (d > L.near && !inView(from, look, o.pos))) continue;
      least = d;
      best = o;
    }
    return best;
  }

  /** The next one in view, in a fixed order. After a full round comes none. */
  private next(from: Vector3, look: Vector3, all: readonly O[]) {
    if (!this.on) {
      this.round = 0;
      return (
        this.nearest(from, look, all, L.far) ??
        all.find((o) => o.alive && gap(from, o.pos) < L.far) ??
        null
      );
    }
    const row = all.filter(
      (o) => o === this.on || (o.alive && gap(from, o.pos) < L.far && inView(from, look, o.pos)),
    );
    if (++this.round >= row.length) return null;
    return row[(row.indexOf(this.on) + 1) % row.length];
  }
}

const gap = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
function inView(from: Vector3, look: Vector3, at: Vector3) {
  const x = at.x - from.x;
  const z = at.z - from.z;
  const l = Math.hypot(look.x, look.z) * Math.hypot(x, z) || 1;
  return (look.x * x + look.z * z) / l > L.view;
}
