/**
 * Where a blade is at the moment a blow lands, and which part of the monster it meets there.
 * `BLADES` decides whether a blow hits, the same for every hunter that is drawn. `SHOWN` holds
 * the blades of the ground moves as the new hunter holds them and only says where a hit shows.
 */
import { Vector3 } from "three";
import type { Move } from "./weapons";

type V = readonly [number, number, number];
/**
 * One blade at contact, measured from the ground between the hunter's boots: x to the hunter's
 * left, y up, z ahead. `across` is how far to each side the cut sweeps around that moment.
 */
export interface Blade {
  hand: V;
  tip: V;
  across: number;
  /** The part this cut goes for when several are in its way. */
  seeks?: Part;
}

const cut = (hand: V, tip: V, seeks: Part = "body"): Blade => ({ hand, tip, across: 0, seeks });
/**
 * The moves of the air chain, measured on the hunter at contact. They are short and exact, so the
 * hunter closes in until they reach.
 */
const AIR = {
  // Both low under its front.
  rise: [
    cut([-0.428, 0.867, 0.519], [-0.215, 0.141, 1.851]),
    cut([0.398, 0.907, 0.5], [0.185, 0.181, 1.832]),
  ],
  // The left blade first, then the right, across the body.
  pass: [
    cut([0.171, 1.077, 0.598], [-0.49, 0.955, 1.974]),
    cut([-0.171, 1.077, 0.598], [0.49, 0.955, 1.974]),
  ],
  dive: [
    cut([-0.271, 1.165, 0.562], [-0.057, 0.224, 1.751]),
    cut([0.271, 1.165, 0.562], [0.057, 0.224, 1.751]),
  ],
};

export const BLADES = {
  quick: [
    // Down from the right shoulder onto the head.
    { hand: [-0.2, 1.25, 0.6], tip: [0.2, 0.75, 2.1], across: 0.5, seeks: "head" },
    // Low and level from the left hip, at the legs.
    { hand: [0.3, 0.8, 0.65], tip: [-0.45, 0.3, 2.3], across: 0.8, seeks: "leg" },
    // Both rising out of a crouch into the body.
    { hand: [0, 0.8, 0.7], tip: [-0.3, 0.9, 2.4], across: 0.6, seeks: "body" },
  ],
  heavy: { hand: [0, 1.3, 0.7], tip: [0, 0.6, 2.3], across: 0.7, seeks: "body" },
  counter: { hand: [-0.3, 1.1, 0.7], tip: [0.4, 0.7, 2.3], across: 0.8, seeks: "head" },
  arrive: { hand: [-0.2, 1.1, 0.7], tip: [0.3, 0.7, 2.3], across: 0.8, seeks: "body" },
  ...AIR,
  wrench: { hand: [0, 1, 0.6], tip: [0, 0.8, 2], across: 0.6 },
} satisfies Record<Move, Blade | Blade[]>;

export function bladeOf(move: Move, index: number): Blade {
  const b = BLADES[move];
  return Array.isArray(b) ? b[index % b.length] : b;
}

/** Every blade that strikes in this move. In the air both count, as measured. */
export function bladesOf(move: Move, index: number): readonly Blade[] {
  if (move === "rise") return AIR.rise;
  if (move === "dive") return AIR.dive;
  return [bladeOf(move, index)];
}

const both = (hand: V, tip: V, seeks: Part): Blade[] =>
  [-1, 1].map((k) => ({
    hand: [k * hand[0], hand[1], hand[2]],
    tip: [k * tip[0], tip[1], tip[2]],
    across: 0.3,
    seeks,
  }));

/** Measured on the new hunter at contact. No rule reads these. */
export const SHOWN = {
  quick: [
    [{ hand: [-0.145, 1.248, 0.615], tip: [0.243, 0.723, 2.001], across: 0.4, seeks: "head" }],
    [{ hand: [0.172, 0.807, 0.538], tip: [-0.414, 0.333, 1.871], across: 0.5, seeks: "leg" }],
    [
      { hand: [-0.398, 0.895, 0.61], tip: [-0.52, 0.91, 2.136], across: 0.3, seeks: "body" },
      { hand: [0.37, 0.905, 0.591], tip: [0.492, 0.92, 2.118], across: 0.3, seeks: "body" },
    ],
  ] as Blade[][],
  counter: [
    { hand: [-0.269, 1.087, 0.685], tip: [0.221, 0.703, 2.084], across: 0.4, seeks: "head" },
  ] as Blade[],
  finish: both([0.405, 1.269, 0.571], [0.455, 0.654, 1.972], "body"),
};

/** The blades that show this blow, if they were measured. */
export function shownOf(move: Move, index: number): readonly Blade[] | null {
  if (move === "quick") return SHOWN.quick[index % SHOWN.quick.length];
  if (move === "counter") return SHOWN.counter;
  if (move === "heavy") return SHOWN.finish;
  return null;
}

export type Part = "head" | "body" | "leg" | "log";
/** A part as a thick line, in the monster's own measure: x to its left, z ahead. */
interface Piece {
  part: Part;
  from: V;
  to: V;
  r: number;
  /** Which leg, front left first. */
  leg?: number;
}
const LEGS: V[] = [
  [0.75, 0.25, 0.55],
  [-0.75, 0.25, 0.55],
  [0.75, 0.25, -0.65],
  [-0.75, 0.25, -0.65],
];
export const BODY: readonly Piece[] = [
  { part: "head", from: [0, 0.6, 0.7], to: [0, 0.55, 1.05], r: 0.32 },
  { part: "body", from: [0, 0.55, -0.75], to: [0, 0.55, 0.4], r: 0.55 },
  ...LEGS.map(
    ([x, y, z], leg): Piece => ({
      part: "leg",
      from: [x, y - 0.1, z],
      to: [x, y + 0.1, z],
      r: 0.25,
      leg,
    }),
  ),
  { part: "log", from: [-2, 0.95, 0.15], to: [2.3, 0.95, 0.15], r: 0.25 },
];
/** Closer to the drawn body, which is flatter than it is wide. For the exact blades. */
const DRAWN: readonly Piece[] = [
  { part: "head", from: [0, 0.57, 0.65], to: [0, 0.56, 0.98], r: 0.17 },
  { part: "body", from: [0, 0.55, -0.7], to: [0, 0.55, 0.3], r: 0.3 },
  { part: "body", from: [0.3, 0.55, -0.45], to: [0.3, 0.55, 0.05], r: 0.26 },
  { part: "body", from: [-0.3, 0.55, -0.45], to: [-0.3, 0.55, 0.05], r: 0.26 },
  ...LEGS.map(
    ([x, , z], leg): Piece => ({
      part: "leg",
      from: [x * 0.95, 0.12, z],
      to: [x * 0.7, 0.55, z],
      r: 0.13,
      leg,
    }),
  ),
  { part: "log", from: [-1.9, 0.95, 0.15], to: [2.2, 0.95, 0.15], r: 0.22 },
];
/** With the log held in front. */
const GUARDED: readonly Piece[] = [
  { part: "log", from: [-2, 0.7, 1.5], to: [2.3, 0.7, 1.5], r: 0.45 },
  ...BODY.filter((p) => p.part !== "log"),
];

export interface Contact {
  part: Part;
  /** 1 on the monster's left, -1 on its right. */
  side: number;
  leg: number;
  /** In the world. */
  at: Vector3;
  /** Lower is a better meeting. */
  score?: number;
}

/** How much a blade may fall short and still count. */
const SLACK = 0.45;
const p = new Vector3();
const q = new Vector3();
const s = new Vector3();
const e = new Vector3();
const u = new Vector3();
const w = new Vector3();
const d = new Vector3();
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** The nearest points of two lines, in `p` and `q`. Returns how far apart they are. */
function nearest(a0: Vector3, a1: Vector3, b0: Vector3, b1: Vector3) {
  u.subVectors(a1, a0);
  w.subVectors(b1, b0);
  d.subVectors(a0, b0);
  const A = u.dot(u);
  const E = w.dot(w);
  const F = w.dot(d);
  const C = u.dot(d);
  const B = u.dot(w);
  const den = A * E - B * B;
  let i = den > 1e-8 ? clamp((B * F - C * E) / den) : 0;
  let j = (B * i + F) / E;
  if (j < 0 || j > 1) {
    j = clamp(j);
    i = clamp((B * j - C) / A);
  }
  p.copy(a0).addScaledVector(u, i);
  q.copy(b0).addScaledVector(w, j);
  return p.distanceTo(q);
}

const hand = new Vector3();
const tip = new Vector3();

/**
 * What the blade meets. `from` and `way` are where the hunter stands and the level way the blow
 * goes; `pos` and `facing` are the monster's.
 */
export function contact(
  blade: Blade,
  from: Vector3,
  way: Vector3,
  pos: Vector3,
  facing: number,
  guards = false,
  slack = SLACK,
  onBlade = false,
): Contact | null {
  const pieces = onBlade ? DRAWN : guards ? GUARDED : BODY;
  const cos = Math.cos(facing);
  const sin = Math.sin(facing);
  // Into the monster's measure.
  const into = ([x, y, z]: V, off: number, out: Vector3) => {
    const lx = x + off;
    const wx = from.x + way.z * lx + way.x * z - pos.x;
    const wz = from.z - way.x * lx + way.z * z - pos.z;
    return out.set(wx * cos - wz * sin, from.y + y - pos.y, wx * sin + wz * cos);
  };
  let best: Piece | null = null;
  let least = Number.POSITIVE_INFINITY;
  const met = new Vector3();
  for (const off of [0, -1, 1, -0.5, 0.5]) {
    into(blade.hand, off * blade.across * 0.4, hand);
    into(blade.tip, off * blade.across, tip);
    for (const piece of pieces) {
      const gap = nearest(hand, tip, s.fromArray(piece.from), e.fromArray(piece.to)) - piece.r;
      if (gap > slack) continue;
      // The middle of the cut counts first, and what the blade meets first on its way.
      let score = Math.max(0, gap) * 2 + Math.abs(off) * 0.2 + hand.distanceTo(p) * 0.4;
      if (piece.part === "log") score += guards ? -3 : Math.abs(q.x) < 1 ? 1.5 : 0.3;
      else if (piece.part === blade.seeks) score -= 0.9;
      if (score >= least) continue;
      least = score;
      best = piece;
      if (onBlade) met.copy(p);
      else {
        met.subVectors(p, q);
        if (met.length() > piece.r) met.setLength(piece.r);
        met.add(q);
      }
    }
  }
  if (!best) return null;
  // A cut through the middle still comes from one side.
  into(blade.hand, 0, hand);
  into(blade.tip, 0, tip);
  const lean = Math.abs(met.x) > 0.12 ? met.x : tip.x - hand.x;
  const side = lean < 0 ? -1 : 1;
  return {
    score: least,
    part: best.part,
    side,
    leg: best.leg ?? -1,
    at: new Vector3(
      pos.x + met.x * cos + met.z * sin,
      pos.y + met.y,
      pos.z - met.x * sin + met.z * cos,
    ),
  };
}

const straight = (b: Blade): Blade => ({ ...b, across: 0 });

/** Where a blow that hit shows. Falls back on where the rules found it. */
export function shown(
  blades: readonly Blade[] | null,
  met: Contact,
  from: Vector3,
  way: Vector3,
  pos: Vector3,
  facing: number,
  guards = false,
): Contact {
  let best: Contact | null = null;
  for (const b of blades ?? []) {
    const c = contact(b, from, way, pos, facing, guards, 1);
    if (c && (!best || c.score! < best.score!)) best = c;
  }
  if (!best || !blades) return met;
  // The point itself lies on the edge, where that is deepest in the drawn body.
  const on = guards ? null : exact(blades.map(straight), from, way, pos, facing, 0.6);
  if (on) best.at.copy(on.at);
  return best;
}

/** How far an exact blade may fall short: about the width of the edge. */
export const EDGE = 0.1;

/** What the blades of an air move meet, with no reach beyond the edge. The place lies on the blade. */
export function exact(
  blades: readonly Blade[],
  from: Vector3,
  way: Vector3,
  pos: Vector3,
  facing: number,
  slack = EDGE,
): Contact | null {
  let best: Contact | null = null;
  for (const b of blades) {
    const c = contact(b, from, way, pos, facing, false, slack, true);
    if (c && (!best || c.score! < best.score!)) best = c;
  }
  return best;
}

const probe = new Vector3();
/**
 * How far from the monster's middle the hunter must stand for these blades to bite into it, coming
 * along `way` at height `y`. Never nearer than `least`.
 */
export function biteAt(
  blades: readonly Blade[],
  way: Vector3,
  y: number,
  pos: Vector3,
  facing: number,
  least: number,
) {
  let leg = 0;
  for (let d = 3.6; d > least; d -= 0.05) {
    probe.copy(pos).addScaledVector(way, -d).setY(y);
    const c = exact(blades, probe, way, pos, facing, -0.1);
    if (!c) continue;
    if (c.part === "body" || c.part === "head") return d;
    leg ||= d;
  }
  return leg || least;
}
