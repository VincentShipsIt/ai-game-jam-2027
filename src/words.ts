import { BUILDINGS } from "./sim/town";

/** What the player has in their hands. Every hint names its keys or buttons. */
export type Hands = "keys" | "thumbs" | "pad";

/** The same hint for thumbs: the names on the buttons instead of keys and mouse. */
export const forThumbs = (hint: string) =>
  hint
    .replace(/\bHold Shift\b/g, "Keep a thumb on Hold on")
    .replace(/\bhold Shift\b/g, "keep a thumb on Hold on")
    .replace(/[Ll]eft mouse/g, "Strike")
    .replace(/[Rr]ight mouse/g, "Hook")
    .replace(/\bSpace\b/g, "Leap")
    .replace(/\bShift\b/g, "Hold on")
    .replace("W to move", "Push the left side to move")
    .replace("Move the mouse", "Drag the right side");

/** The buttons by their place on the controller, as its maker calls them. */
const PADS = {
  other: { strike: "X", hook: "RT", leap: "A", hold: "LT", call: "Y" },
  sony: { strike: "Square", hook: "R2", leap: "Cross", hold: "L2", call: "Triangle" },
};
const padOf = (id: string) => (/sony|dualsense|dualshock|054c/i.test(id) ? PADS.sony : PADS.other);
const forPad = (hint: string, id: string) => {
  const pad = padOf(id);
  return hint
    .replace(/[Ll]eft mouse/g, pad.strike)
    .replace(/[Rr]ight mouse/g, pad.hook)
    .replace(/\bSpace\b/g, pad.leap)
    .replace(/\bShift\b/g, pad.hold)
    .replace(/^Q$/, pad.call)
    .replace("W to move", "Left stick to move")
    .replace("Move the mouse", "Right stick")
    .replace("Hold A or D", "Hold the left stick to one side");
};
/** A hint as this player needs it. `pad` is the name that the controller gives itself. */
export const sayFor = (hands: Hands, hint: string, pad = "") =>
  hands === "thumbs" ? forThumbs(hint) : hands === "pad" ? forPad(hint, pad) : hint;
/** What the gold button asks for, such as "Click to hunt". */
export const pressTo = (hands: Hands, what: string, pad = "") =>
  `${hands === "thumbs" ? "Tap" : hands === "pad" ? `Press ${padOf(pad).leap}` : "Click"} to ${what}`;

