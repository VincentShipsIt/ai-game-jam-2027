import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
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
import { HANG, type Stage, stageOf, within, worn } from "../../sim/stages";
import { T } from "../../sim/tuning";
import { glow as glowMap, UP } from "../shapes";
import { formOf, laidDown, shapeOf } from "./armour";
import { coastRadius, halo } from "./coast";
import { type Point, Sculpt } from "./sculpt";
import { GLANCE, rocking, smooth, type Weight } from "./weight";

const HOT = new Color(1.15, 0.3, 0.04);
const LOOSE = new Color(1.5, 1.25, 0.95);
const BEHIND = new Color(2.2, 1.5, 0.7);
const SEAM = new Color(0.5, 1.6, 2.2);
/** The edge of a struck plate moves no further than this, in metres, or it would leave the giant. */
const SWEEP = 1.1;
/** How flat the plate on a hand is pressed. */
export const FLAT = 0.45;
const X = new Vector3(1, 0, 0);
const Z = new Vector3(0, 0, 1);
const q = new Quaternion();
const v = new Vector3();

/** A point on the outside of a plate. `u` runs across one face, `y` along it, both -1 to 1. */
function surface(p: Plate) {
  const h = p.box.half;
  if (formOf(p) === "shell")
    return {
      faces: 4,
      at: (f: number, u: number, y: number, off: number): Point => {
        const a = f * Math.PI * 0.5 + Math.atan(u);
        const r = coastRadius(a, 6) * (h.x + 0.7 + off);
        return [r * Math.sin(a), y * h.y * 0.95, r * Math.cos(a)];
      },
    };
  if (formOf(p) === "side")
    return {
      faces: 1,
      at: (_: number, u: number, y: number, off: number): Point => [
        (p.side ? 1 : -1) * (h.x + 0.8 + off - 3.2 * u * u),
        y * h.y * 0.9,
        u * h.z,
      ],
    };
  const flat = formOf(p) === "top";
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
  }
  outline(p, rim);
  return { splits: onPlate(splits), rim: onPlate(rim) };
}

/** A bright band along the real edges of a plate. */
function outline(p: Plate, s: Sculpt) {
  const isFlat = formOf(p) === "top";
  const { x, y, z } = p.box.half;
  const shape = shapeOf(
    isFlat ? { kind: laidDown(p), side: p.side, box: { half: new Vector3(x, z, y) } } : p,
  );
  const at = (f: number, k: number, u: number, v: number): [Point, string] => {
    const [a, b, c] = shape.scale(f, k, u, v, 0.45);
    return [isFlat ? [a, c, -b] : [a, b, c], "#ffffff"];
  };
  const thick = 0.5 / shape.span;
  const thin = 0.5 / shape.width;
  for (let f = 0; f < shape.faces; f++) {
    s.grid(16, 1, (u, v) => at(f, 0, u * 2 - 1, v * thick));
    s.grid(16, 1, (u, v) => at(f, shape.count - 1, u * 2 - 1, 1 - v * thick));
    if (shape.faces > 1) continue;
    for (let k = 0; k < shape.count; k++)
      for (const side of [-1, 1]) s.grid(1, 8, (u, v) => at(f, k, side * (1 - u * thin), v));
  }
}

/** The light behind a loose plate, fixed to the body where the plate sat. */
function bed(p: Plate) {
  const { faces, at } = surface(p);
  const s = new Sculpt();
  const back = formOf(p) === "shell" ? -0.5 : formOf(p) === "side" ? -1.6 : -1.2;
  for (let f = 0; f < faces; f++)
    s.grid(12, 12, (u, v) => {
      const x = u * 2 - 1,
        y = v * 2 - 1;
      // Brightest at the top, where the gap is widest, and fading out at the edges.
      const up = 0.35 + 0.65 * v;
      const top = Math.min(1, (1 - v) * 5);
      if (faces > 1) return [at(f, x, y * 1.15, back), "#ffffff", up * top];
      const round = Math.max(0, 1 - Math.hypot(x, y) ** 2.5);
      return [at(f, x * 1.3, y * 1.3 + 0.1, back), "#ffffff", up * Math.min(1, round * 1.8)];
    });
  const mesh = s.mesh(
    new MeshBasicMaterial({
      vertexColors: true,
      side: DoubleSide,
      fog: false,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  );
  mesh.castShadow = mesh.receiveShadow = false;
  return mesh;
}

/**
 * Light that lies on a plate. It is drawn after the armour and leaves no depth behind, so that
 * whoever clings there is drawn over it, however far the light stands off the metal.
 */
function onPlate(s: Sculpt) {
  const mesh = s.mesh(new MeshBasicMaterial({ side: DoubleSide, fog: false, depthWrite: false }));
  mesh.castShadow = mesh.receiveShadow = mesh.visible = false;
  // After the giant, before the hunters.
  mesh.renderOrder = 3;
  return mesh;
}

/** The seam a full chain opens: a bright gash that dims at once and closes to a narrow line. */
export const GASH = { wide: 0.02, narrow: 0.009, bright: 1, calm: 0.5, dims: 0.1, closes: 0.2 };
/** How bright it is at this age, and how far it has closed, 0 to 1. */
export const gashAt = (age: number) => ({
  bright: GASH.calm + (GASH.bright - GASH.calm) * (1 - smooth(age / GASH.dims)),
  closed: smooth((age - GASH.dims / 2) / (GASH.closes - GASH.dims / 2)),
});

class Gash {
  readonly mesh;
  private readonly wide: ArrayLike<number>;
  private readonly narrow: ArrayLike<number>;
  private age = 9;
  private closed = -1;

  constructor(p: Plate) {
    const { faces, at } = surface(p);
    const cut = (width: number) => {
      const s = new Sculpt();
      for (let f = 0; f < faces; f++)
        s.grid(1, 10, (a, b) => {
          const w = width * Math.sin(Math.PI * b) * (a * 2 - 1);
          const zig = (Math.round(b * 10) % 2 ? 0.05 : -0.05) * Math.sin(Math.PI * b);
          return [at(f, -0.7 + 1.4 * b + w + zig, 0.6 - 1.2 * b + w, 0.5), "#ffffff"];
        });
      return s;
    };
    this.wide = cut(GASH.wide).geometry().attributes.position.array;
    this.narrow = cut(GASH.narrow).geometry().attributes.position.array;
    this.mesh = onPlate(cut(GASH.wide));
  }

  draw(isOpen: boolean, dt: number, time: number) {
    if (isOpen && !this.mesh.visible) this.age = 0;
    this.mesh.visible = isOpen;
    if (!isOpen) return;
    const { bright, closed } = gashAt(this.age);
    this.age += dt;
    this.mesh.material.color.copy(SEAM).multiplyScalar(bright * (1 + 0.15 * Math.sin(time * 12)));
    if (closed === this.closed) return;
    this.closed = closed;
    const position = this.mesh.geometry.attributes.position;
    for (let i = 0; i < position.array.length; i++)
      position.array[i] = this.wide[i] + (this.narrow[i] - this.wide[i]) * closed;
    position.needsUpdate = true;
  }
}

/** The gap between the two halves over its heart, once they have loosened. */
function gap(p: Plate) {
  const { at } = surface(p);
  const s = new Sculpt();
  s.grid(4, 14, (a, b) => {
    const open = Math.sin(Math.PI * Math.min(1, b * 1.15)) ** 0.5;
    const jag = 0.02 * Math.sin(b * 23) + 0.012 * Math.sin(b * 51);
    return [at(0, (a - 0.5) * 0.1 * open + jag, 1 - 2 * b, 0.4), "#ffffff"];
  });
  const mesh = onPlate(s);
  const light = halo(glowMap(), 15, "#ffb45a");
  light.position.z = p.box.half.z + 1.2;
  mesh.add(light);
  return mesh;
}

interface Worn {
  /** Only the plate over its heart has one. */
  gap: Mesh<BufferGeometry, MeshBasicMaterial> | null;
  splits: Mesh<BufferGeometry, MeshBasicMaterial>;
  rim: Mesh<BufferGeometry, MeshBasicMaterial>;
  seam: Gash;
  bed: Group;
  light: Mesh<BufferGeometry, MeshBasicMaterial>;
  glow: ReturnType<typeof halo>;
  jolt: number;
  was: Stage;
  /** How far it hangs off, 0 to 1. */
  off: number;
  /** The swing of a loose plate about its lower edge, and its speed. */
  swing: number;
  rate: number;
  last: Vector3;
  speed: Vector3;
  /** The last blow: how heavy, how long ago, where in the frame of the plate, and how far it rocks. */
  blow: Weight;
  age: number;
  readonly struck: Vector3;
  readonly axis: Vector3;
  angle: number;
}

/**
 * Shows at a glance how far each plate is: clean while whole, split by glowing cracks, then hanging
 * away from the body at the top, swinging with every step, with light pouring out behind it. It
 * reads the state anew every picture.
 */
export class Wear {
  private readonly plates = new Map<Plate, Worn>();

  add(p: Plate, group: Object3D, body: Object3D) {
    const m = marks(p);
    const seam = new Gash(p);
    const slit = p.kind === "chest" ? gap(p) : null;
    group.add(m.splits, m.rim, seam.mesh);
    if (slit) group.add(slit);
    const holder = new Group();
    const light = bed(p);
    const glow = halo(glowMap(), 34, "#ffd9a0");
    glow.position.copy(outOf(p, new Vector3())).multiplyScalar(formOf(p) === "shell" ? 0 : 2);
    glow.position.y += formOf(p) === "top" ? 3 : p.box.half.y * 0.7;
    if (formOf(p) === "top") holder.scale.y = FLAT;
    holder.position.copy(p.local);
    holder.add(light, glow);
    holder.visible = false;
    body.add(holder);
    this.plates.set(p, {
      ...m,
      gap: slit,
      seam,
      bed: holder,
      light,
      glow,
      jolt: 0,
      was: "whole",
      off: 0,
      swing: 0,
      rate: 0,
      last: p.box.pos.clone(),
      speed: new Vector3(),
      blow: GLANCE,
      age: 9,
      struck: new Vector3(),
      axis: new Vector3(1, 0, 0),
      angle: 0,
    });
  }

  /** It rocks about the point that was struck, so that it never swings into whoever struck it. */
  rock(p: Plate, at: Vector3, from: Vector3, weight: Weight) {
    const m = this.plates.get(p);
    if (!m) return;
    m.blow = weight;
    m.age = 0;
    p.box.toLocal(at, m.struck);
    p.outward(from, v);
    m.axis.crossVectors(UP, v);
    if (m.axis.lengthSq() < 0.01) m.axis.copy(X);
    else m.axis.normalize().applyQuaternion(q.copy(p.box.quat).invert());
    const { x, y, z } = p.box.half;
    m.angle = Math.min(weight.rock, SWEEP / Math.max(x, y, z));
  }

  /** A blow landed on it. */
  jolt(p: Plate, amount: number) {
    const m = this.plates.get(p);
    if (!m) return;
    m.jolt = Math.min(1.5, m.jolt + amount);
    m.rate += amount * 0.5;
  }

  drop(p: Plate) {
    const m = this.plates.get(p);
    if (!m) return;
    for (const o of [m.splits, m.rim, m.seam.mesh, m.bed, m.gap]) o?.removeFromParent();
    this.plates.delete(p);
  }

  /** Puts the plate in its place, as its state has it. */
  draw(p: Plate, group: Object3D, cracks: Mesh, dt: number, time: number) {
    const m = this.plates.get(p);
    if (!m) return;
    const stage = stageOf(p);
    if (stage !== m.was) {
      m.jolt = 1.5;
      if (stage === "loose") m.rate = 1.6;
    }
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
    m.bed.visible = isLoose;
    m.seam.draw(p.seam, dt, time);
    if (m.gap) {
      m.gap.visible = p.isAjar;
      m.gap.material.color.copy(BEHIND).multiplyScalar(0.8 + 0.2 * Math.sin(time * 3));
    }
    const pulse = 0.75 + 0.25 * Math.sin(time * (isLoose ? 7 : 4));
    if (m.splits.visible) {
      const count = m.splits.geometry.index!.count;
      m.splits.geometry.setDrawRange(
        0,
        isLoose ? count : 6 * Math.floor((count * (0.6 + 0.4 * k)) / 6),
      );
      m.splits.material.color.copy(isLoose ? LOOSE : HOT).multiplyScalar(pulse + m.jolt * 0.15);
    }
    if (isLoose) {
      m.rim.material.color.copy(LOOSE).multiplyScalar(pulse);
      // Enough to show the gap. Any brighter, and it washes out the hunter who cuts there.
      m.light.material.color.copy(BEHIND).multiplyScalar(0.36 + 0.08 * Math.sin(time * 7));
      m.glow.material.opacity = 0.35 + 0.15 * Math.sin(time * 7);
    }

    // While the arm is in the cut, the plate does not swing either.
    const isStill = m.age < m.blow.hold;
    m.off += ((isLoose ? 1 : 0) - m.off) * (1 - Math.exp(-7 * dt));
    if (dt > 0) {
      // Whatever jolts the body sets the plate swinging on its hinge.
      v.copy(p.box.pos).sub(m.last).divideScalar(dt);
      if (v.length() < 80) {
        const push = v.distanceTo(m.speed);
        m.rate += Math.min(0.8, push * 0.03) * (m.rate < 0 ? -1 : 1);
        m.speed.lerp(v, 1 - Math.exp(-10 * dt));
      }
      m.last.copy(p.box.pos);
      m.rate += (-m.swing * 30 - m.rate * 2.2) * dt;
      if (!isStill) m.swing = Math.max(-0.07, Math.min(0.07, m.swing + m.rate * dt));
    }

    group.position.copy(p.box.pos);
    group.quaternion.copy(p.box.quat);
    const flat = formOf(p) === "top" ? FLAT : 1;
    group.scale.set(1, flat, 1);
    const h = p.box.half;
    const sway = m.swing + 0.015 * Math.sin(time * 2.3 + p.side);
    const give = isCracked ? 0.2 * k : 0;
    if (formOf(p) === "shell") {
      // The shell springs open, slips down and hangs crooked.
      const s = 1 + m.off * HANG.open + m.jolt * 0.006;
      group.scale.set(s, 1, s);
      group.position.add(v.set(0, -m.off * HANG.slip, 0).applyQuaternion(p.box.quat));
      group.quaternion.multiply(q.setFromAxisAngle(X, m.off * (HANG.tilt + sway)));
      group.quaternion.multiply(q.setFromAxisAngle(Z, m.off * (p.side ? 0.06 : -0.06)));
    } else if (formOf(p) === "top") {
      group.position.add(v.set(0, give + m.off * 0.5, 0).applyQuaternion(p.box.quat));
      hinge(group, v.set(0, 0, h.z), X, m.off * (HANG.lean + sway));
    } else if (formOf(p) === "side") {
      const side = p.side ? 1 : -1;
      group.position.add(v.set(side * give, 0, 0).applyQuaternion(p.box.quat));
      hinge(group, v.set(0, -h.y, 0), Z, -side * m.off * (HANG.lean + sway));
    } else {
      group.position.add(v.set(0, 0, give).applyQuaternion(p.box.quat));
      hinge(group, v.set(0, -h.y, 0), X, m.off * (HANG.lean + sway) * (1 - p.pressed));
    }
    const rock = m.angle * rocking(m.age, m.blow);
    if (rock) hinge(group, v.copy(m.struck), m.axis, rock);
    m.age += dt;
  }
}

/**
 * The bare back of a hand, once its heart is open: raw flesh split by light, so that everybody sees
 * it can be cut. The splits spread and turn from red to white the deeper it is cut.
 */
export class Sore {
  private readonly hands;

  constructor(scene: Scene, palms: readonly Plate[]) {
    this.hands = palms.map((palm) => {
      const { splits } = marks(palm);
      const seam = new Gash(palm);
      const light = halo(glowMap(), 26, "#ff8a4a");
      light.position.y = 4;
      const group = new Group();
      group.scale.y = FLAT;
      group.add(splits, seam.mesh, light);
      group.visible = false;
      splits.visible = true;
      scene.add(group);
      return { palm, group, splits, seam, light };
    });
  }

  draw(dt: number, time: number) {
    for (const { palm, group, splits, seam, light } of this.hands) {
      group.visible = !palm.broken;
      if (palm.broken) continue;
      group.position.copy(palm.box.pos);
      group.quaternion.copy(palm.box.quat);
      const cut = worn(palm);
      const pulse = 0.8 + 0.2 * Math.sin(time * 4);
      splits.material.color.copy(HOT).lerp(LOOSE, cut).multiplyScalar(pulse);
      splits.geometry.setDrawRange(
        0,
        6 * Math.floor((splits.geometry.index!.count * (0.5 + 0.5 * cut)) / 6),
      );
      light.material.opacity = (0.25 + 0.25 * cut) * pulse;
      seam.draw(palm.seam, dt, time);
    }
  }
}

/** The way out from a plate, in its own frame. */
function outOf(p: Plate, out: Vector3) {
  if (formOf(p) === "top") return out.set(0, 1, 0);
  if (formOf(p) === "side") return out.set(p.side ? 1 : -1, 0, 0);
  return out.set(0, 0, 1);
}

const pivot = new Vector3();
/** Turns a group about a point of its own. */
function hinge(group: Object3D, about: Vector3, axis: Vector3, angle: number) {
  pivot.copy(about);
  group.position.add(about.applyQuaternion(group.quaternion));
  group.quaternion.multiply(q.setFromAxisAngle(axis, angle));
  group.position.sub(pivot.applyQuaternion(group.quaternion));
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

/** How long one chevron is along the way, and how many there are. */
const CHEVRON = 5.5;
const CHEVRONS = 4;

/** The way a wiping hand will take: chevrons that run along the armour, white shortly before it comes. */
export class WipePath {
  private readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private readonly turn = new Quaternion();
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(scene: Scene) {
    // Each points along +Z and lies in the plane of X and Z.
    const points: number[] = [];
    const wide = 3.2;
    const thick = 0.45;
    for (let i = 0; i < CHEVRONS; i++) {
      const z = (i - (CHEVRONS - 1) / 2) * CHEVRON;
      for (const x of [-wide, wide]) {
        const a = [0, 0, z + 1],
          b = [x, 0, z - 1],
          c = [x, 0, z - 1 - thick],
          d = [0, 0, z + 1 - thick];
        points.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
    this.mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({ transparent: true, side: DoubleSide, depthWrite: false, fog: false }),
    );
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  draw(g: Giant, time: number) {
    const arm = g.drawn;
    this.mesh.visible = !!arm;
    if (!arm?.stroke || arm.left === null) return;
    const { box, end, way, out, turn, from, beyond } = arm.stroke;
    const { position, quaternion, material } = this.mesh;
    // Under the hand, where its fingertips will run: along the middle of their way.
    const run = this.isCalm ? 0 : ((time * 9) % CHEVRON) - CHEVRON / 2;
    position
      .copy(end)
      .addScaledVector(way, 16.5 + (beyond - from) / 2 + run)
      .addScaledVector(out, -4.6);
    box.toWorld(position, position);
    quaternion.copy(box.quat).multiply(this.turn.copy(turn));
    const isSoon = arm.left < 0.4;
    material.opacity = 0.8 * Math.min(1, (T.wipe.raise - arm.left) * 5);
    if (isSoon) material.color.setScalar(1);
    else material.color.setRGB(1, 0.5, 0.08);
  }
}
