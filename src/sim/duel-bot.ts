import { random } from "./boxes";
import type { Duel } from "./duel";
import { type Input, idle } from "./fighter";
import { T } from "./tuning";

const D = T.duel;
export type Style = "taps" | "dodges" | "parries";

/** How a person's hands are off: seconds of timing error, and until they react. */
const HANDS = { off: 0.06, react: 0.25 };

/** Plays the duel in one of a few ways. */
export function createDuelBot(style: Style = "parries", seed = 1) {
  const rand = random(seed * 7919 + 13);
  let step = 0;
  let pause = 0;
  let seen = false;
  /** Seconds before the blow at which this attack is answered. */
  let lead = 0;
  let acted = false;
  let side = 1;
  let jumps = false;
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.73;
  return (duel: Duel): Input => {
    const input = idle();
    const { me, beast } = duel;
    step++;
    pause -= T.step;
    input.look.set(beast.pos.x - me.pos.x, 0, beast.pos.z - me.pos.z).normalize();
    if (duel.outcome !== "fighting") return input;
    const d = duel.gap;
    const tap = () => {
      input.strike = step % 8 < 3;
    };
    if (style === "taps") {
      if (d > D.reach - 1) input.y = 1;
      if (d < D.lunge) tap();
      return input;
    }
    const left = beast.landsIn;
    if (left !== null && !seen) {
      seen = true;
      acted = false;
      side = rand() < 0.5 ? 1 : -1;
      jumps = beast.attack === "sweep" && rand() < (style === "parries" ? 0.15 : 0.4);
      const aim = beast.attack === "slam" ? 0.4 : jumps ? 0.3 : style === "parries" ? 0.1 : 0.09;
      lead = aim + gauss() * HANDS.off;
    }
    if (left === null) seen = false;
    if (left !== null) {
      const noticed = beast.mood === "attack" || beast.clock > HANDS.react;
      if (noticed && !acted && left <= lead) {
        acted = true;
        if (beast.attack === "sweep" && jumps) input.up = true;
        else if (style === "parries" && beast.attack !== "slam") input.brace = true;
        else {
          input.dodge = true;
          if (beast.attack === "sweep") input.y = -1;
          else input.x = side;
        }
        return input;
      }
      // Wait for it.
      if (d > 5 && beast.attack !== "rush") input.y = 1;
      return input;
    }
    if (me.moves.isClose) {
      input.strike = !me.held.strike;
      return input;
    }
    if (d > D.reach - 0.8) input.y = 1;
    if (d < D.lunge - 0.5 && pause <= 0 && me.dodge <= 0) {
      tap();
      if (me.moves.act?.isFinish) pause = 0.5;
    }
    return input;
  };
}
