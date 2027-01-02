import { BUILDINGS } from "./sim/town";

/** The same hint for thumbs: the names on the buttons instead of keys and mouse. */
export const forThumbs = (hint: string) =>
  hint
    .replace(/[Ll]eft mouse/g, "Strike")
    .replace(/[Rr]ight mouse/g, "Hook")
    .replace(/\bSpace\b/g, "Leap")
    .replace(/\bShift\b/g, "Hold on")
    .replace("W to move", "Push the left side to move");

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
