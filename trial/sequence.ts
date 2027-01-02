import { Vector3 } from "three";
export const smooth = (x: number) => {
  const a = Math.min(1, Math.max(0, x));
  return a * a * (3 - 2 * a);
};
// Durations and repetitions belong to the demonstration, never the pose driver.
const sequence = [
  ["Idle_Loop", "Stand", 2.5],
  ["Walk_Loop", "Walk", 8 / 3, 2, 1.16],
  ["Sprint_Loop", "Run", 8 / 3, 4, 8.94],
  ["Slide", "Slide", 1.15, 1, 6],
  ["Jump_Start", "Leap", 1.1],
  ["Jump_Loop", "Fall", 0.74],
  ["Jump_Land", "Land", 1.05],
  ["Roll", "Roll", 1.04, 1, 4],
  ["Hang", "Hang", 2.4],
  ["Swing", "Swing", 2.7],
  ["Reel", "Reel in", 1.65],
  ["Zip", "Fly to hook", 1.22],
  ["Climb", "Climb", 1.95, 2],
  ["Ceiling", "Overhead", 1.95, 2],
  ["Shake", "Hold on", 1.15, 3],
  ["Quick", "Three cuts", 1.35],
  ["Heavy", "Heavy", 1.88],
  ["Flight", "Cut in flight", 1.08],
  ["Dive", "Dive", 1.36],
  ["Rising", "Rising cut", 1.1],
  ["Counter", "Counter", 0.92],
  ["Wrench", "Wrench", 1.75],
  ["Sword", "Sword", 1.5],
  ["Lance", "Lance", 1.5],
  ["Hit_Chest", "Hurt", 0.48],
  ["Hit_Knockback", "Thrown", 0.88],
  ["Idle_Loop", "Stand again", 0.82],
  ["Down", "Knocked down", 1.65],
] as const;
export type Action = (typeof sequence)[number][0];
export let duration = 0;
let distance = 0;
export const shots = sequence.map(([name, label, length, loops = 1, speed = 0]) => {
  const start = duration,
    ground = distance;
  duration += length;
  distance += length * speed;
  return { name, label, length, start, ground, loops, speed };
});
export type Sample = { name: Action; progress: number };
export type Pose = Sample & {
  previous?: Sample;
  weight: number;
  t: number;
  speed: number;
  turn: number;
  anchor: Vector3 | null;
  height: number;
};
function sample(shot: (typeof shots)[number], p: number): Sample {
  const { name, loops } = shot;
  let progress = p === 1 ? 1 : (p * loops) % 1;
  if (name === "Heavy")
    progress = p < 0.3 ? (p * 4) / 3 : p < 0.56 ? 0.4 : 0.4 + ((p - 0.56) * 0.6) / 0.44;
  return { name, progress };
}
export function motion(t: number) {
  const index = Math.max(
    0,
    shots.findLastIndex((s) => t >= s.start),
  );
  const shot = shots[index],
    { start, name, length, ground, speed } = shot;
  const p = Math.min(1, Math.max(0, (t - start) / length));
  const prev = shots[index - 1];
  const weight = prev ? smooth((t - start) / 0.135) : 1;
  const arc = Math.sin(2 * Math.PI * p);
  const line = ["Hang", "Swing", "Zip", "Reel"].includes(name);
  const moving = name === "Swing" ? arc : name === "Zip" ? 1 : name === "Reel" ? 0.46 : 0;
  const turn = line ? (0.18 + 0.64 * Math.abs(moving)) * Math.cos(p * 2 * Math.PI) : 0;
  const velocity = line ? moving * 17 : speed;
  const lift: Record<string, number> = {
    Jump_Start: smooth((p - 0.27) / 0.69) * 1.25,
    Jump_Loop: 1.25 * (1 - p * p),
    Hang: 1,
    Swing: 1 + 0.45 * arc * arc,
    Reel: 1 + p,
    Zip: 2 - p,
    Climb: 1,
    Ceiling: 1,
    Shake: 1,
    Flight: 0.98,
    Dive: 1.5 * (1 - smooth((p - 0.58) / 0.3)),
    Rising: 0.42 * Math.sin(Math.PI * smooth((p - 0.35) / 0.65)),
    Wrench: 1,
  };
  const height = lift[name] ?? 0;
  const pull = smooth((p - 0.43) / 0.28);
  const plate =
    name === "Wrench"
      ? new Vector3(0.26 + pull * 0.69, 1.48 + height - 0.5 * pull, 0.78 - 0.87 * pull)
      : null;
  const anchor =
    plate ??
    (line ? new Vector3(11 * turn, 15 + height, name === "Zip" ? 12 : 2.8 + 6 * moving) : null);
  return {
    ...sample(shot, p),
    previous: prev ? sample(prev, 1) : undefined,
    weight,
    t,
    speed: velocity,
    height,
    anchor,
    turn,
    ground: ground + (t - start) * speed,
  };
}
