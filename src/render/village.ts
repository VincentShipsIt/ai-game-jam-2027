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
  | "edge"
  | "band"
  | "roof"
  | "window"
  | "door"
  | "disc"
  | "bell"
  | "lantern"
  | "palm"
  | "knuckle"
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

const ROOF = ["wood", "wood", "slate", "bronze"] as const;
const WALL = ["wood", "wood", "stone", "stone"] as const;
/** Old bronze turns green. */
const GREEN = "#3f7f72";
const DARK = "#3a2f29";
const PALE = "#aaa898";
const ROCK = "#39434b";

const times = (n: number, row: (i: number) => Row) => Array.from({ length: n }, (_, i) => row(i));

/** A roof with its eaves, which get a green edge in the bronze stage. */
const roof = (at: Vec, size: Vec, wider: Vec = [0, 0, 0]): Row[] => [
  { part: "roof", of: ROOF, at, size, grow: { size: wider } },
  {
    part: "edge",
    of: "bronze",
    tint: GREEN,
    at: [at[0], at[1] - 0.25, at[2]],
    size: [size[0] + 0.3, 0.5, size[2] + 0.3],
    grow: { size: wider },
    from: 3,
  },
];

/**
 * The six buildings. Each level adds something you can count from the sea. These rows are in the
 * measure of a plot, which `PLOT_SCALE` turns into metres, and stand around the middle of it.
 */
export const BUILDINGS: Record<BuildingId, readonly Row[]> = {
  sawmill: [
    { part: "wall", of: "wood", at: [0, 0, 2], size: [15, 6, 10] },
    { part: "course", of: "stone", at: [0, 0, 2], size: [15.6, 2, 10.6], from: 2 },
    ...roof([0, 6, 2], [18, 5, 13]),
    { part: "window", of: "light", at: [-4, 2.5, -3.2], size: [1.3, 2, 0.3] },
    { part: "disc", of: "stone", at: [0, -2.6, 0], size: [5.2, 5.2, 0.25], moves: "saw" },
    ...times(MOST_LEVEL * 3, (i) => ({
      part: "post",
      of: "wood",
      tint: i % 2 ? undefined : DARK,
      at: [-6 + (i % 5) * 1.6 + Math.floor(i / 5) * 0.8, 0.75 + Math.floor(i / 5) * 1.35, -11.5],
      size: [1.5, 9, 1.5],
      turn: [Math.PI / 2, 0, 0],
      level: 1 + Math.floor(i / 3),
    })),
    // The stone village saws under a second roof.
    { part: "wall", of: "wood", at: [3.5, 6, 3], size: [6, 4.5, 6], from: 2 },
    ...roof([3.5, 10.5, 3], [8, 3.5, 8]).map((row) => ({ ...row, from: row.from ?? 2 })),
  ],
  quarry: [
    ...times(3 + MOST_LEVEL * 2, (i) => ({
      part: "course",
      of: "stone",
      tint: i % 3 ? undefined : PALE,
      at: [-8 + (i % 5) * 4.3 + (i >= 5 ? 2 : 0), Math.floor(i / 5) * 2.2, -3 - (i % 2) * 0.5],
      size: [4, 2.2, 3.4],
      level: Math.max(1, Math.ceil((i - 2) / 2)),
    })),
    { part: "post", of: "wood", at: [6, 0, 4], size: [1, 13, 1], grow: { size: [0, 1, 0] } },
    { part: "beam", of: "wood", at: [-4, -0.35, 0], size: [14, 0.7, 0.7], moves: "crane" },
    { part: "post", of: "wood", tint: DARK, at: [-10, -6, 0], size: [0.2, 6, 0.2], moves: "crane" },
    { part: "course", of: "stone", at: [-10, -7.5, 0], size: [2.6, 1.8, 2.2], moves: "crane" },
    { part: "lantern", of: "wood", at: [-10, 0, 2], size: [1, 1, 1] },
    { part: "glow", of: "light", at: [-8.7, 5, 2], size: [5, 5, 5] },
    // A hut for the masons.
    { part: "wall", of: "stone", at: [-6, 0, 6], size: [8, 5, 5], from: 2 },
    ...roof([-6, 5, 6], [10, 4, 7]).map((row) => ({ ...row, from: row.from ?? 2 })),
    { part: "band", of: "bronze", at: [6, 9, 4], size: [1.5, 0.8, 1.5], from: 3 },
  ],
  store: [
    { part: "course", of: WALL, at: [0, 0, 2], size: [11, 3, 11], grow: { size: [2.5, 0, 0] } },
    { part: "wall", of: "wood", at: [0, 3, 2], size: [10, 5, 10], grow: { size: [2.5, 0, 0] } },
    ...roof([0, 8, 2], [14, 6, 14], [2.5, 0, 0]),
    { part: "door", of: "wood", at: [0, 0, -3.7], size: [4, 4.6, 0.5] },
    ...times(MOST_LEVEL, (i) => ({
      part: "post",
      of: "wood",
      at: [-4.5 + i * 2.3, 0, -6.5],
      size: [2, 2.3, 2],
      grow: { at: [-1.25, 0, 0] },
      level: i + 1,
    })),
    ...times(MOST_LEVEL, (i) => ({
      part: "window",
      of: "light",
      at: [-3.5 + i * 1.75, 4.6, -3.2],
      size: [1, 1.5, 0.3],
      grow: { at: [-1.25 + i * 0.625, 0, 0] },
      level: i + 1,
    })),
    {
      part: "band",
      of: "bronze",
      at: [0, 2.8, 2],
      size: [11.3, 0.6, 11.3],
      grow: { size: [2.5, 0, 0] },
      from: 3,
    },
  ],
  longhouse: [
    { part: "course", of: WALL, at: [0, 0, 2], size: [16, 1.2, 12], grow: { size: [3, 0, 0] } },
    { part: "wall", of: "wood", at: [0, 1.2, 2], size: [15, 5, 10.5], grow: { size: [3, 0, 0] } },
    {
      part: "course",
      of: "stone",
      at: [0, 1.2, 2],
      size: [15.6, 1.6, 11],
      grow: { size: [3, 0, 0] },
      from: 2,
    },
    ...roof([0, 6, 2], [19, 8, 15], [3, 0, 0]),
    { part: "door", of: "wood", at: [0, 1, -3.5], size: [3, 4.2, 0.5] },
    ...times(MOST_LEVEL, (i): Row[] => {
      const x = (i % 2 ? 1 : -1) * (3.6 + Math.floor(i / 2) * 3.4);
      const level = i + 1;
      return [
        { part: "window", of: "light", at: [x, 3, -3.4], size: [1.3, 2, 0.3], level },
        { part: "course", of: "stone", at: [x, 9.5, 3], size: [1.6, 5, 1.6], level },
        { part: "glow", of: "smoke", at: [x, 15.5, 3], size: [4, 4, 4], level },
      ];
    }).flat(),
  ],
  forge: [
    { part: "wall", of: "stone", at: [0, 0, 2], size: [13, 6.5, 11] },
    ...roof([0, 6.5, 2], [16, 4.5, 14]),
    { part: "door", of: "wood", at: [-1, 0, -3.5], size: [6.6, 5, 0.4] },
    { part: "door", of: "ember", at: [-1, 0, -3.8], size: [5.4, 3.8, 0.4] },
    { part: "glow", of: "ember", at: [-1, 2.6, -5], size: [15, 15, 15], flicker: 1 },
    { part: "post", of: "stone", at: [4.5, 5, 8], size: [4, 15, 4], grow: { size: [0, 1.6, 0] } },
    { part: "glow", of: "ember", at: [4.5, 16, 5], size: [5, 5, 5], grow: { at: [0, 1.6, 0] } },
    {
      part: "band",
      of: "bronze",
      at: [4.5, 17, 8],
      size: [4.2, 1, 4.2],
      grow: { at: [0, 1.6, 0] },
      from: 3,
    },
    // Plates from the hunts hang on a rack beside the door.
    { part: "post", of: "wood", at: [7.6, 0, -6], size: [0.5, 5, 0.5] },
    {
      part: "post",
      of: "wood",
      at: [7.6, 0, -6],
      size: [0.5, 5, 0.5],
      grow: { at: [2.6, 0, 0] },
    },
    {
      part: "beam",
      of: "wood",
      at: [7.6, 4.8, -6],
      size: [1, 0.4, 0.5],
      grow: { at: [1.3, 0, 0], size: [2.6, 0, 0] },
    },
    ...times(MOST_LEVEL, (i): Row[] => [
      {
        part: "band",
        of: "bronze",
        at: [8.9 + i * 2.6, 1.2, -6.1],
        size: [2.2, 3.3, 0.3],
        level: i + 1,
      },
      {
        part: "band",
        of: "bronze",
        tint: GREEN,
        at: [8.9 + i * 2.6, 1.4, -6.2],
        size: [1.8, 2.9, 0.4],
        level: i + 1,
      },
    ]).flat(),
  ],
  bell: [
    { part: "course", of: WALL, at: [0, 0, 0], size: [8, 4, 8] },
    // A frame of wood until there is stone, then a shaft. Both grow by one floor with each level.
    ...times(4, (i) => ({
      part: "post",
      of: "wood",
      at: [i % 2 ? 2.8 : -2.8, 4, i < 2 ? 2.8 : -2.8],
      size: [1.1, 12, 1.1],
      grow: { size: [0, 3.5, 0] },
      until: 1,
    })),
    ...times(MOST_LEVEL + 2, (i) => ({
      part: "beam",
      of: "wood",
      tint: DARK,
      at: [0, 7 + i * 3.5, 0],
      size: [6.6, 0.45, 6.6],
      level: Math.max(1, i - 1),
      until: 1,
    })),
    ...times(MOST_LEVEL + 2, (i) => ({
      part: "course",
      of: "stone",
      tint: i % 2 ? undefined : PALE,
      at: [0, 4 + i * 3.5, 0],
      size: [i % 2 ? 6.4 : 6.8, 3.5, i % 2 ? 6.4 : 6.8],
      level: Math.max(1, i - 1),
      from: 2,
    })),
    ...times(MOST_LEVEL + 2, (i) => ({
      part: "band",
      of: "bronze",
      at: [0, 7.2 + i * 3.5, 0],
      size: [7.1, 0.6, 7.1],
      level: Math.max(1, i - 1),
      from: 3,
    })),
    ...times(4, (i) => ({
      part: "post",
      of: "wood",
      at: [i % 2 ? 2.8 : -2.8, 11, i < 2 ? 2.8 : -2.8],
      size: [1.1, 5.3, 1.1],
      grow: { at: [0, 3.5, 0] },
      from: 2,
    })),
    { part: "roof", of: ROOF, at: [0, 16.2, 0], size: [8.5, 5.5, 8.5], grow: { at: [0, 3.5, 0] } },
    {
      part: "edge",
      of: "bronze",
      tint: GREEN,
      at: [0, 16, 0],
      size: [8.8, 0.5, 8.8],
      grow: { at: [0, 3.5, 0] },
      from: 3,
    },
    {
      part: "post",
      of: ["wood", "wood", "stone", "bronze"],
      at: [0, 21, 0],
      size: [0.6, 3, 0.6],
      grow: { at: [0, 3.5, 0] },
      from: 2,
    },
    {
      part: "disc",
      of: "bronze",
      at: [0, 23.8, 0],
      size: [2.4, 2.4, 0.5],
      grow: { at: [0, 3.5, 0] },
      from: 3,
    },
    { part: "bell", of: "bronze", at: [0, -3.7, 0], size: [3.8, 3.7, 3.8], moves: "bell" },
    { part: "glow", of: "light", at: [0, 14, 0], size: [9, 9, 9], grow: { at: [0, 3.5, 0] } },
  ],
};

/** What the moving pieces turn around, in the measure of their plot, and what a level adds. */
export const PIVOTS: Record<Move, { of: BuildingId; at: Vec; grow: Vec }> = {
  saw: { of: "sawmill", at: [9.5, 2.6, -2], grow: [0, 0, 0] },
  crane: { of: "quarry", at: [6, 12, 4], grow: [0, 1, 0] },
  bell: { of: "bell", at: [0, 16, 0], grow: [0, 3.5, 0] },
};

/** Under every building, also before it stands. */
export const PLOT: readonly Row[] = [
  { part: "plinth", of: WALL, at: [0, -0.1, 0], size: [24, 0.7, 19] },
  { part: "band", of: "bronze", at: [0, 0, 0], size: [24.4, 0.4, 19.4], from: 3 },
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

/** A house people live in. `at` is the middle of its foot. */
function house([x, y, z]: Vec, [w, h, d]: Vec, when: Pick<Row, "from" | "until" | "bigger">) {
  const rows: Row[] = [
    { part: "wall", of: "wood", at: [x, y, z], size: [w, h, d] },
    { part: "course", of: "stone", at: [x, y, z], size: [w + 0.5, h * 0.35, d + 0.5], from: 2 },
    ...roof([x, y + h, z], [w + 3.5, h * 0.75, d + 3.5]),
    {
      part: "window",
      of: "light",
      at: [x + w * 0.18, y + h * 0.45, z - d / 2],
      size: [1.5, 2, 0.4],
    },
  ];
  return rows.map((row) => ({
    ...row,
    ...when,
    from: Math.max(row.from ?? 0, when.from ?? 0) as Stage,
  }));
}

/** Low houses behind the six buildings, and one at either end. More of them as the village grows. */
const LOW: readonly Vec[] = [
  [-124, 0, 6],
  [148, 0, 10],
  [-66, 0, 32],
  [54, 0, 32],
  [-22, 0, 33],
  [94, 0, 33],
  [-106, 0, 31],
  [136, 0, 31],
  [-86, 0, 34],
  [74, 0, 34],
  [-44, 0, 31],
  [114, 0, 33],
];
/** The second row, on a terrace. */
const TERRACE = 10;
const HIGH = [-62, 30, -84, 52, 8, -104, 74, 120];

/** What belongs to the whole village, in metres from its middle. */
export const COMMON: readonly Row[] = [
  // Wood: low houses and plank walks.
  ...LOW.flatMap((at, i) =>
    house(at, [10 + (i % 3), 8 + (i % 2) * 2, 9], { from: 1, bigger: Math.max(0, i - 2) }),
  ),
  { part: "plinth", of: WALL, at: [14, 0, -19], size: [240, 1.3, 4], from: 1 },
  { part: "plinth", of: WALL, at: [14, 0, 25], size: [262, 1.2, 5], from: 1, until: 1 },
  ...times(20, (i) => ({
    part: "post",
    of: "wood",
    at: [-98 + i * 11.8, 1, -20.3],
    size: [0.5, 2, 0.5],
    from: 1,
  })),

  // Stone: a wall with a gate, and a second row of houses higher up.
  { part: "course", of: "stone", at: [-58, 0, 25], size: [140, 11, 3], from: 2 },
  { part: "course", of: "stone", at: [91, 0, 25], size: [122, 11, 3], from: 2 },
  ...times(38, (i) => ({
    part: "course",
    of: "stone",
    at: [(i < 20 ? -126 : -102) + i * 6.9, 11, 25],
    size: [3, 1.6, 3],
    from: 2,
  })),
  ...[12, 30, -128, 152].flatMap((x): Row[] => [
    { part: "course", of: "stone", at: [x, 0, 25], size: [8, 22, 8], from: 2 },
    { part: "window", of: "light", at: [x, 16, 20.9], size: [1.4, 2.6, 0.4], from: 2 },
    { part: "band", of: "bronze", at: [x, 20, 25], size: [8.5, 1.2, 8.5], from: 3 },
    ...roof([x, 22, 25], [10.5, 8, 10.5]).map((row) => ({ ...row, from: row.from ?? 2 })),
  ]),
  { part: "course", of: "stone", at: [21, 10, 25], size: [10, 4, 4], from: 2 },
  { part: "door", of: "wood", at: [21, 0, 24], size: [10, 10, 1], from: 2 },
  { part: "course", of: "stone", at: [8, 0, 48], size: [236, TERRACE, 20], from: 2 },
  ...HIGH.flatMap((x, i) =>
    house([x, TERRACE, 48 + (i % 2) * 2], [10, 12 + (i % 3) * 2, 9], {
      from: 2,
      bigger: Math.max(0, i - 2),
    }),
  ),

  // Bronze: a tall hall, and a lamp to be seen from far out.
  { part: "course", of: "stone", at: [-27, TERRACE, 48], size: [38, 18, 16], from: 3 },
  { part: "band", of: "bronze", at: [-27, TERRACE + 8, 48], size: [38.6, 1.2, 16.6], from: 3 },
  { part: "band", of: "bronze", at: [-27, TERRACE + 16.8, 48], size: [39, 1.2, 17], from: 3 },
  ...times(6, (i) => ({
    part: "window",
    of: "light",
    at: [-42 + i * 6, TERRACE + 10.5, 39.8],
    size: [2, 4.5, 0.4],
    from: 3,
  })),
  { part: "roof", of: "bronze", at: [-27, TERRACE + 18, 48], size: [45, 15, 22], from: 3 },
  {
    part: "edge",
    of: "bronze",
    tint: GREEN,
    at: [-27, TERRACE + 17.8, 48],
    size: [45.4, 0.7, 22.4],
    from: 3,
  },
  { part: "course", of: "stone", at: [98, TERRACE, 47], size: [9, 24, 9], from: 3 },
  { part: "band", of: "bronze", at: [98, TERRACE + 24, 47], size: [12, 1.4, 12], from: 3 },
  { part: "door", of: "light", at: [98, TERRACE + 25.4, 47], size: [6, 7, 6], from: 3 },
  { part: "roof", of: "bronze", at: [98, TERRACE + 32.4, 47], size: [12, 7, 12], from: 3 },
  {
    part: "glow",
    of: "light",
    at: [98, TERRACE + 29, 41],
    size: [34, 34, 34],
    flicker: 0.2,
    from: 3,
  },
];

/** The village stands this high over the water, on the back of a hand that a giant left there. */
export const HAND = 9;
/** The hand lies with its knuckles toward the sea. It stays behind the line that the giant must not cross. */
export const GROUND: readonly Row[] = [
  { part: "palm", of: "stone", tint: ROCK, at: [14, -HAND - 6, 18], size: [342, HAND + 5.4, 92] },
  { part: "palm", of: "stone", tint: "#4f5d3c", at: [14, -1.2, 18], size: [318, 1.2, 84] },
  ...[-62, -20, 24, 66].map(
    (x, i): Row => ({
      part: "knuckle",
      of: "stone",
      tint: "#56616a",
      at: [x, -HAND - 5, -25],
      size: [31, HAND + 2 + (i % 2), 18],
    }),
  ),
  // The thumb.
  {
    part: "knuckle",
    of: "stone",
    tint: "#4a555e",
    at: [-112, -HAND - 5, -15],
    size: [52, HAND + 1, 20],
    turn: [0, 0.35, 0],
  },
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
