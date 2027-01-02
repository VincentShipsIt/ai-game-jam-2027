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
  /** The last blow of a chain opened a seam in it. */
  seam?: boolean;
  /** How hard a hand presses it back onto its seat, 0 to 1. */
  pressed?: number;
}

/** How much of each move gets through, in the order of `WORN`. */
export type Bite = Record<Exclude<Move, "wrench">, readonly [number, number, number]>;

/**
 * Speed and quick cuts open whole armour, weight breaks cracked armour, and what lifts takes loose
 * armour away. Every move always does something.
 */
export const BITE: Bite = {
  quick: [1, 0.25, 0.2],
  heavy: [0.45, 1.25, 0.5],
  arrive: [1, 0.25, 0.2],
  pass: [1.1, 0.8, 0.8],
  dive: [0.6, 1.1, 0.6],
  rise: [0.5, 0.5, 1.4],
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
  if (move === "wrench") return 1;
  const share = table[move][WORN.indexOf(stage)];
  // Through an open seam every other move goes in deeper.
  return a.seam && move !== "quick" ? share * T.moves.seam : share;
};

/** What a move leaves behind on the armour: a seam after a full chain, closed by any other move. */
export function mark(a: Armour, move: Move, isFinish: boolean) {
  if (move !== "quick") a.seam = false;
  else if (isFinish) a.seam = true;
}

/** How a blow felt: it bit deep, it did its work, or it glanced off. */
export type Feel = "deep" | "fair" | "dull";
export const feelOf = (share: number): Feel =>
  share >= 1 ? "deep" : share < 0.7 ? "dull" : "fair";

/**
 * How loose armour hangs off its seat, hinged at its lower edge: the angle its top leans out, how
 * far a shell around a limb springs open, and how far that shell slips down.
 */
export const HANG = { lean: 0.16, open: 0.14, slip: 3, tilt: 0.08 };

/** The angle loose armour leans out by, less while a hand presses on it. */
export const leanOf = (pressed = 0) => HANG.lean * (1 - pressed);

/** How much further out than its seat loose armour stands at height `y`, -1 at the bottom to 1. */
export function hangOff(a: Armour, y: number, half: number, isShell: boolean) {
  if (stageOf(a) !== "loose") return 0;
  const up = (Math.max(-1, Math.min(1, y)) + 1) * half;
  return isShell ? HANG.open * half : Math.tan(leanOf(a.pressed)) * up;
}

/** Only loose armour comes away on the cable. */
export const canWrench = (a: Armour) => stageOf(a) === "loose";
