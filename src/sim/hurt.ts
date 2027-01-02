/**
 * What a hit does to a hunter: health that does not come back by itself, a moment without control,
 * and safety until that moment is over. The numbers stand in `T.hurt`.
 */
import type { Fighter } from "./fighter";
import { T } from "./tuning";

const H = T.hurt;
export type Hurt = "stagger" | "thrown";
export type Blow = keyof typeof H.blows;
export const kindOf = (blow: Blow): Hurt =>
  H.blows[blow].kind === "thrown" ? "thrown" : "stagger";

export class Wounds {
  /** Seconds without control. */
  reels = 0;
  /** How the last hit was taken, and how long that lasted. */
  kind: Hurt = "stagger";
  lasted = 0;
  /** Seconds until another hit can land. */
  private spared = 0;

  constructor(private readonly f: Fighter) {}

  reset() {
    this.f.health = H.full;
    this.reels = this.spared = this.lasted = 0;
    this.kind = "stagger";
  }
  step(dt: number) {
    this.reels = Math.max(0, this.reels - dt);
    this.spared = Math.max(0, this.spared - dt);
  }
  /** Nobody is hit again while they lie there. */
  get isSpared() {
    return this.spared > 0;
  }
  get isLow() {
    return this.f.health > 0 && this.f.health < H.full * H.low;
  }
  /** 1 at the moment of the hit, 0 when control is back. */
  get strength() {
    return this.lasted > 0 ? this.reels / this.lasted : 0;
  }
  /** Takes the harm. Returns how fast the body is driven back. */
  take(damage: number, kind: Hurt) {
    const { reels, push } = H[kind];
    this.lose(damage, kind, reels);
    this.spared = reels + H.spared;
    return push;
  }
  lose(damage: number, kind: Hurt, reels: number) {
    this.f.health = Math.max(0, this.f.health - damage);
    this.f.sinceHurt = 0;
    this.kind = kind;
    this.reels = this.lasted = reels;
  }
  /** Gives health back. Returns how much came. */
  heal(amount: number) {
    if (this.f.health <= 0) return 0;
    const got = Math.min(amount, H.full - this.f.health);
    this.f.health += got;
    return got;
  }
}
