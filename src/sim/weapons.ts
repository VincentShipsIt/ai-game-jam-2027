/**
 * What a hunter cuts with. The hook is a tool of its own, so a weapon is only this: its version of
 * every move as data, and a model that the picture looks up by `id`. What the sword does
 * beyond cutting is in `sword.ts`.
 */
import { BITE, type Bite } from "./stages";
import { SWORD } from "./sword";

export type WeaponId = "knives" | "sword";
/** The weapons a saved hunter can own. The others are tried out with `?weapon=`. */
export const OWNED: readonly WeaponId[] = ["knives"];

/** The moves every weapon has. */
export type Move = "quick" | "heavy" | "arrive" | "pass" | "dive" | "rise" | "counter" | "wrench";
export const MOVES: readonly Move[] = [
  "quick",
  "heavy",
  "arrive",
  "pass",
  "dive",
  "rise",
  "counter",
  "wrench",
];

export type Hand = "right" | "left";

/** One blow. Seconds, and toughness of armour. */
export interface Blow {
  cut: number;
  /** Wind-up: the blow lands this long after it starts. */
  lands: number;
  /** All of it, with the follow-through. The next one may start then. */
  time: number;
  /** How hard it feels, 0 to 1: the stop on impact, the sparks and the camera follow it. */
  weight: number;
}

export interface Cutter {
  id: WeaponId;
  name: string;
  about: string;
  /** The hands that hold a piece of it. The first leads. No rule depends on how many there are. */
  hands: readonly Hand[];
  /** How far a blow reaches, in metres from the hunter. */
  reach: number;
  /** How well each move of this weapon works on each state of armour. */
  bite: Bite;
  /** One blow per tap. The last one is the biggest and opens a seam. */
  chain: readonly Blow[];
  /** Seconds after a blow in which the chain goes on. */
  window: number;
  /** Seconds a tap is remembered during a blow, for a weapon with long blows. */
  buffer?: number;
  /** Held and let go. `cut` is at full wind-up, `least` the share of it after the shortest hold. */
  heavy: Blow & { full: number; least: number };
  /**
   * The cut that ends a flight in on the cable. The winch sets off fast even for a short hop, so
   * what counts is the run-up: each metre flown in adds `perMetre`.
   */
  arrive: { perMetre: number; weight: number };
  /** Cutting in flight, without stopping. */
  pass: {
    /** How near you have to fly past. */
    reach: number;
    /** From this speed on, in metres a second. Below it you strike. */
    from: number;
    /** What each metre a second cuts. The speed limit of flight is its only bound. */
    perSpeed: number;
    /** Seconds a tap keeps the edge out. */
    open: number;
    /** A tap in the air near a target sweeps past it: from how far, and at least how fast. */
    far: number;
    speed: number;
    weight: number;
    /** Thrown in flight instead of swept: seconds the throwing takes. */
    thrown?: number;
  };
  /** Plunging down. Each metre of height adds `perMetre`. `far` is how far it can go. */
  dive: Blow & { speed: number; perMetre: number; reach: number; far: number };
  /** Up along what you cut. */
  rise: Blow & { speed: number };
  /** Out of a dodge. `close` times as strong when a blow just missed. `far` is how far it carries. */
  counter: Blow & { close: number; far: number; speed: number };
  /** Kicking off with the cable in loose armour, which comes away with you. */
  wrench: Omit<Blow, "cut"> & { speed: number };
}

export const CUTTERS: Record<WeaponId, Cutter> = {
  knives: {
    id: "knives",
    name: "Stripping knives",
    about: "Two long curved knives, as shipyard crews use to peel plates. Fast, and deep in flight",
    hands: ["right", "left"],
    reach: 7,
    bite: BITE,
    chain: [
      { cut: 3, lands: 0.06, time: 0.24, weight: 0.25 },
      { cut: 3, lands: 0.06, time: 0.24, weight: 0.25 },
      { cut: 5, lands: 0.12, time: 0.4, weight: 0.6 },
    ],
    window: 0.6,
    heavy: { cut: 9.2, lands: 0.07, time: 0.36, weight: 1, full: 0.7, least: 0.3 },
    arrive: { perMetre: 0.8, weight: 0.7 },
    pass: {
      reach: 8,
      from: 16,
      perSpeed: 0.32,
      open: 0.8,
      far: 40,
      speed: 46,
      weight: 0.7,
    },
    dive: {
      cut: 5,
      lands: 0,
      time: 0.45,
      weight: 1,
      speed: 58,
      perMetre: 0.45,
      reach: 9,
      far: 60,
    },
    rise: { cut: 6.8, lands: 0.16, time: 0.5, weight: 0.55, speed: 30 },
    counter: { cut: 4.8, lands: 0.08, time: 0.4, weight: 0.75, close: 2.2, far: 40, speed: 64 },
    wrench: { lands: 0.12, time: 0.5, weight: 1, speed: 24 },
  },
  sword: SWORD,
};
