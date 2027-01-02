import type { Fault } from "./detect";

/** Seconds filmed before and after each fault, and the longest film. */
const BEFORE = 1.5,
  AFTER = 1.5,
  LONGEST = 6;
/** Steps of the rules in one picture of a film. */
export const PER_PICTURE = 2;

/** The steps a film of this fault covers, and how many pictures that makes. */
export function span(f: Pick<Fault, "step" | "worst" | "seconds">, length: number) {
  const from = Math.max(0, f.step - BEFORE * 60);
  const end = Math.max(f.worst, f.step + f.seconds * 60) + AFTER * 60;
  const to = Math.min(from + LONGEST * 60, end, length);
  return { from, to, pictures: Math.max(1, Math.ceil((to - from) / PER_PICTURE)) };
}

/** A page only runs forward. To film something earlier it has to be opened again. */
export const mustReopen = (at: number | null, from: number) => at === null || from < at;

export function checkLength(name: string, got: number, want: number) {
  if (got < want) throw new Error(`Film ${name} has ${got} pictures, expected ${want}`);
}
