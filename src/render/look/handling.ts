import { Color, Vector3 } from "three";
import type { LanceForm } from "../../sim/lance";
import type { SwordForm } from "../../sim/sword";
import { along, type Key, type Stroke } from "./strokes";

type V = readonly [number, number, number];

/**
 * How the sword and the lance are handled. Both are one piece in two hands: `hand` in a stroke is
 * the leading hand on the model's `grip`, and the other hand sits on its `grip2`.
 */
export interface Handling extends Stroke {
  /** The pose in a few words, for whoever animates it. */
  pose: string;
  /** The trail it leaves: a swept arc, a straight streak, or a ring around the impact. */
  shape: "sweep" | "line" | "ring";
  /** Which hands hold on. */
  grip: "both" | "lead" | "none";
  /** Where the second hand holds when that is not `grip2`, in metres from the first. */
  hold?: number;
  /** Where the feet are: planted wide, stepping in, tucked up, or braced against the armour. */
  feet: "wide" | "step" | "tuck" | "brace";
  /** Seconds to draw back into `from`, and seconds the cut itself takes. */
  draw: number;
  sweep: number;
  /** How heavy it looks, 0 to 1. */
  heft: number;
  /** Seconds the picture stops on impact, and how hard the camera is bumped. */
  stop: number;
  bump: number;
  /** How far the weapon runs on past `end` and settles back, as a share of the stroke. */
  settle: number;
  /** Where the hands pass halfway, when that is not straight between start and end. */
  over?: V;
  /** The same stroke for someone who clings to a wall, with little room ahead. */
  wall?: Pick<Stroke, "from" | "via" | "end"> & { over?: V };
}

/** Measures of a model in metres along its length from `grip`. */
export interface Measures {
  tip: number;
  butt: number;
  grip2: number;
  width: number;
}

/** From boot to crown, and how many times that the great sword is from pommel to tip. */
export const HUNTER_HEIGHT = 1.9;
export const SWORD_LENGTH = 1.25 * HUNTER_HEIGHT;

/** The measures of a model scaled so that pommel to tip is `length`. */
export function fitted(m: Measures, length = SWORD_LENGTH) {
  const scale = length / (m.tip - m.butt);
  const measures: Measures = {
    tip: m.tip * scale,
    butt: m.butt * scale,
    grip2: m.grip2 * scale,
    width: m.width * scale,
  };
  return { scale, measures };
}

/** Measures of the first level of each model, the sword at the size it is held. */
export const MEASURES: { sword: Measures; lance: Measures } = {
  sword: fitted({ tip: 1.365, butt: -0.374, grip2: -0.218, width: 0.334 }).measures,
  lance: { tip: 1.435, butt: -0.81, grip2: 0.286, width: 0.1 },
};

const key = (hand: V, to: V): Key => ({ hand, to });
const BRONZE = new Color(1, 0.7, 0.35);
const COPPER = new Color(1, 0.45, 0.12);
const EMBER = new Color(1, 0.42, 0.18);
const PATINA = new Color(0.45, 0.95, 0.8);
const STEEL = new Color(0.75, 0.88, 1);
const GOLD = new Color(1, 0.9, 0.4);

type Given = Omit<Handling, "by" | "stop" | "bump" | "grip" | "settle" | "via"> &
  Partial<Pick<Handling, "grip" | "settle" | "via" | "stop" | "bump">>;

const handling = (g: Given): Handling => {
  const [p, q] = [g.from.to, g.end.to];
  return {
    by: "all",
    grip: "both",
    settle: g.heft * 0.12,
    via: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2 + 0.01],
    stop: 0.02 + 0.13 * g.heft * g.heft,
    bump: 0.1 + 0.8 * g.heft,
    ...g,
  };
};

/** Held ready between blows. */
export const READY: Record<"sword" | "lance", { stand: Key; wall: Key; fly: Key }> = {
  // Blade over the shoulder, leaning out so that it shows from behind; in flight trailing behind.
  sword: {
    stand: key([0.2, 0.56, 0.27], [0.42, 0.8, -0.43]),
    wall: key([0.22, 0.56, 0.24], [0.55, 0.8, -0.24]),
    fly: key([0.3, 0.12, 0.12], [0.55, -0.55, -0.62]),
  },
  lance: {
    stand: key([0.22, 0.05, 0.05], [-0.15, 0.45, 0.9]),
    wall: key([0.25, 0.1, 0.15], [-0.2, 0.9, 0.35]),
    fly: key([0.25, 0.15, -0.1], [0, 0.05, 1]),
  },
};

export const SWORD_LOOK: Record<SwordForm, Handling> = {
  sweep: handling({
    pose: "Hips coiled away, blade high behind the shoulder, then hauled down across the body",
    shape: "sweep",
    from: key([0.3, 0.62, 0.12], [0.8, 0.5, -0.35]),
    via: [0.15, 0.25, 1],
    over: [0.05, 0.45, 0.48],
    end: key([-0.22, 0.22, 0.36], [-0.9, -0.35, 0.2]),
    // On a wall the same cut runs across the face, where the camera behind sees all of it.
    wall: {
      from: key([0.28, 0.68, 0.22], [0.85, 0.52, -0.1]),
      via: [0.1, 0.97, 0.22],
      over: [0.02, 0.72, 0.42],
      end: key([-0.22, 0.36, 0.34], [-0.92, -0.38, 0.1]),
    },
    lean: [0.05, 0.4],
    twist: [1.0, -1.0],
    sink: 0.15,
    feet: "wide",
    draw: 0.3,
    sweep: 0.24,
    heft: 0.75,
    wide: 2.1,
    tint: COPPER,
  }),
  hew: handling({
    pose: "Carried round by the first blow, up over the far shoulder and down across",
    shape: "sweep",
    from: key([-0.26, 0.8, 0.16], [-0.6, 0.72, -0.3]),
    via: [0.1, 0.55, 0.85],
    over: [0.05, 0.7, 0.5],
    end: key([0.24, 0.12, 0.38], [0.7, -0.6, 0.4]),
    wall: {
      from: key([-0.24, 0.7, 0.28], [-0.9, 0.42, 0.05]),
      via: [0.25, 0.95, 0.22],
      over: [0.08, 0.74, 0.44],
      end: key([0.24, 0.3, 0.34], [0.85, -0.52, 0.1]),
    },
    lean: [-0.15, 0.6],
    twist: [-0.9, 0.8],
    sink: 0.22,
    feet: "step",
    draw: 0.24,
    sweep: 0.22,
    heft: 0.85,
    wide: 2.2,
    tint: COPPER,
  }),
  cleave: handling({
    pose: "Arched back with the blade hanging behind, then the whole body folds over the cut",
    shape: "sweep",
    from: key([0.2, 0.95, 0.0], [0.35, 0.5, -0.8]),
    via: [0.35, 0.9, 0.3],
    over: [0.3, 0.85, 0.35],
    end: key([0.08, 0.05, 0.5], [0.25, -0.6, 0.75]),
    wall: {
      from: key([0.22, 0.92, 0.05], [0.5, 0.82, -0.3]),
      via: [0.95, -0.1, 0.25],
      over: [0.36, 0.6, 0.3],
      end: key([0.16, 0.2, 0.38], [0.45, -0.88, 0.15]),
    },
    lean: [-0.45, 0.8],
    twist: [0.25, -0.15],
    sink: 0.32,
    feet: "step",
    draw: 0.1,
    sweep: 0.2,
    heft: 1,
    settle: 0.05,
    wide: 2.6,
    tint: new Color(1, 0.26, 0.08),
  }),
  crash: handling({
    pose: "Flies in shoulder first with the blade cocked, and slams it across on contact",
    shape: "sweep",
    from: key([0.3, 0.62, 0.2], [0.8, 0.55, -0.25]),
    via: [0.2, 0.3, 0.9],
    over: [0.05, 0.45, 0.55],
    end: key([-0.2, 0.25, 0.42], [-0.85, -0.45, 0.25]),
    wall: {
      from: key([0.28, 0.72, 0.24], [0.75, 0.66, -0.05]),
      via: [0, 0.97, 0.22],
      over: [0.02, 0.72, 0.42],
      end: key([-0.22, 0.36, 0.34], [-0.85, -0.52, 0.1]),
    },
    lean: [0.3, 0.35],
    twist: [0.8, -0.8],
    sink: 0.25,
    feet: "brace",
    draw: 0.05,
    sweep: 0.2,
    heft: 0.9,
    wide: 2.2,
    tint: COPPER,
  }),
  reap: handling({
    pose: "Leaning out of the flight, blade held level to one side and dragged through",
    shape: "sweep",
    from: key([0.3, 0.4, 0.38], [0.8, 0.1, 0.6]),
    via: [1, 0.05, 0.1],
    over: [0.36, 0.4, 0.3],
    end: key([0.34, 0.38, 0.2], [0.9, -0.15, -0.4]),
    lean: [0.35, 0.4],
    twist: [0.4, 0.8],
    feet: "tuck",
    draw: 0.1,
    sweep: 0.35,
    heft: 0.8,
    wide: 2.2,
    tint: COPPER,
  }),
  fall: handling({
    pose: "Turns over once with the blade high, drops behind its point and kneels into the impact",
    shape: "ring",
    from: key([0.18, 0.98, 0.2], [0.3, 0.95, -0.1]),
    via: [0.8, 0.2, 0.55],
    over: [0.35, 0.65, 0.4],
    end: key([0.2, 0.3, 0.45], [0.3, -0.93, 0.2]),
    wall: {
      from: key([0.18, 0.98, 0.16], [0.3, 0.95, -0.1]),
      via: [0.95, 0.2, 0.15],
      over: [0.38, 0.65, 0.22],
      end: key([0.22, 0.3, 0.3], [0.35, -0.93, 0.1]),
    },
    lean: [-0.3, 0.75],
    twist: [0, 0],
    plunge: 0.5,
    sink: 0.4,
    feet: "wide",
    draw: 0.15,
    sweep: 0.2,
    heft: 1,
    stop: 0.26,
    bump: 1.4,
    settle: 0.03,
    wide: 3.2,
    tint: new Color(1, 0.26, 0.08),
  }),
  heave: handling({
    pose: "Crouched over the low blade, then thrown upward after it",
    shape: "sweep",
    from: key([0.22, 0.15, 0.3], [0.6, -0.78, -0.15]),
    via: [0.95, 0.1, 0.3],
    over: [0.36, 0.5, 0.3],
    end: key([0.18, 0.95, 0.2], [0.3, 0.95, 0.05]),
    lean: [0.5, -0.25],
    twist: [0.4, -0.2],
    feet: "tuck",
    draw: 0.12,
    sweep: 0.3,
    heft: 0.7,
    wide: 2.1,
    tint: PATINA,
  }),
  wheel: handling({
    pose: "Spins once around out of the dodge, the blade at full stretch",
    shape: "ring",
    from: key([0.3, 0.4, 0.2], [1, 0.05, -0.1]),
    via: [0.85, 0.1, 0.5],
    end: key([0.05, 0.35, 0.42], [-0.5, 0, 0.86]),
    wall: {
      from: key([0.28, 0.55, 0.26], [1, 0.1, 0.05]),
      via: [0, 0.97, 0.22],
      over: [0, 0.72, 0.42],
      end: key([-0.22, 0.42, 0.34], [-0.95, -0.3, 0.1]),
    },
    lean: [0.4, 0.45],
    twist: [0.8, -0.6],
    spin: 1,
    sink: 0.2,
    feet: "wide",
    draw: 0.05,
    sweep: 0.28,
    heft: 0.85,
    wide: 2.3,
    tint: PATINA,
  }),
  lever: handling({
    pose: "Point wedged under the edge, both arms bear down on the grip and the body kicks away",
    shape: "sweep",
    from: key([0.2, 0.62, 0.45], [0.6, -0.6, 0.5]),
    via: [0.9, 0.05, 0.4],
    over: [0.3, 0.45, 0.4],
    end: key([0.2, 0.35, 0.3], [0.6, 0.75, 0.25]),
    lean: [0.45, -0.6],
    twist: [0, 0],
    feet: "brace",
    draw: 0.15,
    sweep: 0.2,
    heft: 0.9,
    wide: 1.6,
    tint: GOLD,
  }),
};

/** After a miss the blade runs on and the body stumbles after it. */
export const SWORD_MISS = { overshoot: 0.2, stumble: 0.5, lean: 0.4 };

const thrust = (g: Omit<Given, "shape" | "wide" | "tint"> & Partial<Given>) =>
  handling({ shape: "line", wide: 1.1, tint: STEEL, settle: 0.02, ...g });

export const LANCE_LOOK: Record<LanceForm, Handling> = {
  jab: thrust({
    pose: "Side on, rear hand at the hip, a short straight stab",
    from: key([0.25, 0.2, -0.2], [-0.1, 0.1, 1]),
    end: key([0.1, 0.3, 0.4], [-0.05, 0.05, 1]),
    lean: [0.1, 0.4],
    twist: [0.7, 0.2],
    feet: "step",
    draw: 0.05,
    sweep: 0.08,
    heft: 0.25,
  }),
  bore: thrust({
    pose: "Drawn far back, then a long lunge that rolls the point in",
    from: key([0.3, 0.35, -0.35], [-0.1, 0, 1]),
    end: key([0.05, 0.35, 0.5], [0, 0, 1]),
    lean: [-0.1, 0.65],
    twist: [1, -0.3],
    sink: 0.12,
    feet: "step",
    draw: 0.1,
    sweep: 0.1,
    heft: 0.5,
    wide: 1.4,
    tint: GOLD,
  }),
  pin: thrust({
    pose: "Raised overhead in both fists and driven down into the armour, then let go",
    from: key([0.1, 0.95, -0.1], [0, -0.5, 0.85]),
    end: key([0.05, 0.3, 0.45], [0, -0.6, 0.8]),
    lean: [-0.3, 0.75],
    twist: [0.3, 0],
    sink: 0.25,
    feet: "brace",
    draw: 0.05,
    sweep: 0.1,
    heft: 0.8,
    wide: 1.4,
    tint: GOLD,
  }),
  charge: thrust({
    pose: "Laid level under the arm, the body stretched out behind the point",
    from: key([0.2, 0.25, -0.25], [0, 0, 1]),
    end: key([0.1, 0.3, 0.45], [0, 0, 1]),
    lean: [1.1, 0.6],
    twist: [0.4, 0],
    sink: 0.15,
    feet: "brace",
    draw: 0.05,
    sweep: 0.1,
    heft: 0.65,
    wide: 1.5,
  }),
  throw: thrust({
    pose: "One hand, arm cocked behind the ear, the other pointing; the lance leaves at full stretch",
    grip: "lead",
    from: key([0.4, 0.8, -0.4], [-0.1, 0.1, 1]),
    end: key([0.15, 0.6, 0.6], [-0.05, 0, 1]),
    lean: [-0.4, 0.6],
    twist: [1.1, -0.7],
    feet: "tuck",
    draw: 0.06,
    sweep: 0.1,
    heft: 0.6,
    stop: 0.05,
    wide: 1.6,
  }),
  plunge: thrust({
    pose: "Feet first behind the downward point, landing astride the shaft",
    from: key([0.1, 0.7, 0.3], [0, -1, 0.2]),
    end: key([0.05, 0.15, 0.35], [0, -1, 0.25]),
    lean: [0.2, 0.7],
    twist: [0, 0],
    plunge: 0.8,
    sink: 0.35,
    feet: "brace",
    draw: 0.05,
    sweep: 0.1,
    heft: 0.9,
    wide: 1.6,
    tint: GOLD,
  }),
  vault: handling({
    pose: "Point planted low ahead, hanging from the bending shaft, legs swung up and over",
    shape: "sweep",
    from: key([0.1, 0.6, 0.3], [0, -0.7, 0.7]),
    via: [0, -1, 0.1],
    end: key([0.1, 0.5, 0.1], [0, -0.8, -0.6]),
    lean: [0.5, -0.5],
    twist: [0.3, -0.3],
    feet: "tuck",
    draw: 0.12,
    sweep: 0.3,
    heft: 0.35,
    stop: 0,
    wide: 1,
    tint: PATINA,
  }),
  lunge: thrust({
    pose: "Low out of the dodge and one long straight drive",
    from: key([0.3, 0.1, -0.35], [-0.15, 0.15, 1]),
    end: key([0.05, 0.35, 0.55], [0, 0.1, 1]),
    lean: [0.8, 0.7],
    twist: [0.9, -0.2],
    sink: 0.2,
    feet: "step",
    draw: 0.03,
    sweep: 0.08,
    heft: 0.65,
    wide: 1.5,
    tint: PATINA,
  }),
  wrench: handling({
    pose: "Shaft slid under the loose edge and heaved up as the feet push off",
    shape: "sweep",
    from: key([0.1, 0.55, 0.3], [0, -0.4, 0.9]),
    end: key([0.1, 0.3, 0], [0, 0.55, 0.8]),
    lean: [0.4, -0.4],
    twist: [0.2, 0],
    feet: "brace",
    draw: 0.08,
    sweep: 0.15,
    heft: 0.8,
    wide: 1.2,
    tint: GOLD,
  }),
  rock: handling({
    pose: "Both hands on the stuck shaft, feet on the armour, hauling it from side to side",
    shape: "sweep",
    hold: 0.15,
    from: key([0.2, 0.4, 0.3], [-0.3, 0, 1]),
    end: key([-0.2, 0.4, 0.3], [0.3, 0, 1]),
    lean: [0.1, 0],
    twist: [0.5, -0.5],
    feet: "brace",
    draw: 0.08,
    sweep: 0.14,
    heft: 0.5,
    settle: 0.2,
    wide: 0.8,
    tint: BRONZE,
  }),
  twist: handling({
    pose: "Hangs the whole weight on the end of the shaft and wrings it round",
    shape: "ring",
    hold: 0.15,
    from: key([0.15, 0.6, 0.3], [-0.25, -0.3, 1]),
    via: [0, 0.3, 1],
    end: key([-0.1, 0.25, 0.3], [0.2, 0.35, 1]),
    lean: [0.2, -0.2],
    twist: [0.5, -0.5],
    sink: 0.2,
    feet: "brace",
    draw: 0.08,
    sweep: 0.2,
    heft: 0.75,
    wide: 1,
    tint: EMBER,
  }),
  stamp: thrust({
    pose: "Comes down boots first on the butt of the shaft",
    grip: "none",
    from: key([0.3, 0.7, 0.1], [0, -1, 0.3]),
    end: key([0.3, 0.3, 0.2], [0, -1, 0.3]),
    lean: [0.3, 0.6],
    twist: [0, 0],
    sink: 0.35,
    feet: "brace",
    draw: 0.04,
    sweep: 0.1,
    heft: 0.8,
    tint: EMBER,
  }),
  kick: handling({
    pose: "Swings in on one arm and drives both heels in beside the shaft",
    shape: "sweep",
    grip: "lead",
    from: key([0.2, 0.8, 0.3], [0, 0.2, 1]),
    end: key([0.2, 0.5, 0.2], [0, 0.1, 1]),
    lean: [0.3, -0.6],
    twist: [0.6, -0.3],
    feet: "brace",
    draw: 0.04,
    sweep: 0.14,
    heft: 0.65,
    wide: 1,
    tint: PATINA,
  }),
  pull: thrust({
    pose: "One boot against the armour, a sharp tug back over the shoulder, lance free in hand",
    from: key([0.05, 0.35, 0.35], [0, -0.1, 1]),
    end: key([0.25, 0.5, -0.25], [-0.1, 0.3, 1]),
    lean: [0.4, -0.3],
    twist: [-0.2, 0.7],
    feet: "brace",
    draw: 0.1,
    sweep: 0.12,
    heft: 0.85,
    settle: 0.1,
    wide: 1.4,
    tint: GOLD,
  }),
};

/** How a stuck lance shows its state: it stands deeper, rattles more, and its split glows. */
export function stuckLook(seat: number, split: number) {
  return {
    /** Metres of the point hidden in the armour. */
    sunk: 0.25 + 0.45 * seat,
    /** Radians the shaft shakes. */
    rattle: 0.02 + 0.16 * (1 - seat),
    /** Metres the glowing split reaches from the point. */
    split: Math.min(6, 0.6 + Math.sqrt(Math.max(0, split)) * 1.1),
  };
}

/**
 * How far through its cut a handling is at `age`, for a blow that lands at `lands`. `before` is
 * the share of the cut's time that passes until then.
 */
export function progress(h: Handling, age: number, lands: number, before = 0.6) {
  const t = (age - lands + h.sweep * before) / h.sweep;
  if (t <= 0) return 0;
  // Heavy weapons gather speed into the cut.
  if (t < 1) return t ** (1 + h.heft);
  const after = (t - 1) * h.sweep;
  return 1 + h.settle * Math.sin(Math.min(1, after / 0.3) * Math.PI);
}

const dir = new Vector3();

/** Both hands at `t` through a stroke. The second sits further along the same weapon. */
export function grips(
  h: Handling,
  m: Measures,
  side: number,
  t: number,
  lead: Vector3,
  other: Vector3,
  to: Vector3 = dir,
) {
  along(h, side, t, lead, to);
  return other.copy(lead).addScaledVector(to, h.hold ?? m.grip2);
}

/** The size of the arc: radians the weapon turns through, and metres its point travels. */
export function arcOf(h: Handling, m: Measures) {
  const hand = new Vector3();
  const to = new Vector3();
  const was = new Vector3();
  const tip = new Vector3();
  const before = new Vector3();
  let turn = 0;
  let travel = 0;
  for (let i = 0; i <= 24; i++) {
    along(h, 1, i / 24, hand, to);
    tip.copy(hand).addScaledVector(to, m.tip);
    if (i > 0) {
      turn += was.angleTo(to);
      travel += before.distanceTo(tip);
    }
    was.copy(to);
    before.copy(tip);
  }
  return { turn: turn + Math.abs(h.spin ?? 0) * Math.PI * 2, travel };
}
