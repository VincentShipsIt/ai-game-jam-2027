/**
 * The plan of the village: which part stands where, and from when until when. It is plain data. To
 * change the look, change these rows and the shapes in parts.ts. The code that draws them stays.
 *
 * Lengths are metres and angles radians. x runs along the shore, and it points left when you look at
 * the village from the sea. y is up from the ground, and z points inland, so the sea is at -z.
 */
import type { BuildingId } from "../sim/town";

export type Vec = readonly [x: number, y: number, z: number];
/** 0 nothing has fallen yet, 1 wood, 2 stone, 3 bronze. */
export type Stage = 0 | 1 | 2 | 3;
export const LAST_STAGE: Stage = 3;
/** The most `villageSize` can give, and the highest level of a building. */
export const MOST_SIZE = 9;
export const MOST_LEVEL = 5;

/** Every part of one material is drawn in one call. `smoke` is for glows only. */
export type Material = "wood" | "slate" | "stone" | "bronze" | "light" | "ember";
export type Part =
  | "beam"
  | "post"
  | "wall"
  | "course"
  | "plinth"
  | "band"
  | "roof"
  | "window"
  | "door"
  | "disc"
  | "bell"
  | "lantern"
  /** Ridge along z, gable toward the sea. Turn it a quarter for a ridge along the shore. */
  | "pitch"
  | "gable"
  /** Four sides that curve out to the eaves. */
  | "cap"
  /** The face of a wall of blocks, toward the sea. It has no depth. */
  | "blocks"
  /** A gateway, and what fills it. */
  | "arch"
  | "mouth"
  /** Steps that come down toward the sea. */
  | "stairs"
  | "boat"
  | "lamp"
  | "flue"
  | "flame"
  /** Ten metres of pier. Its height reaches from the sea bed to the boards. */
  | "pier"
  | "palm"
  | "finger"
  | "nail"
  | "thumb"
  | "arm"
  /** A soft light that always faces you. Its size is its width. */
  | "glow";
/** Pieces that move. Their rows stand around the pivot in `PIVOTS`, and the code moves them. */
export type Move = "saw" | "crane" | "bell";

export interface Row {
  part: Part;
  /** One material, or one for each stage from 0 to 3. A few shapes have details of other materials. */
  of: Material | "smoke" | readonly [Material, Material, Material, Material];
  /** The middle of its foot. */
  at: Vec;
  /** Width, height and depth. Every shape is 1 by 1 by 1, but the lantern is as tall as it is. */
  size: Vec;
  turn?: Vec;
  /** A colour instead of the one of its material. */
  tint?: string;
  /** It stands from this stage on, and until the end of that one. Without them, always. */
  from?: Stage;
  until?: Stage;
  /** It stands from this level of its building on. */
  level?: number;
  /** What each level of its building adds to `at` and `size`, the first one too. */
  grow?: { at?: Vec; size?: Vec };
  /** It stands once the village is this big. See `villageSize`. */
  bigger?: number;
  moves?: Move;
  /** How much a glow flickers, from 0 to 1. */
  flicker?: number;
}

/** Old bronze turns green. */
const GREEN = "#3f7f72";
const DARK = "#3a2f29";
const PALE = "#8b908f";
const ROCK = "#2f373f";

const times = (n: number, rows: (i: number) => Row | Row[]) =>
  Array.from({ length: n }, (_, i) => rows(i)).flat();

/** These rows, but only from one stage until the end of another. */
const only = (rows: readonly Row[], from: Stage, until: Stage) =>
  rows
    .map((row) => ({
      ...row,
      from: Math.max(row.from ?? 0, from) as Stage,
      until: Math.min(row.until ?? LAST_STAGE, until) as Stage,
    }))
    .filter((row) => row.from <= row.until);

const PLANK = "#94693f";
const QUARTER = Math.PI / 2;
/** Sailcloth, before there is timber for a roof. */
const CLOTH = "#7f7a6c";
/** Bronze in the shade, for the rims. */
const OLD = "#7d4a22";
const MORTAR = "#3d464e";

/**
 * A pitched roof in what the stage has: cloth, boards, slate or bronze. `isSide` lays the ridge
 * along the shore. Around it lies a second one, a little larger and lower, so that its rim shows.
 */
function pitched(at: Vec, [w, h, d]: Vec, isSide = false): Row[] {
  const turn: Vec = [0, isSide ? QUARTER : 0, 0];
  const size: Vec = isSide ? [d, h, w] : [w, h, d];
  const rim: Pick<Row, "part" | "at" | "size" | "turn"> = {
    part: "pitch",
    at: [at[0], at[1] - 0.25, at[2]],
    size: isSide ? [d + 0.3, h, w + 0.5] : [w + 0.3, h, d + 0.5],
    turn,
  };
  return [
    { part: "pitch", of: "wood", tint: CLOTH, at, size, turn, until: 0 },
    { part: "pitch", of: ["wood", "wood", "slate", "bronze"], at, size, turn, from: 1 },
    { ...rim, of: "wood", tint: PLANK, from: 1, until: 2 },
    { ...rim, of: "bronze", tint: OLD, from: 3 },
  ];
}
/** A wall of blocks. `tile` is how wide and high a piece of the pattern is. */
function masonry(
  [x, y, z]: Vec,
  [w, h, d]: Vec,
  tile: readonly [number, number] = [6, 4.5],
): Row[] {
  const across = Math.max(1, Math.round(w / tile[0]));
  const up = Math.max(1, Math.round(h / tile[1]));
  return [
    { part: "course", of: "stone", tint: MORTAR, at: [x, y, z], size: [w, h, d] },
    ...times(across * up, (i) => ({
      part: "blocks",
      of: "stone",
      at: [
        x + ((i % across) + 0.5 - across / 2) * (w / across),
        y + Math.floor(i / across) * (h / up),
        z - d / 2 - 0.3,
      ],
      size: [w / across, h / up, 1],
    })),
  ];
}
/** The timber in a gable, from the middle of its foot. */
const truss = ([x, y, z]: Vec, w: number, h: number): Row[] => [
  { part: "beam", of: "wood", tint: PLANK, at: [x, y - 0.3, z], size: [w, 0.8, 0.5] },
  { part: "beam", of: "wood", tint: PLANK, at: [x, y + h * 0.42, z], size: [0.7, h * 0.5, 0.5] },
  slant([x - w * 0.1, y + 0.4, z], h * 0.66, 0.85),
  slant([x + w * 0.1, y + 0.4, z], h * 0.66, -0.85),
];
const slant = (at: Vec, long: number, angle: number): Row => ({
  part: "beam",
  of: "wood",
  tint: PLANK,
  at,
  size: [0.5, long, 0.4],
  turn: [0, 0, angle],
});
/** Posts at the corners of a wall, so that it reads as a frame filled with boards. */
const corners = ([x, y, z]: Vec, [w, h, d]: Vec) =>
  [-1, 1].map(
    (side): Row => ({
      part: "beam",
      of: "wood",
      tint: PLANK,
      at: [x + (side * w) / 2, y, z - d / 2],
      size: [0.8, h, 0.8],
    }),
  );

/** A plate from a hunt. */
const plate = ([x, y, z]: Vec, [w, h]: readonly [number, number], level: number): Row[] => [
  { part: "band", of: "bronze", at: [x, y, z], size: [w, h, 0.3], level },
  {
    part: "band",
    of: "bronze",
    tint: GREEN,
    at: [x, y + 0.2, z - 0.1],
    size: [w - 0.4, h - 0.4, 0.4],
    level,
  },
];
/** The plates hang on a rack beside the door of the forge, one with each level. */
const RACK: readonly Row[] = [
  { part: "beam", of: "wood", tint: PLANK, at: [10.2, 3.8, -6], size: [9.4, 0.4, 0.5] },
  ...times(2, (i) => ({
    part: "beam",
    of: "wood",
    tint: PLANK,
    at: [i ? 14.7 : 5.7, 0, -6],
    size: [0.5, 4.2, 0.5],
  })),
  ...times(MOST_LEVEL, (i) => plate([6.8 + i * 1.7, 0.8, -6.1], [1.4, 2.9], i + 1)),
];

/** The six buildings of the first two stages. */
const WOOD: Record<BuildingId, readonly Row[]> = {
  sawmill: [
    { part: "wall", of: "wood", at: [1.5, 0, 2], size: [17, 5.5, 11] },
    { part: "gable", of: "wood", at: [1.5, 5.5, 2], size: [17, 4.8, 11] },
    ...pitched([1.5, 5.5, 2], [21, 5.8, 14]),
    ...corners([1.5, 0, 2], [17, 5.5, 11]),
    { part: "beam", of: "wood", tint: PLANK, at: [1.5, 5.3, -3.7], size: [17, 0.6, 0.5] },
    { part: "beam", of: "wood", tint: PLANK, at: [1.5, 5.5, -3.7], size: [0.5, 4.6, 0.4] },
    slant([1.5, 6, -3.7], 4.2, 0.9),
    slant([1.5, 6, -3.7], 4.2, -0.9),
    { part: "door", of: "wood", tint: DARK, at: [0, 0, -3.6], size: [4.4, 4.4, 0.4] },
    { part: "window", of: "light", at: [5.6, 1.8, -3.6], size: [1.7, 2, 0.3] },
    { part: "window", of: "light", at: [-4.4, 1.8, -3.6], size: [1.7, 2, 0.3] },
    { part: "disc", of: "stone", at: [0, -2.6, 0], size: [5.2, 5.2, 0.25], moves: "saw" },
    // The logs of a level lie together: three more with each.
    ...times(MOST_LEVEL * 3, (i) => {
      const row = i < 6 ? 0 : i < 11 ? 1 : 2;
      const place = i - [0, 6, 11][row];
      return {
        part: "post",
        of: "wood",
        tint: i % 2 ? PLANK : undefined,
        at: [-6.6 - place * 1.35 - row * 0.67, 0.7 + row * 1.2, -10],
        size: [1.35, 8, 1.35],
        turn: [QUARTER, 0, 0],
        level: 1 + Math.floor(i / 3),
      };
    }),
  ],
  quarry: [
    ...times(3 + MOST_LEVEL * 2, (i) => ({
      part: "course",
      of: "stone",
      tint: i % 3 ? "#8d949b" : "#a3a9ad",
      at: [-8.5 + (i % 5) * 3.9 + (i >= 5 ? 1.6 : 0), Math.floor(i / 5) * 2.3, -3 - (i % 2) * 0.5],
      size: [3.7, 2.2, 3.4],
      level: Math.max(1, Math.ceil((i - 2) / 2)),
    })),
    {
      part: "beam",
      of: "wood",
      tint: PLANK,
      at: [9, 0, 3],
      size: [1.1, 11.6, 1.1],
      grow: { size: [0, 0.9, 0] },
    },
    {
      part: "beam",
      of: "wood",
      tint: PLANK,
      at: [0, -0.5, 0],
      size: [1.2, 1, 1.2],
      moves: "crane",
    },
    { part: "beam", of: "wood", tint: PLANK, at: [-5, 0, 0], size: [13, 0.9, 0.9], moves: "crane" },
    {
      part: "beam",
      of: "wood",
      at: [-2.8, -2.6, 0],
      size: [0.6, 3.8, 0.6],
      turn: [0, 0, 0.8],
      moves: "crane",
    },
    {
      part: "post",
      of: "wood",
      tint: DARK,
      at: [-10, -4, 0],
      size: [0.25, 4, 0.25],
      moves: "crane",
    },
    {
      part: "course",
      of: "stone",
      tint: "#a3a9ad",
      at: [-10, -6.2, 0],
      size: [2.8, 2.3, 2.4],
      moves: "crane",
    },
  ],
  store: [
    { part: "wall", of: "wood", at: [0, 0, 2], size: [16, 5, 10.5] },
    { part: "gable", of: "wood", at: [0, 5, 2], size: [10.5, 4, 16], turn: [0, QUARTER, 0] },
    ...pitched([0, 5, 2], [19, 4.6, 13.5], true),
    ...corners([0, 0, 2], [16, 5, 10.5]),
    { part: "door", of: "wood", tint: DARK, at: [3.4, 0, -3.3], size: [3.6, 4, 0.4] },
    { part: "window", of: "light", at: [-1, 1.8, -3.3], size: [1.7, 2, 0.3] },
    { part: "window", of: "light", at: [-4.8, 1.8, -3.3], size: [1.7, 2, 0.3] },
    // A crate with each level.
    ...times(MOST_LEVEL, (i) => ({
      part: "wall",
      of: "wood",
      tint: i % 2 ? PLANK : "#8a6644",
      at: [[-8.6, -5.9, -7.3, -3.2, -4.6][i], [0, 0, 2.3, 0, 2.3][i], -7],
      size: [2.4, 2.3, 2.4],
      level: i + 1,
    })),
  ],
  longhouse: [
    { part: "wall", of: "wood", at: [0, 0, 2], size: [20, 5.6, 12] },
    { part: "gable", of: "wood", at: [0, 5.6, 2], size: [20, 6.4, 12] },
    ...pitched([0, 5.6, 2], [24.5, 7.6, 15.5]),
    ...corners([0, 0, 2], [20, 5.6, 12]),
    { part: "beam", of: "wood", tint: PLANK, at: [0, 5.4, -4.2], size: [20, 0.7, 0.5] },
    { part: "beam", of: "wood", tint: PLANK, at: [0, 8.6, -4.2], size: [0.6, 3.2, 0.5] },
    slant([-1.9, 6.1, -4.2], 4.2, 0.8),
    slant([1.9, 6.1, -4.2], 4.2, -0.8),
    { part: "door", of: "wood", tint: DARK, at: [0, 0, -4.1], size: [3.4, 4.3, 0.4] },
    // A lit window with each level, from the door outward and the last one under the roof.
    ...times(MOST_LEVEL, (i) => ({
      part: "window",
      of: "light",
      at: [[4.2, -4.2, 7.6, -7.6, 0][i], i < 4 ? 1.9 : 6.1, -4.1],
      size: [1.9, 2.2, 0.3],
      level: i + 1,
    })),
    // The fire everyone sits at.
    ...times(6, (i) => ({
      part: "course",
      of: "stone",
      at: [Math.sin(i) * 2.2, 0, -10 + Math.cos(i) * 1.6],
      size: [1.1, 0.8, 1.1],
      from: 1,
    })),
    { part: "flame", of: "ember", at: [0, 0.3, -10], size: [2.6, 3.6, 2.6], from: 1 },
    { part: "flame", of: "light", at: [0.2, 0.3, -10.6], size: [1.4, 2.2, 1.4], from: 1 },
    { part: "glow", of: "ember", at: [0, 2, -11], size: [11, 11, 11], flicker: 1, from: 1 },
  ],
  forge: [
    { part: "wall", of: "wood", at: [2, 0, 2], size: [15, 5, 11] },
    { part: "gable", of: "wood", at: [2, 5, 2], size: [15, 4.4, 11] },
    ...pitched([2, 5, 2], [18.5, 5.2, 14]),
    ...corners([2, 0, 2], [15, 5, 11]),
    { part: "course", of: "stone", at: [1.5, 0, -3.7], size: [8.4, 5, 0.8] },
    { part: "door", of: "ember", at: [1.5, 0.3, -4.1], size: [6, 3.7, 0.4] },
    { part: "flame", of: "light", at: [1.5, 0.3, -4.4], size: [4, 2.8, 0.6] },
    { part: "glow", of: "ember", at: [1.5, 2.4, -5.5], size: [15, 15, 15], flicker: 1 },
    { part: "flue", of: "stone", at: [-8.6, 0, 3], size: [6, 13, 6], grow: { size: [0, 0.8, 0] } },
    ...chimney([-8.6, 13, 3], [0, 0.8, 0]),
    ...RACK,
  ],
  bell: [
    { part: "course", of: "stone", at: [0, 0, 0], size: [12, 1.4, 12] },
    ...times(4, (i) => ({
      part: "beam",
      of: "wood",
      tint: i < 2 ? undefined : PLANK,
      at: [i % 2 ? 4 : -4, 1.4, i < 2 ? 4 : -4],
      size: [1.2, 8.5, 1.2],
      grow: { size: [0, 1.5, 0] },
    })),
    // A floor with each level, open so that the frame stays one.
    ...times(MOST_LEVEL * 2, (i) => ({
      part: "beam",
      of: "wood",
      tint: PLANK,
      at: [0, 3.4 + Math.floor(i / 2) * 1.5, i % 2 ? 4.2 : -4.2],
      size: [9.4, 0.45, 0.5],
      level: 1 + Math.floor(i / 2),
    })),
    {
      part: "beam",
      of: "wood",
      at: [0, 3.9, 0],
      size: [10.6, 0.6, 10.6],
      grow: { at: [0, 1.5, 0] },
    },
    ...[-4, 4].map(
      (z): Row => ({
        part: "beam",
        of: "wood",
        tint: PLANK,
        at: [0, 5.7, z],
        size: [9, 0.4, 0.4],
        grow: { at: [0, 1.5, 0] },
      }),
    ),
    ...pitched([0, 9.9, 0], [13.5, 4.4, 12]).map((row) => ({
      ...row,
      grow: { at: [0, 1.5, 0] as Vec },
    })),
    {
      part: "gable",
      of: "wood",
      at: [0, 9.8, 0],
      size: [12.4, 4, 9.6],
      grow: { at: [0, 1.5, 0] },
    },
    {
      part: "post",
      of: "wood",
      tint: DARK,
      at: [0, 8.4, -1],
      size: [0.3, 1.5, 0.3],
      grow: { at: [0, 1.5, 0] },
    },
    {
      part: "window",
      of: "light",
      at: [0, 6, -1],
      size: [1.7, 2.4, 1.7],
      grow: { at: [0, 1.5, 0] },
    },
    {
      part: "glow",
      of: "light",
      at: [0, 7.2, -2.4],
      size: [10, 10, 10],
      grow: { at: [0, 1.5, 0] },
    },
  ],
};

/** Fire and smoke over a flue whose mouth is at `at`. */
function chimney(at: Vec, grow: Vec): Row[] {
  const [x, y, z] = at;
  return [
    { part: "flame", of: "ember", at, size: [2.6, 3.8, 2.6], grow: { at: grow } },
    { part: "flame", of: "light", at, size: [1.4, 2.4, 2.8], grow: { at: grow } },
    {
      part: "glow",
      of: "ember",
      at: [x, y + 1.5, z],
      size: [9, 9, 9],
      flicker: 1,
      grow: { at: grow },
    },
    ...[0, 1, 2].map(
      (i): Row => ({
        part: "glow",
        of: "smoke",
        at: [x - 1 - i * 1.4, y + 5 + i * 3.4, z],
        size: [5 + i * 2, 5, 5],
        grow: { at: grow },
      }),
    ),
  ];
}

const STONE: Record<BuildingId, readonly Row[]> = {
  sawmill: [
    ...masonry([1, 0, 2], [20, 6, 12]),
    { part: "gable", of: "wood", at: [1, 6, 2], size: [20, 6.2, 12] },
    ...pitched([1, 6, 2], [25, 7.4, 15.5]),
    ...truss([1, 6, -4.2], 20, 6.2),
    { part: "door", of: "wood", at: [-0.6, 0, -4.5], size: [5.6, 5, 0.5] },
    ...[6.6, -6].map((x): Row => lit(x, 2, -4.5)),
  ],
  quarry: [],
  store: [
    ...masonry([0, 0, 2], [18, 6.6, 11.5]),
    { part: "gable", of: "stone", at: [0, 6.6, 2], size: [11.5, 4.6, 18], turn: [0, QUARTER, 0] },
    ...pitched([0, 6.6, 2], [21.5, 5.4, 15], true),
    { part: "door", of: "wood", at: [0, 0, -4.2], size: [5.6, 5, 0.5] },
    ...[6, -6].map((x): Row => lit(x, 2.4, -4.2)),
  ],
  longhouse: [
    ...masonry([0, 0, 2], [26, 8, 14]),
    { part: "gable", of: "wood", at: [0, 8, 2], size: [26, 9.6, 14] },
    ...pitched([0, 8, 2], [31, 11.4, 17.5]),
    ...truss([0, 8, -5.2], 26, 9.6),
    { part: "arch", of: "stone", tint: PALE, at: [0, 0, -5.4], size: [10.5, 7.8, 1] },
    { part: "mouth", of: "wood", at: [0, 0, -5.4], size: [8, 6.2, 0.6] },
    { part: "beam", of: "wood", tint: DARK, at: [0, 0, -5.8], size: [0.4, 6, 0.3] },
    ...times(MOST_LEVEL, (i) => ({
      ...lit([7.4, -7.4, 10.8, -10.8, 0][i], i < 4 ? 2.6 : 8.8, -5.5),
      level: i + 1,
    })),
  ],
  forge: [
    ...masonry([0, 0, 2], [17, 8, 12]),
    { part: "roof", of: "slate", at: [0, 8, 2], size: [20, 5, 15] },
    { part: "arch", of: "stone", tint: PALE, at: [-1, 0, -4.4], size: [10.5, 7.4, 1] },
    ...fire([-1, 0, -4.4], [7.9, 5.9]),
    { part: "flue", of: "stone", at: [3.4, 0, 9], size: [10, 23, 9], grow: { size: [0, 1, 0] } },
    ...chimney([3.4, 23, 9], [0, 1, 0]),
    { part: "flue", of: "stone", tint: MORTAR, at: [-5.5, 0, 9], size: [7, 16, 7] },
  ],
  bell: [
    { part: "course", of: "stone", at: [0, 0, 0], size: [14, 2.4, 13] },
    // A course of the shaft with each level.
    ...times(MOST_LEVEL + 2, (i) =>
      masonry([0, 2.4 + i * 3.4, 0], [i % 2 ? 8.8 : 9.4, 3.4, 9]).map((row) => ({
        ...row,
        level: Math.max(1, i - 1),
      })),
    ),
    ...times(3, (i) => ({ ...lit(0, 5 + i * 6.8, -4.9), level: i * 2 || 1 })),
    ...[
      { part: "course", of: "stone", tint: PALE, at: [0, 9.2, 0], size: [11.4, 1.2, 11] },
      { part: "door", of: "light", at: [0, 10.4, 0], size: [8, 4.8, 8] },
      ...times(5, (i) => ({
        part: "beam",
        of: "wood",
        at: [-4.4 + i * 2.2, 10.4, -4.2],
        size: [i % 4 ? 0.4 : 1, 4.8, 0.8],
      })),
      { part: "beam", of: "wood", tint: PLANK, at: [0, 15, 0], size: [12.4, 0.6, 12] },
      { part: "roof", of: "slate", at: [0, 15.4, 0], size: [12.4, 6.4, 12] },
      { part: "glow", of: "light", at: [0, 13, -5], size: [13, 13, 13] },
    ].map((row) => ({ ...row, grow: { at: [0, 3.4, 0] } }) as Row),
  ],
};

const BRONZE: Record<BuildingId, readonly Row[]> = {
  sawmill: [
    ...masonry([0, 0, 2], [25, 7.4, 13]),
    { part: "gable", of: "wood", at: [0, 7.4, 2], size: [25, 8, 13] },
    ...pitched([0, 7.4, 2], [30.5, 9.8, 17]),
    ...truss([0, 7.4, -4.7], 25, 8),
    { part: "door", of: "wood", at: [-0.6, 0, -5], size: [6.4, 5.8, 0.5] },
    ...[8, -7.4].map((x): Row => lit(x, 2.4, -5)),
  ],
  quarry: [],
  store: [
    ...masonry([0, 0, 2], [19, 7.4, 12]),
    { part: "gable", of: "stone", at: [0, 7.4, 2], size: [12, 5.4, 19], turn: [0, QUARTER, 0] },
    ...pitched([0, 7.4, 2], [23, 6.6, 16], true),
    { part: "band", of: "bronze", tint: OLD, at: [0, 0, -4.4], size: [7.4, 6.4, 0.5] },
    { part: "door", of: "wood", at: [0, 0, -4.7], size: [5.8, 5.5, 0.5] },
    ...[6.6, -6.6].map((x): Row => lit(x, 2.4, -4.5)),
  ],
  longhouse: [
    ...masonry([0, 0, 2], [28, 9, 15]),
    { part: "gable", of: "wood", at: [0, 9, 2], size: [28, 11, 15] },
    ...pitched([0, 9, 2], [33, 13, 19]),
    ...truss([0, 9, -5.7], 28, 11),
    // Three bays, with two lights between them, and one under the roof.
    ...times(4, (i) => ({
      part: "beam",
      of: "wood",
      tint: PLANK,
      at: [-13.5 + i * 9, 0, -5.9],
      size: [1, 9, 0.8],
    })),
    ...times(MOST_LEVEL, (i) => {
      const x = [0, 9, -9, 0, 0][i];
      const level = i + 1;
      return i < 3
        ? [-1.7, 1.7].map((side) => ({ ...lit(x + side, 3.2, -6), level }))
        : { ...lit(x, [0, 0, 0, 9.9, 13.4][i], -6), level };
    }),
  ],
  forge: [
    ...masonry([0, 0, 2], [24, 14, 14]),
    { part: "gable", of: "stone", at: [0, 14, 2], size: [24, 7, 14] },
    ...pitched([0, 14, 2], [27, 8.2, 16]),
    { part: "arch", of: "stone", tint: PALE, at: [0, 0, -5.6], size: [19.5, 15.6, 1.4] },
    { part: "arch", of: "bronze", at: [0, 0, -5.9], size: [15.6, 12.9, 1.4] },
    ...fire([0, 0, -5.9], [12.4, 10.6]),
    ...[-5.4, 5.4].flatMap((x): Row[] => [
      { part: "flue", of: "stone", at: [x, 0, 10], size: [12, 35, 9], grow: { size: [0, 1.6, 0] } },
      // The side that the fires light.
      {
        part: "flue",
        of: "bronze",
        tint: OLD,
        at: [x - 1.7, 0, 9.7],
        size: [8.6, 34, 9],
        grow: { size: [0, 1.6, 0] },
      },
      ...chimney([x, 35, 10], [0, 1.6, 0]),
    ]),
  ],
  bell: [
    { part: "course", of: "stone", at: [0, 0, 0], size: [15, 3, 14] },
    ...times(MOST_LEVEL + 2, (i) =>
      masonry([0, 3 + i * 2.4, 0], [i % 2 ? 12 : 12.5, 2.4, 11.5]).map((row) => ({
        ...row,
        level: Math.max(1, i - 1),
      })),
    ),
    ...[
      { part: "course", of: "stone", tint: PALE, at: [0, 7.8, 0], size: [14, 1.5, 13.4] },
      { part: "band", of: "bronze", at: [0, 9.3, 0], size: [14.2, 0.6, 13.6] },
      ...times(4, (i) => ({
        part: "beam",
        of: "wood",
        tint: i < 2 ? undefined : PLANK,
        at: [i % 2 ? 5.2 : -5.2, 9.8, i < 2 ? 4.8 : -4.8],
        size: [1.5, 14, 1.5],
      })),
      { part: "beam", of: "wood", tint: PLANK, at: [0, 21.9, -4.9], size: [12, 1, 0.9] },
      { part: "beam", of: "wood", at: [0, 22.6, 0], size: [13, 1.2, 12] },
      { part: "cap", of: "bronze", tint: OLD, at: [0, 23.3, 0], size: [18.4, 12.6, 17.4] },
      { part: "cap", of: "bronze", at: [0, 23.7, 0], size: [17.8, 13, 16.8] },
      { part: "flame", of: "bronze", at: [0, 36, 0], size: [1.2, 3, 1.2] },
      { part: "glow", of: "light", at: [0, 16, 1], size: [22, 22, 22] },
    ].map((row) => ({ ...row, grow: { at: [0, 2.4, 0] } }) as Row),
    {
      part: "bell",
      of: "bronze",
      tint: "#dc9440",
      at: [0, -9.6, 0],
      size: [7.4, 9, 7.4],
      moves: "bell",
    },
  ],
};

/** A lit window. */
function lit(x: number, y: number, z: number): Row {
  return { part: "window", of: "light", at: [x, y, z], size: [1.9, 2.5, 0.3] };
}
/** The fire in a gateway this wide and high. */
function fire([x, y, z]: Vec, [w, h]: readonly [number, number]): Row[] {
  return [
    { part: "mouth", of: "ember", at: [x, y, z + 0.2], size: [w, h, 0.6] },
    ...[-0.27, 0.02, 0.28].map(
      (side, i): Row => ({
        part: "flame",
        of: "light",
        at: [x + side * w, y, z - 0.3],
        size: [w * 0.36, h * [0.5, 0.72, 0.44][i], 0.8],
      }),
    ),
    { part: "glow", of: "ember", at: [x, y + h * 0.5, z - 2], size: [w * 2.3, 1, 1], flicker: 1 },
  ];
}

/** What a level adds stays the same in every stage here, so you can keep counting it. */
const kept = (id: BuildingId, isKept: (row: Row) => boolean) => only(WOOD[id].filter(isKept), 2, 3);
const drawn = (id: BuildingId, more: readonly Row[] = []): readonly Row[] => [
  ...only(WOOD[id], 0, 1),
  ...only(STONE[id], 2, 2),
  ...only(BRONZE[id], 3, 3),
  ...more,
];
/**
 * The six buildings, in the measure of a plot, which `PLOT_SCALE` turns into metres, and around the
 * middle of it. Each level adds something you can count from the sea.
 */
export const BUILDINGS: Record<BuildingId, readonly Row[]> = {
  sawmill: drawn(
    "sawmill",
    kept("sawmill", (r) => !!r.level || !!r.moves),
  ),
  // The plates hang on the rack, and in the bronze stage over the gate.
  forge: drawn("forge", [
    ...only(RACK, 2, 2),
    ...only(
      times(MOST_LEVEL, (i): Row[] => plate([-7.2 + i * 3.6, 15.2, -5.6], [2.6, 3.6], i + 1)),
      3,
      3,
    ),
  ]),
  longhouse: drawn("longhouse"),
  bell: drawn("bell"),
  store: drawn(
    "store",
    kept("store", (r) => !!r.level),
  ),
  quarry: drawn(
    "quarry",
    kept("quarry", () => true),
  ),
};

/** What the moving pieces turn around, in the measure of their plot, and what a level adds. */
export const PIVOTS: Record<Move, { of: BuildingId; at: Vec; grow: Vec }> = {
  saw: { of: "sawmill", at: [9.5, 2.6, -2], grow: [0, 0, 0] },
  crane: { of: "quarry", at: [9, 11.6, 3], grow: [0, 0.9, 0] },
  bell: { of: "bell", at: [0, 22.6, 0], grow: [0, 2.4, 0] },
};

/** Under every building, also before it stands. */
export const PLOT: readonly Row[] = [
  { part: "plinth", of: "wood", at: [0, -0.1, -1], size: [21, 0.3, 15], until: 1 },
  { part: "plinth", of: "stone", at: [0, -0.1, 0], size: [24, 0.7, 19], from: 2 },
];
/** Nothing built yet: four stakes and a light, so you can see that something may stand here. */
export const EMPTY: readonly Row[] = [
  ...times(4, (i) => ({
    part: "post",
    of: "wood",
    at: [i % 2 ? 9 : -9, 0.5, i < 2 ? 6 : -6],
    size: [0.6, 2.4, 0.6],
  })),
  { part: "lantern", of: "wood", at: [-9, 0, -6], size: [1, 0.75, 1] },
  { part: "glow", of: "light", at: [-7.7, 3.6, -6], size: [5, 5, 5] },
];
/** Builders are at work. */
export const SCAFFOLD: readonly Row[] = [
  ...times(6, (i) => ({
    part: "post",
    of: "wood",
    at: [-11 + (i % 3) * 11, 0, i < 3 ? 8 : -8],
    size: [0.56, 14, 0.56],
  })),
  ...times(6, (i) => ({
    part: "beam",
    of: "wood",
    at: [0, [4.5, 9, 13.2][i % 3], i < 3 ? 8 : -8],
    size: [23, 0.3, 1.6],
  })),
  ...times(2, (i) => ({
    part: "beam",
    of: "wood",
    at: [i ? 11 : -11, 9, 0],
    size: [0.3, 0.3, 16],
  })),
  { part: "glow", of: "light", at: [0, 11, -9], size: [10, 10, 10] },
];

/** Where each building stands, from the middle of the village, in metres. */
export const PLOTS: Record<BuildingId, readonly [x: number, z: number]> = {
  sawmill: [-88, 2],
  forge: [-46, -6],
  longhouse: [0, 4],
  bell: [37, -8],
  store: [74, 2],
  quarry: [116, -4],
};
export const PLOT_SCALE = 1.6;
/** The village stands this high over the water. */
export const HAND = 17;

/** A house of stone. `at` is the middle of its foot. */
const house = ([x, y, z]: Vec, [w, h, d]: Vec): Row[] => [
  ...masonry([x, y, z], [w, h, d], [7, 5]),
  { part: "gable", of: "stone", tint: MORTAR, at: [x, y + h, z], size: [w, h * 0.55, d] },
  ...pitched([x, y + h, z], [w + 3.4, h * 0.7, d + 3]),
  ...[-0.22, 0.22].map(
    (side): Row => ({
      part: "window",
      of: "light",
      at: [x + side * w, y + h * 0.32, z - d / 2 - 0.3],
      size: [1.6, 2.6, 0.4],
    }),
  ),
];
/** A square tower. Its roof is slate, and from the bronze stage on a cap of bronze. */
const tower = ([x, y, z]: Vec, w: number, h: number): Row[] => [
  ...masonry([x, y, z], [w, h, w], [7, 6]),
  { part: "course", of: "stone", tint: PALE, at: [x, y + h, z], size: [w + 2, 1.2, w + 2] },
  { part: "roof", of: "slate", at: [x, y + h + 1.2, z], size: [w + 3, w * 0.7, w + 3], until: 2 },
  { part: "cap", of: "bronze", at: [x, y + h + 1.2, z], size: [w + 4, w * 1.05, w + 4], from: 3 },
  ...[-0.2, 0.2].map(
    (side): Row => ({
      part: "window",
      of: "light",
      at: [x + side * w, y + h - 6, z - w / 2 - 0.3],
      size: [1.5, 3.2, 0.4],
    }),
  ),
];
/** Arches side by side, with their deck at the top of `at` plus the height of `size`. */
const bridge = (n: number, [x, y, z]: Vec, [w, h, d]: Vec, foot: number): Row[] => [
  ...times(n, (i) => ({
    part: "arch",
    of: "stone",
    at: [x - (i + 0.5) * w, y, z],
    size: [w, h, d],
  })),
  ...times(n + 1, (i) => ({
    part: "course",
    of: "stone",
    tint: MORTAR,
    at: [x - i * w, foot, z],
    size: [w * 0.26, y - foot + 0.5, d],
  })),
  {
    part: "course",
    of: "stone",
    tint: PALE,
    at: [x - (n * w) / 2, y + h, z],
    size: [n * w, 1.2, d + 1],
  },
];

/** The huts of the wood stage, as [x, z]. */
const HUTS: readonly (readonly [number, number])[] = [
  [20, 30],
  [-68, 32],
  [58, 30],
  [-22, 34],
  [84, 26],
  [-100, 34],
  [70, 38],
  [-44, 38],
  [4, 42],
  [38, 40],
];
/** The terraces behind stand this high. The lower one begins with a step. */
const STEP = 17;
const SECOND = 23;
const THIRD = 42;
/** The houses of the second row, as [x, height of the ground, width, height]. */
const HOUSES: readonly (readonly [number, number, number, number])[] = [
  [86, STEP, 12, 9],
  [-6, SECOND, 17, 11],
  [-84, SECOND, 17, 10],
  [70, STEP, 11, 10],
  [30, SECOND, 13, 9],
  [-52, SECOND, 12, 9],
  [14, SECOND, 11, 11],
  [-68, SECOND, 12, 10],
  [-102, SECOND, 11, 9],
  [50, SECOND, 11, 10],
];
/** The sea wall, in front of which a walk of planks runs just over the fingers. */
const FRONT = -38;
const WALK = -4;
const LAMPS = [136, 107, 52, 12, -24, -66, -104];
/** Between the fingers. */
const PILES = [150, 138, 126, 114, 102, 91, 54, 44, 4, -6, -42, -53, -89, -99, -109];

/** What belongs to the whole village, in metres from its middle. */
export const COMMON: readonly Row[] = [
  // Wood: a few small huts behind, more of them as the village grows, and a longer pier.
  ...HUTS.flatMap(([x, z], i) => {
    const size: Vec = [9 + (i % 3), 4.4, 8];
    const at: Vec = [x, 0, z];
    return [
      { part: "wall", of: "wood", at, size },
      { part: "gable", of: "wood", at: [x, 4.4, z], size: [size[0], 3.4, size[2]] },
      { part: "window", of: "light", at: [x + 2, 1.6, z - 4.1], size: [1.5, 1.8, 0.3] },
      ...pitched([x, 4.4, z], [size[0] + 3, 4.2, 10]),
    ].map((row) => ({ ...row, from: 1, until: 1, bigger: i })) as Row[];
  }),
  ...times(5, (i) => ({
    part: "pier",
    of: "wood",
    at: [102 + i * 10.4, -HAND - 5, -7],
    size: [1, HAND + 5, 1],
    // The last one comes with the first timber.
    from: i < 4 ? 0 : 1,
    until: 1,
  })),
  ...times(6, (i) => ({
    part: "beam",
    of: "wood",
    tint: PLANK,
    at: [97.5 + i * 10.1, 0, -22],
    size: [0.8, 3, 0.8],
    from: 1,
    until: 1,
  })),
  {
    part: "beam",
    of: "wood",
    tint: PLANK,
    at: [122.5, 2.2, -22],
    size: [51, 0.5, 0.5],
    from: 1,
    until: 1,
  },

  // Stone: a sea wall with a walk of planks, and a second row of houses on a terrace behind.
  ...only(
    [
      {
        part: "course",
        of: "stone",
        tint: MORTAR,
        at: [21.5, -HAND - 5, FRONT + 50],
        size: [267, HAND + 5.15, 100],
      },
      ...times(27, (i) => ({
        part: "blocks",
        of: "stone",
        at: [150 - i * 9.89, WALK, FRONT - 0.3],
        size: [9.89, -WALK, 1],
      })),
      ...[
        [81, 148],
        [-62.5, 99],
      ].map(
        ([x, w]): Row => ({
          part: "course",
          of: "stone",
          tint: PALE,
          at: [x, 0, FRONT + 0.5],
          size: [w, 1.3, 2],
        }),
      ),
      {
        part: "stairs",
        of: "stone",
        tint: "#77818a",
        at: [-3, WALK, FRONT - 3],
        size: [20, 4.2, 6],
      },
      { part: "beam", of: "wood", at: [21.5, WALK - 0.7, FRONT - 4], size: [266, 0.7, 8] },
      {
        part: "beam",
        of: "wood",
        tint: PLANK,
        at: [21.5, WALK - 0.9, FRONT - 8.2],
        size: [267, 1, 0.5],
      },
      ...PILES.map(
        (x): Row => ({
          part: "post",
          of: "wood",
          at: [x, -HAND - 5, FRONT - 8.8],
          size: [1.6, HAND + 5 + WALK + 2.4, 1.6],
        }),
      ),
      ...LAMPS.flatMap((x): Row[] => [
        { part: "lamp", of: "wood", at: [x, WALK, FRONT - 7.4], size: [1, 1, 1] },
        { part: "glow", of: "light", at: [x, WALK + 9, FRONT - 9], size: [8, 8, 8] },
      ]),
      ...[
        [44, -60, 0.1],
        [-103, -58, -0.12],
      ].map(
        ([x, z, turn]): Row => ({
          part: "boat",
          of: "wood",
          at: [x, -HAND - 0.5, z],
          size: [19, 6, 6.5],
          turn: [0, turn, 0],
        }),
      ),

      ...masonry([85, 0, 46], [52, STEP, 32], [10, 6]),
      ...masonry([-27, 0, 46], [174, SECOND, 32], [12, 6]),
      { part: "stairs", of: "stone", at: [-67, 0, 26], size: [12, SECOND, 9] },
      ...HOUSES.flatMap(([x, y, w, h], i) =>
        house([x, y, 41 + (i % 2) * 3], [w, h, 10]).map((row) => ({ ...row, bigger: i })),
      ),
      ...tower([104, STEP, 42], 8, 15),
      ...tower([-109, SECOND, 42], 8, 18),
    ],
    2,
    3,
  ),

  // Bronze: a third terrace with towers, and a bridge to it from either side.
  ...only(
    [
      ...masonry([-38, SECOND, 56], [144, THIRD - SECOND, 12], [12, 6]),
      ...tower([132, 0, 52], 11, 46),
      ...tower([149, 0, -14], 8, 17),
      ...bridge(6, [126, THIRD - 15, 57], [15, 15, 5], 0),
      ...tower([-6, THIRD, 56], 12, 21),
      ...house([8, THIRD, 56], [14, 9, 9]),
      ...tower([22, THIRD, 56], 7, 12),
      ...bridge(3, [-28, THIRD, 57], [13, 13, 5], THIRD - 1),
      ...tower([-76, THIRD, 56], 10, 17),
      ...house([-92, THIRD, 56], [13, 8, 9]),
      ...tower([-105, THIRD, 56], 8, 13),
    ],
    3,
    3,
  ),
];

/**
 * A giant's hand, palm down, with four fingers and a thumb in the water in front. They stay free at
 * every stage. It stays behind the line that the giant must not cross.
 */
export const GROUND: readonly Row[] = [
  { part: "palm", of: "stone", tint: ROCK, at: [-12, -HAND - 6, 20], size: [226, HAND + 5.4, 92] },
  { part: "palm", of: "stone", tint: "#4a443a", at: [-12, -0.9, 20], size: [209, 0.9, 84] },
  ...[78, 32, -18, -64].flatMap((x, i): Row[] => {
    const at: Vec = [x, -HAND, -20];
    const size: Vec = [[1, 1.04, 1.1, 1][i], [0.96, 1, 1.03, 0.97][i], [0.94, 1, 1.05, 0.98][i]];
    const turn: Vec = [0, 0.3, 0];
    return [
      { part: "finger", of: "stone", tint: ["#59636d", "#606a74"][i % 2], at, size, turn },
      { part: "nail", of: "stone", tint: "#8d969e", at, size, turn },
    ];
  }),
  { part: "thumb", of: "stone", tint: "#59636d", at: [0, -HAND, 0], size: [1, 1, 1] },
  { part: "arm", of: "stone", tint: "#464f59", at: [0, -HAND, 0], size: [1, 1, 1] },
];

/** What decides which rows stand. */
export interface When {
  stage: Stage;
  level?: number;
  size?: number;
}
/** The rows that stand now, each with its place, size and material worked out. */
export const standing = (rows: readonly Row[], { stage, level = 0, size = 0 }: When) =>
  rows
    .filter(
      (r) =>
        stage >= (r.from ?? 0) &&
        stage <= (r.until ?? LAST_STAGE) &&
        level >= (r.level ?? 0) &&
        size >= (r.bigger ?? 0),
    )
    .map((r) => {
      const grown = (v: Vec, more?: Vec): Vec =>
        more ? [v[0] + more[0] * level, v[1] + more[1] * level, v[2] + more[2] * level] : v;
      return {
        ...r,
        of: typeof r.of === "string" ? r.of : r.of[stage],
        at: grown(r.at, r.grow?.at),
        size: grown(r.size, r.grow?.size),
      };
    });
export type Standing = ReturnType<typeof standing>[number];
