/**
 * The states a piece of armour goes through while it is cut. Everything that asks how far armour
 * is, or how well a move works on it, asks here. The state follows from the numbers alone, so
 * armour that comes back is simply whole or cracked again.
 */
import { T } from "./tuning";
import type { Move } from "./weapons";

/** Armour that still holds. */
export type Worn = "whole" | "cracked" | "loose";
export type Stage = Worn | "gone";
export const WORN: readonly Worn[] = ["whole", "cracked", "loose"];

export interface Armour {
  tear: number;
  readonly toughness: number;
  broken: boolean;
}

/** How much of each move gets through, in the order of `WORN`. */
export type Bite = Record<Exclude<Move, "wrench">, readonly [number, number, number]>;

/**
 * Quick cuts open whole armour, weight breaks cracked armour, and what lifts takes loose armour
 * away. Every move always does something.
 */
export const BITE: Bite = {
  quick: [1, 0.3, 0.25],
  heavy: [0.45, 1.25, 0.5],
  pass: [1, 1, 1],
  dive: [0.6, 1.3, 0.8],
  rise: [0.5, 0.6, 1.4],
  counter: [1, 1, 1],
};

export const worn = (a: Armour) => Math.min(1, a.tear / a.toughness);

export function stageOf(a: Armour): Stage {
  if (a.broken) return "gone";
  const share = worn(a);
  return WORN[T.stages.filter((s) => share >= s).length];
}

/** How far into its present state the armour is, 0 to 1. */
export function within(a: Armour) {
  const stage = stageOf(a);
  if (stage === "gone") return 1;
  const edges = [0, ...T.stages, 1];
  const i = WORN.indexOf(stage);
  return (worn(a) - edges[i]) / (edges[i + 1] - edges[i]);
}

export const bite = (a: Armour, move: Move, table: Bite = BITE) => {
  const stage = stageOf(a);
  if (stage === "gone") return 0;
  return move === "wrench" ? 1 : table[move][WORN.indexOf(stage)];
};

/** How a blow felt: it bit deep, it did its work, or it glanced off. */
export type Feel = "deep" | "fair" | "dull";
export const feelOf = (share: number): Feel =>
  share >= 1 ? "deep" : share < 0.7 ? "dull" : "fair";

/** Only loose armour comes away on the cable. */
export const canWrench = (a: Armour) => stageOf(a) === "loose";
