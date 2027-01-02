/**
 * What every key, mouse button, controller button and thumb button means. One meaning each. Only
 * the duel reads this table so far; the rest of the game takes it over later.
 */
import type { Input } from "./sim/fighter";

export type Button = { [K in keyof Input]: Input[K] extends boolean ? K : never }[keyof Input];
export type Action = "attack" | "cable" | "up" | "dodge" | "parry" | "use" | "target" | "call";

export interface Binding {
  /** The field of `Input` it sets, or null while the rules have none for it. */
  input: Button | null;
  /** `KeyboardEvent.code`. A second choice is one more entry. Hints name them in this order. */
  keys: readonly string[];
  /** `MouseEvent.button`. */
  mouse?: number;
  /** Button of a controller in the standard layout. */
  pad: number;
  padName: string;
  /** The word on its thumb button, if it has one. */
  touch?: string;
  does: string;
}

export const KEYS: Record<Action, Binding> = {
  attack: {
    input: "strike",
    keys: [],
    mouse: 0,
    pad: 2,
    padName: "X",
    touch: "Attack",
    does: "Tap to chain, hold for a heavy blow, hold in the air to dive",
  },
  cable: {
    input: "hook",
    keys: [],
    mouse: 2,
    pad: 7,
    padName: "RT",
    touch: "Cable",
    does: "Cable",
  },
  up: {
    input: "up",
    keys: ["Space"],
    pad: 0,
    padName: "A",
    touch: "Up",
    does: "Jump, leave a wall, rise",
  },
  dodge: {
    input: "dodge",
    keys: ["ShiftLeft", "ShiftRight", "KeyC"],
    pad: 1,
    padName: "B",
    touch: "Dodge",
    does: "Dodge",
  },
  parry: {
    input: "brace",
    keys: ["KeyE"],
    pad: 4,
    padName: "LB",
    touch: "Parry",
    does: "Tap in time to parry, hold to guard and step quietly",
  },
  use: {
    input: null,
    keys: ["KeyF"],
    pad: 3,
    padName: "Y",
    does: "Do something with a thing",
  },
  target: {
    input: "target",
    keys: ["Tab"],
    pad: 11,
    padName: "Right stick pressed",
    does: "Let go of the target or take the next",
  },
  call: {
    input: "call",
    keys: ["KeyQ"],
    pad: 6,
    padName: "LT",
    does: "Call the company",
  },
};

/** Outside the fight: start the test again. On a touch screen Attack does it after a fall. */
export const AGAIN = { keys: ["KeyR"], pad: 9, padName: "Start" } as const;

/** Walking: forward, left, back, right. */
export const WALK = {
  ahead: ["KeyW", "ArrowUp"],
  left: ["KeyA", "ArrowLeft"],
  back: ["KeyS", "ArrowDown"],
  right: ["KeyD", "ArrowRight"],
} as const;

/** How hints name keys and mouse buttons. A letter or digit without an entry names itself. */
const NAMES: Record<string, string> = { ShiftLeft: "Shift", ShiftRight: "Shift" };
const MOUSE_NAMES = ["Left mouse", "Middle mouse", "Right mouse"];
export const keyName = (code: string) => NAMES[code] ?? code.replace(/^(Key|Digit)/, "");

/** What a hint calls the keys of a binding, in the order of the table: "Shift or C". */
export function nameOf(b: { keys: readonly string[]; mouse?: number }) {
  const names = b.keys.map(keyName);
  if (b.mouse !== undefined) names.unshift(MOUSE_NAMES[b.mouse]);
  return [...new Set(names)].join(" or ");
}

export const ACTIONS = Object.keys(KEYS) as Action[];
export const actionOfKey = (code: string) => ACTIONS.find((a) => KEYS[a].keys.includes(code));
export const actionOfMouse = (button: number) => ACTIONS.find((a) => KEYS[a].mouse === button);
export const isWalkKey = (code: string) =>
  Object.values(WALK).some((codes: readonly string[]) => codes.includes(code));
