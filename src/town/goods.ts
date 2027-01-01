import { GOODS, type Goods } from "../sim/goods";
import type { Phase } from "../sim/round";

/** What to do next on this map. */
export const WAY: Record<Phase, string> = {
  hunt: "A giant walks toward your town. Bring it down first.",
  gather: "The giant lies on the shore. Gather in its body, and give the goods to open the portal.",
  portal: "The portal is open. Go to the shore and find it.",
};

/** "150 bronze and 250 stone", without what is zero. */
export const goodsText = (goods: Goods) =>
  GOODS.filter((g) => goods[g] > 0)
    .map((g) => `${Math.floor(goods[g])} ${g}`)
    .join(" and ");

/** Who fills this goal with you. */
export const together = (mates: readonly string[]) =>
  mates.length > 3
    ? `You gather with ${mates.slice(0, 2).join(", ")} and ${mates.length - 2} others. Everyone fills the same goal.`
    : `You gather with ${mates.join(", ").replace(/, ([^,]*)$/, " and $1")}. Everyone fills the same goal.`;

export function clock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
