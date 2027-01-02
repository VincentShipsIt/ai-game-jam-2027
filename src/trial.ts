/** What the page needs for a giant on trial: its words, and a town that is not kept. */
import { fightGuide, knows, type Lessons } from "./guide";
import type { Colossus } from "./sim/colossus";
import type { Fighter } from "./sim/fighter";
import type { Giant, Plate } from "./sim/giant";
import type { Goods } from "./sim/goods";
import type { Felled } from "./sim/monsters";
import { LANDS, newRound } from "./sim/round";
import { stageOf } from "./sim/stages";
import { Tidecrown } from "./sim/tidecrown";
import {
  bringHaul,
  type Ending,
  finishHunt,
  giveAll,
  newTown,
  setOut,
  settle,
  type Town,
  walkOn,
} from "./sim/town";
import { trialIn, trialOf } from "./sim/trials";
import type { TownStore } from "./town/store";
import { INTROS } from "./words";

const WORDS: Record<string, { intro: string; lost: string }> = {
  tidecrown: {
    intro: "It brings the storm. Fly in on your hook and cut its plates off.",
    lost: "Cut the plates off its legs and hips to bring it down.",
  },
};

/** The name the page shows for the giant of this hunt. */
export const nameOf = (world: { map: number; giant: Colossus }) =>
  trialIn(world.giant)?.name ?? LANDS[world.map];
export const introOf = (world: { map: number; giant: Colossus }) =>
  WORDS[trialIn(world.giant)?.id ?? ""]?.intro ?? INTROS[world.map];
export const lostTo = (g: Colossus) => WORDS[trialIn(g)?.id ?? ""]?.lost;
/** Puts the name of a giant on trial where the page names the giant of its land. */
export function renamed(world: { map: number; giant: Colossus }, text: string) {
  const trial = trialIn(world.giant);
  return trial ? text.replaceAll(LANDS[world.map], trial.name) : text;
}

/** A town that lives only as long as this page, so that a trial changes no saved town. */
export function trialTown(id: string | null): TownStore | null {
  const trial = trialOf(id);
  if (!trial) return null;
  const { map } = trial;
  const town = newTown(Date.now());
  town.round = newRound(map);
  const now = () => settle(town, Date.now());
  const done = async (how: (t: Town) => string) => how(now());
  const no = async () => "Nothing is built on a trial";
  return {
    online: false,
    ready: Promise.resolve(),
    read: () => structuredClone(now()),
    build: no,
    hunter: no,
    improve: no,
    hunt: () => done((t) => setOut(t, Date.now())),
    finish: async (plates: number, ending: Ending, felled?: Felled) => ({
      won: finishHunt(now(), plates, ending, Date.now(), felled),
      error: "",
    }),
    haul: async (goods: Goods) => ({ won: bringHaul(now(), goods, Date.now()), error: "" }),
    give: () => done((t) => giveAll(t, Date.now()).error),
    onward: () => done((t) => walkOn(t, Date.now())),
    link: () => "",
    neighbours: async () => [],
    mates: () => [],
  };
}

/** Goal, hint and the plate to fly to, against a giant on trial. */
export function trialGuide(
  g: Colossus,
  me: Fighter,
  near: Plate | null,
  done: Lessons,
  aimsAtPlate: boolean,
) {
  const open = g.plates.filter((p) => !p.broken && p !== g.chest);
  const far = (p: Plate) => p.box.pos.distanceTo(me.pos);
  const next = open.sort(
    (p, q) => q.tear / q.toughness - p.tear / p.toughness || far(p) - far(q),
  )[0];
  const target = g.chest.broken ? null : g.gives || !next ? g.chest : next;
  const isKneeling = g instanceof Tidecrown && g.low && g.held === "kneel";
  const goal = g.chest.broken
    ? "The breast is open. Hook into the light"
    : g.gives
      ? "Its head is up! Cut the breast plate"
      : isKneeling
        ? "It kneels. Go up to its hump"
        : open.some((p) => stageOf(p) === "loose")
          ? "That plate is loose. Cut it off!"
          : next
            ? "Cut its plates off. A hip plate gone opens the breast"
            : "Cut off the breast plate";
  // The hints for the moves read only what every giant has, as long as nothing threatens.
  let hint = g.chest.broken ? "" : fightGuide(g as Giant, me, near, done);
  if (!hint && me.state === "ground" && !knows(done, "stick"))
    hint = aimsAtPlate ? "Tap right mouse to fly to the plate" : "Aim at a golden plate";
  return { goal, hint, target };
}
