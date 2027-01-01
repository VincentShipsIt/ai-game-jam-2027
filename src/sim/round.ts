import { GOODS, type Goods } from "./goods";

/**
 * The way from map to map. A giant falls, everyone gathers in its body, and the goods they give
 * open a portal to the next map. One person alone and a whole shore of towns follow the same steps.
 */
/** Every land has its own giant. A new one goes at the end, and finished towns walk on into it. */
export const LANDS = ["Breakpalm", "Keelpicker", "Hushbill"] as const;
export type Phase = "hunt" | "gather" | "portal";
export interface Round {
  version: 1;
  /** Counts from 0. */
  map: number;
  phase: Phase;
  /** How many people the goal is made for. Online, these are the people gathering here now. */
  people: number;
  given: Goods;
  /** The giant on this shore was spared, so it lies there alive. */
  spared: boolean;
  /** The maps whose giants were spared on the way here. They come to help in the last hunt. */
  friends: number[];
}

const RULES = {
  /**
   * What one person brings on the first map. The best hunt pays 360 bronze, so the rest has to
   * come out of the body.
   */
  share: { timber: 400, stone: 400, bronze: 500 } as Goods,
  growth: 1.25,
};

export const newRound = (map = 0): Round => ({
  version: 1,
  map,
  phase: "hunt",
  people: 1,
  given: { timber: 0, stone: 0, bronze: 0 },
  spared: false,
  friends: [],
});

/** Through the last portal. Nothing walks toward this town until it begins again. */
export const isDone = (r: Round) => r.map >= LANDS.length;

export function goal(r: Round): Goods {
  const k = RULES.growth ** r.map * r.people;
  const round = (n: number) => Math.round((n * k) / 10) * 10;
  const { timber, stone, bronze } = RULES.share;
  return { timber: round(timber), stone: round(stone), bronze: round(bronze) };
}

/** From 0 to 1. Each good counts for a third, so a pile of one cannot replace another. */
export function progress(r: Round): number {
  const whole = goal(r);
  return GOODS.reduce((sum, g) => sum + r.given[g] / whole[g], 0) / GOODS.length;
}

/** The giant is down. `people` is everyone who took part in the fight. */
export function giantFell(r: Round, people: number, spared = false): string {
  if (r.phase !== "hunt") return "This giant has already fallen";
  r.people = Math.max(1, Math.floor(people));
  r.phase = "gather";
  r.spared = spared;
  return "";
}

/** Opens the portal once nothing is missing. The goal also shrinks when people leave. */
export function openIfFull(r: Round) {
  const whole = goal(r);
  if (r.phase === "gather" && GOODS.every((g) => r.given[g] >= whole[g])) r.phase = "portal";
}

/**
 * Somebody came back out of the body. One trip is enough, however it went: meanwhile the company,
 * or everyone who gathers here, has brought all that was missing.
 */
export function fillUp(r: Round) {
  if (r.phase !== "gather") return;
  r.given = goal(r);
  openIfFull(r);
}

/** Moves goods from a stock into the shared goal, never more than it has or the goal still needs. */
export function give(r: Round, stock: Goods, offer: Goods): { given: Goods; error: string } {
  const given: Goods = { timber: 0, stone: 0, bronze: 0 };
  if (r.phase !== "gather")
    return { given, error: r.phase === "hunt" ? "The giant still stands" : "The portal is open" };
  const whole = goal(r);
  for (const g of GOODS) {
    const asked = Number.isFinite(offer[g]) ? offer[g] : 0;
    given[g] = Math.max(0, Math.floor(Math.min(asked, stock[g], whole[g] - r.given[g])));
    stock[g] -= given[g];
    r.given[g] += given[g];
  }
  openIfFull(r);
  return { given, error: GOODS.some((g) => given[g] > 0) ? "" : "Nothing that is still needed" };
}

/** True for a saved round that was not broken or tampered with. */
export const isRound = (r: Round | undefined): r is Round =>
  r?.version === 1 &&
  Number.isInteger(r.map) &&
  r.map >= 0 &&
  ["hunt", "gather", "portal"].includes(r.phase) &&
  Number.isInteger(r.people) &&
  r.people >= 1 &&
  typeof r.spared === "boolean" &&
  Array.isArray(r.friends) &&
  r.friends.every((m) => Number.isInteger(m) && m >= 0) &&
  GOODS.every((g) => Number.isFinite(r.given?.[g]) && r.given[g] >= 0);

/** Someone found the portal and walked through it. */
export function stepThrough(r: Round): Round | null {
  if (r.phase !== "portal") return null;
  const friends = r.spared ? [...r.friends, r.map] : r.friends;
  return { ...newRound(r.map + 1), friends };
}
