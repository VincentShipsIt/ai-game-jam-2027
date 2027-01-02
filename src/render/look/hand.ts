import { Group, type InstancedMesh, type Mesh, Object3D, Quaternion, Vector3 } from "three";
import type { Box } from "../../sim/boxes";
import type { Fighter } from "../../sim/fighter";
import type { Giant } from "../../sim/giant";
import { smooth } from "../../sim/wipe";

/** Where the fingers begin to bend and where the hand hinges, along its length. */
const KNUCKLE = 0;
const WRIST = -11;
/** From the knuckles to the fingertips. */
const REACH = 16.5;
/** The plate on the back of a hand: its rear and front edge, and the height it lies at. */
const PLATE = { rear: -10, front: 12, high: 5 };
const X = new Vector3(1, 0, 0);
const p = new Vector3();
const at = new Vector3();
const tilt = new Quaternion();
const o = new Object3D();

/** How a hand is held, in radians. Zero everywhere is the flat hand of the rules. */
export interface Pose {
  /** How far each finger bends up, away from the palm. Negative closes it. */
  fingers: [number, number, number];
  /** How far the outer fingers stand off the middle one. */
  spread: number;
  /** How far the whole hand tips up at the wrist. */
  wrist: number;
}

const FLAT: Pose = { fingers: [0, 0, 0], spread: 0, wrist: 0 };

/** Moves a point of the flat hand to where the pose has it. */
export function bend({ fingers, spread, wrist }: Pose, finger: number, out: Vector3) {
  const run = out.z - KNUCKLE;
  if (run > 0) {
    out.x += (finger - 1) * spread * run;
    const a = fingers[finger];
    if (Math.abs(a) > 1e-3) {
      const r = REACH / a,
        t = run / r,
        y = out.y;
      out.y = r - (r - y) * Math.cos(t);
      out.z = KNUCKLE + (r - y) * Math.sin(t);
    }
  }
  const z = out.z - WRIST,
    y = out.y;
  out.y = y * Math.cos(wrist) + z * Math.sin(wrist);
  out.z = WRIST + z * Math.cos(wrist) - y * Math.sin(wrist);
  return out;
}

/** `bend` for all points of the sculpture, finger by finger: thousands in one picture. */
function bendAll(pose: Pose, each: number, rest: ArrayLike<number>, to: Float32Array) {
  const cos = Math.cos(pose.wrist),
    sin = Math.sin(pose.wrist);
  for (let finger = 0; finger < 3; finger++) {
    const a = pose.fingers[finger];
    const r = REACH / a;
    const isBent = Math.abs(a) > 1e-3;
    const aside = (finger - 1) * pose.spread;
    const end = (finger + 1) * each * 3;
    for (let i = finger * each * 3; i < end; i += 3) {
      let x = rest[i],
        y = rest[i + 1],
        z = rest[i + 2];
      const run = z - KNUCKLE;
      if (run > 0) {
        x += aside * run;
        if (isBent) {
          const t = run / r;
          z = KNUCKLE + (r - y) * Math.sin(t);
          y = r - (r - y) * Math.cos(t);
        }
      }
      z -= WRIST;
      to[i] = x;
      to[i + 1] = y * cos + z * sin;
      to[i + 2] = WRIST + z * cos - y * sin;
    }
  }
}

/**
 * The hand as it is announced, `k` from 0 to 1 over that time: it rears back with its fingers
 * spread wide, and slaps flat just before it wipes.
 */
export function rearing(k: number): Pose {
  const up = smooth((k - 0.1) / 0.28) * (1 - smooth((k - 0.92) / 0.08));
  return { fingers: [0.95 * up, 0.85 * up, 0.95 * up], spread: 0.15 * up, wrist: 0.45 * up };
}

/** The hand this long after it let go: one finger after the other, then the wrist, which trails. */
export function lettingGo(age: number): Pose {
  const open = (late: number, most: number) =>
    most * smooth((age - late) / 0.14) * (1 - smooth((age - 0.65) / 0.6));
  const peel = smooth((age - 0.18) / 0.22) * (1 - smooth((age - 0.5) / 0.3));
  const trail = smooth((age - 0.5) / 0.3) * (1 - smooth((age - 0.9) / 0.5));
  return {
    fingers: [open(0.04, 1), open(0, 0.9), open(0.08, 1.05)],
    spread: open(0, 0.17),
    wrist: 0.35 * peel - 0.3 * trail,
  };
}

/**
 * The drawn hand of Breakpalm. The rules know a flat box. The picture bends the stone while nobody
 * is on it, and lays it flat again before anybody can touch it.
 */
export class Grip {
  /** Holds what is fixed to the back of the hand. */
  readonly bed = new Group();
  private readonly rest: ArrayLike<number>;
  private readonly shells?: InstancedMesh;
  private readonly shellsRest: ArrayLike<number> = [];
  private readonly pose: Pose = { fingers: [0, 0, 0], spread: 0, wrist: 0 };
  /** The pose it was last drawn in: the three fingers, and the wrist. */
  private readonly was = [0, 0, 0, 0];
  private age = 9;
  private free = 1;

  constructor(
    private readonly g: Giant,
    private readonly side: 0 | 1,
    private readonly mesh: Mesh,
    private readonly people: readonly Fighter[],
  ) {
    this.rest = mesh.geometry.getAttribute("position").array.slice();
    this.shells = mesh.children.find((c): c is InstancedMesh => "isInstancedMesh" in c);
    if (this.shells) this.shellsRest = this.shells.instanceMatrix.array.slice();
  }

  private get box(): Box {
    return this.g.hand[this.side];
  }
  private holds({ on, hook }: Fighter) {
    return on?.box === this.box || hook?.box === this.box || hook?.plate?.part === this.box;
  }

  private get wanted(): Pose {
    const { g, side } = this;
    const arm = g.arms[side];
    if (arm.left !== null) return rearing(arm.clock / (arm.clock + arm.left));
    if (this.age < 1.5) return lettingGo(this.age);
    if (g.slapIn !== null && g.strikes(this.box)) {
      // Raised to strike, flat when it lands.
      const up = smooth((1.5 - g.slapIn) / 0.5) * smooth((g.slapIn - 0.03) / 0.12);
      return { fingers: [0.6 * up, 0.5 * up, 0.6 * up], spread: 0.1 * up, wrist: 0.25 * up };
    }
    return FLAT;
  }

  draw(dt: number) {
    const arm = this.g.arms[this.side];
    this.age = arm.isLeaving
      ? this.age > 8
        ? 0
        : this.age + dt
      : this.age < 1.5
        ? this.age + dt
        : 9;
    const isHeld = this.people.some((f) => this.holds(f));
    this.free += ((isHeld ? 0 : 1) - this.free) * (1 - Math.exp(-(isHeld ? 30 : 8) * dt));
    if (this.free < 0.01) this.free = 0;
    const { pose } = this;
    const to = this.wanted;
    for (const i of [0, 1, 2]) pose.fingers[i] = to.fingers[i] * this.free;
    pose.spread = to.spread * this.free;
    pose.wrist = to.wrist * this.free;
    const { was } = this;
    const now = (i: number) => (i < 3 ? pose.fingers[i] : pose.wrist);
    // A thousandth of a radian is a centimetre at the fingertips. Flat is exactly flat.
    if (was.every((n, i) => Math.abs(n - now(i)) < 1e-3 && (n === 0) === (now(i) === 0))) return;
    for (let i = 0; i < 4; i++) was[i] = now(i);
    this.shape();
  }

  private shape() {
    const { pose, rest, bed } = this;
    const position = this.mesh.geometry.getAttribute("position");
    // The sculpture lists its three fingers one after the other, and so do the shells.
    const each = position.count / 3;
    bendAll(pose, each, rest, position.array as Float32Array);
    position.needsUpdate = true;
    const mesh = this.shells;
    if (mesh) {
      for (let i = 0; i < mesh.count; i++) {
        o.matrix.fromArray(this.shellsRest, i * 16).decompose(o.position, o.quaternion, o.scale);
        const finger = Math.floor((i * 3) / mesh.count);
        const run = Math.max(0, o.position.z - KNUCKLE) / REACH;
        tilt.setFromAxisAngle(X, -pose.wrist - pose.fingers[finger] * run);
        bend(pose, finger, o.position);
        o.quaternion.premultiply(tilt);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    // The bronze does not bend. It tips up on the fingers that rise highest under its front edge.
    const still = { ...pose, wrist: 0 };
    const high = (z: number) =>
      Math.max(...[0, 1, 2].map((f) => bend(still, f, p.set(0, PLATE.high, z)).y)) - PLATE.high;
    const front = high(PLATE.front);
    const middle = high((PLATE.front + PLATE.rear) / 2);
    const up = Math.asin(Math.max(-0.9, Math.min(0.9, front / (PLATE.front - PLATE.rear))));
    bed.quaternion.setFromAxisAngle(X, -up - pose.wrist);
    at.set(0, PLATE.high, PLATE.rear);
    bend(pose, 1, bed.position.copy(at).setY(PLATE.high + Math.max(0, middle - front / 2)));
    bed.position.sub(at.applyQuaternion(bed.quaternion));
  }

  /** Takes along what follows the box of the hand by itself. */
  carry(group: Object3D) {
    const { pos, quat } = this.box;
    tilt.copy(quat).invert();
    group.position.sub(pos).applyQuaternion(tilt).applyQuaternion(this.bed.quaternion);
    group.position.add(this.bed.position).applyQuaternion(quat).add(pos);
    group.quaternion.premultiply(tilt).premultiply(this.bed.quaternion).premultiply(quat);
  }
}
