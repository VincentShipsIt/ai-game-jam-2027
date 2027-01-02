/**
 * What the sword and the lance have in common: moves that do more than cut. Both read the buttons
 * through the same `Moves` as the knives. Whoever owns the fight says what is around the hunter,
 * and applies what a blow did.
 */
import { Vector3 } from "three";
import type { Box } from "./boxes";
import type { Act, Moves, Stance } from "./moves";
import { type Armour, type Bite, bite, mark, stageOf, WORN } from "./stages";
import type { Cutter, Move } from "./weapons";

/** Armour with a place in the world. */
export interface Target extends Armour {
  readonly box: Box;
}

/** The numbers of a weapon. Its name joins `WeaponId` on the day the fight hands it out. */
export type Arm<Id extends string> = Omit<Cutter, "id"> & { id: Id };

/** `Moves` reads numbers only. Saves and models look weapons up by name, and do not know these yet. */
export const wieldable = (arm: Arm<string>) => arm as Cutter;

/** Where the hunter is and what is around, in one step. */
export interface Field<P extends Target> {
  stance: Stance;
  /** The hunter's eye, and where they look. */
  eye: Vector3;
  look: Vector3;
  /** Standing on the ground, where Leap is a dodge. */
  isAfoot: boolean;
  /** The armour within reach of a blow. */
  near: P | null;
  /** The armour the cable sits in. */
  held: P | null;
  /** The armour nearest the crosshair beyond reach. */
  aimed: P | null;
}

/** What one blow did to one target. */
export interface Hit<P extends Target = Target> {
  target: P;
  /** What this weapon calls the move. */
  form: string;
  move: Move;
  /** Toughness it takes. */
  cut: number;
  /** How well it went in. `feelOf` reads it. */
  share: number;
  weight: number;
  /** The armour comes away in one piece. */
  tearsOff: boolean;
  /** It went through an open seam. */
  seam: boolean;
  /** It opened a seam. */
  opens: boolean;
}

/** How much of a row gets through this armour now. */
export function through(a: Armour, row: readonly [number, number, number]) {
  const stage = stageOf(a);
  return stage === "gone" ? 0 : row[WORN.indexOf(stage)];
}

/** A blow whose share is already known. */
export const plain = <P extends Target>(
  target: P,
  form: string,
  move: Move,
  cut: number,
  share: number,
  weight: number,
): Hit<P> => ({
  target,
  form,
  move,
  cut: cut * share,
  share,
  weight,
  tearsOff: false,
  seam: false,
  opens: false,
});

/** A blow on armour under the shared rules of bite and seam. */
export function strike<P extends Target>(
  target: P,
  form: string,
  move: Move,
  cut: number,
  weight: number,
  table: Bite,
  isFinish = false,
): Hit<P> {
  const share = bite(target, move, table);
  const seam = !!target.seam && move !== "quick";
  const had = !!target.seam;
  mark(target, move, isFinish);
  return { ...plain(target, form, move, cut, share, weight), seam, opens: !had && !!target.seam };
}

export const tearOff = <P extends Target>(target: P, form: string, weight: number): Hit<P> => ({
  ...plain(target, form, "wrench", 0, 1, weight),
  tearsOff: true,
});

/** A weapon in one hunter's hands. The fight talks to this where it talked to `Moves`. */
export interface Wield<P extends Target> {
  readonly moves: Moves;
  /** The form of the move that began last. */
  readonly form: string;
  /** In place of `moves.step`. */
  step(strike: boolean, leap: boolean, f: Field<P>, dt: number): Act | null;
  /** In place of `moves.arrive`. */
  arrive(drop?: number): Act | null;
  /** In place of `moves.kick`: the wrench asked for from afar begins on arrival. */
  kick(): Act | null;
  /** In place of `moves.drop`. */
  drop(): void;
  /** What this act meets, the foremost first. */
  meets(act: Act, f: Field<P>, targets: readonly P[], aimed?: P | null): P[];
  /** The act landed on these. None means it met nothing. */
  land(act: Act, targets: readonly P[], isStopped?: boolean): Hit<P>[];
  /** Flew past `target` with the edge out. */
  pass(target: P, speed: number): Hit<P> | null;
  /** The cable drew the hunter in to `target` with the edge out. */
  come(target: P): Hit<P> | null;
}

const p = new Vector3();

/** The point of a box nearest to `from`. */
export function nearest(box: Box, from: Vector3, out: Vector3) {
  const { x, y, z } = box.half;
  box.toLocal(from, out);
  out.set(
    Math.max(-x, Math.min(x, out.x)),
    Math.max(-y, Math.min(y, out.y)),
    Math.max(-z, Math.min(z, out.z)),
  );
  return box.toWorld(out, out);
}
export const gapTo = (box: Box, from: Vector3) => nearest(box, from, p).distanceTo(from);
