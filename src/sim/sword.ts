/**
 * The great sword, forged from a giant's plate. Two hands, few blows, and each one drags its
 * bearer along. Blows that land keep the blade swinging; a cleave or a dive lets all of that swing
 * go at once. It breaks cracked armour best. Loose armour gives way under it and has to be heaved
 * up or levered off.
 */
import { Vector3 } from "three";
import { rayBox } from "./boxes";
import type { Act, Moves } from "./moves";
import type { Cutter, Move } from "./weapons";
import { type Field, type Hit, nearest, strike, type Target, tearOff, type Wield } from "./wield";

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

export const SWORD: Cutter = {
  id: "sword",
  name: "Great sword",
  about: "Forged from a giant's plate. Slow, wide and heavy, and it shatters cracked armour",
  // One blade. The other hand holds the same grip.
  hands: ["right"],
  reach: 11,
  bite: {
    quick: [1, 0.6, 0.3],
    heavy: [0.75, 1.4, 0.4],
    arrive: [1, 0.8, 0.4],
    pass: [0.9, 1.1, 0.5],
    dive: [1, 1.3, 0.7],
    rise: [0.4, 0.5, 1.3],
    counter: [1, 1.2, 0.8],
  },
  chain: [
    { cut: 9, lands: 0.5, time: 1, weight: 0.9 },
    // Comes round out of the first, so it needs a little less wind-up.
    { cut: 12, lands: 0.42, time: 1.05, weight: 1 },
  ],
  window: 0.8,
  buffer: 0.75,
  heavy: { cut: 10, lands: 0.22, time: 0.85, weight: 1, full: 1.3, least: 0.35 },
  arrive: { perMetre: 0.4, weight: 1 },
  pass: { reach: 11, from: 16, perSpeed: 0.36, open: 0.9, far: 34, speed: 38, weight: 1 },
  dive: { cut: 6, lands: 0, time: 1.3, weight: 1, speed: 70, perMetre: 0.8, reach: 12, far: 120 },
  rise: { cut: 6, lands: 0.3, time: 0.75, weight: 0.9, speed: 26 },
  counter: { cut: 9, lands: 0.2, time: 0.75, weight: 1, close: 1.8, far: 36, speed: 56 },
  wrench: { lands: 0.3, time: 0.8, weight: 1, speed: 20 },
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
    arc: { reach: 13, wide: 1.6, tilt: Math.PI - 1.2, thick: 4, way: 1 },
    carry: [1.5, -1.5, 2.5],
    gains: 0.6,
    miss: 0.6,
  },
  cleave: {
    arc: { reach: 14, wide: 1.6, tilt: UPRIGHT, thick: 4, way: 1 },
    carry: [0, -2, 3.5],
    gains: 0,
    miss: 0.9,
  },
  // It breaks what is around where it lands.
  fall: {
    arc: { reach: 12, wide: Math.PI, tilt: 0, thick: 8, way: 1 },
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
  keeps: 0.9,
  fades: 0.6,
  /** In flight and on the cable it keeps it this many times as long. */
  aloft: 4,
  /** With full swing a cleave cuts this much more and winds up in this share of the time. */
  cleave: 1.6,
  quicker: 0.6,
  /** What full swing adds to a fall, from whatever height. */
  fall: 20,
  /** Share of the cut that each further target in the arc takes. */
  through: 0.35,
  /** A blow that meets nothing drags the body on this many times as hard. */
  overreach: 2,
};

/**
 * The beat of the blade. The next blow wants its press while the blade comes round, near the end
 * of the follow-through. Seconds from that end.
 */
export const BEAT = {
  early: 0.22,
  late: 0.3,
  /** Over this many seconds outside the beat the timing falls off to nothing. */
  slack: 0.3,
  /** What a blow out of time keeps of its cut and of the swing it would gain. */
  cut: 0.6,
  gain: 0.15,
  /** What a blow in time adds to its cut. */
  true: 1.25,
};

/** Letting a cleave go at the top of its wind-up. Held longer, the weight sags. */
export const PEAK = {
  /** The top is reached at this share of the wind-up, and nears from `nears` on. */
  from: 0.92,
  nears: 0.7,
  /** Seconds the top lasts, and seconds over which it sags after that. */
  lasts: 0.35,
  sags: 0.8,
  /** Times the cut at the top, and before it or long after. */
  best: 1.6,
  rest: 0.7,
};

export const FALL = {
  /**
   * What height is worth. Each metre up to `knee` adds the dive's `perMetre`; beyond it the
   * gathered weight adds `gather` for each metre, easing off slowly over `ease` metres.
   */
  knee: 12,
  gather: 2.2,
  ease: 45,
  /** From this height on a fall is a great one, and may lead round the body to its mark. */
  great: 22,
  /** How far out from the mark such a way runs, how high it bounds, how far above it turns in. */
  out: [12, 22, 34, 46],
  lift: [3, 12, 24],
  turnIn: 10,
  /** Speed of the bound out over the edge. */
  bound: 55,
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

/** Share of the usual wind-up a cleave takes with this much swing in the blade. */
export const windUp = (swing: number) => 1 - (1 - SWING.quicker) * swing;

/** What a blow of `cut` becomes when `swing` is let go in it. */
export const release = (form: SwordForm, cut: number, swing: number) =>
  form === "cleave"
    ? cut * (1 + SWING.cleave * swing)
    : form === "fall"
      ? cut + SWING.fall * swing
      : cut;

/** How well a press `off` seconds from the end of the last blow met the beat, 0 to 1. */
export function onBeat(off: number) {
  const miss = off < 0 ? -off - BEAT.early : off - BEAT.late;
  return Math.max(0, Math.min(1, 1 - miss / BEAT.slack));
}

/** What the moment of letting go multiplies a cleave by. `over` is seconds held past full. */
export function atPeak(charge: number, over: number) {
  const k =
    charge < 1
      ? (charge - PEAK.nears) / (PEAK.from - PEAK.nears)
      : 1 - (over - PEAK.lasts) / PEAK.sags;
  return PEAK.rest + (PEAK.best - PEAK.rest) * Math.max(0, Math.min(1, k));
}

/** What a fall from `drop` metres cuts before swing and armour. */
export const fallCut = (drop: number) => {
  const d = Math.max(0, drop);
  const low = Math.min(d, FALL.knee);
  const high = d - low;
  return (
    SWORD.dive.cut +
    low * SWORD.dive.perMetre +
    FALL.gather * FALL.ease * Math.log1p(high / FALL.ease)
  );
};

const TURNS = [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2];
const TRIES = FALL.lift
  .flatMap((lift) => FALL.out.flatMap((r) => [1, 2].map((n) => [lift, r, n] as const)))
  .sort((m, n) => m[0] * 2 + m[1] + m[2] * 15 - (n[0] * 2 + n[1] + n[2] * 15));

/**
 * The way down from high up onto a mark. `land(side)` gives the point to land on when coming from
 * that side. Returns where it ends and the points to pass before: none on a free straight way,
 * one out in the open, or two when the mark lies under an overhang. Null when there is no way.
 */
export function wayDown(
  from: Vector3,
  out: Vector3,
  land: (side: Vector3) => Vector3,
  isFree: (a: Vector3, b: Vector3, isLast: boolean) => boolean,
): { to: Vector3; way: Vector3[] } | null {
  const level = out.clone().setY(0);
  if (level.lengthSq() < 1e-4) level.set(0, 0, 1);
  level.normalize();
  const to = land(level);
  if (isFree(from, to, true)) return { to, way: [] };
  const sides = TURNS.map((t) => {
    const side = level.clone().applyAxisAngle(UP, t);
    return { side, to: land(side) };
  });
  // The shortest ways first.
  for (const [lift, r, bends] of TRIES)
    for (const s of sides) {
      const off = s.to.clone().addScaledVector(s.side, r);
      const high = off.clone().setY(Math.max(from.y, to.y) + lift);
      if (bends === 1) {
        if (isFree(high, s.to, true) && isFree(from, high, false)) return { to: s.to, way: [high] };
        continue;
      }
      const low = off.setY(s.to.y + FALL.turnIn);
      if (isFree(low, s.to, true) && isFree(high, low, false) && isFree(from, high, false))
        return { to: s.to, way: [high, low] };
    }
  // Hemmed in: first out to the side at this height, then round and down.
  for (const r of FALL.out)
    for (const t of [1.57, -1.57, 2.4, -2.4, 0.8, -0.8]) {
      const ahead = to.clone().sub(from).setY(0).normalize().applyAxisAngle(UP, t);
      const exit = from.clone().addScaledVector(ahead, r * 1.5);
      exit.y += FALL.lift[0];
      if (!isFree(from, exit, false)) continue;
      for (const s of sides.slice(0, 5)) {
        const high = s.to.clone().addScaledVector(s.side, FALL.out[2]).setY(exit.y);
        const low = high.clone().setY(s.to.y + FALL.turnIn);
        if (!isFree(low, s.to, true) || !isFree(high, low, false) || !isFree(exit, high, false))
          continue;
        return { to: s.to, way: [exit, high, low] };
      }
    }
  return null;
}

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
  /** The blow under way, or the last one, was struck in time. */
  isTrue = false;
  /** Points still to pass on the way down, as offsets from where the fall ends. */
  way: Vector3[] = [];
  /** This fall follows a way that was laid out. */
  isLed = false;
  /** Whether a great fall was in sight below when this press began up on the body. */
  aloft: boolean | null = null;
  /** Metres the last fall dropped. */
  dropped = 0;
  private since = 99;
  private clock = 0;
  /** When the follow-through of the last blow of the chain ends. */
  private due = -99;
  private pressed = -99;
  private isDown = false;
  private timed = 1;
  private follows = false;
  private charge = 0;
  private over = 0;
  private peak = 1;

  constructor(readonly moves: Moves) {
    moves.cutter = SWORD;
    moves.onDrop = () => this.lose();
  }

  /** Seconds until the beat for the next blow. Negative once it has passed. */
  get untilBeat() {
    return this.due - this.clock;
  }
  /** A press now would meet the beat. */
  get isOnBeat() {
    return onBeat(-this.untilBeat) >= 1;
  }
  /** Letting go now would loose the cleave at its top. */
  get isAtPeak() {
    return this.moves.charge >= PEAK.from && this.over <= PEAK.lasts;
  }

  step(strike: boolean, leap: boolean, f: Field<P>, dt: number) {
    const { moves } = this;
    this.clock += dt;
    // Of several presses during one blow the first counts. More haste does not mend haste.
    if (strike && !this.isDown && !moves.isWaiting) this.pressed = this.clock;
    this.isDown = strike;
    // A blow under way and a wind-up keep the swing. Standing about loses it.
    if (!moves.act && moves.charge === 0) {
      this.since += f.stance.footing === "firm" ? dt : dt / SWING.aloft;
      if (this.since > SWING.keeps) this.swing = Math.max(0, this.swing - SWING.fades * dt);
    }
    if (moves.charge === 0) moves.windScale = windUp(this.swing);
    else {
      this.charge = moves.charge;
      this.over = this.charge >= 1 ? this.over + dt : 0;
    }
    const landed = moves.step(strike, leap, f.stance, dt);
    const { started } = moves;
    if (started) {
      this.form = swordForm(started.move, started.index);
      this.hasMissed = this.isTrue = false;
      this.way = [];
      this.isLed = this.follows = false;
      this.timed = 1;
      if (started.move === "quick") {
        const off = this.pressed - this.due;
        this.follows = started.index > 0 || off < SWORD.window;
        if (this.follows) this.timed = onBeat(off);
        this.isTrue = this.follows && this.timed >= 1;
        this.due = this.clock + started.time;
      } else {
        this.due = -99;
        if (started.move === "heavy") {
          this.peak = atPeak(this.charge, this.over);
          this.isTrue = this.peak > PEAK.best - 0.01;
        }
      }
    }
    if (moves.charge === 0) this.charge = this.over = 0;
    return landed;
  }

  arrive(drop = 0) {
    const act = this.moves.arrive(drop);
    if (act) {
      this.dropped = Math.max(0, drop);
      this.isTrue = drop >= FALL.great;
      act.cut = fallCut(drop) * act.bonus;
      this.way = [];
      this.isLed = false;
    }
    return act;
  }

  kick() {
    const act = this.moves.kick();
    if (act) this.form = "lever";
    return act;
  }

  /** Knocked away: the swing is gone. */
  drop() {
    this.moves.drop();
  }
  private lose() {
    this.swing = 0;
    this.due = -99;
    this.way = [];
    this.isLed = false;
  }

  meets(
    act: Act,
    f: Pick<Field<P>, "eye" | "look" | "near">,
    targets: readonly P[],
    aimed: P | null = f.near,
  ) {
    const first = aimed && !aimed.broken ? [aimed] : [];
    const heft = heftOf(swordForm(act.move, act.index));
    if (!heft) return first;
    // Into what is foremost and kept level, so that an upright arc stays upright beside a plate
    // and above or below its middle.
    const look = f.look.clone();
    if (aimed) {
      look.subVectors(aimed.box.pos, f.eye);
      const { x, y, z } = aimed.box.half;
      // Armour that lies flat underfoot is struck downward.
      if (y < Math.min(x, z) / 2) nearest(aimed.box, f.eye, look).sub(f.eye);
      else if (Math.hypot(look.x, look.z) > 1) look.y = 0;
    }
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
      this.isTrue = false;
      this.swing = 0;
      this.due = -99;
      act.time += heft.miss;
      return [];
    }
    const cut = release(form, act.cut, this.swing);
    if (form === "cleave" || form === "fall") this.swing = 0;
    let more = 1;
    if (form === "cleave") more *= this.peak;
    if (this.follows && act.move === "quick")
      more *= BEAT.cut + (BEAT.true - BEAT.cut) * this.timed;
    const kept = this.follows ? BEAT.gain + (1 - BEAT.gain) * this.timed : 1;
    this.gain(heft.gains * kept);
    return live.map((t, i) =>
      this.cut(t, form, act.move, cut * more * (i === 0 ? 1 : SWING.through), act.weight),
    );
  }

  pass(target: P, speed: number) {
    this.form = "reap";
    this.isTrue = false;
    this.gain(SWING.flown);
    return this.cut(target, "reap", "pass", this.moves.passCut(speed), SWORD.pass.weight);
  }

  come(target: P) {
    this.form = "crash";
    this.isTrue = false;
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
