/**
 * The great sword, forged from a giant's plate. Two hands, few blows, and each one drags its
 * bearer along. Blows that land keep the blade swinging; a cleave or a dive lets all of that swing
 * go at once. It breaks cracked armour best. Loose armour gives way under it and has to be heaved
 * up or levered off.
 */
import { Vector3 } from "three";
import { rayBox } from "./boxes";
import type { Act, Moves } from "./moves";
import { T } from "./tuning";
import type { Move } from "./weapons";
import {
  type Arm,
  type Field,
  type Hit,
  nearest,
  strike,
  type Target,
  tearOff,
  type Wield,
  wieldable,
} from "./wield";

export type SwordForm =
  "sweep" | "hew" | "cleave" | "crash" | "reap" | "fall" | "heave" | "wheel" | "lever";

/** The space a blow cuts through. */
export interface Arc {
  reach: number;
  /** Half the angle it covers, in radians. */
  wide: number;
  /** Where the edge starts: 0 on the leading side, a quarter turn above, half a turn opposite. */
  tilt: number;
  /** How far to either side of its plane the broad blade still cuts. */
  thick: number;
  /** -1 runs the same arc backwards. */
  way: 1 | -1;
}

/** How a blow struck from where one stands moves through the world. */
export interface Heft {
  arc: Arc;
  /** Metres the weight drags the body: to the leading side, up, ahead. */
  carry: readonly [number, number, number];
  /** Swing it leaves in the blade when it lands. */
  gains: number;
  /** Seconds lost getting the blade back when it met nothing. */
  miss: number;
}

const UPRIGHT = Math.PI / 2;
const STILL = [0, 0, 0] as const;

export const SWORD: Arm<"sword"> = {
  id: "sword",
  name: "Great sword",
  about: "Forged from a giant's plate. Slow, wide and heavy, and it shatters cracked armour",
  // One blade. The other hand holds the same grip.
  hands: ["right"],
  reach: 11,
  bite: {
    quick: [1, 0.6, 0.3],
    heavy: [0.7, 1.5, 0.4],
    arrive: [1, 0.8, 0.4],
    pass: [0.9, 1.1, 0.5],
    dive: [0.9, 1.4, 0.6],
    rise: [0.4, 0.5, 1.3],
    counter: [1, 1.2, 0.8],
  },
  chain: [
    { cut: 7.5, lands: 0.4, time: 0.75, weight: 0.8 },
    // Comes round out of the first, so it needs less wind-up.
    { cut: 10, lands: 0.3, time: 0.8, weight: 0.95 },
  ],
  window: 0.7,
  heavy: { cut: 10.5, lands: 0.16, time: 0.6, weight: 1, full: 1.1, least: 0.35 },
  arrive: { perMetre: 0.4, weight: 1 },
  pass: { reach: 11, from: 16, perSpeed: 0.32, open: 0.9, far: 34, speed: 38, weight: 1 },
  dive: { cut: 9, lands: 0, time: 1.5, weight: 1, speed: 64, perMetre: 0.7, reach: 12, far: 60 },
  rise: { cut: 6, lands: 0.26, time: 0.7, weight: 0.85, speed: 26 },
  counter: { cut: 8, lands: 0.14, time: 0.6, weight: 1, close: 1.8, far: 36, speed: 56 },
  wrench: { lands: 0.25, time: 0.7, weight: 1, speed: 20 },
};

export type Swung = Exclude<SwordForm, "crash" | "reap" | "lever">;

export const HEFT: Record<Swung, Heft> = {
  // Broad and slanting down, from the leading side across.
  sweep: {
    arc: { reach: 12, wide: 1.5, tilt: 0.5, thick: 4, way: 1 },
    carry: [-3, 0, 1.5],
    gains: 0.4,
    miss: 0.5,
  },
  // Back from high on the other side, steeply down.
  hew: {
    arc: { reach: 13, wide: 1.4, tilt: Math.PI - 1.2, thick: 4, way: 1 },
    carry: [1.5, -1.5, 2.5],
    gains: 0.6,
    miss: 0.6,
  },
  cleave: {
    arc: { reach: 14, wide: 1.4, tilt: UPRIGHT, thick: 4, way: 1 },
    carry: [0, -2, 3.5],
    gains: 0,
    miss: 0.9,
  },
  // It breaks everything around where it lands.
  fall: {
    arc: { reach: 14, wide: Math.PI, tilt: 0, thick: 10, way: 1 },
    carry: STILL,
    gains: 0,
    miss: 0.8,
  },
  heave: {
    arc: { reach: 12, wide: 1.2, tilt: UPRIGHT, thick: 3, way: -1 },
    carry: STILL,
    gains: 0,
    miss: 0,
  },
  wheel: {
    arc: { reach: 11, wide: Math.PI, tilt: 0.1, thick: 3, way: 1 },
    carry: [0, 0, 3],
    gains: 0.5,
    miss: 0.5,
  },
};

export const SWING = {
  /** What coming in on the cable, or reaping past in flight, leaves in the blade. */
  flown: 0.5,
  /** Seconds the blade keeps its swing after a blow, and what it loses each second after that. */
  keeps: 0.6,
  fades: 0.8,
  /** With full swing a cleave cuts this much more and winds up in this share of the time. */
  cleave: 1.7,
  quicker: 0.55,
  /** With full swing a dive cuts this much more. */
  fall: 1.4,
  /** Share of the cut that each further target in the arc takes. */
  through: 0.5,
  /** A blow that meets nothing drags the body on this many times as hard. */
  overreach: 2,
};

const FORMS: Record<Exclude<Move, "quick">, SwordForm> = {
  heavy: "cleave",
  arrive: "crash",
  pass: "reap",
  dive: "fall",
  rise: "heave",
  counter: "wheel",
  wrench: "lever",
};
export const swordForm = (move: Move, index = 0): SwordForm =>
  move === "quick" ? (index === 0 ? "sweep" : "hew") : FORMS[move];

const heftOf = (form: SwordForm): Heft | null =>
  form === "crash" || form === "reap" || form === "lever" ? null : HEFT[form];

/** Seconds a cleave takes to wind up with this much swing in the blade. */
export const windUp = (swing: number) =>
  T.moves.hold + (SWORD.heavy.full - T.moves.hold) * (1 - (1 - SWING.quicker) * swing);

/** What letting `swing` go multiplies a blow by. */
export const release = (form: SwordForm, swing: number) =>
  form === "cleave" ? 1 + SWING.cleave * swing : form === "fall" ? 1 + SWING.fall * swing : 1;

// ---------------------------------------------------------------- the arc

const UP = new Vector3(0, 1, 0);
const ahead = new Vector3();
const side = new Vector3();
const normal = new Vector3();
const rel = new Vector3();
const ray = new Vector3();
const spot = new Vector3();
const start = new Vector3();
const SLAB = [0, 0.5, -0.5, 1, -1];

export interface Swept<P> {
  target: P;
  at: Vector3;
  /** When the edge gets there, 0 at the start of the arc and 1 at its end. */
  order: number;
}

/**
 * Everything an arc cuts through, in the order the edge meets it. `from` is the hunter, `look`
 * the middle of the arc. Large armour counts when any part of the arc crosses it.
 */
export function swept<P extends Target>(
  from: Vector3,
  look: Vector3,
  arc: Arc,
  targets: readonly P[],
): Swept<P>[] {
  ahead.copy(look).normalize();
  side.crossVectors(ahead, UP);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  // `side` points to where the edge starts.
  normal.crossVectors(side, ahead).normalize();
  side.multiplyScalar(Math.cos(arc.tilt)).addScaledVector(normal, Math.sin(arc.tilt));
  side.multiplyScalar(arc.way);
  normal.crossVectors(side, ahead).normalize();
  const found: Swept<P>[] = [];
  const orderOf = (angle: number) => Math.max(0, Math.min(1, 0.5 - angle / (2 * arc.wide)));
  for (const target of targets) {
    if (target.broken) continue;
    nearest(target.box, from, spot);
    rel.subVectors(spot, from);
    const d = rel.length();
    if (d > arc.reach) continue;
    const off = Math.abs(rel.dot(normal));
    const angle = Math.atan2(rel.dot(side), rel.dot(ahead));
    if (d < 1e-3 || (off <= arc.thick && Math.abs(angle) <= arc.wide)) {
      found.push({ target, at: spot.clone(), order: orderOf(angle) });
      continue;
    }
    // Its nearest point lies outside: feel along the arc, and beside it, for another part.
    const steps = Math.max(2, Math.ceil((2 * arc.wide) / 0.2));
    search: for (let i = 0; i <= steps; i++) {
      const a = arc.wide - (2 * arc.wide * i) / steps;
      ray.copy(ahead).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
      for (const k of SLAB) {
        start.copy(from).addScaledVector(normal, k * arc.thick);
        const t = rayBox(start, ray, target.box, arc.reach);
        if (t < 0) continue;
        found.push({ target, at: start.clone().addScaledVector(ray, t), order: orderOf(a) });
        break search;
      }
    }
  }
  return found.sort((m, n) => m.order - n.order);
}

// ---------------------------------------------------------------- carried along

/** How much of the carry is done at `t` through the stretch around the landing. */
const eased = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Seconds after landing in which the weight still drags. */
const RUN_OUT = 0.4;

/**
 * The speed at which the blade drags the body in this step, in the hunter's own frame: x to the
 * leading side, y up, z ahead. It gathers before the blow lands and runs out after it. When
 * nothing stopped the blade, the rest of the way is longer.
 */
export function carried(act: Act, heft: Heft, missed: boolean, dt: number, out: Vector3) {
  const [x, y, z] = heft.carry;
  const start = act.lands * 0.5;
  // Over before the blow is, also when a miss made the blow longer.
  const end = Math.min(act.lands + RUN_OUT, act.time - (missed ? heft.miss : 0) - 2 * dt);
  const span = Math.max(dt, end - start);
  const done = (age: number) => eased((age - start) / span);
  const k = ((done(act.age) - done(act.age - dt)) / dt) * (missed ? SWING.overreach : 1);
  return out.set(x * k, y * k, z * k);
}

/**
 * The drag in the world, along the face the hunter stands or clings on. On a wall there is no
 * way ahead, so that part follows the swing across, or down when the blow falls straight.
 */
export function carriedOn(local: Vector3, look: Vector3, face: Vector3, out: Vector3) {
  const isFloor = Math.abs(face.y) > 0.7;
  if (isFloor) {
    ahead.copy(look).addScaledVector(face, -look.dot(face));
    if (ahead.lengthSq() < 1e-4) return out.set(0, 0, 0);
    ahead.normalize();
    side.crossVectors(ahead, face).normalize();
    return out.copy(side).multiplyScalar(local.x).addScaledVector(ahead, local.z);
  }
  normal.copy(UP).addScaledVector(face, -face.y).normalize();
  side.crossVectors(normal, face).normalize();
  const across = local.x + Math.sign(local.x) * local.z;
  const up = local.y - (local.x === 0 ? local.z * 0.5 : 0);
  return out.copy(side).multiplyScalar(across).addScaledVector(normal, up);
}

// ---------------------------------------------------------------- in hand

export class Sword<P extends Target = Target> implements Wield<P> {
  form: SwordForm = "sweep";
  /** How much swing is in the blade, 0 to 1. */
  swing = 0;
  /** The last blow met nothing. */
  hasMissed = false;
  private since = 99;
  /** Its own copy, because the swing in the blade changes how long a cleave takes to wind up. */
  private readonly own: Arm<"sword"> = { ...SWORD, heavy: { ...SWORD.heavy } };

  constructor(readonly moves: Moves) {
    moves.cutter = wieldable(this.own);
  }

  step(strike: boolean, leap: boolean, f: Field<P>, dt: number) {
    const { moves } = this;
    // A blow under way and a wind-up keep the swing. Standing about loses it.
    if (!moves.act && moves.charge === 0) {
      this.since += dt;
      if (this.since > SWING.keeps) this.swing = Math.max(0, this.swing - SWING.fades * dt);
    }
    if (moves.charge === 0) this.own.heavy.full = windUp(this.swing);
    const landed = moves.step(strike, leap, f.stance, dt);
    if (moves.started) {
      this.form = swordForm(moves.started.move, moves.started.index);
      this.hasMissed = false;
    }
    return landed;
  }

  arrive(drop = 0) {
    return this.moves.arrive(drop);
  }

  kick() {
    const act = this.moves.kick();
    if (act) this.form = "lever";
    return act;
  }

  /** Knocked away: the swing is gone. */
  drop() {
    this.moves.drop();
    this.swing = 0;
  }

  meets(act: Act, f: Field<P>, targets: readonly P[], aimed: P | null = f.near) {
    const first = aimed && !aimed.broken ? [aimed] : [];
    const heft = heftOf(swordForm(act.move, act.index));
    if (!heft) return first;
    // Centred on what is foremost, so that the arc runs true from beside a plate too.
    const look = aimed ? nearest(aimed.box, f.eye, new Vector3()).sub(f.eye) : f.look.clone();
    if (look.lengthSq() < 1e-4) look.copy(f.look);
    const rest = swept(f.eye, look, heft.arc, targets).map((s) => s.target);
    return [...first, ...rest.filter((t) => t !== aimed)];
  }

  /** `isStopped`: the blade struck something solid that is no armour, such as a head. */
  land(act: Act, targets: readonly P[], isStopped = false): Hit<P>[] {
    const form = swordForm(act.move, act.index);
    const heft = heftOf(form);
    const live = targets.filter((t) => !t.broken);
    if (!heft) return live.slice(0, 1).map((t) => tearOff(t, form, act.weight));
    if (live.length === 0) {
      if (isStopped || heft.miss === 0) return [];
      // Nothing stopped the weight. It swings on, and getting it back takes time.
      this.hasMissed = true;
      this.swing = 0;
      act.time += heft.miss;
      return [];
    }
    const more = release(form, this.swing);
    if (more > 1) {
      this.swing = 0;
      act.weight = 1;
    }
    this.gain(heft.gains);
    return live.map((t, i) =>
      this.cut(t, form, act.move, act.cut * more * (i === 0 ? 1 : SWING.through), act.weight),
    );
  }

  pass(target: P, speed: number) {
    this.form = "reap";
    this.gain(SWING.flown);
    return this.cut(target, "reap", "pass", this.moves.passCut(speed), SWORD.pass.weight);
  }

  come(target: P) {
    this.form = "crash";
    this.gain(SWING.flown);
    return this.cut(target, "crash", "arrive", this.moves.arriveCut(), SWORD.arrive.weight);
  }

  /** How fast the blade drags the body in this step, in the hunter's frame. */
  carry(dt: number, out: Vector3) {
    const { act } = this.moves;
    const heft = act && !act.isCarried ? heftOf(swordForm(act.move, act.index)) : null;
    return act && heft ? carried(act, heft, this.hasMissed, dt, out) : out.set(0, 0, 0);
  }

  private gain(swing: number) {
    this.since = 0;
    this.swing = Math.min(1, this.swing + swing);
  }
  /** Too broad to open a seam, and heavy enough to split one that another hunter opened. */
  private cut(t: P, form: SwordForm, move: Move, cut: number, weight: number): Hit<P> {
    return strike(t, form, move, cut, weight, SWORD.bite);
  }
}
