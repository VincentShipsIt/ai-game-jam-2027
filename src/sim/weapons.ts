/**
 * What a hunter cuts with. The hook sits on the belt, so a weapon is only this: data that the rules
 * read, and a model that the picture looks up by `id`. A new weapon needs no new rules.
 */
export type WeaponId = "blades";

/** One blow of a chain. Seconds, and toughness of a plate. */
export interface Blow {
  cut: number;
  /** Wind-up: the blow lands this long after it starts. */
  lands: number;
  /** All of it, with the follow-through. The next one may start then. */
  time: number;
  /** Ends the chain. It shakes the picture and stops it for a moment. */
  heavy?: true;
}

export interface Cutter {
  id: WeaponId;
  name: string;
  about: string;
  /** How far a blow reaches, in metres from the hunter. */
  reach: number;
  chain: readonly Blow[];
  /** Seconds after a blow in which the chain goes on. */
  window: number;
  /** Cutting in flight, without stopping. */
  pass: {
    /** How near you have to fly past. */
    reach: number;
    /** From this speed on, in metres a second. Below it you strike. */
    from: number;
    /** What each metre a second cuts, and the most it can be. */
    perSpeed: number;
    most: number;
    /** Seconds until the same plate can be cut in flight again. */
    again: number;
  };
}

export const CUTTERS: Record<WeaponId, Cutter> = {
  blades: {
    id: "blades",
    name: "Hooked blades",
    about: "Two short hooks from the shipyard. Many quick cuts, and a deep one in flight",
    reach: 7,
    chain: [
      { cut: 6, lands: 0.07, time: 0.24 },
      { cut: 6, lands: 0.07, time: 0.24 },
      { cut: 8, lands: 0.09, time: 0.28 },
      { cut: 24, lands: 0.2, time: 0.56, heavy: true },
    ],
    window: 0.7,
    pass: { reach: 7, from: 17, perSpeed: 1.7, most: 95, again: 0.9 },
  },
};
