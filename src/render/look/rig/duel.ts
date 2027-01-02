import { Vector3 } from "three";
import type { Fighter } from "../../../sim/fighter";
import { CHAIN, STROKES, type Stroke } from "../strokes";
import { clamp, smooth } from "./motion";

/** The part of the one-on-one fight the picture reads. */
export interface Duel {
  readonly aloft?: number;
  readonly isParrying: boolean;
  readonly isGuarding: boolean;
  readonly sinceParry: number;
  readonly reply: string;
  readonly reels: number;
  readonly wounds?: { readonly isLow: boolean; readonly kind: string; readonly strength: number };
}

// Down from the right shoulder, level from the left hip, then both blades
// rising out of a crouch. Side -1 is the hunter's right in model space.
const taps = [
  { lead: -1, stride: 0.24, sink: 0.07, via: [-0.28, -0.16, 1] },
  { lead: 1, stride: 0.32, sink: 0.13, via: [-0.44, -0.13, 1] },
  { lead: -1, stride: 0.38, sink: 0.22, via: [0.08, 0.21, 1] },
] as const;
const strokes: Stroke[] = taps.map(({ via }, i) => ({ ...CHAIN[i], via }));
// Keep the wrists apart as both edges start the rising cut.
strokes[2].from = { hand: [0.19, 0.14, 0.39], to: [-0.62, -0.22, 0.68] };
strokes[0].end = { hand: [-0.25, 0.16, 0.45], to: [-0.85, -0.44, 0.24] };

// A compact right-hand thrust straight out of the crossed parry, and a
// two-handed chop. Both edges clear the knees as the hunter sinks.
const answer: Stroke = {
  ...STROKES.counter,
  by: "lead",
  from: { hand: [0.45, 0.28, 0.12], to: [0.65, -0.13, 0.6] },
  via: [-0.35, -0.06, 1],
  end: { hand: [0.15, 0.45, 0.56], to: [-0.83, 0.31, 0.33] },
};
const chop: Stroke = {
  ...STROKES.heavy,
  from: { hand: [0.36, 1.08, -0.09], to: [0.39, 0.85, -0.32] },
  via: [0.035, -0.22, 1],
  end: { hand: [0.52, 0.04, 0.54], to: [0.67, -0.23, 0.78] },
};

// A short uppercut collects the target. Alternate the crossing cuts in the
// air, then gather both knives above the shoulders before the fall.
const uppercut: Stroke = {
  ...STROKES.rise,
  from: { hand: [0.42, 0.06, 0.19], to: [0.47, -0.86, 0.23] },
  via: [-0.16, -0.31, 1],
  end: { hand: [0.5, 0.95, 0.19], to: [0.63, 0.85, 0.32] },
};
const cross: Stroke = {
  ...STROKES.pass,
  by: "lead",
  from: { hand: [0.66, 0.7, 0.02], to: [0.88, 0.35, 0.21] },
  via: [-0.48, 0.13, 1],
  end: { hand: [-0.25, 0.25, 0.47], to: [-0.95, -0.15, 0.27] },
};
const returnCut: Stroke = { ...cross, by: "next" };
const drop: Stroke = {
  ...STROKES.dive,
  from: uppercut.end,
  via: [-0.18, -0.51, 1],
  end: { hand: [0.65, 0.16, 0.29], to: [0.91, -0.19, 0.3] },
};

function airPose(me: Fighter) {
  const act = me.moves.act;
  const diving = act?.move === "dive";
  const rising = act?.move === "rise";
  const cutting = act?.move === "pass";
  const hand = cutting && act.index % 2 === 0 ? 1 : -1;
  const slash = hand === 1 ? returnCut : cross;
  const recover = act?.hasLanded ? clamp((act.age - act.lands) / (act.time - act.lands)) : 0;
  // The drop lands on arrival, with no scheduled wind-up time. Follow the
  // remaining flight so a short fall also meets the ground on the hit frame.
  let wind = 0;
  if (diving) {
    const fall = -me.vel.y * 0.1;
    wind = act.isCarried && fall > 0 ? 1 - clamp(me.pos.y / fall) : Number(act.hasLanded);
  } else if (act && act.lands > 0) wind = clamp(act.age / act.lands);
  const drive = smooth(wind * 1.4);
  const settle = 1 - smooth((recover - 0.22) / 0.78);
  const weight = drive * settle;
  const tuck = diving ? 1 - drive : rising ? drive : 1;
  return {
    air: true,
    guard: undefined,
    stroke: rising ? uppercut : cutting ? slash : drop,
    contact: diving ? 1.23 : rising ? 0.93 : 1.15,
    progress: act?.hasLanded ? 0.5 + 0.5 * smooth((recover - 0.14) / 0.78) : 0.5 * smooth(wind),
    height: diving ? 0.86 - 0.29 * weight : 0.88 - (rising ? 0.16 * (1 - drive) : 0),
    advance: (diving ? 0.23 : rising ? 0.22 : 0.1) * weight,
    shift: 0.065 * hand * weight,
    lean: diving
      ? -0.15 * tuck + 0.54 * weight
      : rising
        ? 0.38 - 0.53 * smooth(recover * 1.65)
        : -0.1 + 0.25 * weight,
    twist: cutting ? hand * (0.45 - 0.98 * drive) * settle : 0.12 * tuck,
    // Keep the same knee tucked as the hands alternate.
    lead: -1,
    stride: diving ? 0.4 - 0.31 * tuck : 0.09,
    lift: 0.37 * tuck,
  };
}

export function closePose(me: Fighter, duel?: Duel) {
  if (!duel || !me.alive || me.hook || me.dodge > 0) return;
  const move = me.moves.act?.move;
  const suspended = !move && (duel.aloft ?? -1) >= 0;
  if (move === "dive" || (me.state === "air" && (move === "rise" || move === "pass" || suspended)))
    return airPose(me);
  if (me.state !== "ground") return;
  const parry = duel.isParrying || duel.sinceParry < 0.18;
  const blocked = duel.reply === "guard" && duel.reels > 0;
  if (!me.moves.act && !me.moves.charge && (parry || duel.isGuarding || blocked)) {
    const open = duel.isParrying ? 0 : parry ? smooth((duel.sinceParry - 0.04) / 0.14) : 0;
    const push = parry
      ? 0
      : clamp(-(me.vel.x * Math.sin(me.facing) + me.vel.z * Math.cos(me.facing)) / 10);
    return {
      guard: parry ? "parry" : "guard",
      stroke: undefined,
      contact: 0,
      progress: open,
      height: parry ? 0.83 + 0.055 * open : 0.74 - 0.08 * push,
      advance: parry ? 0.1 : -0.08 - 0.1 * push,
      shift: 0.04,
      lean: parry ? 0.08 : 0.25 - 0.34 * push,
      twist: parry ? -0.25 * open : 0.08,
      lead: 1,
      stride: 0.29,
      lift: 0,
    };
  }
  const act = me.moves.act;
  const charge = me.moves.charge;
  if (charge || act?.move === "heavy" || act?.move === "counter") {
    const counter = act?.move === "counter";
    const wind = act ? clamp(act.age / act.lands) : 0;
    const recover = act ? clamp((act.age - act.lands) / (act.time - act.lands)) : 0;
    const drive = smooth(wind * 1.45);
    const load = drive * (1 - smooth((recover - 0.43) / 0.57));
    const coil = (act ? 1 : charge) * (1 - drive);
    return {
      guard: undefined,
      stroke: counter ? answer : chop,
      contact: counter ? 1.16 : 1.34,
      progress: act?.hasLanded ? 0.5 + 0.5 * smooth((recover - 0.26) / 0.67) : 0.5 * smooth(wind),
      height: 0.85 + 0.035 * coil - (counter ? 0.09 : 0.21) * load,
      advance: -0.07 * coil + 0.19 * load,
      shift: -0.07 * load,
      lean: -0.16 * coil + (counter ? 0.17 : 0.38) * load,
      twist: -0.22 * coil + (counter ? 0.39 : 0.14) * load,
      lead: -1,
      stride: 0.21 + 0.21 * drive,
      lift: 0.095 * Math.sin(Math.PI * drive),
    };
  }
  if (act?.move !== "quick") return;
  const i = act.index % taps.length;
  const { lead, stride, sink } = taps[i];
  const wind = clamp(act.age / act.lands);
  const recover = clamp((act.age - act.lands) / (act.time - act.lands));
  const drive = smooth(wind * 1.35);
  const settle = 1 - smooth((recover - 0.42) / 0.58);
  const load = i === 2 ? 1 - smooth((wind - 0.35) / 0.65) : drive;
  return {
    guard: undefined,
    stroke: strokes[i],
    contact: [1.32, 0.88, 0.93][i],
    progress: act.hasLanded ? 0.5 + 0.5 * smooth((recover - 0.19) / 0.68) : 0.5 * smooth(wind),
    height: 0.86 - sink * load * settle - (i === 2 ? 0.11 * drive * settle : 0),
    advance: 0.14 * drive * settle,
    shift: lead * 0.085 * drive * settle,
    lean: (i === 2 ? 0.36 * load : 0.2 * drive) * settle,
    twist: i === 2 ? 0 : lead * (0.36 - 0.8 * drive) * settle,
    lead,
    stride,
    lift: 0.105 * Math.sin(Math.PI * drive),
  };
}
export type ClosePose = NonNullable<ReturnType<typeof closePose>>;

export function stepTarget(pose: ClosePose, side: number) {
  const stepping = pose.lead === side;
  return new Vector3(
    side * 0.235,
    0.104 + (stepping ? pose.lift : 0),
    stepping ? pose.stride : -0.15 - ("air" in pose ? 0.55 * pose.lift : 0),
  );
}

/** Wrist and edge measured from the ground between the boots. */
export function defend(pose: ClosePose, side: number, wrist: Vector3, edge: Vector3) {
  const parry = pose.guard === "parry";
  const open = pose.progress;
  wrist.set(
    side * (0.33 + 0.25 * open),
    pose.height + (parry ? 0.61 : 0.46) + side * 0.045,
    (parry ? 0.59 : 0.42) + side * 0.053 - 0.27 * open + pose.advance,
  );
  edge
    .set(side * ((parry ? -0.74 : -0.51) + 1.55 * open), (parry ? 0.64 : 0.82) - 0.47 * open, 0.35)
    .normalize();
}

// Turn the tucked roll relative to the opponent. For a retreat, run the
// rotation backwards so the hunter never has to turn away and turn back.
export function rollFrame(me: Fighter, progress: number) {
  const x = me.vel.x * Math.cos(me.facing) - me.vel.z * Math.sin(me.facing);
  const z = me.vel.x * Math.sin(me.facing) + me.vel.z * Math.cos(me.facing);
  const reverse = z < -Math.abs(x);
  const turn = reverse ? Math.atan2(-x, -z) : Math.atan2(x, z);
  const tuck = smooth(progress / 0.24) * (1 - smooth((progress - 0.61) / 0.39));
  return { yaw: turn * tuck, sample: reverse ? 0.87 * (1 - progress) : progress };
}
