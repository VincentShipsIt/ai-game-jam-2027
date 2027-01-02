import { Box3, Group, type Material, type Mesh, type Object3D, Vector3 } from "three";
import type { Hand, WeaponId } from "../../sim/weapons";
import { Sculpt } from "./sculpt";

/**
 * Plain stand-ins for what a hunter holds and wears. One function makes each model, and swapping
 * that function swaps the model. A weapon has its grip at the origin and runs along +y; its length
 * is measured from the model. The winch turns about its own y axis, and the ring has its hole
 * along z.
 */
const grip = "#352d2b",
  brass = "#dfac5e",
  steel = "#d5dee8",
  spine = "#7d8a99";

/** One long curved stripping knife. Plain on purpose: its look comes later. */
function knife(material: Material) {
  const s = new Sculpt();
  s.loft(grip, [
    [-0.2, 0, 0],
    [-0.19, 0.036, 0.04],
    [0.13, 0.032, 0.036],
  ]);
  s.loft(brass, [
    [0.12, 0.03, 0.04],
    [0.13, 0.045, 0.11],
    [0.17, 0.045, 0.11],
    [0.18, 0.03, 0.06],
  ]);
  // A long, even sweep back toward the spine, widest two thirds out.
  const along = (t: number) => ({ y: 0.17 + t * 1.45, z: -0.34 * t * t });
  const width = (t: number) =>
    t > 0.97 ? 0.004 : 0.07 + 0.07 * Math.sin(Math.PI * t ** 1.3) * (1 - t ** 6);
  for (const side of [-1, 1])
    for (const [from, to, color] of [
      [-1, -0.2, spine],
      [-0.2, 1, steel],
    ] as const)
      s.grid(1, 12, (u, v) => {
        const k = from + (to - from) * u;
        const { y, z } = along(v);
        const thick = 0.035 * (1 - Math.abs(k + 0.2) / 1.2) * (1 - v * 0.7);
        return [[side * Math.max(0, thick), y, z + k * width(v)], color, 1.25];
      });
  return s.mesh(material);
}

const MODELS: Record<WeaponId, (material: Material) => Object3D> = { knives: knife };

/** +x is the hunter's left, because the hunter faces +z. */
export const sideOf = (hand: Hand) => (hand === "left" ? 1 : -1);

/** One piece of a weapon, with the point and the middle of its edge for the trail. */
export function heldModel(id: WeaponId, material: Material) {
  const mesh = MODELS[id](material);
  const box = new Box3().setFromObject(mesh);
  const length = box.max.y;
  return { mesh, tip: new Vector3(0, length, 0), root: new Vector3(0, length * 0.45, 0) };
}

/** The winch on the hip: a cable drum on its side, between two bronze cheeks. */
export function winch(material: Material) {
  const s = new Sculpt();
  const disc = (y: number, r: number, h: number, color: string) =>
    s.loft(
      color,
      [
        [y - h, 0, 0],
        [y - h, r, r],
        [y + h, r, r],
        [y + h, 0, 0],
      ],
      12,
    );
  disc(-0.06, 0.12, 0.014, brass);
  disc(0.06, 0.12, 0.014, brass);
  disc(0, 0.085, 0.05, "#1b2433");
  disc(0.085, 0.04, 0.02, "#252327");
  // Spokes, so that it is seen to turn.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    s.sweep("#252327", [
      [0, 0.08, 0, 0.014],
      [Math.cos(a) * 0.115, 0.08, Math.sin(a) * 0.115, 0.014],
    ]);
  }
  return s.mesh(material);
}

/** A plain sheath that fits around the blade of `weapon`. */
export function sheath(material: Material, weapon: Object3D) {
  const box = new Box3().setFromObject(weapon);
  const length = box.max.y;
  const from = length * 0.1;
  const thick = (box.max.x - box.min.x) / 2 + 0.01;
  // Follow the middle of the blade, measured in slices.
  const slice = (y: number) => {
    let low = Number.POSITIVE_INFINITY,
      high = Number.NEGATIVE_INFINITY;
    weapon.traverse((o) => {
      const at = (o as Mesh).geometry?.getAttribute("position");
      if (!at) return;
      for (let i = 0; i < at.count; i++) {
        if (Math.abs(at.getY(i) - y) > length * 0.08) continue;
        low = Math.min(low, at.getZ(i));
        high = Math.max(high, at.getZ(i));
      }
    });
    return low > high ? { z: 0, r: 0.05 } : { z: (low + high) / 2, r: (high - low) / 2 + 0.015 };
  };
  const s = new Sculpt();
  const rings = [0.12, 0.3, 0.5, 0.7, 0.88, 0.97].map(
    (k): [number, number, number, number, number] => {
      const { z, r } = slice(length * k);
      return [length * k, thick, r, 0, z];
    },
  );
  s.loft("#5c3a26", [...rings, [length * 1.03, 0, 0, 0, rings[5][4]]], 6);
  s.loft(
    brass,
    [
      [from, thick + 0.01, rings[0][2] + 0.01, 0, rings[0][4]],
      [from + 0.06, thick + 0.01, rings[0][2] + 0.01, 0, rings[0][4]],
    ],
    6,
  );
  return s.mesh(material);
}

/** The ring that guides the cable off the belt. */
export function guideRing(material: Material) {
  const s = new Sculpt();
  s.sweep(
    brass,
    Array.from({ length: 13 }, (_, i): [number, number, number, number] => {
      const a = (i / 12) * Math.PI * 2;
      return [Math.cos(a) * 0.065, Math.sin(a) * 0.065, 0, 0.02];
    }),
  );
  return s.mesh(material);
}

/** Half width and half depth of the path the ring runs on, clear of coat and winch. */
const PATH = { x: 0.42, z: 0.34, y: 0.08 };

/**
 * The belt: one winch fixed on the hip and a ring that runs around to the side the hook is on.
 * The ring is where the cable starts, so the cable never crosses the body.
 */
export class Belt {
  readonly group = new Group();
  readonly drum: Object3D;
  readonly ring: Object3D;
  private turn = 0;
  private readonly to = new Vector3();

  constructor(material: Material) {
    // Fixed on the left hip, on its side.
    const mount = new Group();
    mount.position.set(sideOf("left") * 0.27, PATH.y, 0);
    mount.rotation.z = -Math.PI / 2;
    this.drum = winch(material);
    mount.add(this.drum);
    this.ring = guideRing(material);
    this.group.add(mount, this.ring);
    this.place();
  }
  /** Where the ring sits for a cable that leaves along `way`, in the frame of the hips. */
  seat(way: Vector3, out: Vector3) {
    const turn = Math.atan2(way.x / PATH.x, way.z / PATH.z);
    return out.set(Math.sin(turn) * PATH.x, PATH.y, Math.cos(turn) * PATH.z);
  }
  /** The drum turns as cable runs in or out. */
  wind(speed: number, dt: number) {
    this.drum.rotation.y += speed * dt * 0.6;
  }
  private place() {
    this.ring.position.set(Math.sin(this.turn) * PATH.x, PATH.y, Math.cos(this.turn) * PATH.z);
    this.ring.rotation.y = this.turn;
  }
  /** `hook` is where the hook is in the world, or null to rest in front. */
  follow(hook: Vector3 | null, dt: number) {
    let want = 0;
    if (hook) {
      this.group.updateWorldMatrix(true, false);
      this.group.worldToLocal(this.to.copy(hook));
      if (Math.hypot(this.to.x, this.to.z) > 0.05)
        want = Math.atan2(this.to.x / PATH.x, this.to.z / PATH.z);
      else want = this.turn;
    }
    const d = Math.atan2(Math.sin(want - this.turn), Math.cos(want - this.turn));
    // With the cable out the ring is pulled round at once.
    this.turn += d * (hook ? 1 : 1 - Math.exp(-8 * dt));
    this.place();
  }
}

const gap = new Vector3();
const off = new Vector3();
/**
 * Moves a hand and turns its weapon out of the way of the cable that leaves `from` along `way`.
 * `length` is how far the weapon reaches from the hand.
 */
export function clearOf(from: Vector3, way: Vector3, hand: Vector3, to: Vector3, length: number) {
  const room = 0.45;
  const push = (p: Vector3) => {
    const t = Math.max(0, gap.subVectors(p, from).dot(way));
    off.copy(from).addScaledVector(way, t);
    off.subVectors(p, off);
    const d = off.length();
    if (d >= room) return false;
    if (d < 0.01) off.set(0, 0, 1).addScaledVector(way, -way.z);
    off.setLength(room - d);
    p.add(off);
    return true;
  };
  push(hand);
  to.normalize();
  for (const share of [0.4, 0.7, 1]) {
    const end = tip.copy(hand).addScaledVector(to, length * share);
    if (push(end)) to.subVectors(end, hand).normalize();
  }
}
const tip = new Vector3();
