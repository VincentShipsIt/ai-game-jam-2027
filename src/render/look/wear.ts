import {
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  RingGeometry,
  type Scene,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import type { Giant, Plate } from "../../sim/giant";
import { type Stage, stageOf, within } from "../../sim/stages";
import { T } from "../../sim/tuning";
import { coastRadius } from "./coast";
import { type Point, Sculpt } from "./sculpt";

const HOT = new Color(1.15, 0.3, 0.04);
const LOOSE = new Color(1.1, 0.8, 0.25);
/** How flat the plate on a hand is pressed. */
export const FLAT = 0.45;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const q = new Quaternion();
const v = new Vector3();

/** A point on the outside of a plate. `u` runs across one face, `y` along it, both -1 to 1. */
function surface(p: Plate) {
  const h = p.box.half;
  if (p.kind === "leg")
    return {
      faces: 4,
      at: (f: number, u: number, y: number, off: number): Point => {
        const a = f * Math.PI * 0.5 + Math.atan(u);
        const r = coastRadius(a, 6) * (h.x + 0.7 + off);
        return [r * Math.sin(a), y * h.y * 0.95, r * Math.cos(a)];
      },
    };
  if (p.kind === "shoulder")
    return {
      faces: 1,
      at: (_: number, u: number, y: number, off: number): Point => [
        (p.side ? 1 : -1) * (h.x + 0.8 + off - 3.2 * u * u),
        y * h.y * 0.9,
        u * h.z,
      ],
    };
  const flat = p.kind === "hand";
  const [w, l, d] = flat ? [h.x, h.z, h.y] : [h.x, h.y, h.z];
  return {
    faces: 1,
    at: (_: number, u: number, y: number, off: number): Point => {
      const out = d + 0.9 + off - 1.62 * u * u - 0.64 * y * y;
      const x = u * w * 0.85;
      return flat ? [x, out, -y * l * 0.9] : [x, y * l * 0.9, out];
    },
  };
}

/** Splits of light across a plate, and a bright rim for when it hangs loose. */
function marks(p: Plate) {
  const { faces, at } = surface(p);
  const rand = random(77 + p.side * 13 + p.name.length);
  const splits = new Sculpt();
  const rim = new Sculpt();
  /** A band along a path, tapering to its ends. */
  const line = (s: Sculpt, f: number, path: [number, number][], width: number, taper = 1) => {
    const n = path.length - 1;
    s.grid(1, n * 3, (a, b) => {
      const t = b * n;
      const i = Math.min(n - 1, Math.floor(t));
      const [u0, y0] = path[i],
        [u1, y1] = path[i + 1];
      const k = t - i;
      const len = Math.hypot(u1 - u0, y1 - y0) || 1;
      const w = width * (1 - taper + taper * Math.sin(Math.PI * b) ** 0.6) * (a * 2 - 1);
      return [
        at(
          f,
          u0 + (u1 - u0) * k - ((y1 - y0) / len) * w,
          y0 + (y1 - y0) * k + ((u1 - u0) / len) * w,
          0,
        ),
        "#ffffff",
      ];
    });
  };
  for (let f = 0; f < faces; f++) {
    for (const start of faces > 1 ? [-0.5, 0.1, 0.6] : [-0.6, -0.2, 0.25, 0.65]) {
      let u = start + (rand() - 0.5) * 0.15;
      const path: [number, number][] = [];
      for (let i = 0; i <= 10; i++) {
        path.push([u, 0.9 - i * 0.18]);
        u = Math.max(-0.95, Math.min(0.95, u + (rand() - 0.5) * 0.22));
      }
      line(splits, f, path, 0.012);
      for (const [j, dir] of [
        [3, 1],
        [6, -1],
      ]) {
        const [bu, by] = path[j];
        line(
          splits,
          f,
          [
            [bu, by],
            [bu + dir * 0.12, by - 0.06],
            [bu + dir * 0.18, by - 0.2],
            [bu + dir * 0.3, by - 0.26],
          ],
          0.008,
          0.6,
        );
      }
    }
    const edge = (fixed: number, isLevel: boolean) =>
      Array.from({ length: 9 }, (_, i): [number, number] =>
        isLevel ? [-0.96 + i * 0.24, fixed] : [fixed, -0.96 + i * 0.24],
      );
    for (const y of [-0.9, 0.9]) line(rim, f, edge(y, true), 0.014, 0);
    if (faces === 1) for (const u of [-0.96, 0.96]) line(rim, f, edge(u, false), 0.022, 0);
  }
  const make = (s: Sculpt) => {
    const mesh = s.mesh(new MeshBasicMaterial({ side: DoubleSide, fog: false }));
    mesh.castShadow = mesh.receiveShadow = false;
    mesh.visible = false;
    return mesh;
  };
  return { splits: make(splits), rim: make(rim) };
}

/**
 * Shows at a glance how far each plate is: clean while whole, split by glowing cracks, then hanging
 * off its seat and rattling inside a bright rim. It reads the state anew every picture.
 */
export class Wear {
  private readonly plates = new Map<
    Plate,
    ReturnType<typeof marks> & { jolt: number; was: Stage }
  >();

  add(p: Plate, group: Object3D) {
    const m = marks(p);
    group.add(m.splits, m.rim);
    this.plates.set(p, { ...m, jolt: 0, was: "whole" });
  }

  /** A blow landed on it. */
  jolt(p: Plate, amount: number) {
    const m = this.plates.get(p);
    if (m) m.jolt = Math.min(1.5, m.jolt + amount);
  }

  drop(p: Plate) {
    const m = this.plates.get(p);
    if (!m) return;
    m.splits.removeFromParent();
    m.rim.removeFromParent();
    this.plates.delete(p);
  }

  /** Puts the plate in its place, as its state has it. */
  draw(p: Plate, group: Object3D, cracks: Mesh, dt: number, time: number) {
    const m = this.plates.get(p);
    if (!m) return;
    const stage = stageOf(p);
    if (stage !== m.was) m.jolt = 1.5;
    m.was = stage;
    m.jolt = Math.max(0, m.jolt - dt * 5);
    const k = within(p);
    const isCracked = stage === "cracked",
      isLoose = stage === "loose";
    // Whole armour only takes scratches.
    const indices = cracks.geometry.index!.count;
    cracks.visible = stage === "whole" && k > 0.1;
    cracks.geometry.setDrawRange(0, 6 * Math.floor((indices * k * 0.5) / 6));
    m.splits.visible = isCracked || isLoose;
    m.rim.visible = isLoose;
    const pulse = 0.75 + 0.25 * Math.sin(time * (isLoose ? 9 : 4));
    if (m.splits.visible) {
      const count = m.splits.geometry.index!.count;
      m.splits.geometry.setDrawRange(
        0,
        isLoose ? count : 6 * Math.floor((count * (0.6 + 0.4 * k)) / 6),
      );
      m.splits.material.color.copy(isLoose ? LOOSE : HOT).multiplyScalar(pulse + m.jolt * 0.15);
    }
    if (isLoose) m.rim.material.color.copy(LOOSE).multiplyScalar(pulse);
    group.position.copy(p.box.pos);
    group.quaternion.copy(p.box.quat);
    group.scale.set(1, p.kind === "hand" ? FLAT : 1, 1);
    const shake =
      (isLoose ? 0.5 + 0.5 * Math.sin(time * 23) * Math.sin(time * 7) : 0) + m.jolt * 0.4;
    const off = isLoose ? 1 : isCracked ? 0.15 * k : 0;
    if (p.kind === "leg") {
      const s = 1 + off * 0.03 + m.jolt * 0.006;
      group.scale.set(s, 1, s);
      group.quaternion.multiply(q.setFromAxisAngle(X, off * 0.035 + shake * 0.012));
      group.position.add(v.set(0, -off * 1.4, 0).applyQuaternion(p.box.quat));
    } else {
      const out =
        p.kind === "hand"
          ? v.set(0, 1, 0)
          : p.kind === "chest"
            ? v.set(0, 0, 1)
            : v.set(p.side ? 1 : -1, 0, 0);
      group.position.add(out.multiplyScalar(off * 0.5 + shake * 0.12).applyQuaternion(p.box.quat));
      group.quaternion.multiply(
        q.setFromAxisAngle(p.kind === "shoulder" ? X : Z, off * 0.06 + shake * 0.015),
      );
    }
  }
}

/** Where the hand will come down: a ring that closes in, red while it follows and white once set. */
export class Warning {
  private readonly group = new Group();
  private readonly edge: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly closing: Mesh<RingGeometry, MeshBasicMaterial>;

  constructor(scene: Scene) {
    const ring = (inner: number, opacity: number) =>
      new Mesh(
        new RingGeometry(inner, 1, 64),
        new MeshBasicMaterial({
          transparent: true,
          opacity,
          side: DoubleSide,
          depthWrite: false,
          fog: false,
        }),
      );
    this.edge = ring(0.86, 0.9);
    this.closing = ring(0.9, 0.95);
    this.group.add(this.edge, this.closing);
    scene.add(this.group);
    this.group.visible = false;
  }

  draw(g: Giant, time: number) {
    const left = g.slapIn;
    this.group.visible = left !== null;
    if (left === null) return;
    const out = g.slapOut;
    // Drawn around the spot itself. A ring as wide as the hand would fill the whole view.
    const r = 2.2;
    // Just off the armour, behind whoever clings there.
    this.group.position.copy(g.slapAt).addScaledVector(out, 2.6);
    this.group.quaternion.setFromUnitVectors(Z, out);
    const k = Math.min(1, left / (T.slap.aim + T.slap.down));
    this.edge.scale.setScalar(r);
    this.closing.scale.setScalar(r * (1 + 1.1 * k));
    for (const m of [this.edge, this.closing])
      if (g.isSet) m.material.color.setScalar(1.2 + 0.3 * Math.sin(time * 40));
      else m.material.color.setRGB(1.5, 0.1, 0.05);
  }
}
