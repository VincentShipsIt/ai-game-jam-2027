import { random } from "./boxes";
import type { Duel } from "./duel";
import { type Input, idle } from "./fighter";
import { T } from "./tuning";

const D = T.duel;
/**
 * Only taps; dodges and taps; mixed, with chains, heavy blows and the cable; and mixed with
 * parries.
 */
export type Style = "taps" | "dodges" | "mixed" | "parries";
export const STYLES: readonly Style[] = ["taps", "dodges", "mixed", "parries"];

/** How a person's hands are off: seconds of timing error, and until they react. */
const HANDS = { off: 0.06, react: 0.25 };

/** Plays the duel in one of a few ways. */
export function createDuelBot(style: Style = "parries", seed = 1) {
  const rand = random(seed * 7919 + 13);
  const mixes = style === "mixed" || style === "parries";
  let step = 0;
  let pause = 0;
  let seen = false;
  /** Seconds before the blow at which this attack is answered. */
  let lead = 0;
  let acted = false;
  let side = 1;
  let jumps = false;
  let parries = false;
  /** Seconds the button is still held for a heavy blow. */
  let hold = 0;
  let heavyNext = true;
  let planned = 0;
  let goesUp = false;
  let cuts = 0;
  let sinceCable = 9;
  const gauss = () => (rand() + rand() + rand() + rand() - 2) * 1.73;
  return (duel: Duel): Input => {
    const input = idle();
    const { me, beast } = duel;
    step++;
    pause -= T.step;
    sinceCable += T.step;
    input.look.set(beast.pos.x - me.pos.x, 0, beast.pos.z - me.pos.z).normalize();
    if (duel.outcome !== "fighting") {
      hold = 0;
      return input;
    }
    const d = duel.gap;
    const tap = () => {
      input.strike = step % 8 < 3;
    };
    if (style === "taps") {
      if (d > D.close + 0.3) input.y = 1;
      if (d < D.lunge) tap();
      return input;
    }
    const left = beast.landsIn;
    if (left !== null && !seen) {
      seen = true;
      acted = false;
      side = rand() < 0.5 ? 1 : -1;
      parries = style === "parries" && beast.attack !== "slam" && rand() < 0.85;
      jumps = !parries && beast.attack === "sweep" && rand() < 0.4;
      const aim = beast.attack === "slam" ? 0.4 : jumps ? 0.3 : 0.1;
      lead = aim + gauss() * HANDS.off;
    }
    if (left === null) seen = false;
    if (left !== null) {
      const noticed = beast.mood === "attack" || beast.clock > HANDS.react;
      if (noticed && !acted && left <= lead) {
        acted = true;
        hold = 0;
        if (jumps) input.up = true;
        else if (parries) input.brace = true;
        else {
          input.dodge = true;
          if (beast.attack === "sweep" || beast.attack === "shove") input.y = -1;
          else input.x = side;
        }
        return input;
      }
      // Wait for it.
      if (d > 5 && beast.attack !== "rush") input.y = 1;
      return input;
    }
    if (duel.cable) return input;
    // Whoever only dodges and taps waits to land.
    if (!mixes && me.state === "air") return input;
    if (duel.aloft >= 0) {
      if (cuts < 2) {
        tap();
        if (me.moves.act?.move === "pass") cuts = me.moves.act.index + 1;
      } else input.strike = true;
      return input;
    }
    if (goesUp && me.state === "air") {
      goesUp = false;
      input.strike = true;
      return input;
    }
    if (me.moves.isClose) {
      hold = 0;
      input.strike = !me.held.strike;
      return input;
    }
    const { act } = me.moves;
    if (mixes) {
      if (hold > 0) {
        hold -= T.step;
        input.strike = hold > 0;
        return input;
      }
      const cable = () => {
        input.hook = true;
        sinceCable = 0;
        return input;
      };
      const heavy = () => {
        if (me.held.strike) return input;
        hold = 0.45;
        input.strike = true;
        return input;
      };
      const ready = sinceCable > D.cable.wait + 0.1 && (!act || act.hasLanded);
      if (ready && d > 5.5 && d < D.cable.far && beast.mood !== "rise") return cable();
      if (beast.wards > 0) {
        if (ready) return cable();
        if (d < 4) return heavy();
        input.y = 1;
        return input;
      }
      // After the second blow, often the heavy one.
      if (act?.move === "quick" && act.index === 1 && act.hasLanded && heavyNext) {
        if (me.held.strike) return input;
        if (rand() < 0.35) {
          goesUp = true;
          cuts = 0;
          input.up = true;
          return input;
        }
        return heavy();
      }
      if (act?.move === "quick" && act.index === 0 && !act.hasLanded && act.id !== planned) {
        planned = act.id;
        heavyNext = rand() < 0.75;
      }
      if (act?.move === "heavy") {
        pause = 0.15;
        return input;
      }
      const free = beast.mood === "drift" || beast.mood === "recover";
      const starts = me.moves.linked % 3 === 0;
      if (free && !act && starts && beast.lastKind === "quick" && d < 4.5) {
        if (beast.sinceKind < D.ward.remembers) return heavy();
      }
    }
    if (d > D.close + 0.4) input.y = 1;
    if (d < D.lunge - 0.5 && pause <= 0 && me.dodge <= 0) {
      tap();
      if (act?.isFinish) pause = mixes ? 0.25 : 0.5;
    }
    return input;
  };
}
