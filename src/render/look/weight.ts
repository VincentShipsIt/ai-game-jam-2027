import type { Move } from "../../sim/weapons";

/**
 * How heavy a blow looks. The rules decide when it lands; from there only the striking arm and the
 * struck plate stand still for a moment, while everything else goes on. Seconds and radians.
 */
export interface Weight {
  /** The arm stays in the cut this long. */
  hold: number;
  /** Then the body and the plate spring back for this long. */
  recoil: number;
  /** How far the plate rocks. */
  rock: number;
}

const deg = Math.PI / 180;
export const LIGHT: Weight = { hold: 0.05, recoil: 0.1, rock: 6 * deg };
export const HEAVY: Weight = { hold: 0.08, recoil: 0.22, rock: 6 * deg };
/** One that glances off: the arm does not stick. */
export const GLANCE: Weight = { hold: 0, recoil: 0.1, rock: 0 };

/** Shoulders and hips wind up for a heavy blow this long. */
export const WIND = 0.18;
/** How far the hips turn back for it, and the shoulders on top of them. */
export const WOUND = { shoulders: 24 * deg, hips: 14 * deg };
/** A light blow carries the shoulders on this far, into the next one. */
export const CARRY = { turn: 12 * deg, time: 0.15 };

/** A dive draws up the knees and turns the body head first this long, and comes upright in `rise`. */
export const DIVE = { tuck: 0.15, rise: 0.15 };

const DEEP: readonly Move[] = ["heavy", "dive", "counter", "wrench"];
export const isHeavy = (move: Move) => DEEP.includes(move);
export const weightOf = (move: Move, isDull: boolean) =>
  isDull ? GLANCE : isHeavy(move) ? HEAVY : LIGHT;

/** The age a part of the picture shows that stands still for `hold` from the moment of landing. */
export const held = (age: number, lands: number, hold: number) =>
  age < lands ? age : Math.max(lands, age - hold);

export const smooth = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};

/** A spring back and home again: 0 at both ends, 1 after a third of the way. */
export function kickback(k: number) {
  if (k <= 0 || k >= 1) return 0;
  return 6.75 * k * (1 - k) ** 2;
}

/** How a struck plate rocks, as a share of its full angle: pressed in while held, then thrown back. */
export function rocking(age: number, { hold, recoil }: Weight) {
  if (age < hold) return -0.25;
  const k = (age - hold) / recoil;
  return k >= 1 ? 0 : kickback(k) - 0.25 * Math.max(0, 1 - k * 4);
}
