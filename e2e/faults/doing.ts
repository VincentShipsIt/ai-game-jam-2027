import type { Fighter } from "../../src/sim/fighter";

/** What the detector remembers about the last moments. */
export interface Recent {
  /** Seconds since the giant threw the hunter off or knocked them away. */
  sinceThrown: number;
  /** The limb moved into the hunter more than the hunter moved into the limb. */
  isStruck: boolean;
}

/**
 * Names what the hunter is doing. Only this function reads the hunter's state. A state or a move
 * it does not know keeps its own name, so new rules show up in the tables by themselves.
 */
export function doing(me: Fighter, recent: Recent): string {
  const state: string = me.state;
  const moves = me.moves as Fighter["moves"] | undefined;
  const act = moves?.act;
  if (state === "air" && act && (act.isCarried || me.course)) return `move:${act.move}`;
  if (state === "zip" && moves?.isDrawn) return "move:arrive";
  if (recent.isStruck) return "struck by limb";
  if (state === "air" && recent.sinceThrown < 1.5) return "thrown off";
  if (state === "air" && moves?.isFleeing) return "fleeing";
  if (state === "tether") return me.hook?.hanging ? "hanging on plate" : "pulling from ground";
  if (state === "climb") return "climbing";
  return state;
}
