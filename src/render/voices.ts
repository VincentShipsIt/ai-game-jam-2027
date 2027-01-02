import type { GiantEvent, Warning } from "../sim/giant";
import type { Kind } from "../sim/inside";
import type { Feel } from "../sim/stages";
import type { Move } from "../sim/weapons";
import { Recorded } from "./recorded";
import { Synth } from "./synth";

/** What the music follows. */
export type Mood =
  "approach" | "hunt" | "fall" | "inside" | "heart" | "body" | "calm" | "portal" | "lost";
/** What came down on the ground. */
export type Landing = Extract<GiantEvent, { type: "impact" }>["kind"] | "slap";
export type Ground = "water" | "stone" | "salt";

/** Everything the game can make heard. Recorded, or made in code where there are no recordings. */
export interface Voices {
  /** Who plays the music now, in the words of the menu. */
  readonly style: string;
  /** The next way to play it. The choice is remembered. */
  swap(): void;
  /** Call it from a click: a browser allows sound only then. */
  start(): void;
  /** What the music should follow. Call it with every picture. */
  mood(now: Mood): void;

  // The giant. `near` is 1 at the ear and 0 where nothing is heard.
  impact(near: number, what: Landing): void;
  /** `isWarning`: it roars because it is about to roll or dig in, which `foretell` tells too. */
  roar(isWarning?: boolean): void;
  /** Call it with every picture: how near a rolling wheel is, 0 when none rolls. */
  rolls(near: number): void;
  knees(): void;
  breath(part: "whistle" | "gulp" | "hush"): void;
  /** It picks up a noise. */
  heard(): void;
  /** It announces a blow. `isMine`: it is meant for you. */
  foretell(kind: Warning, near: number, isMine: boolean): void;
  mend(): void;
  /** It is beaten and goes down. */
  falls(): void;

  // The hook and the cable.
  throwing(): void;
  hook(plate: boolean): void;
  haul(caught: boolean): void;
  strain(amount: number): void;
  snap(): void;

  // The fight.
  strike(hit: boolean): void;
  windup(): void;
  /** The wind-up is full. */
  wound(): void;
  blow(move: Move, hit: boolean, weight: number, feel: Feel, on: "armour" | "stone"): void;
  seam(): void;
  evaded(): void;
  crack(stage: number): void;
  rip(): void;
  hurt(): void;
  horn(): void;
  leap(): void;
  rush(speed: number): void;
  /** Your foot comes down. `hard` is 1 at a run. */
  step(hard: number, ground: Ground): void;

  // Inside a giant.
  inside(isAlive: boolean): void;
  outside(): void;
  warn(kind: Kind): void;
  gone(): void;
  bloom(): void;
  flood(): void;
  /** The street or the lung is about to move. */
  groan(): void;
  turn(): void;
  lung(isIn: boolean): void;
  give(): void;
  land(): void;
  /** A cut into the heart. */
  cut(): void;
}

/** Recordings belong to a build only if whoever made it may have them. */
const PACKS = import.meta.glob<string>("../../assets/sound/*.pack", {
  query: "?url",
  import: "default",
  eager: true,
});
const address = (name: string) => PACKS[`../../assets/sound/${name}.pack`];

export function openVoices(map: number): Voices {
  const names = ["core", ["breakpalm", "keelpicker", "hushbill"][map], "music", "town"];
  const packs = names.map((name) => ({ name, address: address(name) }));
  return packs.every((p) => p.address) ? new Recorded(map, packs) : new Synth();
}
