import { Quaternion, Vector3 } from "three";
import { Box } from "./boxes";
import { Giant } from "./giant";
import type { Hushbill } from "./hushbill";
import { Keelpicker } from "./keelpicker";
import { T } from "./tuning";

const F = T.friend;
const UP = new Vector3(0, 1, 0);
const v = new Vector3();

export type FriendEvent = { part: "hears" | "helps" | "rests"; map: number; at: Vector3 };

/**
 * A giant you spared on an earlier map. In the last hunt it answers your horn once. It plays its own
 * movements in its own space, and `at` and `yaw` put that space on this shore.
 */
export abstract class Friend {
  abstract readonly map: number;
  abstract readonly actor: Giant | Keelpicker;
  /** Where its own zero lies on this shore, and which way it faces. */
  readonly at = new Vector3();
  readonly quat = new Quaternion();
  state: "away" | "coming" | "helping" | "resting" = "away";
  clock = 0;
  /** What you can hook and stand on, in the space of this shore. */
  readonly parts: Box[] = [];
  /** The world takes these out after every step. */
  events: FriendEvent[] = [];

  /** It heard the horn and comes from this side of the shore, 1 or -1. */
  answer(side: number, giant: Hushbill) {
    this.enter("coming");
    this.quat.setFromAxisAngle(UP, side > 0 ? -Math.PI / 2 : Math.PI / 2);
    this.come(side, giant);
    this.tell("hears");
  }
  protected abstract come(side: number, giant: Hushbill): void;
  protected abstract act(giant: Hushbill): void;

  step(giant: Hushbill, dt: number) {
    if (this.state === "away") return;
    this.clock += dt;
    this.act(giant);
  }
  protected enter(state: Friend["state"]) {
    this.state = state;
    this.clock = 0;
  }
  protected tell(part: FriendEvent["part"]) {
    this.events.push({ part, map: this.map, at: this.toShore(this.actor.body, new Vector3()) });
  }
  toShore(p: Vector3, out: Vector3) {
    return out.copy(p).applyQuaternion(this.quat).add(this.at);
  }
  /** Puts its zero so that this point of its own space ends up at `spot`. */
  protected put(own: Vector3, spot: Vector3) {
    this.at.copy(own).applyQuaternion(this.quat).negate().add(spot).setY(0);
  }
  protected rest() {
    this.enter("resting");
    this.parts.length = 0;
    this.actor.setMood("asleep");
    this.tell("rests");
  }
}

/**
 * Breakpalm hears the horn, wades up beside the last giant and lifts its hand. That draws the stab,
 * and the hand comes down on the bill and holds it.
 */
export class PalmFriend extends Friend {
  readonly map = 0;
  readonly actor = new Giant();
  private side = 1;
  private readonly spot = new Vector3();
  private readonly own = new Vector3();
  private readonly stones: [Box, Box][] = [];

  /** Where its hand will land, and where the bill is led to. */
  get bait() {
    return this.spot;
  }
  protected come(side: number, giant: Hushbill) {
    this.side = side;
    this.follow(giant, 0);
  }
  private follow(giant: Hushbill, near: number) {
    this.spot.set(this.side * F.palm.x, 0, giant.body.z + F.palm.ahead);
    // The point in front of it that its hand reaches best, in its own space.
    this.own.copy(this.actor.body).setY(0);
    this.own.x += F.palm.hand;
    this.own.z += F.palm.reach;
    v.copy(this.spot);
    v.x += this.side * F.palm.from * (1 - near);
    this.put(this.own, v);
  }
  protected act(giant: Hushbill) {
    const { actor } = this;
    if (this.state === "coming") {
      const near = Math.min(1, this.clock / F.come);
      actor.step(T.step);
      this.follow(giant, near * near * (3 - 2 * near));
      if (near < 1) return;
      if (giant.low || giant.lying) return;
      giant.bait = this.spot;
      // The silence before the stab lasts just as long as the hand needs to come down.
      if (giant.breath !== "hush" || giant.aim.distanceTo(this.spot) > 1) return;
      actor.attack("slam", this.own);
      this.enter("helping");
      return;
    }
    if (this.state === "helping") {
      const isDown = this.clock > F.palm.lands;
      // It keeps its weight on the hand as long as it helps.
      if (!isDown || this.clock > F.palm.lands + F.palm.holds) actor.step(T.step);
      if (isDown && !this.stones.length) {
        giant.bait = null;
        if (giant.breath === "stab") giant.pin(F.palm.holds);
        for (const own of [actor.hand[actor.attackSide], actor.fore[actor.attackSide]]) {
          const box = new Box(`friend ${own.name}`, own.half);
          this.stones.push([own, box]);
          this.parts.push(box);
          this.carry(own, box);
          box.remember();
        }
        this.tell("helps");
      }
      for (const [own, box] of this.stones) {
        box.remember();
        this.carry(own, box);
      }
      if (this.clock > F.palm.lands + F.palm.holds + 2) this.rest();
      return;
    }
    actor.step(T.step);
  }
  private carry(own: Box, box: Box) {
    this.toShore(own.pos, box.pos);
    box.quat.copy(this.quat).multiply(own.quat);
  }
}

/** Keelpicker rolls across the shore and takes the last giant off its stilts. */
export class WheelFriend extends Friend {
  readonly map = 1;
  readonly actor = new Keelpicker();
  private hasHit = false;
  private side = 1;

  protected come(side: number, giant: Hushbill) {
    this.side = side;
    this.level(giant);
  }
  /** It drags itself in from the sea and then stays level with the legs. */
  private level(giant: Hushbill) {
    const left = 1 - Math.min(1, this.clock / F.come);
    v.set(this.side * (F.wheel.from + F.wheel.away * left * left), 0, giant.body.z - 14);
    this.put(this.actor.hub, v);
  }
  protected act(giant: Hushbill) {
    const { actor } = this;
    if (this.state === "coming") {
      actor.step(T.step);
      this.level(giant);
      // It starts while the giant walks, so that it never ends a breath halfway.
      if (this.clock < F.come || giant.breath !== "out" || giant.low || giant.lying) return;
      actor.aim.copy(actor.hub);
      actor.aim.z += 200;
      actor.reach = F.wheel.far;
      actor.setMood("roll");
      this.enter("helping");
    }
    actor.step(T.step);
    if (this.state !== "helping") return;
    this.toShore(actor.hub, v);
    if (!this.hasHit && actor.rolling && Math.abs(v.x - giant.body.x) < F.wheel.hits) {
      this.hasHit = true;
      giant.trip();
      this.tell("helps");
    }
    if (actor.mood !== "roll") this.rest();
  }
}

export const friendOf = (map: number): Friend | null =>
  map === 0 ? new PalmFriend() : map === 1 ? new WheelFriend() : null;
