import { Color, Vector3 } from "three";
import type { Move } from "../../sim/weapons";

type V = readonly [number, number, number];
/** Where a hand is and where its weapon points. Written for one side: x points outward, z ahead. */
export interface Key {
  hand: V;
  to: V;
}

/**
 * How one move looks. It is written for a single hand and mirrored for the other, so the same
 * strokes serve a weapon in one hand or in both.
 */
export interface Stroke {
  /** Which of the hands that hold the weapon strike: the leading one, the next, or all. */
  by: "lead" | "next" | "all";
  from: Key;
  /** Where the weapon points halfway through. */
  via: V;
  end: Key;
  /** The body: lean forward and twist at the start and at the end. */
  lean: readonly [number, number];
  twist: readonly [number, number];
  /** Whole turns of the body around its own axis during the move. */
  spin?: number;
  /** How far the whole body tips head first on the way. */
  plunge?: number;
  /** How far the body drops into the blow. */
  sink?: number;
  /** How much longer than the weapon the trail reaches. */
  wide: number;
  tint: Color;
}

const key = (hand: V, to: V): Key => ({ hand, to });
const PALE = new Color(1, 0.86, 0.55);

// The sweeps run mostly across the body, in the plane the camera behind the hunter looks at.

/** The blows of a chain, each its own shape. The last is for the blow that ends it. */
export const CHAIN: readonly Stroke[] = [
  // Down across the body.
  {
    by: "lead",
    from: key([0.6, 0.85, 0.1], [0.55, 0.85, 0.1]),
    via: [-0.5, 0.8, 0.3],
    end: key([-0.25, 0.1, 0.45], [-0.8, -0.55, 0.2]),
    lean: [0.05, 0.35],
    twist: [0.6, -0.7],
    wide: 1.5,
    tint: PALE,
  },
  // Flat across, from the other side.
  {
    by: "next",
    from: key([0.7, 0.3, 0], [1, -0.2, 0]),
    via: [0.1, 0.45, 0.6],
    end: key([-0.3, 0.45, 0.4], [-1, 0.3, 0.1]),
    lean: [0.15, 0.3],
    twist: [0.7, -0.8],
    wide: 1.5,
    tint: PALE,
  },
  // Up and outward.
  {
    by: "all",
    from: key([-0.1, 0.1, 0.4], [-0.7, -0.5, 0.3]),
    via: [0.5, -0.3, 0.5],
    end: key([0.7, 0.8, 0.2], [0.75, 0.65, 0.1]),
    lean: [0.35, 0.05],
    twist: [-0.4, 0.5],
    wide: 1.5,
    tint: PALE,
  },
];
export const FINISH: Stroke = {
  by: "all",
  from: key([0.7, 0.8, 0], [0.8, 0.6, 0]),
  via: [0, 1, 0.3],
  end: key([-0.2, 0.1, 0.5], [-0.8, -0.6, 0.2]),
  lean: [-0.1, 0.5],
  twist: [0.5, -0.5],
  spin: 1,
  sink: 0.12,
  wide: 1.9,
  tint: new Color(1, 0.65, 0.25),
};

export const STROKES: Record<Exclude<Move, "quick">, Stroke> = {
  // High over the head and down in a wide V.
  heavy: {
    by: "all",
    from: key([0.3, 1.1, -0.2], [0.2, 0.9, -0.4]),
    via: [0.95, 0.3, 0.15],
    end: key([0.45, -0.05, 0.5], [0.45, -0.85, 0.25]),
    lean: [-0.35, 0.7],
    twist: [0.42, -0.35],
    sink: 0.25,
    wide: 1.8,
    tint: new Color(1, 0.72, 0.45),
  },
  // The cut that ends a flight in on the cable.
  arrive: {
    by: "all",
    from: key([0.75, 0.7, -0.1], [0.9, 0.4, -0.2]),
    via: [0.2, 0.3, 0.6],
    end: key([-0.2, 0.1, 0.5], [-0.9, -0.4, 0.2]),
    lean: [0.6, 0.5],
    twist: [0.6, -0.6],
    sink: 0.15,
    wide: 1.8,
    tint: new Color(0.6, 0.95, 1),
  },
  // Spread wide like wings.
  pass: {
    by: "all",
    from: key([0.8, 0.55, 0.3], [0.8, 0.2, 0.6]),
    via: [1, 0.1, 0.2],
    end: key([0.85, 0.4, -0.1], [1, 0, -0.2]),
    lean: [0.9, 1.1],
    twist: [0, 0],
    wide: 1.4,
    tint: new Color(0.45, 0.85, 1),
  },
  // Head first, point down.
  dive: {
    by: "all",
    from: key([0.25, 1.05, 0.25], [0.05, 1, 0.15]),
    via: [0.9, 0.4, 0.3],
    end: key([0.6, -0.1, 0.4], [0.8, -0.6, 0.2]),
    lean: [0.5, 0.8],
    plunge: 2.2,
    twist: [0, 0],
    sink: 0.35,
    wide: 1.8,
    tint: new Color(1, 0.3, 0.2),
  },
  // From low behind to high above, turning.
  rise: {
    by: "all",
    from: key([0.5, -0.2, -0.1], [0.5, -0.85, -0.2]),
    via: [1, 0, 0.3],
    end: key([0.45, 1.1, 0.2], [0.45, 0.9, 0.15]),
    lean: [0.4, -0.25],
    twist: [0.5, -0.5],
    spin: 1,
    wide: 1.9,
    tint: new Color(0.5, 1, 0.55),
  },
  // A thrust out of a low turn, opening sideways.
  counter: {
    by: "all",
    from: key([0.5, 0.2, -0.4], [-0.3, 0.3, 1]),
    via: [0.6, 0.5, 0.7],
    end: key([0.75, 0.5, 0.4], [1, 0.2, 0.1]),
    lean: [0.7, 0.8],
    twist: [0.9, -0.6],
    spin: -1,
    sink: 0.2,
    wide: 1.7,
    tint: new Color(0.8, 0.5, 1),
  },
  // Thrown back, arms flung open.
  wrench: {
    by: "all",
    from: key([0.3, 0.5, 0.65], [0.2, 0.3, 1]),
    via: [0.7, 0.6, 0.5],
    end: key([0.85, 0.75, -0.35], [0.85, 0.45, -0.4]),
    lean: [0.3, -0.8],
    twist: [0, 0],
    wide: 1.8,
    tint: new Color(1, 0.9, 0.3),
  },
};

const a = new Vector3(),
  b = new Vector3(),
  m = new Vector3();
/** Where the hand is and where the weapon points at `t` through a stroke, for one side. */
export function along(stroke: Stroke, side: number, t: number, hand: Vector3, to: Vector3) {
  const { from, end, via } = stroke;
  hand.set(side * from.hand[0], from.hand[1], from.hand[2]);
  hand.lerp(a.set(side * end.hand[0], end.hand[1], end.hand[2]), t);
  a.set(side * from.to[0], from.to[1], from.to[2]).normalize();
  b.set(side * end.to[0], end.to[1], end.to[2]).normalize();
  m.set(side * via[0], via[1], via[2]).normalize();
  // A curve that passes through `via` halfway.
  m.multiplyScalar(2).addScaledVector(a, -0.5).addScaledVector(b, -0.5);
  const u = 1 - t;
  to.set(0, 0, 0)
    .addScaledVector(a, u * u)
    .addScaledVector(m, 2 * u * t)
    .addScaledVector(b, t * t)
    .normalize();
}

export function strokeOf(move: Move, index: number, length: number) {
  if (move !== "quick") return STROKES[move];
  return index === length - 1 && length > 1 ? FINISH : CHAIN[index % CHAIN.length];
}

/** Does the hand that holds piece `i` of `count` take part in this stroke? */
export function takesPart(stroke: Stroke, i: number, count: number) {
  if (stroke.by === "all" || count === 1) return true;
  return i === (stroke.by === "lead" ? 0 : 1);
}
