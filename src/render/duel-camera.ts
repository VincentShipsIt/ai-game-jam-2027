/**
 * The camera of the duel alone: close behind the hunter's shoulder. While a target is held it keeps
 * hunter and target whole in the picture. The player may turn it, and it comes back softly. During
 * a blow it does not turn by itself.
 */
import { PerspectiveCamera, Vector3 } from "three";
import type { Duel } from "../sim/duel";

export const FRAME = {
  fov: 55,
  /** Metres behind the hunter, to the right and up. */
  back: 4.8,
  side: 0.8,
  up: 2.5,
  /** How far around the hunter it stands, so that the hunter does not hide the monster. */
  round: 0.45,
  close: 0.8,
  /** Half the width of the monster with its log, and its height when it rears. */
  wide: 2.4,
  tall: 2.8,
  /** Height of the hunter. */
  hunter: 1.9,
  /** Share of the half height within which the tilt always holds both. */
  keep: 0.85,
  /** Metres further back while the hunter rolls. */
  roll: 1.2,
  /** Share of the half picture that is used. */
  fill: 0.86,
  /** Seconds after the player turned the view until it comes back, and how far it may go. */
  wait: 0.8,
  most: 0.8,
};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export class DuelCamera {
  readonly lens = new PerspectiveCamera(FRAME.fov, 16 / 9, 0.2, 2600);
  /** The way it looks, level. */
  readonly look = new Vector3(0, 0, -1);
  /** Where the camera stands around the hunter. */
  private yaw = Math.PI;
  /** Where the lens points, against `yaw`, and up. */
  private pan = 0;
  private pitch = -0.2;
  /** What the player turned away from the held view. */
  private off = 0;
  private tilt = 0;
  private idle = 9;
  private back = FRAME.back;
  private held = 1;
  /** How far it slid sideways to keep both in the picture while it may not turn. */
  private slide = 0;
  private readonly pivot = new Vector3();
  private readonly other = new Vector3();
  private high = 0;
  /** 0 to 1 while the hunter rolls, when the feet reach further toward the lower edge. */
  private rolls = 0;
  private isFresh = true;
  shake = 0;

  reset() {
    this.isFresh = true;
    this.off = this.tilt = 0;
    this.idle = 9;
  }
  size(aspect: number) {
    this.lens.aspect = aspect;
    // Upright, the width decides.
    this.lens.fov = aspect < 1 ? 75 : FRAME.fov;
    this.lens.updateProjectionMatrix();
  }
  /** Turned by the player, in radians: right and down are positive. */
  turn(x: number, y: number, isHeld: boolean) {
    if (!x && !y) return;
    this.idle = 0;
    if (isHeld) this.off = clamp(this.off - x, -FRAME.most, FRAME.most);
    else this.yaw = wrap(this.yaw - x);
    this.tilt = clamp(this.tilt + y, -0.25, 0.4);
  }

  follow(duel: Duel, dt: number, time = 0) {
    const { me } = duel;
    const F = FRAME;
    const target = duel.lock.on;
    const isTall = this.lens.aspect < 1;
    this.idle += dt;
    if (this.isFresh) {
      this.other.copy(duel.beast.pos);
      this.yaw = Math.atan2(this.other.x - me.pos.x, this.other.z - me.pos.z);
      this.held = 1;
    }
    if (target) this.other.copy(target.pos);
    else if (this.held > 0) this.other.copy(duel.beast.pos);
    const gap = Math.hypot(this.other.x - me.pos.x, this.other.z - me.pos.z);
    const toward = Math.atan2(this.other.x - me.pos.x, this.other.z - me.pos.z);
    const isStill = !!me.moves.act && !this.isFresh;
    const round = isTall ? 0.15 : F.round + (F.close - F.round) * clamp(1 - (gap - 2) / 6, 0, 1);
    if (this.isFresh) this.yaw += round;

    if (!isStill) {
      if (target) {
        if (gap > 1) this.yaw = wrap(this.yaw + wrap(toward + round - this.yaw) * ease(6, dt));
        if (this.idle > F.wait) {
          this.off -= this.off * ease(2.5, dt);
          this.tilt -= this.tilt * ease(2.5, dt);
        }
      } else if (!this.isFresh) {
        // Let go: the view stays where it was.
        this.yaw = wrap(this.yaw + this.off);
        this.off = 0;
      }
      this.held += ((target ? 1 : 0) - this.held) * ease(3, dt);
    }
    const yaw = this.yaw + this.off;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = -fz;
    const rz = fx;

    const tv = Math.tan((this.lens.fov * Math.PI) / 360);
    const th = tv * this.lens.aspect;
    const side = isTall ? 1.1 : F.side;
    const base = isTall ? 6 : F.back;
    const up = isTall ? 4.4 : F.up;

    if (this.isFresh) this.pivot.set(me.pos.x, me.pos.y * 0.7, me.pos.z);
    else {
      const k = ease(16, dt);
      this.pivot.x += (me.pos.x - this.pivot.x) * k;
      this.pivot.z += (me.pos.z - this.pivot.z) * k;
      // Never far behind, however fast the hunter goes.
      const lx = this.pivot.x - me.pos.x;
      const lz = this.pivot.z - me.pos.z;
      const lag = Math.hypot(lx, lz);
      if (lag > 0.5) {
        this.pivot.x = me.pos.x + (lx / lag) * 0.5;
        this.pivot.z = me.pos.z + (lz / lag) * 0.5;
      }
      // Up and down with the hunter at once, however fast a dive falls. Only the share it keeps
      // below the hunter eases.
      this.pivot.y += me.pos.y - this.high;
      this.pivot.y += (me.pos.y * 0.7 - this.pivot.y) * ease(6, dt);
    }

    this.high = me.pos.y;

    // How far back both fit across the picture.
    const ahead = (this.other.x - this.pivot.x) * fx + (this.other.z - this.pivot.z) * fz;
    const across = (this.other.x - this.pivot.x) * rx + (this.other.z - this.pivot.z) * rz;
    let need = base;
    if (target) {
      const room = Math.atan(th * (isTall ? 0.72 : F.fill)) * 2;
      for (let i = 0; i < 12; i++) {
        const [lo, hi] = span(need, ahead, across, side);
        if (hi - lo <= room || need >= base + 6) break;
        need += 0.5;
      }
    }
    const rolling = me.dodge > 0 ? 1 : 0;
    this.rolls = this.isFresh
      ? 0
      : this.rolls + (rolling - this.rolls) * ease(rolling ? 20 : 3, dt);
    if (target) need += this.rolls * F.roll;
    let slide = 0;
    if (isStill && target && Math.abs(this.off) < 0.05) {
      // It may not turn now, so it steps aside and back.
      const [lo, hi] = span(this.back, ahead, across, side);
      const face = -this.pan;
      const room = Math.atan(th * 0.95);
      const over = hi - face - room;
      const under = face - room - lo;
      const deep = this.back + Math.max(0, ahead) * 0.5;
      if (over > 0 && under > 0) need = Math.max(need, this.back + (over + under) * deep);
      else if (over > 0) slide = this.slide + Math.min(over, -under) * deep;
      else if (under > 0) slide = this.slide - Math.min(under, -over) * deep;
      else slide = this.slide;
      slide = clamp(slide, -2.5, 2.5);
      need = Math.min(need, base + 6);
    }
    if (this.isFresh) {
      this.back = need;
      this.slide = 0;
    } else {
      this.back += (need - this.back) * ease(need > this.back ? (rolling ? 10 : 5) : 2, dt);
      this.slide += (slide - this.slide) * ease(isStill ? 8 : 3, dt);
    }
    const aside = side + this.slide;

    const eye = this.lens.position;
    const rise = up + (this.back - base) * 0.25 + this.tilt * 3;
    eye.set(
      this.pivot.x - fx * this.back + rx * aside,
      this.pivot.y + rise,
      this.pivot.z - fz * this.back + rz * aside,
    );

    if (!isStill) {
      // Free: straight ahead, the hunter left of the middle.
      let pan = isTall ? Math.atan2(side * 0.5, this.back) : 0;
      let pitch = -Math.atan2(rise - 1.1, this.back + 4);
      if (this.held > 0.01) {
        const [lo, hi] = span(this.back, ahead, across, aside);
        // Angles to the right are positive here, and a turn to the right lowers the yaw. Where
        // there is room the hunter stands left, so as not to hide the monster.
        const room = Math.atan(th * F.fill);
        const left = Math.atan2(-aside, this.back) + Math.atan(th * 0.38);
        const centre = isTall
          ? (lo + hi) / 2
          : clamp(left, Math.min(hi - room, lo + room), Math.max(hi - room, lo + room));
        const middle = -centre;
        const deep = Math.max(1, this.back + ahead);
        const near = Math.hypot(this.back, aside);
        const feet = Math.atan2(-eye.y + me.pos.y, near);
        const top = Math.max(
          Math.atan2(this.other.y + F.tall - eye.y, deep),
          Math.atan2(me.pos.y + F.hunter - eye.y, near),
        );
        // The feet near the lower edge, so that there is ground to see ahead. Upright, the thumbs
        // need the lower part.
        const low = feet + Math.atan(tv * ((isTall ? 0.3 : 0.68) - 0.18 * this.rolls));
        const high = top - Math.atan(tv * 0.75);
        const aim = high > low ? (feet + top) / 2 : low;
        pan += (middle + this.off * 0.5 - pan) * this.held;
        pitch += (aim - pitch) * this.held;
      }
      pitch -= this.tilt * (0.4 + 0.6 * (1 - this.held));
      if (this.isFresh) {
        this.pan = pan;
        this.pitch = pitch;
      } else {
        this.pan += (pan - this.pan) * ease(8, dt);
        this.pitch += (pitch - this.pitch) * ease(6, dt);
      }
    }
    this.isFresh = false;

    const face = yaw + this.pan;
    if (target && Math.abs(this.off) < 0.05) {
      // The tilt stays free, also in a blow, as far as it takes to keep both in the picture.
      const cx = Math.sin(face);
      const cz = Math.cos(face);
      const angle = (p: Vector3, h: number) =>
        Math.atan2(p.y + h - eye.y, Math.max(0.5, (p.x - eye.x) * cx + (p.z - eye.z) * cz));
      const room = Math.atan(tv * F.keep);
      let lo = angle(me.pos, 0);
      let hi = angle(me.pos, F.hunter);
      const olo = Math.min(lo, angle(this.other, 0));
      const ohi = Math.max(hi, angle(this.other, 1.6));
      if (ohi - olo < 2 * room) {
        lo = olo;
        hi = ohi;
      }
      this.pitch = hi - lo > 2 * room ? (lo + hi) / 2 : clamp(this.pitch, hi - room, lo + room);
    }
    this.look.set(Math.sin(face), 0, Math.cos(face));
    this.shake *= Math.exp(-12 * dt);
    if (this.shake > 0.004) {
      eye.x += Math.sin(time * 71) * this.shake * 0.5;
      eye.y += Math.sin(time * 53 + 1) * this.shake * 0.5;
    }
    eye.y = Math.max(0.5, eye.y);
    this.lens.rotation.set(this.pitch, face + Math.PI, 0, "YXZ");
    this.lens.updateMatrixWorld();
  }
}

const both: [number, number] = [0, 0];
/** The angles to the right of straight ahead that hold hunter and monster. */
function span(back: number, ahead: number, across: number, side: number) {
  const deep = Math.max(0.8, back + ahead);
  const x = across - side;
  both[0] = Math.min(Math.atan2(-side - 0.6, back), Math.atan2(x - FRAME.wide, deep));
  both[1] = Math.max(Math.atan2(-side + 0.6, back), Math.atan2(x + FRAME.wide, deep));
  return both;
}
