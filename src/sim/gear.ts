/** What a hunter carries. Every weapon has a hook of its own, and each hook has parts to improve. */
import type { Goods } from "./goods";
import { T } from "./tuning";

export type PartId = "barbs" | "cable" | "reel";
export type WeaponId = "hook-lance";

export interface Weapon {
  id: WeaponId;
  /** The level of each part of its hook. */
  hook: Record<PartId, number>;
}
export interface Gear {
  /** Two weapons at most. The first is in hand, the second may still be missing. */
  weapons: [Weapon, Weapon | null];
}

/** What the hook in hand does, in the numbers the hunt works with. */
export interface Rig {
  /** How far it flies, in metres. */
  range: number;
  /** Times the tear of each haul. */
  haul: number;
  /** Times the tension that builds up in the cable. */
  strain: number;
}
export const PLAIN_RIG: Rig = { range: T.hook.range, haul: 1, strain: 1 };

interface Part {
  name: string;
  /** What a level gives, in the words the player reads. */
  gives: (level: number) => string;
}

const STEP = { haul: 0.2, strain: 0.12, range: 7 };
export const MAX_PART = 3;

export const WEAPONS: Record<WeaponId, { name: string; about: string }> = {
  "hook-lance": { name: "Hook-lance", about: "A long blade with a hook on a cable" },
};
export const PARTS: Record<PartId, Part> = {
  barbs: {
    name: "Barbs",
    gives: (l) => `Your hauls tear ${Math.round(l * STEP.haul * 100)}% more`,
  },
  cable: {
    name: "Cable",
    gives: (l) => `Tension rises ${Math.round(l * STEP.strain * 100)}% slower`,
  },
  reel: {
    name: "Reel",
    gives: (l) => `Reaches ${T.hook.range + l * STEP.range} m`,
  },
};
export const PART_IDS = Object.keys(PARTS) as PartId[];

export const newGear = (): Gear => ({
  weapons: [{ id: "hook-lance", hook: { barbs: 0, cable: 0, reel: 0 } }, null],
});

export const partPrice = (level: number): Goods => {
  const k = 2 ** level;
  return { timber: 30 * k, stone: 30 * k, bronze: 30 * k };
};

export function rig({ weapons: [{ hook }] }: Gear): Rig {
  return {
    range: T.hook.range + hook.reel * STEP.range,
    haul: 1 + hook.barbs * STEP.haul,
    strain: 1 - hook.cable * STEP.strain,
  };
}

const isWeapon = (w: Weapon | null | undefined): w is Weapon =>
  !!w &&
  Object.hasOwn(WEAPONS, w.id) &&
  PART_IDS.every((p) => Number.isInteger(w.hook?.[p]) && w.hook[p] >= 0 && w.hook[p] <= MAX_PART);

/** True for gear that a saved town may hold. */
export const isGear = (g: Gear | undefined): g is Gear =>
  Array.isArray(g?.weapons) &&
  g.weapons.length === 2 &&
  isWeapon(g.weapons[0]) &&
  (g.weapons[1] === null || isWeapon(g.weapons[1]));
