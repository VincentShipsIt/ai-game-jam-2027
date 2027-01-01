import { GOODS, type Goods } from "../sim/goods";

/** "150 bronze and 250 stone", without what is zero. */
export const goodsText = (goods: Goods) =>
  GOODS.filter((g) => goods[g] > 0)
    .map((g) => `${Math.floor(goods[g])} ${g}`)
    .join(" and ");

export function clock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}
