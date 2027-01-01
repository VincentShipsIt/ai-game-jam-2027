import { Matrix4, Quaternion, Vector3 } from "three";

/** A solid box that moves. Everything the giant is made of can be hooked and climbed. */
export class Box {
  readonly pos = new Vector3();
  readonly quat = new Quaternion();
  readonly prevPos = new Vector3();
  readonly prevQuat = new Quaternion();

  constructor(
    readonly name: string,
    readonly half: Vector3,
  ) {}

  remember() {
    this.prevPos.copy(this.pos);
    this.prevQuat.copy(this.quat);
  }

  toWorld(local: Vector3, out: Vector3) {
    return out.copy(local).applyQuaternion(this.quat).add(this.pos);
  }

  toLocal(world: Vector3, out: Vector3) {
    return out.copy(world).sub(this.pos).applyQuaternion(inv.copy(this.quat).invert());
  }

  /** Speed of a point fixed to this box. */
  velocityAt(local: Vector3, dt: number, out: Vector3) {
    was.copy(local).applyQuaternion(this.prevQuat).add(this.prevPos);
    return this.toWorld(local, out).sub(was).divideScalar(dt);
  }

  /** Stretch the box between two joints, keeping its front toward `front`. */
  setBone(top: Vector3, bottom: Vector3, front: Vector3) {
    y.copy(top).sub(bottom).normalize();
    x.copy(y).cross(front).normalize();
    z.copy(x).cross(y).normalize();
    this.quat.setFromRotationMatrix(m.makeBasis(x, y, z));
    this.pos.copy(top).add(bottom).multiplyScalar(0.5);
  }
}

const inv = new Quaternion();
const was = new Vector3();
const x = new Vector3();
const y = new Vector3();
const z = new Vector3();
const m = new Matrix4();
const o = new Vector3();
const d = new Vector3();

export type Axis = 0 | 1 | 2;
export interface Face {
  axis: Axis;
  sign: 1 | -1;
}

/** Distance along the ray to the box, or -1. Also reports which face was hit. */
export function rayBox(from: Vector3, dir: Vector3, box: Box, far: number, face?: Face): number {
  box.toLocal(from, o);
  d.copy(dir).applyQuaternion(inv.copy(box.quat).invert());
  let near = 0;
  let end = far;
  let axis: Axis = 0;
  let sign: 1 | -1 = 1;
  let entered = false;
  for (const a of [0, 1, 2] as const) {
    const h = box.half.getComponent(a);
    const p = o.getComponent(a);
    const v = d.getComponent(a);
    if (Math.abs(v) < 1e-8) {
      if (Math.abs(p) > h) return -1;
      continue;
    }
    const t1 = (-Math.sign(v) * h - p) / v;
    const t2 = (Math.sign(v) * h - p) / v;
    if (t1 > near) {
      near = t1;
      axis = a;
      sign = v > 0 ? -1 : 1;
      entered = true;
    }
    end = Math.min(end, t2);
    if (near > end) return -1;
  }
  if (!entered) return -1;
  if (face) {
    face.axis = axis;
    face.sign = sign;
  }
  return near;
}

/** The face nearest to a point given in the box's own coordinates. */
export function nearestFace(local: Vector3, half: Vector3): Face & { depth: number } {
  let best: Face & { depth: number } = { axis: 0, sign: 1, depth: Number.POSITIVE_INFINITY };
  for (const a of [0, 1, 2] as const) {
    const p = local.getComponent(a);
    const depth = half.getComponent(a) - Math.abs(p);
    if (depth < best.depth) best = { axis: a, sign: p < 0 ? -1 : 1, depth };
  }
  return best;
}

export function faceNormal(face: Face, box: Box, out: Vector3) {
  return out.set(0, 0, 0).setComponent(face.axis, face.sign).applyQuaternion(box.quat);
}

const reach = new Vector3();
const side = new Vector3();
/** Elbow or knee position for a two-bone limb that bends toward `bend`. */
export function joint(a: Vector3, b: Vector3, l1: number, l2: number, bend: Vector3, out: Vector3) {
  reach.copy(b).sub(a);
  const full = reach.length();
  const len = Math.min(Math.max(full, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
  reach.divideScalar(full || 1);
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  side.copy(bend).addScaledVector(reach, -bend.dot(reach)).normalize();
  return out.copy(a).addScaledVector(reach, along).addScaledVector(side, off);
}

/** Small repeatable random generator, so a fight can be replayed exactly. */
export function random(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
