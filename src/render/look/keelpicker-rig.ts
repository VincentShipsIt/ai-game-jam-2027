import {
  Bone,
  type BufferGeometry,
  Euler,
  type Material,
  Matrix4,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import { joint } from "../../sim/boxes";
import type { Keelpicker } from "../../sim/keelpicker";

export const B = {
  torso: 0,
  neck: 1,
  head: 2,
  jaw: 3,
  rump: 4,
  chest: 5,
  girdle: 6,
  upper: 8,
  elbow: 10,
  fore: 12,
  foot: 14,
  claws: 16,
  coil: 18,
  count: 19,
};

const X = new Vector3(1, 0, 0);
/** Curled up, the body rides this far above the hub plate, clear of the wound. */
const COIL_RISE = 24;
/** How far the head may rear above its box to roar. */
const MAX_RISE = 4;
export const BONE = 10.5;
/** Where the jaw and the claws hinge. */
export const JAW = new Vector3(0, -1.5, -7);
export const KNUCKLE = new Vector3(0, -0.5, 5);

export const frame = (x: number, y: number, z: number, tilt = 0) =>
  new Matrix4().makeRotationX(tilt).setPosition(x, y, z);

/**
 * The frame of one arm bone. `y` runs up the bone and `x` points out of the bend of the elbow,
 * so the outside of the arm stays outside however the boxes roll.
 */
export function limb(top: Vector3, bottom: Vector3, bend: Vector3, out: Matrix4) {
  const y = new Vector3().subVectors(top, bottom).normalize();
  const x = bend.clone().addScaledVector(y, -bend.dot(y)).normalize();
  const z = new Vector3().crossVectors(x, y);
  return out
    .makeBasis(x, y, z)
    .setPosition(new Vector3().addVectors(top, bottom).multiplyScalar(0.5));
}

/** Which way the elbow points, seen from the line between shoulder and wrist. */
export function bendOf(
  shoulder: Vector3,
  elbow: Vector3,
  wrist: Vector3,
  fallback: Vector3,
  out: Vector3,
) {
  const line = new Vector3().subVectors(wrist, shoulder);
  const len = line.length();
  line.divideScalar(len || 1);
  out.subVectors(elbow, shoulder);
  out.addScaledVector(line, -out.dot(line));
  // A straight arm has no bend of its own.
  return out.addScaledVector(fallback, 2.5).normalize();
}

const rot = new Matrix4();
export function elbowFrame(upper: Matrix4, fore: Matrix4, at: Vector3, out: Matrix4) {
  const a = new Quaternion().setFromRotationMatrix(rot.extractRotation(upper)),
    b = new Quaternion().setFromRotationMatrix(rot.extractRotation(fore));
  return out.makeRotationFromQuaternion(a.slerp(b, 0.5)).setPosition(at);
}

/** The pose in which the body is built, measured from the middle of the body on the ground. */
export const rest = (() => {
  const m = Array.from({ length: B.count }, () => new Matrix4());
  m[B.torso] = frame(0, 24, 0);
  m[B.rump] = frame(0, 24, 0);
  m[B.chest] = frame(0, 24, 0);
  m[B.head] = frame(0, 17, 42, 0.04);
  m[B.neck] = frame(0, 17, 42, 0.04);
  m[B.jaw] = frame(JAW.x, JAW.y, JAW.z).premultiply(m[B.head]);
  for (const i of [0, 1]) {
    const s = i ? 1 : -1;
    const sh = new Vector3(s * 20, 26, 7),
      wr = new Vector3(s * 32, 5, 24),
      el = new Vector3();
    joint(sh, wr, 21, 21, new Vector3(s, 0.5, 0.2), el);
    const bend = bendOf(sh, el, wr, new Vector3(s, 0.5, 0), new Vector3());
    m[B.girdle + i] = frame(sh.x, sh.y, sh.z);
    limb(sh, el, bend, m[B.upper + i]);
    limb(el, wr, bend, m[B.fore + i]);
    elbowFrame(m[B.upper + i], m[B.fore + i], el, m[B.elbow + i]);
    m[B.foot + i] = frame(s * 32, 4.5, 24);
    m[B.claws + i] = frame(KNUCKLE.x, KNUCKLE.y, KNUCKLE.z).premultiply(m[B.foot + i]);
  }
  return m;
})();

export const hinge = (base: Matrix4, at: Vector3, angle: number, out: Matrix4) =>
  out.makeRotationAxis(X, angle).setPosition(at).premultiply(base);

/** One skin over all the bones. */
export function rig(geometry: BufferGeometry, coarse: BufferGeometry, material: Material) {
  const mesh = new SkinnedMesh(geometry, material);
  const bones = rest.map(() => {
    const b = new Bone();
    b.matrixAutoUpdate = false;
    mesh.add(b);
    return b;
  });
  mesh.bind(
    new Skeleton(
      bones,
      rest.map((m) => m.clone().invert()),
    ),
    new Matrix4(),
  );
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  const mirror = new SkinnedMesh(coarse, material);
  mirror.bind(mesh.skeleton, new Matrix4());
  mirror.frustumCulled = false;
  mesh.add(mirror);
  return { mesh, mirror, now: bones.map((b) => b.matrix) };
}

const sh = new Vector3(),
  el = new Vector3(),
  wr = new Vector3(),
  bend = new Vector3(),
  fall = new Vector3(),
  one = new Vector3(),
  qa = new Quaternion(),
  qb = new Quaternion(),
  qc = new Quaternion(),
  pa = new Vector3(),
  pb = new Vector3(),
  pc = new Vector3(),
  tmpM = new Matrix4(),
  goal = new Matrix4(),
  core = new Matrix4(),
  spin = new Quaternion(),
  tuck = new Vector3();
const unTorso = rest[B.torso].clone().invert();
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

/** Blend a bone from where its box is toward where it lies curled up. */
function toward(m: Matrix4, k: number, scale: number) {
  if (k <= 0) return m;
  m.decompose(pa, qa, one);
  goal.decompose(pb, qb, tuck);
  return m.compose(pa.lerp(pb, k), qa.slerp(qb, k), one.setScalar(scale));
}
/** A place in the curled body, measured from the middle of the trunk. */
function curled(x: number, y: number, z: number, pitch: number, roll = 0) {
  goal.makeRotationFromEuler(eul.set(pitch, 0, roll, "ZXY")).setPosition(x, y, z);
  return goal.premultiply(core);
}
const eul = new Euler();

/** Bend one end of the trunk about a hinge in its own frame. */
function flex(out: Matrix4, base: Matrix4, z: number, angle: number) {
  out.makeTranslation(0, 4, -z);
  out.premultiply(tmpM.makeRotationX(angle));
  tmpM.makeTranslation(0, -4, z);
  return out.premultiply(tmpM).premultiply(base);
}

/** Put every bone where the rules have its box. */
export function pose(now: Matrix4[], g: Keelpicker, gape: number, dig: number) {
  const c = g.curl;
  const k = smooth(c * 1.2);
  // In the last part of the curl the folded body gives way to the tight coil.
  const swap = smooth((c - 0.55) / 0.4);
  const keep = Math.max(0.001, 1 - swap);
  // The boxes of the body meet in the middle of the wheel. The curled body keeps its place
  // over the hub plate, so that it never covers the wound.
  pc.copy(g.torso.pos);
  pc.y += (g.hubPlate.box.pos.y + COIL_RISE - g.hub.y) * c;
  spin.copy(g.torso.quat);
  core.compose(pc, spin, one.set(1, 1, 1));
  now[B.coil].compose(pc, spin, one.setScalar(Math.max(0.001, swap)));

  const girth = (1 - 0.3 * k) * keep;
  now[B.torso].compose(pc, spin, one.setScalar(girth));
  flex(now[B.rump], now[B.torso], -6, -1.1 * k);
  flex(now[B.chest], now[B.torso], 7, 1.1 * k);

  const small = (1 - 0.5 * smooth(c)) * keep;
  now[B.head].compose(g.head.pos, g.head.quat, one.set(1, 1, 1));
  gape *= 1 - smooth(c * 1.6);
  // To open wide the skull rears up as the jaw drops, and the chin stays out of the water.
  const low = 1 - smooth((g.head.pos.y - 11) / 10);
  const rear = Math.max(0, gape - 0.1) * (0.45 + 0.3 * low);
  if (rear > 0) {
    tmpM.makeTranslation(0, 0, 4).premultiply(goal.makeRotationX(-rear));
    now[B.head].multiply(goal.makeTranslation(0, 0, -4)).multiply(tmpM);
  }
  hinge(now[B.head], JAW, gape, now[B.jaw]);
  if (c <= 0) {
    const chin = pb.set(0, -10, 26).applyMatrix4(now[B.jaw]).y;
    const floor = 2;
    const up = Math.min(MAX_RISE, Math.max(0, floor - chin)) * smooth(gape / 0.25);
    now[B.head].elements[13] += up;
    now[B.jaw].elements[13] += up;
  } else {
    curled(0, -9, 6, 2.3);
    toward(now[B.head], k, small);
    hinge(now[B.head], JAW, gape, now[B.jaw]);
  }

  // The neck sits halfway between where the trunk and the head would have it.
  tmpM.multiplyMatrices(now[B.chest], unTorso).multiply(rest[B.neck]);
  tmpM.decompose(pa, qa, one);
  now[B.head].decompose(pb, qb, tuck);
  now[B.neck].compose(pa.lerp(pb, 0.5), qa.slerp(qb, 0.5), one.lerp(tuck, 0.5));

  for (const i of [0, 1]) {
    const s = i ? 1 : -1;
    const up = g.upper[i],
      fo = g.fore[i];
    const limbK = (1 - 0.55 * smooth(c)) * keep;
    up.toWorld(sh.set(0, BONE, 0), sh);
    fo.toWorld(wr.set(0, -BONE, 0), wr);
    up.toWorld(el.set(0, -BONE, 0), el);
    fo.toWorld(pb.set(0, BONE, 0), pb);
    el.lerp(pb, 0.5);
    if (c > 0) {
      // Fold the arms in against the belly.
      sh.lerp(pc.set(s * 7, -2, 6).applyMatrix4(core), k);
      el.lerp(pc.set(s * 9, -8, 0).applyMatrix4(core), k);
      wr.lerp(pc.set(s * 6, -9, -7).applyMatrix4(core), k);
    }
    fall.set(s, 0.5, 0).applyQuaternion(spin);
    bendOf(sh, el, wr, fall, bend);
    now[B.girdle + i].compose(sh, spin, one.setScalar(limbK));
    limb(sh, el, bend, now[B.upper + i]).scale(one.setScalar(limbK));
    limb(el, wr, bend, now[B.fore + i]).scale(one.setScalar(limbK));
    elbowFrame(now[B.upper + i], now[B.fore + i], el, now[B.elbow + i]).scale(one.setScalar(limbK));
    const f = g.foot[i];
    qc.copy(f.quat).slerp(spin, k);
    pc.copy(wr);
    pc.y -= 0.5 * limbK;
    if (c <= 0) pc.copy(f.pos);
    else pc.lerp(f.pos, 1 - smooth(c * 4));
    now[B.foot + i].compose(pc, qc, one.setScalar(limbK));
    hinge(now[B.foot + i], KNUCKLE, dig + 0.6 * k, now[B.claws + i]);
  }
}
