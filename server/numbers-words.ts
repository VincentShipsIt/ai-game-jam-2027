import type {
  CARDS,
  DEVICES,
  EndingName,
  Killer,
  MoveName,
  PlaceName,
  StepName,
  WEAPONS,
} from "../src/numbers/format";
import { LANDS } from "../src/sim/round";
import type { Browser } from "./numbers-check";

export const STEP_WORDS: Record<StepName, string> = {
  opened: "Opened the game",
  hunt: "Started a hunt",
  hook: "First hook",
  cut: "First cut",
  plate: "First plate off",
  open: "Opened the giant",
  inside: "Went inside",
  heart: "Reached the heart",
  fell: "The giant fell",
  out: "Walked out",
  town: "Saw the town",
  again: "Started a second hunt",
  hunter: "Named a hunter",
};

export const MOVE_WORDS: Record<MoveName, string> = {
  quick: "Quick tap",
  heavy: "Heavy blow",
  arrive: "Arrival cut",
  pass: "Cut in flight",
  dive: "Dive",
  rise: "Rising cut",
  counter: "Strike back",
  wrench: "Wrench",
  strike: "Plain strike",
  haul: "Cable pull",
};

export const KILLER_WORDS: Record<Killer, string> = {
  unknown: "Unknown",
  blow: "Hit by a blow",
  ring: "Caught by a ring on the ground",
  gulp: "Swallowed",
  sweep: "Swept away",
  shake: "Shaken off",
  fall: "Fell down",
  inside: "Beaten inside the giant",
  roll: "Rolled over",
};

export const LOSS_WORDS: Partial<Record<EndingName, string>> = {
  town: "The giant reached the town",
  company: "The whole company fell",
  inside: "Lost inside the giant",
};

export const WEAPON_WORDS: Record<(typeof WEAPONS)[number], string> = {
  hook: "Hook",
  knives: "Knives",
};
export const DEVICE_WORDS: Record<(typeof DEVICES)[number], string> = {
  desktop: "Desktop or laptop",
  touch: "Phone or tablet",
};
export const BROWSER_WORDS: Record<Browser, string> = {
  chrome: "Chrome",
  edge: "Edge",
  firefox: "Firefox",
  safari: "Safari",
  opera: "Opera",
  samsung: "Samsung Internet",
  other: "Other",
};
export const CARD_WORDS: Record<(typeof CARDS)[number], string> = {
  unknown: "Unknown",
  software: "No graphics card",
  apple: "Apple",
  intel: "Intel",
  nvidia: "NVIDIA",
  amd: "AMD",
  adreno: "Adreno (phones)",
  mali: "Mali (phones)",
  other: "Other",
};
export const PLACE_WORDS: Record<PlaceName, string> = {
  shore: "Fight on the shore",
  fall: "The giant falls",
  inside: "Inside the giant",
  hollow: "Gathering in the body",
  calm: "Shore after the fight",
};

export const landName = (map: number) => LANDS[map] ?? `Land ${map + 1}`;

export const words = <K extends string>(names: readonly K[], said: Record<K, string>) =>
  names.map((n) => said[n] ?? n);
