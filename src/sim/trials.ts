/**
 * Giants on trial. Each stands in for the giant of one land when asked for by id (`?giant=<id>`),
 * and keeps that land's inside. Nothing else in the game leads to them.
 */
import type { Colossus } from "./colossus";
import type { Fighter, Input } from "./fighter";
import { GIANTS } from "./round";
import { Tidecrown } from "./tidecrown";
import { createTidecrownBot } from "./tidecrown-bot";
import type { World } from "./world";

export interface Trial {
  id: string;
  name: string;
  /** The land it stands in. */
  map: number;
  make(): Colossus;
  is(g: Colossus): boolean;
  /** Its computer player. `isOther` plays another way. */
  bot(isOther?: boolean): (world: World, me: Fighter) => Input;
}

export const TRIALS: readonly Trial[] = [
  {
    id: "tidecrown",
    name: "Tidecrown",
    map: GIANTS.indexOf("hushbill"),
    make: () => new Tidecrown(),
    is: (g) => g instanceof Tidecrown,
    bot: createTidecrownBot,
  },
];

export const trialOf = (id: string | null | undefined) => TRIALS.find((t) => t.id === id);
export const trialIn = (g: Colossus) => TRIALS.find((t) => t.is(g));
