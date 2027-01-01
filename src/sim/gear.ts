/** What a hunter carries: a belt with the winch and its hook, and up to two weapons to cut with. */
import type { Goods } from "./goods";
import { T } from "./tuning";
import { CUTTERS, type WeaponId } from "./weapons";

/** Parts of the belt. `barbs` is the winch: saves and the server know it by that name. */
export type PartId = "barbs" | "cable" | "reel";

export interface Weapon {
  id: WeaponId;
}
export interface Gear {
  /** The level of each part of the belt. */
  belt: Record<PartId, number>;
  /** Two weapons at most. The first is in hand, the second may still be missing. */
  weapons: [Weapon, Weapon | null];
}

/** What the hook on the belt does, in the numbers the hunt works with. */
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

export const PARTS: Record<PartId, Part> = {
  barbs: {
    name: "Winch",
    gives: (l) => `Hauling tears ${Math.round(l * STEP.haul * 100)}% more`,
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
  belt: { barbs: 0, cable: 0, reel: 0 },
  weapons: [{ id: "blades" }, null],
});

export const partPrice = (level: number): Goods => {
  const k = 2 ** level;
  return { timber: 30 * k, stone: 30 * k, bronze: 30 * k };
};

export function rig({ belt }: Gear): Rig {
  return {
    range: T.hook.range + belt.reel * STEP.range,
    haul: 1 + belt.barbs * STEP.haul,
    strain: 1 - belt.cable * STEP.strain,
  };
}

const isWeapon = (w: Weapon | null | undefined): w is Weapon => !!w && Object.hasOwn(CUTTERS, w.id);
const isBelt = (b: Gear["belt"] | undefined): b is Gear["belt"] =>
  !!b && PART_IDS.every((p) => Number.isInteger(b[p]) && b[p] >= 0 && b[p] <= MAX_PART);

/**
 * Until January 2, 2027 the hook was part of the one weapon there was, a lance. Its levels move to
 * the belt, and the lance becomes the blades. Anything else comes back as it was, to be checked.
 */
export function fromLance(g: unknown): unknown {
  const old = g as { belt?: unknown; weapons?: { id?: unknown; hook?: unknown }[] } | null;
  const lance = Array.isArray(old?.weapons) ? old.weapons[0] : undefined;
  if (!old || old.belt !== undefined || lance?.id !== "hook-lance") return g;
  return { belt: lance.hook, weapons: [{ id: "blades" }, ...(old.weapons ?? []).slice(1)] };
}

/** True for gear that a saved town may hold. */
export const isGear = (g: Gear | undefined): g is Gear =>
  isBelt(g?.belt) &&
  Array.isArray(g?.weapons) &&
  g.weapons.length === 2 &&
  isWeapon(g.weapons[0]) &&
  (g.weapons[1] === null || isWeapon(g.weapons[1]));
