/**
 * The monster of the duel in plain shapes: a low, long body on four legs with one driftwood log
 * across its back, longer on its own left. Each attack has its own posture, so that it can be read
 * from the body alone.
 */
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from "three";
import type { Beast } from "../sim/duel";

/** Metres. Its own left is +x. */
export const SHAPE = { long: 2.5, wide: 2, back: 0.9, log: 4.3, thick: 0.5, high: 0.95, left: 2.3 };

interface Pose {
  /** Body: up, forward, nose down, turn to its left, over to its right. */
  lift: number;
  ahead: number;
  pitch: number;
  twist: number;
  roll: number;
  /** How far the feet spread, and how high the front feet are. */
  spread: number;
  paws: number;
  /** Head: nose down, and turn. */
  nod: number;
  look: number;
  /** The log against the body. */
  tilt: number;
  swing: number;
}
const KEYS = [
  "lift",
  "ahead",
  "pitch",
  "twist",
  "roll",
  "spread",
  "paws",
  "nod",
  "look",
  "tilt",
  "swing",
] as const;
const rest = (): Pose => ({
  lift: 0,
  ahead: 0,
  pitch: 0,
  twist: 0,
  roll: 0,
  spread: 0,
  paws: 0,
  nod: 0,
  look: 0,
  tilt: 0.08,
  swing: 0,
});
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};

/** The posture for this moment. `out` starts at rest. Returns how quickly to get there. */
export function poseOf(s: Beast, out: Pose, time: number) {
  Object.assign(out, REST);
  const n = s.numbers;
  const k = ease(s.warned * 1.5);
  const shake = Math.sin(time * 50) * 0.03 * clamp((s.warned - 0.6) / 0.4);
  if (s.mood === "rise") {
    out.lift = -1.4 * (1 - ease(s.age / 0.5));
    return 60;
  }
  if (s.mood === "windup") {
    if (s.attack === "rush") {
      // Low and drawn back, head down, the log level like a ram.
      out.lift = -0.25 * k;
      out.ahead = -1 * k + shake * 2;
      out.pitch = 0.22 * k;
      out.nod = 0.5 * k;
      out.spread = 0.4 * k;
      out.tilt = 0.08 * (1 - k);
    } else if (s.attack === "sweep") {
      // Feet planted wide, the long left end drawn far back and low.
      out.lift = -0.1 * k;
      out.twist = 1.15 * k + shake * 2;
      out.roll = -0.2 * k;
      out.spread = 0.8 * k;
      out.look = -1 * k;
      out.tilt = 0.08 - 0.3 * k;
    } else {
      // Up on its hind legs, front feet and log high in the air.
      out.lift = 0.9 * k;
      out.ahead = -0.5 * k;
      out.pitch = -1.05 * k + shake;
      out.paws = k;
      out.nod = 0.8 * k;
      out.tilt = 0;
    }
    return 22;
  }
  if (s.mood === "attack" || s.mood === "recover") {
    const t = s.mood === "attack" ? s.clock : n.lands + 0.2 + s.clock;
    const go = clamp(t / n.lands);
    const back = s.mood === "recover" ? ease(s.clock / n.recover) : 0;
    const on = 1 - back;
    if (s.attack === "rush") {
      out.lift = 0.15 * Math.sin(go * Math.PI) - 0.1 * on;
      out.ahead = 0.4 * on;
      out.pitch = 0.12 * on;
      out.nod = 0.3 * on;
      out.tilt = 0.08 * back;
    } else if (s.attack === "sweep") {
      const round = ease((t + 0.02) / (n.lands + 0.14));
      out.twist = (1.15 - 3.2 * round) * on;
      out.lift = -0.15 * on;
      out.spread = 0.5 * on;
      out.tilt = 0.08 - 0.3 * on;
      out.look = -0.8 * on;
    } else {
      out.lift = (0.9 - 1.1 * go) * on;
      out.pitch = (-1.05 + 1.2 * go) * on;
      out.paws = (1 - go) * on;
      out.spread = 0.5 * go * on;
      out.nod = 0.4 * on;
      out.tilt = 0.08 * back;
    }
    return s.mood === "attack" ? 70 : 14;
  }
  if (s.mood === "stagger") {
    if (s.isOpen) {
      // Thrown open: reared back and over on one side, the log askew.
      const left = s.build.stagger - s.clock;
      const on = ease(left / 0.3);
      out.lift = 0.2 * on;
      out.ahead = -0.3 * on;
      out.pitch = -0.45 * on;
      out.roll = 0.45 * on + Math.sin(time * 7) * 0.06 * on;
      out.paws = 0.6 * on;
      out.nod = -0.5 * on;
      out.tilt = 0.5 * on;
      out.swing = 0.5 * on;
      return 25;
    }
    const on = ease((s.build.stagger - s.clock) / 0.3);
    out.twist = 0.5 * s.hitSide * on;
    out.roll = -0.25 * s.hitSide * on;
    out.nod = -0.4 * on;
    out.lift = -0.1 * on;
    return 25;
  }
  if (s.mood === "fall") {
    const on = ease(s.age / 0.35);
    out.roll = 1.5 * on;
    out.lift = 0.25 * on - 1.6 * ease((s.age - 1.3) / 0.6);
    out.spread = 0.3;
    return 30;
  }
  // Circling.
  const pace = Math.min(1, Math.hypot(s.vel.x, s.vel.z) / 5);
  out.lift = Math.abs(Math.sin(time * 11)) * 0.06 * pace + Math.sin(time * 2.5) * 0.015;
  out.roll = Math.sin(time * 11) * 0.05 * pace;
  out.nod = Math.sin(time * 3) * 0.06;
  return 12;
}
const REST = rest();

const HIDE = new Color("#6f7a62");
const WOOD = new Color("#b89a72");
const HOT = new Color("#ffffff");

export class BeastLook {
  readonly root = new Group();
  private readonly hips = new Group();
  private readonly head = new Group();
  private readonly log = new Group();
  private readonly legs: Group[] = [];
  private readonly hide = new MeshStandardMaterial({
    color: HIDE,
    flatShading: true,
    roughness: 0.9,
  });
  private readonly wood = new MeshStandardMaterial({
    color: WOOD,
    flatShading: true,
    roughness: 0.95,
  });
  private readonly pose = rest();
  private readonly want = rest();
  private stride = 0;

  constructor() {
    const part = (
      to: Group,
      g: Mesh["geometry"],
      m: Mesh["material"],
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
    ) => {
      const mesh = new Mesh(g, m);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.castShadow = true;
      to.add(mesh);
      return mesh;
    };
    const ball = new IcosahedronGeometry(1, 1);
    const S = SHAPE;
    // The body turns about its middle.
    this.hips.position.y = 0.55;
    this.root.add(this.hips);
    part(this.hips, ball, this.hide, 0, 0, -0.15, 0.7, 0.36, 1.05);
    part(this.hips, ball, this.hide, 0, 0.02, -1.05, 0.4, 0.26, 0.4);
    // Folds that hold the log.
    for (const x of [-0.42, 0.42]) part(this.hips, ball, this.hide, x, 0.3, 0.15, 0.16, 0.36, 0.4);

    this.head.position.set(0, 0, 0.7);
    this.hips.add(this.head);
    part(this.head, ball, this.hide, 0, 0.02, 0.3, 0.4, 0.24, 0.45);
    part(this.head, new BoxGeometry(0.42, 0.16, 0.3), this.hide, 0, -0.04, 0.68);
    const eye = new MeshBasicMaterial({ color: "#ffcf6a" });
    for (const x of [-0.28, 0.28])
      part(this.head, new BoxGeometry(0.1, 0.07, 0.12), eye, x, 0.1, 0.5);

    this.log.position.set(0, S.high - 0.55, 0.15);
    this.hips.add(this.log);
    const middle = S.left - S.log / 2;
    const trunk = new CylinderGeometry(S.thick / 2, S.thick / 2.3, S.log, 7).rotateZ(-Math.PI / 2);
    part(this.log, trunk, this.wood, middle, 0, 0);
    const stub = part(this.log, new CylinderGeometry(0.08, 0.13, 0.55, 5), this.wood, 1.3, 0.33, 0);
    stub.rotation.z = -0.4;
    const dark = new MeshStandardMaterial({ color: "#6e563c", flatShading: true });
    part(
      this.log,
      new CylinderGeometry(0.2, 0.2, 0.04, 7).rotateZ(Math.PI / 2),
      dark,
      S.left,
      0,
      0,
    );

    const shin = new CylinderGeometry(0.16, 0.13, 0.6, 6).translate(0, -0.28, 0);
    const foot = new BoxGeometry(0.34, 0.14, 0.44).translate(0, -0.55, 0.08);
    for (const z of [0.5, -0.65])
      for (const x of [1, -1]) {
        const leg = new Group();
        leg.position.set(x * 0.5, 0.05, z);
        leg.userData.side = x;
        part(leg, shin, this.hide, 0, 0, 0);
        part(leg, foot, this.hide, 0, 0, 0);
        this.hips.add(leg);
        this.legs.push(leg);
      }
  }

  draw(s: Beast, dt: number, time: number) {
    const rate = poseOf(s, this.want, time);
    const k = 1 - Math.exp(-rate * dt);
    const p = this.pose;
    for (const key of KEYS) p[key] += (this.want[key] - p[key]) * k;
    // A blow jolts the body to the side it came from.
    const jolt = Math.exp(-s.sinceHit * 12) * (0.4 + s.hitWeight);
    this.root.visible = s.mood !== "gone";
    this.root.position.copy(s.pos);
    this.root.rotation.y = s.facing;
    this.hips.position.set(0, 0.55 + p.lift, p.ahead - jolt * 0.15);
    this.hips.rotation.set(p.pitch - jolt * 0.15, p.twist + jolt * 0.25 * s.hitSide, p.roll, "YXZ");
    this.head.rotation.set(p.nod - jolt * 0.4, p.look, 0, "YXZ");
    this.log.rotation.set(0, p.swing, p.tilt);
    const pace = Math.min(1, Math.hypot(s.vel.x, s.vel.z) / 5);
    this.stride += dt * 11 * pace;
    for (const [i, leg] of this.legs.entries()) {
      const side = leg.userData.side as number;
      const front = i < 2;
      const step = Math.sin(this.stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 * pace;
      // Hind legs stay under a reared body.
      leg.rotation.set(
        step + (front ? -1.3 * p.paws : -p.pitch),
        0,
        side * (0.45 + p.spread * 0.6),
      );
    }
    const flash = s.sinceHit < 0.07 ? 0.6 : 0;
    this.hide.emissive.copy(HOT).multiplyScalar(flash);
    this.wood.emissive.copy(HOT).multiplyScalar(flash);
  }
}
