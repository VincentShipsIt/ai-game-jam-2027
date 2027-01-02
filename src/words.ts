import { LANDS } from "./sim/round";
import { BUILDINGS } from "./sim/town";

interface Line {
  text: string;
  /** The same for thumbs, when the line names a mouse button. */
  thumbs?: string;
  /** The last land has nobody left to help. */
  notLast?: true;
  /** Only where you cut armour off yourself, or only where the cable still tears it. */
  fight?: "cut" | "tear" | "sword";
}

/** Shown where the game waits anyway: before a hunt, and between two lands. */
export const LINES: readonly Line[] = [
  { text: "The sea drowned everything. New land only comes from giants." },
  { text: "Gold light in a giant means the country inside is ready to be born." },
  { text: "All bronze comes from giants. Tear the plates, feed the forge." },
  {
    text: "Take the heart for bronze. Spare it for timber, stone, and an ally in the last hunt.",
    notLast: true,
  },
  { text: "Nothing comes back to life. Every hunt costs something magnificent." },
  {
    text: "Hold right mouse on stone to swing, on green bronze to tear.",
    thumbs: "Hold Hook on stone to swing, on green bronze to tear.",
    fight: "tear",
  },
  {
    text: "When the cable pulls tight, haul with left mouse. Ease off before it snaps.",
    thumbs: "When the cable pulls tight, haul with Strike. Ease off before it snaps.",
    fight: "tear",
  },
  {
    text: "Tap right mouse on a plate to fly to it. Tap left mouse to cut, hold it for a heavy blow.",
    thumbs: "Tap Hook on a plate to fly to it. Tap Strike to cut, hold it for a heavy blow.",
    fight: "cut",
  },
  {
    text: "Three quick cuts open a seam for a heavier move. Hook a loose plate and leap away with it.",
    fight: "cut",
  },
  {
    text: "Tap left mouse, and again as the great sword comes round. Then hold it and let go at the top.",
    thumbs:
      "Tap Strike, and again as the great sword comes round. Then hold it and let go at the top.",
    fight: "sword",
  },
  {
    text: "Climb high above a plate and hold left mouse. The higher the fall, the harder the blow.",
    thumbs: "Climb high above a plate and hold Strike. The higher the fall, the harder the blow.",
    fight: "sword",
  },
  { text: "The company is your shared pool of lives. When you fall, another steps up." },
  { text: "The sea returns to every hollow. Leave before the water closes over you." },
];

/** One line for the land you are about to hunt in. `pick` goes from 0 up to 1. */
export function lineFor(land: number, isPhone: boolean, pick: number, hasSword = false) {
  // Only the first giant is fought with cuts so far.
  const fight = land === 0 ? (hasSword ? "sword" : "cut") : "tear";
  const fit = LINES.filter(
    (l) => (!l.notLast || land < LANDS.length - 1) && (!l.fight || l.fight === fight),
  );
  const line = fit[Math.floor(pick * fit.length)];
  return (isPhone && line.thumbs) || line.text;
}

/** The rows of the list of controls that change with the great sword. */
export const SWORD_KEYS: Record<string, [string, string]> = {
  Strike: ["Strike", "Left mouse, and again as the blade comes round"],
  "Rise, strike back": ["Cleave", "Hold left mouse and let go at the top"],
  "In flight": ["Great fall", "From high above a plate, hold left mouse to fall on the marked one"],
  Wrench: ["Lever, heave", "Hook a loose plate, then Space. Or Space, then left mouse"],
};

/** The same hint for thumbs: the names on the buttons instead of keys and mouse. */
export const forThumbs = (hint: string) =>
  hint
    .replace(/[Ll]eft mouse/g, "Strike")
    .replace(/[Rr]ight mouse/g, "Hook")
    .replace(/\bSpace\b/g, "Leap")
    .replace(/\bShift\b/g, "Hold on")
    .replace("W to move", "push the left side to move");

/** Who walks toward you, in the first seconds of a hunt. In the order of `LANDS`. */
export const INTROS = [
  "Blind, knuckle-walking, crusted in salt. Walk softly, fly in on your hook, and cut the plates free.",
  "A wild pier-eater. Hook its wheel as it braces, and lead its rolls over the piers.",
  "A wild stilt-wader ruled by fifteen beats. Hold fast on the gulp, and move on the hush.",
] as const;
/** Seconds of the hunt in which the introduction stays. */
export const INTRO_TIME = 10;

/** What people in the town say, with the building or the work they stand for. */
export const TALK: readonly { who: string; at: string; says: string }[] = [
  {
    who: "Maren Cole",
    at: BUILDINGS.forge.name,
    says: "A snapped cable killed my brother. Bring me bronze plates and I will give you wire that holds.",
  },
  {
    who: "Halen Reed",
    at: BUILDINGS.bell.name,
    says: "Every bunk in the longhouse is someone who lost a shore to a giant. Keep the bell tower tall.",
  },
  {
    who: "Tamsin of Brinecut",
    at: BUILDINGS.quarry.name,
    says: "Breakpalm is blind and hunts by sound. Walk softly on wet sand, or fly where it cannot hear.",
  },
  {
    who: "Daro Vance",
    at: BUILDINGS.longhouse.name,
    says: "Cut or spare, whoever reaches the heart carries that weight. Nobody here judges from the quay.",
  },
  {
    who: "Kess Ward",
    at: "Tide-Runner",
    says: "The hollow pays well if you leave ten seconds early. Let the water catch you and the sea takes half.",
  },
  {
    who: "Orin Pike",
    at: BUILDINGS.sawmill.name,
    says: "Keelpicker tears up piers and wears them as armour. Lead its rolls over the piers to smash them first.",
  },
  {
    who: "Sera Lind",
    at: "Cable-Braider",
    says: "Ease toward the plate when the line sings too high. A snapped cable tears no bronze.",
  },
  {
    who: "Bram Hollow",
    at: BUILDINGS.store.name,
    says: "Timber and stone grow while you sleep. Bronze only walks out of the surf.",
  },
  {
    who: "Nera Sluice",
    at: "Waterworks",
    says: "Count fifteen beats on Hushbill's flats: whistle, three gulps, hush, stab, then three steps.",
  },
  {
    who: "Jory Flint",
    at: "Scout",
    says: "Let a giant's arm fling you off the cable. Blind Breakpalm cannot hear anyone who flies.",
  },
];
