/**
 * The body of Tidecrown as boxes, and the ways it holds that body. Metres and degrees in its own
 * space: +X is its left, +Y up, +Z forward, the ground at 0. A positive pitch lowers the front, a
 * positive roll lowers the plough horn.
 */
import { Euler, Quaternion, Vector3 } from "three";
import { Box } from "./boxes";

export type Point = readonly [number, number, number];
export const DEG = Math.PI / 180;
export const X = new Vector3(1, 0, 0);
export const Y = new Vector3(0, 1, 0);
export const Z = new Vector3(0, 0, 1);

/** How it holds itself. `neck` rises inside the trunk, `head` is pitched against the ground. */
export interface Stance {
  neck: number;
  head: number;
  /** The head turns to its left. */
  yaw: number;
  roll: number;
  /** How far the trunk sinks, and how far its front tips down about the hips. */
  drop: number;
  tilt: number;
}
export const JOINTS = ["neck", "head", "yaw", "roll", "drop", "tilt"] as const;

const stance = (neck: number, head: number, drop: number, tilt: number, roll = 0): Stance => ({
  neck,
  head,
  yaw: 0,
  roll,
  drop,
  tilt,
});

export const STANCES = {
  /** Head high, the breast open to whoever flies. */
  high: stance(38, 0, 0, 0),
  walk: stance(8, 8, 0, 0),
  /** Horns down. */
  charge: stance(-28, 34, 0, 3, 8),
  /** Down in front, the plough horn in the ground: a way up to the hump. The breast is covered. */
  kneel: stance(-30, 30, 7, 9, 20),
  /** Front knees down and the head thrown up: the breast is wide open. */
  open: stance(40, -8, 9, 8),
  /** On its belly in the shallows, the chin on the ground. */
  lie: stance(-34, 4, 30, 3),
} satisfies Record<string, Stance>;
export type StanceName = keyof typeof STANCES;

/** The furthest the head turns and rolls. Beyond that the horns meet the body. */
export const MOST = { yaw: 20, roll: 30 };

export const TRUNK = {
  torso: { at: [0, 52, 14], half: [17, 20, 22], pitch: 0 },
  hump: { at: [0, 75, 6], half: [13, 10, 18], pitch: 0 },
  back: { at: [0, 50, -19], half: [15, 16, 19], pitch: -6 },
  hips: { at: [0, 45, -46], half: [15, 14, 16], pitch: -10 },
} as const satisfies Record<string, { at: Point; half: Point; pitch: number }>;
export type TrunkName = keyof typeof TRUNK;
/** The trunk tilts about this point. */
export const PIVOT = new Vector3(0, 45, -46);

/** The neck reaches `root` metres back into the trunk. */
export const NECK = { at: new Vector3(0, 64, 32), long: 26, root: 4, half: 9 };
export const HEAD = { at: new Vector3(0, -3, 11), half: new Vector3(9, 10, 14) };

/** Pieces of a horn from the end of the neck: from, to, half width, half thickness. */
type Piece = readonly [from: Point, to: Point, wide: number, thick: number];
export const HORNS = {
  storm: [
    [[7, 5, 3], [25, 29, -1], 6.5, 5.5],
    [[25, 29, -1], [36, 39, -39], 9, 4.5],
    [[36, 39, -39], [42, 56, -62], 5.5, 3],
  ],
  plough: [
    [[-7, 5, 5], [-25, 25, 10], 6.5, 5.5],
    [[-25, 25, 10], [-35, 18, 41], 10, 4.5],
    [[-35, 18, 41], [-29, 17, 62], 6.5, 3],
  ],
} as const satisfies Record<string, readonly Piece[]>;
export type HornName = keyof typeof HORNS;

export const LEG = {
  upper: 25,
  shin: 24,
  /** Each bone reaches this far past its upper joint. */
  past: 3,
  upperHalf: new Vector3(7.5, 14, 8.5),
  shinHalf: new Vector3(7, 13.5, 7.5),
  footHalf: new Vector3(10, 4.5, 12.5),
  /** The ankle in the space of the foot. */
  ankle: new Vector3(0, 4.5, -4),
};
/** Joint at the trunk, middle of the foot, and whether the knee bends forward (1) or back. */
export const LEGS = {
  front: { joint: [20, 54, 22], foot: [23, 24], bend: -1 },
  hind: { joint: [17, 48, -46], foot: [20, -48], bend: 1 },
} as const;

/** Name, the part that wears it, middle and half size in that part's space. */
export const PLATES: readonly (readonly [string, string, Point, Point])[] = [
  ["breast", "torso", [0, -2, 22.5], [13, 13, 1.3]],
  ["left hip", "hips", [15.5, 1, -1], [1.3, 10, 11]],
  ["right hip", "hips", [-15.5, 1, -1], [1.3, 10, 11]],
  ["storm collar", "storm1", [0, 0, 6.2], [6.5, 9, 1.3]],
  ["plough collar", "plough1", [0, 0, 6.2], [6.5, 9, 1.3]],
  ["left leg", "front thigh1", [8.8, 0, 0], [1.3, 9, 7]],
  ["left hump", "hump", [13.5, 1, 1], [1.3, 7.5, 13]],
  ["right leg", "front thigh0", [-8.8, 0, 0], [1.3, 9, 7]],
  ["right hump", "hump", [-13.5, 1, 1], [1.3, 7.5, 13]],
];

/** A place and a turn. */
export interface Frame {
  pos: Vector3;
  quat: Quaternion;
}
export const frame = (): Frame => ({ pos: new Vector3(), quat: new Quaternion() });

const v = new Vector3();
const w = new Vector3();
const q = new Quaternion();
const e = new Euler();
const bone = new Box("bone", new Vector3());

/** The pieces of a horn as they sit on the head, seen from the end of the neck. */
export function hornOf(name: HornName) {
  return HORNS[name].map(([from, to, wide, thick], i) => {
    const a = new Vector3(...from),
      b = new Vector3(...to);
    const box = new Box(`${name}${i + 1}`, new Vector3(wide, a.distanceTo(b) / 2, thick));
    // The root shows its broad side to the front, the other pieces to the sky.
    bone.setBone(b, a, i === 0 ? Z : Y);
    return { box, seat: { pos: bone.pos.clone(), quat: bone.quat.clone() } };
  });
}

/** Puts `out` at `at` inside `parent`, turned by `turn`. */
export function mount(parent: Frame, at: Vector3, turn: Quaternion | null, out: Frame) {
  out.pos.copy(at).applyQuaternion(parent.quat).add(parent.pos);
  if (turn) out.quat.multiplyQuaternions(parent.quat, turn);
  else out.quat.copy(parent.quat);
  return out;
}

/** Where the zero of the trunk's own space is, for a body that stands at `ground`. */
export function trunkOf(ground: Frame, s: Stance, lean: number, out: Frame) {
  q.setFromEuler(e.set(s.tilt * DEG, 0, lean * DEG, "YXZ"));
  v.set(0, PIVOT.y - s.drop, PIVOT.z).sub(w.copy(PIVOT).applyQuaternion(q));
  return mount(ground, v, q, out);
}

/** Places the neck and gives the frame at its end, from which head and horns hang. */
export function neckOf(trunk: Frame, s: Stance, neck: Frame, skull: Frame) {
  const up = s.neck * DEG;
  w.set(0, Math.sin(up), Math.cos(up));
  // Its length points to the head and its depth to the sky.
  q.setFromAxisAngle(X, Math.PI / 2 - up);
  mount(trunk, v.copy(NECK.at).addScaledVector(w, (NECK.long - NECK.root) / 2), q, neck);
  v.copy(NECK.at).addScaledVector(w, NECK.long);
  q.setFromEuler(e.set((s.head - s.tilt) * DEG, s.yaw * DEG, s.roll * DEG, "YXZ"));
  return mount(trunk, v, q, skull);
}

const along = new Vector3();
const ahead = new Vector3();
const top = new Vector3();

/**
 * Lays a leg bone from `a` down to `b`, its sides across the plane in which the leg bends. So it
 * turns on smoothly however flat the leg folds.
 */
export function layBone(box: Box, a: Vector3, b: Vector3, across: Vector3) {
  along.subVectors(a, b).normalize();
  top.copy(a).addScaledVector(along, LEG.past);
  box.setBone(top, b, ahead.crossVectors(across, along));
}
