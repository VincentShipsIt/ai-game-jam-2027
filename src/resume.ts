import type { Inside } from "./sim/inside";
import type { Town } from "./sim/town";
import type { World } from "./sim/world";
import { load, save } from "./town/save";

/**
 * A hunt whose giant is down already, for somebody who reloads the page before the heart. It goes on
 * at the beginning of the country inside: the guards stand again, fallen hunters stay fallen, and the
 * time goes on counting. The town is told of its beginning again only if it never answered.
 */
export interface Kept {
  seed: number;
  map: number;
  /** How many hunts the town had behind it. One more, and this hunt is over. */
  hunts: number;
  /** Everyone who can still go in, with the hunter who is inside. */
  company: number;
  /** Seconds since the hunt began, without the time the page was closed. */
  time: number;
  /** The plates that were torn off, by their place. */
  torn: number[];
  /** Logs from the first minute of a first hunt. */
  wood: number;
  /** The number under which the town was told of this hunt, if it never answered. Otherwise 0. */
  unheard: number;
}

const KEPT = "hunt-inside";
const PAID = "hunts-paid";
/** So many hunts are remembered as paid, for other tabs in which the same one still goes on. */
const MANY = 20;

const isCount = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const isCounts = (list: unknown): list is number[] => Array.isArray(list) && list.every(isCount);

function parse(text: string | null): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
/** One hunt of one town, also where two hunts have the same seed. */
const nameOf = (seed: number, hunts: number) => `${hunts}-${seed}`;
const paid = (): string[] => {
  const names = parse(load(PAID));
  return Array.isArray(names) ? names.filter((name) => typeof name === "string") : [];
};

/** Call it once the giant is down, and then again and again until the heart. */
export function keep(
  world: World,
  hall: Inside | null,
  { seed, hunts, wood, unheard }: Pick<Kept, "seed" | "hunts" | "wood" | "unheard">,
) {
  const standing = world.fighters.filter((f) => f.alive).length;
  const left = hall
    ? hall.company - hall.fighters.filter((f) => f.state === "down").length
    : Math.max(1, standing + world.reserves);
  const kept: Kept = {
    seed,
    map: world.map,
    hunts,
    company: Math.max(0, left),
    time: world.time + (hall?.time ?? 0),
    torn: world.giant.plates.flatMap((p, i) => (p.broken ? [i] : [])),
    wood,
    unheard,
  };
  save(KEPT, JSON.stringify(kept));
}

/** The hunt to go on with, if it still is the one this town is on. */
export function keptFor(town: Town): Kept | null {
  const k = parse(load(KEPT)) as Partial<Kept> | null;
  if (!k || typeof k !== "object") return null;
  const { seed, map, hunts, company, time, torn, wood, unheard } = k;
  const isWhole =
    isCount(seed) &&
    isCount(map) &&
    isCount(hunts) &&
    isCount(company) &&
    isCounts(torn) &&
    isCount(wood) &&
    isCount(unheard) &&
    typeof time === "number" &&
    Number.isFinite(time) &&
    time >= 0;
  if (!isWhole) return null;
  const { round } = town;
  // Nobody was left to go in. That hunt was lost, as if the page had stayed open.
  if (!company || round.phase !== "hunt" || round.map !== map || town.hunts !== hunts) return null;
  return paid().includes(nameOf(seed, hunts))
    ? null
    : { seed, map, hunts, company, time, torn, wood, unheard };
}

/** Puts the hunt back to where the giant was down. Everyone inside starts at the first part. */
export function goOn(kept: Kept, world: World, country: Inside) {
  for (const i of kept.torn) {
    const plate = world.giant.plates[i];
    if (!plate) continue;
    plate.tear = plate.toughness;
    plate.broken = true;
  }
  world.time = kept.time;
  country.company = kept.company;
}

/**
 * Whether this hunt may still be paid, asked once at its end. The same hunt can go on in two tabs,
 * and a town that lives in the browser has no server to refuse the second one.
 */
export function claim(seed: number, hunts: number) {
  const names = paid();
  const name = nameOf(seed, hunts);
  if (names.includes(name)) return false;
  save(PAID, JSON.stringify([...names, name].slice(-MANY)));
  return true;
}
