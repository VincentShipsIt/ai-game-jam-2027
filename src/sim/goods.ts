export type Good = "timber" | "stone" | "bronze" | "hide" | "oil";
export type Goods = Record<Good, number>;
/** In the order that every list shows them. A new one goes at the end. */
export const GOODS: readonly Good[] = ["timber", "stone", "bronze", "hide", "oil"];

/** What the player reads. Saves and the server know them by the short name. */
export const GOOD_NAMES: Record<Good, string> = {
  timber: "timber",
  stone: "stone",
  bronze: "bronze",
  hide: "hide",
  oil: "lamp oil",
};

/** Buildings, the hook and the portal ask for these. Hide and oil buy nothing yet. */
export const COST_GOODS = ["timber", "stone", "bronze"] as const;
export type Cost = Record<(typeof COST_GOODS)[number], number>;

export const noGoods = (): Goods => ({ timber: 0, stone: 0, bronze: 0, hide: 0, oil: 0 });
export function addGoods(to: Goods, more: Partial<Goods>, times = 1) {
  for (const g of GOODS) to[g] += (more[g] ?? 0) * times;
  return to;
}
