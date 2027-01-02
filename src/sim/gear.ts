/** What a hunter carries: a hook on a cable, and up to two weapons to cut with. Neither depends on the other. */
import type { Goods } from "./goods";
import { T } from "./tuning";
import { CUTTERS, type WeaponId } from "./weapons";

/** Parts of the hook. Saves and the server know them by these names. */
export type PartId = "barbs" | "cable" | "reel";

export interface Weapon {
  id: WeaponId;
}
export interface Gear {
  /** The level of each part of the hook, whatever weapon is in hand. */
  hook: Record<PartId, number>;
  /** Two weapons at most. The first is in hand, the second may still be missing. */
  weapons: [Weapon, Weapon | null];
}

/** What the hook does, in the numbers the hunt works with. */
export interface Rig {
  /** How far it flies, in metres. */
  range: number;
  /** Times the tear of each pull, and of blows the hook carried you into. */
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

export const PARTS: Record<PartId, Part> = {
  barbs: {
    name: "Barbs",
    gives: (l) =>
      `Pulls tear ${Math.round(l * STEP.haul * 100)}% more, and so do blows off the cable`,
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
  hook: { barbs: 0, cable: 0, reel: 0 },
  weapons: [{ id: "knives" }, null],
});

export const partPrice = (level: number): Goods => {
  const k = 2 ** level;
  return { timber: 30 * k, stone: 30 * k, bronze: 30 * k };
};

export function rig({ hook }: Gear): Rig {
  return {
    range: T.hook.range + hook.reel * STEP.range,
    haul: 1 + hook.barbs * STEP.haul,
    strain: 1 - hook.cable * STEP.strain,
  };
}

const isWeapon = (w: Weapon | null | undefined): w is Weapon => !!w && Object.hasOwn(CUTTERS, w.id);
const areLevels = (b: Gear["hook"] | undefined): b is Gear["hook"] =>
  !!b && PART_IDS.every((p) => Number.isInteger(b[p]) && b[p] >= 0 && b[p] <= MAX_PART);

/**
 * Until January 2, 2027 the hook was part of the one weapon there was, a lance. Its levels move to
 * the hook of its own, and the lance becomes the knives. Anything else comes back as it was, to be
 * checked.
 */
export function fromLance(g: unknown): unknown {
  const old = g as { hook?: unknown; weapons?: { id?: unknown; hook?: unknown }[] } | null;
  const lance = Array.isArray(old?.weapons) ? old.weapons[0] : undefined;
  if (!old || old.hook !== undefined || lance?.id !== "hook-lance") return g;
  const rest = (old.weapons ?? [])
    .slice(1)
    .map((w) => (w?.id === "hook-lance" ? { id: "knives" } : w));
  return { hook: lance.hook, weapons: [{ id: "knives" }, ...rest] };
}

/** True for gear that a saved town may hold. */
export const isGear = (g: Gear | undefined): g is Gear =>
  areLevels(g?.hook) &&
  Array.isArray(g?.weapons) &&
  g.weapons.length === 2 &&
  isWeapon(g.weapons[0]) &&
  (g.weapons[1] === null || isWeapon(g.weapons[1]));
