import type { Fighter } from "../../../sim/fighter";
import type { Act } from "../../../sim/moves";
import { T } from "../../../sim/tuning";

export const HIT_HOLD = 0.08;
const RECOIL = 0.18;

export const clamp = (x: number) => Math.min(1, Math.max(0, x));
export function smooth(x: number) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

// Each interval is anticipation, contact and recovery in normalized clip time.
// The finishing tap opens both blades from a crossed guard.
type Cut = [string, number, number, number];
const quick: Cut[] = [
  ["Quick", 0.08, 0.17, 0.28],
  ["Quick", 0.34, 0.44, 0.51],
  ["Quick", 0.54, 0.72, 1],
];
const cuts: Record<Exclude<Act["move"], "quick">, Cut> = {
  heavy: ["Heavy", 0.4, 0.66, 1],
  dive: ["Dive", 0.68, 0.89, 1],
  rise: ["Rising", 0, 0.64, 1],
  counter: ["Counter", 0.08, 0.43, 1],
  wrench: ["Wrench", 0, 0.54, 1],
  pass: ["Flight", 0, 0.56, 1],
  arrive: ["Flight", 0.24, 0.56, 1],
};
function pose(name: string, progress: number, blend = 0.09, id = 0, plunge = false) {
  return { name, progress: clamp(progress), blend, id, plunge };
}
function strike(act: Act, contact: boolean) {
  const { move, index, age, time, lands, id } = act;
  const [name, start, hit, end] = move === "quick" ? quick[index % quick.length] : cuts[move];
  if (act.isCarried) {
    if (move === "pass") return pose("Flight", 0.56, 0.04, id);
    const held = move === "dive" ? 0.56 : 0.23;
    return pose(name, held * smooth(age / 0.16), 0.15, id, true);
  }
  if (contact) return pose(name, hit, 0, id);
  // An immediate hit (dive) has no wind-up once the rules end the flight.
  const p =
    age < lands
      ? start + ((hit - start) * age) / lands
      : hit + (end - hit) * clamp((age - lands) / (time - lands));
  return pose(name, p, Math.min(0.075, lands), id);
}

export class Motion {
  stride = 0;
  private sinceLanding = 1;
  private wasAir = false;
  private blow = 1;
  private heavy = false;
  private flight = 0;
  private pass = -1;
  private lastStrike = 0;
  private landed = -1;
  impact = Infinity;
  get recoil() {
    const t = clamp((this.impact - HIT_HOLD) / RECOIL);
    return t < 1 ? Math.sin(Math.PI * t) : 0;
  }
  arrival = 1;

  next(
    me: Fighter,
    dt: number,
    time: number,
    wall: boolean,
    shaking: boolean,
    reduced: boolean,
    direct: boolean,
  ) {
    const { state, vel, hook, moves } = me;
    const flying = state === "air" || state === "zip" || state === "swing" || !!hook?.hanging;
    const speed = vel.length();
    const walk = speed <= T.fighter.quiet + 0.2;
    this.stride += dt * Math.min(2.65, speed / (wall ? 2.45 : walk ? 1.55 : 5.96));
    this.sinceLanding = this.wasAir && !flying ? 0 : this.sinceLanding + dt;
    this.wasAir = flying;
    this.arrival += dt;
    this.blow += dt;
    if (me.strike > this.lastStrike + 0.01) {
      this.heavy = me.strike > 0.45;
      this.blow = 0;
    }
    this.lastStrike = me.strike;
    const act = moves.act;
    if (act?.hasLanded && (act.move === "heavy" || act.move === "counter")) {
      this.impact = act.id === this.landed ? this.impact + dt : 0;
    } else this.impact = Infinity;
    if (!me.alive) return pose("Down", me.downFor / 0.74);
    if (moves.act) {
      // A low frame rate may cross the hit between two pictures.
      const contact = moves.act.hasLanded && this.landed !== moves.act.id;
      if (contact) this.landed = moves.act.id;
      return strike(moves.act, contact);
    }
    if (moves.isDrawn) return pose("Flight", 0.29, 0.07);
    if (this.arrival < 0.24) return pose("Flight", 0.56 + this.arrival * 1.65, 0);
    if (moves.charge) return pose("Heavy", 0.05 + 0.35 * moves.charge);
    if (moves.isOut) {
      this.flight = this.pass === moves.passes ? this.flight + dt : 0;
      this.pass = moves.passes;
      return pose("Flight", 0.53 + 0.08 * clamp(this.flight / 0.26), 0.035, this.pass);
    }
    if (me.sinceHurt < 0.32)
      return pose(flying ? "Hit_Knockback" : "Hit_Chest", me.sinceHurt / 0.37, 0.05);
    if (!hook && state === "ground" && me.dodge > 0) {
      const t = 1 - me.dodge / T.fighter.dodgeTime;
      return reduced ? pose("Slide", t) : pose("Roll", t, 0.055);
    }
    // Hunts inside and the other giants publish only a strike timer.
    if (!direct && this.blow < (this.heavy ? 0.46 : 0.26))
      return this.heavy
        ? pose("Heavy", 0.54 + this.blow, 0.045)
        : pose("Quick", 0.15 + 0.6 * this.blow, 0.045);
    if (wall) {
      if (shaking) return pose("Shake", reduced ? 0.25 : (time * 1.8) % 1);
      return pose("Climb", speed > 0.2 ? this.stride % 1 : 0.25);
    }
    if (state === "zip") return pose("Zip", time % 1);
    if (state === "swing" || hook?.hanging) {
      const name = me.reel > 1 ? "Reel" : speed > T.swing.flow ? "Swing" : "Hang";
      return pose(name, (time * 0.75) % 1);
    }
    if (state === "tether") return pose("Heavy", 0.14 + 0.15 * clamp(me.strain + me.taut));
    if (state === "air")
      return vel.y > 0 && me.airTime < 0.32
        ? pose("Jump_Start", 0.29 + 0.7 * clamp(me.airTime / 0.32))
        : pose("Jump_Loop", time % 1);
    if (me.isSliding) return pose("Slide", 0.5 + 0.13 * Math.sin(time * 5));
    if (this.sinceLanding < 0.17) return pose("Jump_Land", this.sinceLanding / 0.22, 0.045);
    if (speed > 0.25) return pose(walk ? "Walk_Loop" : "Sprint_Loop", this.stride % 1);
    return pose("Idle_Loop", (time / 2.5) % 1, 0.15);
  }
}
