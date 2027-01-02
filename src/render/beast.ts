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
  /** The log held out in front, and raised. */
  fore: number;
  raise: number;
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
  "fore",
  "raise",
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
  fore: 0,
  raise: 0,
});
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};

/** How far before the hunter's middle the blades meet an attack: crossed to parry, or on guard. */
const MEET = 0.7;
const GUARD = 0.42;
/** How far ahead of its own middle each attack strikes, as drawn. */
const FRONT = { rush: 1.2, sweep: 2.35, shove: 1.6 };
/** The turn that points the long left end straight ahead. */
const AHEAD = -Math.PI / 2;
const WOUND = 0.9;

/** How far the drawn body goes forward so that its attack meets the hunter `gap` away. */
export function reachOf(s: Beast, gap: number, guards = false) {
  if (s.attack === "slam") return 0;
  const most = s.attack === "rush" ? 1 : s.numbers.reach;
  const at = s.attack === "rush" ? Math.min(gap, 2.4) : Math.min(gap, most);
  return Math.max(-0.6, Math.min(1.9, at - (guards ? GUARD : MEET) - FRONT[s.attack]));
}

/** The posture for this moment. `out` starts at rest. Returns how quickly to get there. */
export function poseOf(s: Beast, out: Pose, time: number, reach = 0) {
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
      // Drawn back onto its haunches, pawing, the log swung to point one end ahead like a ram.
      out.lift = 0.05 * k + Math.abs(Math.sin(time * 18)) * 0.08 * k;
      out.ahead = -1.1 * k + shake * 2;
      out.pitch = -0.28 * k;
      out.nod = 0.5 * k;
      out.paws = 0.35 * k;
      out.spread = 0.3 * k;
      out.swing = -1.2 * k;
      out.tilt = 0.08 * (1 - k);
    } else if (s.attack === "sweep") {
      // Feet planted wide, the long left end drawn far back and low.
      out.lift = -0.1 * k;
      out.twist = WOUND * k + shake * 2;
      out.roll = -0.2 * k;
      out.spread = 0.8 * k;
      out.look = -1 * k;
      out.tilt = 0.08 - 0.3 * k;
    } else if (s.attack === "shove") {
      // The log drawn in to the chest, the body coiled behind it.
      out.fore = 0.8 - 0.6 * k;
      out.ahead = -0.5 * k + shake * 2;
      out.lift = -0.15 * k;
      out.pitch = -0.2 * k;
      out.spread = 0.5;
      out.tilt = 0;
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
    const go = clamp((t + 1e-6) / n.lands);
    const back = s.mood === "recover" ? ease(s.clock / n.recover) : 0;
    const on = 1 - back;
    // Each attack is furthest out in the very step the rules land it.
    if (s.attack === "rush") {
      const turn = ease(go * 1.6);
      out.lift = 0.15 * Math.sin(go * Math.PI) + 0.1 * go * on;
      out.ahead = (-1.1 + (1.1 + reach) * go) * on;
      out.pitch = -0.28 * (1 - go) - 0.12 * go * on;
      out.nod = 0.2 * on;
      out.swing = -1.2 * (1 - turn);
      out.fore = 0.6 * turn * on;
      out.raise = 0.3 * turn * on;
      out.tilt = 0.08 * back;
    } else if (s.attack === "sweep") {
      const after = clamp((t - n.lands) / 0.2);
      const round =
        t <= n.lands ? WOUND + (AHEAD - WOUND) * go : AHEAD - 1.3 * (1 - (1 - after) ** 2);
      // Home the short way round.
      out.twist = round + (-Math.PI * 2 - round) * back;
      out.ahead = reach * go * on;
      out.lift = -0.1 * on + 0.15 * go * on;
      out.spread = 0.5 * on;
      out.raise = 0.25 * go * on;
      out.tilt = 0.08 - 0.3 * (1 - go) * on;
      out.look = -0.8 * on;
    } else if (s.attack === "shove") {
      out.fore = (0.2 + 0.7 * go) * on;
      out.ahead = (-0.5 + (0.5 + reach) * go) * on;
      out.raise = 0.3 * go * on;
      out.pitch = 0.1 * on;
      out.tilt = 0.08 * back;
    } else {
      out.lift = (0.9 - 1.1 * go) * on;
      out.pitch = (-1.05 + 1.2 * go) * on;
      out.paws = (1 - go) * on;
      out.spread = 0.5 * go * on;
      out.nod = 0.4 * on;
      out.tilt = 0.08 * back;
    }
    return s.mood === "attack" ? 1000 : 14;
  }
  if (s.isLifted) {
    // Carried up, legs kicking. The body stays where the blades find it.
    if (s.pos.y < 0.05) return 30;
    out.pitch = -0.08;
    out.roll = Math.sin(time * 6) * 0.1;
    out.twist = s.hitSide * 0.08;
    out.paws = 0.5;
    out.spread = 0.4;
    out.nod = -0.15;
    return 20;
  }
  if (s.mood === "stagger") {
    if (s.isOpen) {
      // Thrown open: reared back and over on one side, the log askew.
      const left = s.build.stagger - s.clock;
      const on = ease(left / 0.3);
      // The chest stays where the rules have the body, so that the answer meets it.
      out.lift = 0.15 * on;
      out.ahead = -0.12 * on;
      out.pitch = -0.4 * on;
      out.roll = 0.4 * on + Math.sin(time * 7) * 0.06 * on;
      out.paws = 0.6 * on;
      out.nod = -0.35 * on;
      out.tilt = 0.5 * on;
      out.swing = 0.5 * on;
      return 25;
    }
    const on = ease((s.build.stagger - s.clock) / 0.3);
    out.twist = 0.5 * s.hitSide * on;
    if (s.hitPart === "leg") out.lift = -0.2 * on;
    out.roll = -0.25 * s.hitSide * on;
    out.nod = -0.4 * on;
    out.lift -= 0.1 * on;
    return 25;
  }
  if (s.mood === "fall") {
    const on = ease(s.age / 0.35);
    out.roll = 1.5 * on;
    out.lift = 0.25 * on - 1.6 * ease((s.age - 1.3) / 0.6);
    out.spread = 0.3;
    return 30;
  }
  if (s.wards > 0) {
    // Crouched behind the log, which it holds across its face.
    const on = ease(s.wards / 0.25);
    out.fore = on;
    out.lift = -0.15 * on;
    out.nod = 0.4 * on;
    out.spread = 0.5 * on;
    out.tilt = 0.08 * (1 - on);
    return 25;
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
  /** The body that holds the log, and the body without it. Only one shows. */
  readonly laden = new Group();
  readonly bare = new Group();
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
  private reach = 0;
  private came = false;
  /** Where a rush will end, seen from the hunter. */
  private rushGap(s: Beast, gap: number) {
    const left = Math.hypot(s.spot.x - s.pos.x, s.spot.z - s.pos.z);
    return Math.max(1.7, gap - left);
  }
  /** The log flying off a monster felled at the end of a chain. */
  private readonly loose = new Group();
  private readonly fly = { x: 0, y: 0, z: 0, vy: 0, vx: 0, vz: 0, spin: 0, on: false };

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
    // From the tail at -1.25 to the nose at 1.25.
    this.hips.add(this.laden, this.bare);
    this.bare.visible = false;
    for (const to of [this.laden, this.bare]) {
      part(to, ball, this.hide, 0, 0, -0.2, 0.7, 0.36, 0.9);
      part(to, ball, this.hide, 0, 0.02, -0.9, 0.4, 0.26, 0.35);
    }
    // Folds that hold the log, and the low ridges left when it is taken.
    for (const x of [-0.42, 0.42]) part(this.laden, ball, this.hide, x, 0.3, 0.15, 0.16, 0.36, 0.4);
    for (const z of [0.3, -0.1, -0.5]) part(this.bare, ball, this.hide, 0, 0.3, z, 0.4, 0.12, 0.14);

    this.head.position.set(0, 0, 0.5);
    this.hips.add(this.head);
    part(this.head, ball, this.hide, 0, 0.02, 0.28, 0.4, 0.24, 0.4);
    part(this.head, new BoxGeometry(0.42, 0.16, 0.3), this.hide, 0, -0.04, 0.6);
    const eye = new MeshBasicMaterial({ color: "#ffcf6a" });
    for (const x of [-0.28, 0.28])
      part(this.head, new BoxGeometry(0.1, 0.07, 0.12), eye, x, 0.1, 0.45);

    this.log.position.set(0, S.high - 0.55, 0.15);
    this.hips.add(this.log);
    this.root.add(this.loose);
    const middle = S.left - S.log / 2;
    const trunk = new CylinderGeometry(S.thick / 2, S.thick / 2.3, S.log, 7).rotateZ(-Math.PI / 2);
    part(this.log, trunk, this.wood, middle, 0, 0);
    const stub = part(this.log, new CylinderGeometry(0.08, 0.13, 0.45, 5), this.wood, 1.3, 0.25, 0);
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

  /** Set from outside to show the body without its log. */
  logTaken = false;
  /** True while the body shows without its log. */
  get isBare() {
    return this.bare.visible;
  }

  /** `gap` is how far the hunter stands from it. */
  draw(s: Beast, dt: number, time: number, gap = 3, guards = false) {
    // Measured while the attack comes, and kept once it has landed.
    if (s.landsIn !== null)
      this.reach = reachOf(s, s.attack === "rush" ? this.rushGap(s, gap) : gap, guards);
    else if (this.came) this.reach = reachOf(s, gap, guards);
    let rate = poseOf(s, this.want, time, this.reach);
    // Met on the blades, it shows the moment of contact before it is thrown back.
    if (this.came && s.landsIn === null && s.mood === "stagger") {
      const met: Beast = Object.create(s, {
        mood: { value: "attack" },
        clock: { value: s.numbers.lands },
      });
      rate = poseOf(met, this.want, time, this.reach);
    }
    this.came = s.landsIn !== null;
    const k = 1 - Math.exp(-rate * dt);
    const p = this.pose;
    for (const key of KEYS) p[key] += (this.want[key] - p[key]) * k;
    if (Math.abs(p.twist) > Math.PI && Math.abs(this.want.twist) < 0.5) {
      p.twist -= Math.PI * 2 * Math.round(p.twist / (Math.PI * 2));
    }
    // The body answers where it was struck, from the picture after the contact on.
    const jolt =
      Math.min(1, Math.max(0, s.sinceHit - 0.02) / 0.05) *
      (s.isLifted ? 0.4 : 1) *
      Math.exp(-s.sinceHit * 8) *
      (0.5 + s.hitWeight);
    const on = (part: Beast["hitPart"]) => (s.hitPart === part ? jolt : 0);
    const [head, body, leg, log] = [on("head"), on("body"), on("leg"), on("log")];
    const side = s.hitSide;
    this.root.visible = s.mood !== "gone";
    this.root.position.copy(s.pos);
    this.root.rotation.y = s.facing;
    const legZ = s.hitLeg < 2 ? 1 : -1;
    this.hips.position.set(
      -side * log * 0.25,
      0.55 + p.lift - leg * 0.22,
      p.ahead - (body + log) * 0.2,
    );
    this.hips.rotation.set(
      p.pitch - body * 0.12 - head * 0.06 + leg * 0.2 * legZ,
      p.twist + body * 0.45 * side + log * 0.2 * side,
      p.roll + body * 0.2 * side - leg * 0.35 * side,
      "YXZ",
    );
    this.head.rotation.set(p.nod - head * 0.9, p.look + head * 0.6 * side, 0, "YXZ");
    this.carry(s, dt);
    this.bare.visible = this.logTaken || this.fly.on;
    this.laden.visible = !this.bare.visible;
    this.log.visible = !this.logTaken;
    if (!this.fly.on) {
      this.log.position.set(0, SHAPE.high - 0.55 - p.fore * 0.15 + p.raise, 0.15 + p.fore * 1.35);
      this.log.rotation.set(0, p.swing + log * 0.3 * side, p.tilt + log * 0.25 * side);
    }
    const pace = Math.min(1, Math.hypot(s.vel.x, s.vel.z) / 5);
    this.stride += dt * 11 * pace;
    for (const [i, l] of this.legs.entries()) {
      const x = l.userData.side as number;
      const front = i < 2;
      const step = Math.sin(this.stride + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6 * pace;
      const buckles = i === s.hitLeg ? Math.min(1.2, leg * 1.4) : 0;
      // Hind legs stay under a reared body.
      l.rotation.set(
        step + (front ? -1.3 * p.paws : -p.pitch) + buckles * 0.8,
        0,
        x * (0.45 + p.spread * 0.6 + buckles),
      );
    }
    // A light tint for two pictures, only on what was struck, so that the shape stays.
    const flash = s.sinceHit < 0.04 ? 0.06 : 0;
    this.hide.emissive.copy(HOT).multiplyScalar(s.hitPart === "log" ? 0 : flash);
    this.wood.emissive.copy(HOT).multiplyScalar(s.hitPart === "log" ? flash : 0);
  }

  private carry(s: Beast, dt: number) {
    const f = this.fly;
    if (s.isBroken && !f.on) {
      f.on = true;
      this.loose.add(this.log);
      // Away from the hunter, in its own measure.
      const cos = Math.cos(s.facing);
      const sin = Math.sin(s.facing);
      f.vx = (s.vel.x * cos - s.vel.z * sin) * 0.3;
      f.vz = (s.vel.x * sin + s.vel.z * cos) * 0.3;
      Object.assign(f, { x: 0, y: SHAPE.high, z: 0.15, vy: 11, spin: 0 });
    } else if (!s.isBroken && f.on) {
      f.on = false;
      this.hips.add(this.log);
    }
    if (!f.on) return;
    f.vy -= 24 * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.z += f.vz * dt;
    if (f.y < 0.25) {
      f.y = 0.25;
      f.vy = Math.abs(f.vy) > 3 ? -f.vy * 0.3 : 0;
      f.vx *= 0.8;
      f.vz *= 0.8;
      f.spin += (Math.round(f.spin / Math.PI) * Math.PI - f.spin) * Math.min(1, dt * 12);
    } else f.spin += dt * 11;
    this.log.position.set(f.x, f.y - 1.5 * ease((s.age - 1.4) / 0.6), f.z);
    this.log.rotation.set(f.spin, f.spin * 0.4, f.spin * 0.5);
  }
}
