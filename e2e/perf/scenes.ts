import type { Moment, Plan } from "./page";

export const GIANTS = ["breakpalm", "keelpicker", "hushbill"] as const;
export const FRAME_MS = 1000 / 300;
export const FRAMES = 450;
/** Frames drawn back to back for the typical frame, and for the slowest moment. */
export const LONG = 50;
export const SHORT = 5;
/** Long and short blocks take turns through the window, so one pass gives both. */
export const MIXED = [LONG, SHORT, SHORT, SHORT, SHORT, SHORT];
/** Rule steps measured before the moment itself. */
const LEAD = 18;
/** Rule steps drawn before measuring, so the camera settles and shaders are built. */
const WARM = 20;
export const SEEDS = [1, 2, 3];
export const SEARCH_LIMIT = 60 * 600;

export interface Scene {
  name: string;
  about: string;
  path: string;
  query: string;
  moment: Moment;
  /** The giant this scene belongs to, and whether `?company` changes how many are in it. */
  giant?: number;
  grows?: boolean;
}

const hunt = "?bot&manual&picture=full";
const outside = (name: string, about: string, map: number, moment: Moment): Scene => ({
  name,
  about,
  path: "/",
  query: `${hunt}&map=${map}`,
  moment,
  giant: map,
  grows: true,
});

export const SCENES: Scene[] = [
  ...GIANTS.map((g, map) => outside(g, `the company around ${g} in the storm`, map, "company")),
  outside("rip", "a plate comes off breakpalm", 0, "rip"),
  outside("blow", "a chain of blows and the cut through the seam it opens", 0, "blow"),
  outside("fall", "breakpalm falls", 0, "fall"),
  ...GIANTS.map((g, map) =>
    outside(`enter-${g}`, `the first pictures inside ${g}`, map, "enter"),
  ),
  ...GIANTS.map(
    (g, map): Scene => ({
      name: `inside-${g}`,
      about: `guards awake inside ${g}`,
      path: "/",
      query: `${hunt}&inside&map=${map}`,
      moment: "guards",
      giant: map,
    }),
  ),
  {
    name: "menu",
    about: "the town in the menu of the hunt page",
    path: "/",
    query: "?manual&picture=full&map=0",
    moment: "start",
  },
  {
    name: "town",
    about: "the town page",
    path: "/town.html",
    query: hunt,
    moment: "start",
  },
  {
    name: "body",
    about: "walking out of the body",
    path: "/",
    query: `${hunt}&body&map=0`,
    moment: "start",
  },
  {
    name: "hollow",
    about: "the small dungeon in the body",
    path: "/",
    query: `${hunt}&hollow&map=0`,
    moment: "loose",
  },
];

export function choose(names: string | undefined) {
  if (!names) return SCENES;
  return names.split(",").map((name) => {
    const scene = SCENES.find((s) => s.name === name.trim());
    if (!scene)
      throw new Error(`No scene "${name}". Scenes: ${SCENES.map((s) => s.name).join(", ")}`);
    return scene;
  });
}

export function planFor(step: number, frames = FRAMES, ms = FRAME_MS): Plan {
  const begin = Math.max(0, step - LEAD);
  const skip = Math.max(0, begin - WARM);
  const warm = begin - skip;
  // At the very start there is no earlier moment, so the warm-up draws without moving on.
  return warm >= WARM / 2
    ? { skip, warm, warmMs: 1000 / 60, frames, ms }
    : { skip: begin, warm: 15, warmMs: 0, frames, ms };
}
