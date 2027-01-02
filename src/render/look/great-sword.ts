/**
 * Everything seen of the great sword: the model in both hands, the body that swings it, the trail,
 * what flies off where it lands, the camera giving way, and the mark of a fall to come.
 */
import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  NotEqualStencilFunc,
  type Object3D,
  type PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  type Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";
import { type Box, faceNormal, random } from "../../sim/boxes";
import type { Fighter } from "../../sim/fighter";
import type { Giant, Plate } from "../../sim/giant";
import type { Act } from "../../sim/moves";
import type { Feel } from "../../sim/stages";
import { BEAT, FALL, type Sword, type SwordForm, swordForm } from "../../sim/sword";
import type { Move } from "../../sim/weapons";
import type { World } from "../../sim/world";
import { near } from "../camera";
import { weather } from "../storm";
import { shapeOf } from "./armour";
import { sword as forged } from "./arms/sword";
import {
  fitted,
  type Handling,
  type Measures,
  progress,
  READY,
  SWORD_LOOK,
  SWORD_MISS,
} from "./handling";
import { noOutline } from "./outfit";
import { paint } from "./sculpt";
import type { Key } from "./strokes";
import { FLAT } from "./wear";

// ---------------------------------------------------------------- the model

/** What every model of a great sword offers. +y runs to the tip, +z to the edge. */
export interface SwordModel {
  root: Group;
  mesh: Mesh;
  grip: Object3D;
  grip2: Object3D;
  tip: Object3D;
  edgeFrom: Object3D;
  edgeTo: Object3D;
}
interface Kind {
  /** How many levels it has. */
  levels: number;
  make(level: number, material: Material): SwordModel;
}
/** The sword as the forge makes it, before any giant's trophy. */
export const PLAIN = "forged";
const kinds = new Map<string, Kind>([[PLAIN, { levels: 6, make: forged }]]);
/** Another kind of great sword, such as one made from a giant. */
export const addSwordKind = (id: string, kind: Kind) => void kinds.set(id, kind);

export interface FittedSword extends SwordModel {
  kind: string;
  level: number;
  scale: number;
  measures: Measures;
  /** Where the blade begins, in metres from the grip. */
  guard: number;
  outline: Outline;
}

const SLICES = 16;
/**
 * The outline of any blade seen from its flat side, in the units of its shape: where spine and
 * edge are at even steps from `from` to `to`.
 */
export interface Outline {
  from: number;
  to: number;
  spine: Float32Array;
  edge: Float32Array;
}
function outlineOf(shape: BufferGeometry, from: number): Outline {
  const at = shape.getAttribute("position");
  const index = shape.index;
  const count = index ? index.count : at.count;
  let to = from;
  for (let i = 0; i < at.count; i++) to = Math.max(to, at.getY(i));
  const step = (to - from) / (SLICES - 1) || 1;
  const spine = new Float32Array(SLICES).fill(1e9);
  const edge = new Float32Array(SLICES).fill(-1e9);
  const take = (s: number, z: number) => {
    if (z < spine[s]) spine[s] = z;
    if (z > edge[s]) edge[s] = z;
  };
  for (let i = 0; i < count; i += 3)
    for (let j = 0; j < 3; j++) {
      const p = index ? index.getX(i + j) : i + j;
      const r = index ? index.getX(i + ((j + 1) % 3)) : i + ((j + 1) % 3);
      const [y0, y1, z0, z1] = [at.getY(p), at.getY(r), at.getZ(p), at.getZ(r)];
      if (y0 < from && y1 < from) continue;
      const [f0, f1] = [(y0 - from) / step, (y1 - from) / step];
      // Every step this side crosses.
      const last = Math.min(SLICES - 1, Math.floor(Math.max(f0, f1)));
      for (let s = Math.max(0, Math.ceil(Math.min(f0, f1))); s <= last; s++)
        take(s, f1 === f0 ? z0 : z0 + ((z1 - z0) * (s - f0)) / (f1 - f0));
    }
  for (let s = 0; s < SLICES; s++)
    if (spine[s] > edge[s]) {
      spine[s] = s ? spine[s - 1] : 0;
      edge[s] = s ? edge[s - 1] : 0;
    }
  return { from, to, spine, edge };
}
/** How far across the blade its spine (-1), middle (0) or edge (1) lies at `share` of its length. */
function acrossAt(o: Outline, share: number, side: number) {
  const f = Math.max(0, Math.min(1, share)) * (SLICES - 1);
  const i = Math.min(SLICES - 2, Math.floor(f));
  const lo = o.spine[i] + (o.spine[i + 1] - o.spine[i]) * (f - i);
  const hi = o.edge[i] + (o.edge[i + 1] - o.edge[i]) * (f - i);
  return lo + (hi - lo) * (side + 1) * 0.5;
}

const sizes = new WeakMap<
  BufferGeometry,
  ReturnType<typeof fitted> & { guard: number; outline: Outline }
>();

/**
 * The model of one kind at one level, scaled to the size it is held at. A kind nobody knows is
 * drawn as the plain one. Every copy of a kind and level shares one shape.
 */
export function swordModel(kind: string, level: number, material: Material): FittedSword {
  const id = kinds.has(kind) ? kind : PLAIN;
  const { levels, make } = kinds.get(id)!;
  const at = Math.max(0, Math.min(levels - 1, Math.floor(level) || 0));
  const model = make(at, material);
  const shape = model.mesh.geometry;
  let size = sizes.get(shape);
  if (!size) {
    const box = new Box3().setFromObject(model.root);
    const from = model.grip.position.y;
    const outline = outlineOf(shape, model.edgeFrom.position.y);
    // The width of the blade itself, past the guard.
    const at = shape.getAttribute("position");
    const past = model.edgeFrom.position.y + 0.1 * (box.max.y - from);
    let low = 0,
      high = 0;
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) < past) continue;
      low = Math.min(low, at.getZ(i));
      high = Math.max(high, at.getZ(i));
    }
    const fit = fitted({
      tip: box.max.y - from,
      butt: box.min.y - from,
      grip2: model.grip2.position.y - from,
      width: high - low,
    });
    size = { ...fit, guard: (model.edgeFrom.position.y - from) * fit.scale, outline };
    sizes.set(shape, size);
  }
  model.root.scale.setScalar(size.scale);
  return { ...model, kind: id, level: at, ...size };
}

/** `?level=3` tries another level of the model. */
const asked = () => {
  const q = new URLSearchParams(globalThis.location?.search ?? "");
  return { kind: q.get("kind") ?? PLAIN, level: Number(q.get("level") ?? SHOWN) };
};
/** The level shown while the sword is only tried out. */
const SHOWN = 5;

/** Wet bronze: brighter than cloth, with a hard light along its edges and a glow of its own. */
function metal() {
  // Without a page to paint on, as in tests, it stays plain.
  const m = noOutline(
    typeof document === "undefined"
      ? new MeshStandardMaterial({ vertexColors: true })
      : paint().clone(),
  );
  m.roughness = 0.42;
  m.metalness = 0.25;
  const heat = { value: 0 };
  const tint = { value: new Color(1, 0.6, 0.25) };
  const glint = { value: -1 };
  /** Where the blade begins and how long it is, in the model's own units. */
  const blade = { value: new Vector2(0.1, 1.5) };
  const sides = { value: Array.from({ length: SLICES }, () => new Vector2(-0.1, 0.1)) };
  const lit = { value: new Color(1, 0.95, 0.85) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { heat, tint, glint, blade, sides, lit });
    shader.vertexShader = `varying vec3 bladeAt;\n${shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\nbladeAt=position;",
    )}`;
    shader.fragmentShader = `uniform float heat,glint;uniform vec3 tint,lit;uniform vec2 blade;uniform vec2 sides[${SLICES}];varying vec3 bladeAt;\n${shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `vec3 n=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
      float rim=1.-min(1.,abs(dot(n,normalize(vViewPosition))));
      float sky=smoothstep(-.6,.8,n.y);
      float onBlade=smoothstep(blade.x,blade.x+blade.y*.06,bladeAt.y);
      outgoingLight=outgoingLight*.8+diffuseColor.rgb*(.42+.3*sky+.3*onBlade);
      outgoingLight+=vec3(.6,.75,1.)*pow(rim,3.)*.35;
      float hot=smoothstep(.9,2.2,max(diffuseColor.r,diffuseColor.g));
      // Light runs along the edge and, thinner, along the spine, whatever the armour behind.
      float f=clamp((bladeAt.y-blade.x)/blade.y,0.,1.)*${SLICES - 1}.;
      int i=min(int(f),${SLICES - 2});
      vec2 sd=mix(sides[i],sides[i+1],f-float(i));
      float px=max(fwidth(bladeAt.z),1e-5);
      float fore=max(blade.y*.022,px*1.6),back=max(blade.y*.012,px*1.1);
      float lip=max(1.-smoothstep(fore*.5,fore,sd.y-bladeAt.z),.7*(1.-smoothstep(back*.5,back,bladeAt.z-sd.x)));
      outgoingLight=mix(outgoingLight,lit,lip*onBlade*.85);
      float off=(bladeAt.y-glint)*8./blade.y;float band=exp(-off*off);
      outgoingLight+=tint*onBlade*(heat*(.02+.3*hot)+band*1.2);
      #include <opaque_fragment>`,
    )}`;
  };
  m.customProgramCacheKey = () => "great-sword";
  return { m, heat, tint, glint, blade, sides, lit };
}

const hulls = new WeakMap<BufferGeometry, BufferGeometry>();
/**
 * The shape of a blade once more, welded, with the way out of it at every corner. Grown along
 * that way it shows as a line of light around any model.
 */
function hullOf(shape: BufferGeometry, o: Outline) {
  const known = hulls.get(shape);
  if (known) return known;
  const at = shape.getAttribute("position");
  const index = shape.index;
  const count = index ? index.count : at.count;
  const len = o.to - o.from || 1;
  const ids = new Map<string, number>();
  const pos: number[] = [];
  const tri: number[] = [];
  const weld = (i: number) => {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const g = 800 / len;
    const key = `${Math.round(x * g)},${Math.round(y * g)},${Math.round(z * g)}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = pos.length / 3;
      ids.set(key, id);
      pos.push(x, y, z);
    }
    return id;
  };
  for (let i = 0; i < count; i += 3) {
    const c = [0, 1, 2].map((j) => (index ? index.getX(i + j) : i + j));
    if (c.every((j) => at.getY(j) < o.from)) continue;
    tri.push(...c.map(weld));
  }
  const way = new Float32Array(pos.length);
  const [p, q, r, n, m] = [0, 1, 2, 3, 4].map(() => new Vector3());
  const share = (y: number) => Math.max(0, Math.min(1, (y - o.from) / len));
  for (let i = 0; i < tri.length; i += 3) {
    p.fromArray(pos, tri[i] * 3);
    q.fromArray(pos, tri[i + 1] * 3);
    r.fromArray(pos, tri[i + 2] * 3);
    m.copy(p).add(q).add(r).divideScalar(3);
    n.crossVectors(q.sub(p), r.sub(p));
    // Faces may be wound either way.
    if (n.x * m.x + n.z * (m.z - acrossAt(o, share(m.y), 0)) < 0) n.negate();
    for (let j = 0; j < 3; j++) {
      way[tri[i + j] * 3] += n.x;
      way[tri[i + j] * 3 + 1] += n.y;
      way[tri[i + j] * 3 + 2] += n.z;
    }
  }
  for (let i = 0; i < pos.length; i += 3) {
    p.fromArray(pos, i);
    n.fromArray(way, i).normalize();
    // Mostly across the flat, which is what shows.
    const s = share(p.y);
    const half = Math.max(len * 0.01, (acrossAt(o, s, 1) - acrossAt(o, s, -1)) / 2);
    m.set(0, s ** 8, Math.max(-1, Math.min(1, (p.z - acrossAt(o, s, 0)) / half)));
    n.multiplyScalar(0.5).add(m).normalize().toArray(way, i);
  }
  const hull = new BufferGeometry();
  hull.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  hull.setAttribute("normal", new BufferAttribute(way, 3));
  hull.setIndex(tri);
  hulls.set(shape, hull);
  return hull;
}

/** A line of light around the blade, about as wide near and far. */
function rimOf(model: FittedSword) {
  const mesh = new Mesh(
    hullOf(model.mesh.geometry, model.outline),
    new ShaderMaterial({
      uniforms: { tint: { value: new Color(1, 0.9, 0.7) }, grow: { value: 1 } },
      side: DoubleSide,
      depthWrite: false,
      transparent: true,
      ...BEHIND,
      vertexShader: `uniform float grow;void main(){
        vec4 v=modelViewMatrix*vec4(position,1.);
        vec3 n=normalize(normalMatrix*normal);
        v.xyz+=n*clamp(-v.z*.0022,.008,.04)*grow;
        gl_Position=projectionMatrix*v;}`,
      fragmentShader: `uniform vec3 tint;void main(){gl_FragColor=vec4(tint,.9);
        #include <colorspace_fragment>
      }`,
    }),
  );
  mesh.renderOrder = 5.5;
  mesh.frustumCulled = false;
  model.mesh.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------- holding it

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (x: number) => {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const follow = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const UP = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
/** The leading hand is the right one, at -x. */
const LEAD = -1;
const ARM = 0.6;
const SHOULDER = new Vector3(0.239, 0.485, 0);

/** What the blade keeps out of, in the frame of the chest: middle and radius. */
export const BODY = [
  { at: new Vector3(0, 0.79, -0.02), r: 0.18 },
  { at: new Vector3(0, 0.42, -0.02), r: 0.2 },
  { at: new Vector3(0, 0.2, -0.01), r: 0.19 },
  { at: new Vector3(0, -0.02, 0), r: 0.19 },
];

const a = new Vector3(),
  b = new Vector3(),
  c = new Vector3(),
  d = new Vector3(),
  e = new Vector3();
const q = new Quaternion(),
  q2 = new Quaternion();
const euler = new Euler();
const basis = new Matrix4();

const read = (v: readonly number[], out: Vector3, side = LEAD) => out.set(side * v[0], v[1], v[2]);

/** Turns the unit vector `v` toward `to` by the share `t`. */
function swing(v: Vector3, to: Vector3, t: number) {
  if (t >= 1) return v.copy(to);
  q.setFromUnitVectors(v, to);
  return v.applyQuaternion(q2.identity().slerp(q, t)).normalize();
}

/** A flat face the blade stays in front of: `n` points out of it, `off` is n·p on it. */
export interface Wall {
  n: Vector3;
  off: number;
}

/**
 * Where both hands and the blade are for one pose of the chest. Pulls the grip into reach of both
 * arms and turns the blade out of head, body and wall.
 */
export class Hold {
  readonly hand = new Vector3();
  readonly to = new Vector3(0, 1, 0);
  readonly other = new Vector3();
  readonly lead = new Vector3();
  readonly far = new Vector3();
  private readonly balls = BODY.map(() => new Vector3());
  /** How much of the blade's half width counts as solid. */
  readonly thick: number;

  constructor(
    readonly m: Measures,
    readonly guard: number,
  ) {
    this.thick = m.width * 0.4;
  }

  /** `chest` turns the torso. `both` is false while one hand holds alone. */
  fit(hand: Vector3, to: Vector3, chest: Quaternion, both: boolean, wall: Wall | null) {
    this.hand.copy(hand);
    this.to.copy(to).normalize();
    this.lead.set(LEAD * SHOULDER.x, SHOULDER.y, 0).applyQuaternion(chest);
    this.far.set(-LEAD * SHOULDER.x, SHOULDER.y, 0).applyQuaternion(chest);
    for (let i = 0; i < BODY.length; i++) this.balls[i].copy(BODY[i].at).applyQuaternion(chest);
    for (let i = 0; i < 6; i++) {
      this.reach(both);
      this.clear(both);
      if (wall) this.before(wall);
    }
    this.reach(both);
    this.clear(both);
    if (wall) this.before(wall);
    this.other.copy(this.hand).addScaledVector(this.to, this.m.grip2);
    return this;
  }

  private reach(both: boolean) {
    for (let i = 0; i < 4; i++) {
      a.subVectors(this.hand, this.lead);
      if (a.length() > ARM) this.hand.copy(this.lead).add(a.setLength(ARM));
      if (!both) return;
      b.copy(this.hand).addScaledVector(this.to, this.m.grip2).sub(this.far);
      const l = b.length();
      if (l > ARM) this.hand.addScaledVector(b, (ARM - l) / l);
    }
  }

  private clear(both: boolean) {
    for (let i = 0; i < BODY.length; i++) {
      const ball = this.balls[i];
      const r = BODY[i].r;
      // The hands stay outside the chest.
      for (let k = 0; k < (both ? 2 : 1); k++) {
        a.copy(this.hand).addScaledVector(this.to, k ? this.m.grip2 : 0);
        b.subVectors(a, ball);
        const l = b.length();
        if (l < r + 0.04) this.hand.addScaledVector(b.divideScalar(l || 1), r + 0.04 - l);
      }
      const need = r + this.thick;
      a.subVectors(ball, this.hand);
      const s = clamp(a.dot(this.to), this.guard, this.m.tip);
      b.copy(this.hand).addScaledVector(this.to, s).sub(ball);
      const l = b.length();
      if (l >= need) continue;
      if (l < 1e-3) b.set(LEAD, 0, 0);
      else b.divideScalar(l);
      if (s < 0.45) this.hand.addScaledVector(b, (need - l) * 0.6);
      // Turn the blade away about the grip.
      c.copy(this.hand)
        .addScaledVector(this.to, s)
        .addScaledVector(b, need - l + 0.005);
      this.to.subVectors(c, this.hand).normalize();
    }
  }

  private before({ n, off }: Wall) {
    const room = this.hand.dot(n) - off;
    if (room < 0.2) this.hand.addScaledVector(n, 0.2 - room);
    const left = Math.max(0.2, room) - 0.08;
    const least = -Math.min(1, left / this.m.tip);
    const into = this.to.dot(n);
    if (into >= least) return;
    a.copy(this.to).addScaledVector(n, -into);
    if (a.lengthSq() < 1e-4) a.copy(UP).addScaledVector(n, -n.y);
    a.normalize().multiplyScalar(Math.sqrt(1 - least * least));
    this.to.copy(a).addScaledVector(n, least).normalize();
  }

  /** How deep the blade sits in head or body, in metres. Zero when clear. */
  inside(chest: Quaternion) {
    let most = 0;
    for (const { at, r } of BODY) {
      const ball = c.copy(at).applyQuaternion(chest);
      a.subVectors(ball, this.hand);
      const s = clamp(a.dot(this.to), this.guard, this.m.tip);
      const l = b.copy(this.hand).addScaledVector(this.to, s).distanceTo(ball);
      most = Math.max(most, r - l);
    }
    return most;
  }
}

/** The stroke as it is swung on a wall or in the open. */
const walled = new Map<Handling, Handling>();
export function strokeFor(h: Handling, onWall: boolean): Handling {
  if (!onWall || !h.wall) return h;
  let s = walled.get(h);
  if (!s) {
    s = { ...h, ...h.wall };
    walled.set(h, s);
  }
  return s;
}

const arcs = new Map<Handling, { from: Vector3; axis: Vector3; turn: number }>();
function arcFor(h: Handling) {
  let arc = arcs.get(h);
  if (arc) return arc;
  const from = read(h.from.to, new Vector3()).normalize();
  const via = read(h.via, new Vector3()).normalize();
  const end = read(h.end.to, new Vector3()).normalize();
  const axis = new Vector3().crossVectors(from, via);
  axis.add(new Vector3().crossVectors(via, end)).normalize();
  // Onto the plane of the arc.
  from.addScaledVector(axis, -from.dot(axis)).normalize();
  end.addScaledVector(axis, -end.dot(axis)).normalize();
  let turn = Math.atan2(new Vector3().crossVectors(from, end).dot(axis), from.dot(end));
  if (turn < 0) turn += Math.PI * 2;
  arc = { from, axis, turn };
  arcs.set(h, arc);
  return arc;
}

/** Where hands and blade are meant to be at `t` through a stroke. */
export function pathOf(h: Handling, t: number, hand: Vector3, to: Vector3) {
  const k = clamp(t);
  read(h.from.hand, hand).lerp(read(h.end.hand, d), t);
  // Evenly round the arc through `via`.
  const arc = arcFor(h);
  to.copy(arc.from).applyAxisAngle(arc.axis, arc.turn * t);
  if (!h.over) return;
  const bow = 4 * k * (1 - k);
  read(h.from.hand, d).lerp(read(h.end.hand, e), 0.5);
  hand.addScaledVector(read(h.over, e).sub(d), bow);
}

/** The chest's turn for a stroke at `t`. Positive twist coils toward the leading side. */
export function chestFor(h: Handling, t: number, onWall: boolean, out: Euler) {
  const k = onWall ? 0.35 : 1;
  const lean = mix(h.lean[0], h.lean[1], t) * k;
  const twist = mix(h.twist[0], h.twist[1], t) * (onWall ? 0.6 : 1);
  // On a wall the body sways after the blade across the face.
  const sway = onWall ? (h.twist[1] - h.twist[0]) * 0.22 * (t - 0.5) : 0;
  return out.set(lean, LEAD * twist, sway, "YXZ");
}

/** Share of the cut before the blow lands, so that the held picture shows the blade in it. */
const BEFORE = 0.8;

// ---------------------------------------------------------------- what it leaves in the air

const STEPS = 32;
/** The stretch of a stroke the band knows, a little past its end for what runs on. */
const REACH = 1.25;
/** Between which shares of the blade's length it spans. */
const TIP = 0.96,
  ROOT = 0.3;
/** Never over the hunter and the blade, whose pixels are marked. See `noOutline`. */
const BEHIND = {
  stencilWrite: true,
  stencilWriteMask: 0,
  stencilFunc: NotEqualStencilFunc,
  stencilRef: 1,
};

const turnTo = new Quaternion();
/**
 * The band a cut leaves behind the blade. It spans the blade from its point to partway down, and
 * its head is always the blade itself: the whole arc is carried along with the blade as it is
 * held, so that the two never part.
 */
class Band {
  private readonly at = new Float32Array((STEPS + 1) * 6);
  /** Where hands and blade are along the cut, in the frame of the hips. */
  private readonly path = Array.from({ length: STEPS + 1 }, () => [new Vector3(), new Vector3()]);
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  constructor(parent: Object3D) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.at, 3).setUsage(DynamicDrawUsage));
    const uv = new Float32Array((STEPS + 1) * 4);
    const index: number[] = [];
    for (let i = 0; i <= STEPS; i++) {
      uv.set([i / STEPS, 0, i / STEPS, 1], i * 4);
      const k = i * 2;
      if (i < STEPS) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: {
          tint: { value: new Color() },
          fade: { value: 0 },
          nearer: { value: 0 },
          grain: { value: weather },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        ...BEHIND,
        vertexShader: `uniform float nearer;varying vec2 p;void main(){p=uv;
          vec4 v=modelViewMatrix*vec4(position,1.);
          // Drawn nearer than it lies, in the same place, so that bulging armour leaves it whole.
          v.xyz*=max(.3,1.-nearer/max(length(v.xyz),.1));
          gl_Position=projectionMatrix*v;}`,
        fragmentShader: `uniform vec3 tint;uniform float fade;uniform sampler2D grain;varying vec2 p;
        void main(){
          float streak=texture2D(grain,vec2(p.x*.012,p.y*.06)).x;
          float fine=texture2D(grain,vec2(p.x*.03,p.y*.2)).y;
          // Whole at the blade, thinning toward the point and tearing into streaks behind.
          float life=p.x*p.x*(3.-2.*p.x);
          float inner=1.-p.y/max(.05,life*1.25);
          float torn=smoothstep(0.,.35,inner+(streak-.5)*.5*(1.-life));
          float edge=1.-smoothstep(.03,.14,p.y);
          float body=1.-smoothstep(.1,.9,p.y+(fine-.5)*.3);
          vec3 col=mix(tint*.35,tint*(.6+.4*fine),body);
          col=mix(col,mix(tint,vec3(1.),.3)*1.15,edge);
          float a=torn*smoothstep(0.,.03,p.y)*mix(.25,.7,max(body,edge))*min(1.,life*2.)*fade;
          gl_FragColor=vec4(col,a);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 5.2;
    parent.add(this.mesh);
  }
  lay(path: (t: number, hand: Vector3, to: Vector3) => void, tint: Color, nearer = 0) {
    this.mesh.material.uniforms.nearer.value = nearer;
    this.mesh.material.uniforms.tint.value.copy(tint);
    for (let i = 0; i <= STEPS; i++) path((i / STEPS) * REACH, this.path[i][0], this.path[i][1]);
  }
  private sample(t: number, k: number, out: Vector3) {
    const f = (clamp(t, 0, REACH) / REACH) * STEPS;
    const i = Math.min(STEPS - 1, Math.floor(f));
    return out.lerpVectors(this.path[i][k], this.path[i + 1][k], f - i);
  }
  /**
   * Shows the stretch from `tail` to `head`. `hand` and `to` are the blade as held now, and the
   * band ends on it between `tip` and `root`.
   */
  show(
    tail: number,
    head: number,
    hand: Vector3,
    to: Vector3,
    tip: Vector3,
    root: Vector3,
    fade: number,
  ) {
    this.mesh.visible = head - tail > 0.01 && fade > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.material.uniforms.fade.value = fade;
    turnTo.setFromUnitVectors(this.sample(head, 1, a).normalize(), to);
    const shift = c.subVectors(hand, this.sample(head, 0, a));
    const far = d.subVectors(tip, hand).dot(to);
    const near = e.subVectors(root, hand).dot(to);
    for (let i = 0; i < STEPS; i++) {
      const u = i / STEPS;
      const t = mix(tail, head, u);
      this.sample(t, 1, a).applyQuaternion(turnTo).normalize();
      this.sample(t, 0, b).add(shift);
      // Onto the very edge of the blade over the last stretch.
      const k = ease((u - 0.6) / 0.4);
      for (let j = 0; j < 2; j++) {
        const off = j ? e : d;
        const along = j ? near : far;
        const n = i * 6 + j * 3;
        this.at[n] = b.x + a.x * along + (off.x - to.x * along) * k;
        this.at[n + 1] = b.y + a.y * along + (off.y - to.y * along) * k;
        this.at[n + 2] = b.z + a.z * along + (off.z - to.z * along) * k;
      }
    }
    tip.toArray(this.at, STEPS * 6);
    root.toArray(this.at, STEPS * 6 + 3);
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
  hide() {
    this.mesh.visible = false;
  }
  /** Where the head of the band is, in its own frame: 0 at the point, 1 further down. */
  head(k: number, out: Vector3) {
    return out.fromArray(this.at, STEPS * 6 + k * 3);
  }
}

const TRAIL = 28;
/** The streak a falling blade draws through the air, turned to the eye. */
class Streak {
  private readonly points = Array.from({ length: TRAIL }, () => new Vector3());
  private readonly at = new Float32Array(TRAIL * 6);
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private glow = 0;
  private since = 0;
  constructor(scene: Scene) {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.at, 3).setUsage(DynamicDrawUsage));
    const uv = new Float32Array(TRAIL * 4);
    const index: number[] = [];
    for (let i = 0; i < TRAIL; i++) {
      uv.set([i / (TRAIL - 1), -1, i / (TRAIL - 1), 1], i * 4);
      const k = i * 2;
      if (i < TRAIL - 1) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    g.setAttribute("uv", new BufferAttribute(uv, 2));
    g.setIndex(index);
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: { tint: { value: new Color() }, glow: { value: 0 }, grain: { value: weather } },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        ...BEHIND,
        vertexShader: `varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform vec3 tint;uniform float glow;uniform sampler2D grain;varying vec2 p;
        void main(){
          float s=smoothstep(.35,.8,texture2D(grain,vec2(p.x*.01,p.y*.02)).x);
          float r=abs(p.y);
          float core=exp(-r*r*30.);
          float a=(1.-p.x)*(1.-p.x)*glow*(1.-smoothstep(.5,1.,r));
          gl_FragColor=vec4((tint*(.3+.8*s)+vec3(1.,.8,.5)*core*.6)*a*.8,1.);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 6;
    scene.add(this.mesh);
  }
  draw(at: Vector3, eye: Vector3, on: number, width: number, tint: Color, dt: number) {
    if (on > 0 && (this.glow <= 0.01 || at.distanceToSquared(this.points[0]) > 900))
      for (const p of this.points) p.copy(at);
    this.glow = on > 0 ? Math.min(on, this.glow + dt * 6) : Math.max(0, this.glow - dt * 8);
    this.mesh.visible = this.glow > 0.01;
    if (!this.mesh.visible) return;
    this.mesh.material.uniforms.glow.value = this.glow;
    this.mesh.material.uniforms.tint.value.copy(tint);
    if (on > 0) {
      this.since += dt;
      if (this.since > 1 / 45) {
        this.since = 0;
        this.points.unshift(this.points.pop()!);
      }
      this.points[0].copy(at);
    }
    for (let i = 0; i < TRAIL; i++) {
      const p = this.points[i];
      a.subVectors(this.points[Math.max(0, i - 1)], this.points[Math.min(TRAIL - 1, i + 1)]);
      b.subVectors(eye, p);
      c.crossVectors(a, b).normalize();
      const w = width * (1 - (i / TRAIL) * 0.7) * Math.min(1, 0.4 + i * 0.3);
      d.copy(p)
        .addScaledVector(c, w)
        .toArray(this.at, i * 6);
      d.copy(p)
        .addScaledVector(c, -w)
        .toArray(this.at, i * 6 + 3);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}

const SPARK = 0,
  SHARD = 1,
  DROP = 2,
  MIST = 3,
  FLASH = 4,
  SKIM = 4;

/**
 * Sparks, shards of bronze, spray and the flash of an impact, all in one draw. Each is launched
 * once and the graphics card carries it on.
 */
class Burst {
  private readonly from: InstancedBufferAttribute;
  private readonly way: InstancedBufferAttribute;
  private readonly kind: InstancedBufferAttribute;
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private next = 0;
  private clock = 0;
  private until = -1;
  private readonly rand = random(77);

  constructor(
    scene: Scene,
    private readonly most: number,
  ) {
    const g = new InstancedBufferGeometry();
    const card = new PlaneGeometry(2, 2);
    g.index = card.index;
    g.setAttribute("position", card.attributes.position);
    const row = () =>
      new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    this.from = row();
    this.way = row();
    this.kind = row();
    g.setAttribute("from", this.from);
    g.setAttribute("way", this.way);
    g.setAttribute("kind", this.kind);
    g.instanceCount = most;
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: { time: { value: 0 }, grain: { value: weather } },
        transparent: true,
        depthWrite: false,
        premultipliedAlpha: true,
        ...BEHIND,
        vertexShader: `attribute vec4 from,way,kind;uniform float time;
        varying vec2 p;varying float life,what,seed,clear;
        void main(){
          float t=time-from.w;life=t/max(kind.z,.001);what=kind.x;seed=kind.w;p=position.xy;
          if(t<0.||life>1.){gl_Position=vec4(2.,2.,2.,1.);return;}
          float drag=way.w>.5?${SKIM}.:what>2.5?3.:what>1.5?1.6:what>.5?.6:2.2;
          float fall=(what>3.5||way.w>.5)?0.:what>2.5?1.5:what>1.5?14.:what>.5?22.:12.;
          float k=exp(-drag*t);
          vec3 at=from.xyz+way.xyz*(1.-k)/drag;at.y-=.5*fall*t*t;
          vec3 v=way.xyz*k-vec3(0.,fall*t,0.);
          vec4 view=viewMatrix*vec4(at,1.);
          vec2 vel=(mat3(viewMatrix)*v).xy;
          float sp=length(vel);
          vec2 ax=sp>.001?vel/sp:vec2(0.,1.);
          float w=kind.y,l=kind.y;
          if(what<.5){l=w+min(sp*.025,w*14.);w*=1.-life*.6;}
          else if(what<1.5){float r=seed*40.+t*(6.+seed*14.);ax=vec2(cos(r),sin(r));l=w*1.5;w*=.35+.65*abs(sin(t*9.+seed*20.));w*=min(1.,(1.-life)*4.);l*=min(1.,(1.-life)*4.);}
          else if(what<2.5){l=w+min(sp*.035,w*8.);}
          else if(what<3.5){w*=.5+1.6*sqrt(life);l=w;float r=seed*6.3+t*.8;ax=vec2(cos(r),sin(r));}
          else{w*=.6+.6*sqrt(life);l=w;ax=vec2(cos(seed*6.3),sin(seed*6.3));}
          // Sparks and drops reach on ahead only.
          float lead=(what<.5||(what>1.5&&what<2.5))?l*.6:0.;
          view.xy+=ax*(p.y*l+lead)+vec2(ax.y,-ax.x)*p.x*w;
          clear=smoothstep(3.,7.+w,-view.z);
          gl_Position=projectionMatrix*view;
        }`,
        fragmentShader: `uniform sampler2D grain;varying vec2 p;varying float life,what,seed,clear;
        void main(){
          float r=length(p);vec4 o;
          if(what<.5){
            float s=(1.-smoothstep(.2,1.,abs(p.x)))*(1.-smoothstep(.3,1.,abs(p.y)));
            vec3 col=mix(vec3(2.,1.,.35),vec3(1.6,.4,.06),life);
            o=vec4(col*s*(1.-life*life),0.);
          }else if(what<1.5){
            // A torn flake of plate: patina on one side, bright bronze on the broken edge.
            float cut=max(abs(p.x)*.9+p.y*.5,abs(p.x)*.7-p.y*.8+seed*.3);
            if(cut>.8)discard;
            float lit=.5+.5*sin(life*30.+seed*50.);
            vec3 col=mix(vec3(.12,.3,.27),vec3(1.3,.75,.28),step(.15,p.x+p.y*.3));
            col*=.5+lit;col+=vec3(1.,.5,.15)*(1.-smoothstep(0.,.25,life));
            o=vec4(col,1.);
          }else if(what<2.5){
            float s=(1.-smoothstep(.1,1.,r))*(1.-life);
            o=vec4(vec3(.7,.85,1.)*s*.6,s*.35);
          }else if(what<3.5){
            float n=texture2D(grain,p*.006+seed).x*.65+texture2D(grain,p*.017+seed*3.).y*.35;
            float s=(1.-smoothstep(.1,1.,r+(n-.5)*.9))*smoothstep(0.,.15,life)*(1.-life)*.22;
            vec3 col=mix(vec3(.3,.4,.55),vec3(.95,1.,1.1),smoothstep(.3,.7,n-p.y*.2));
            o=vec4(col*s,s*.7);
          }else{
            float ang=atan(p.y,p.x);
            float rays=pow(abs(cos(ang*3.+seed*9.)),18.)+.6*pow(abs(cos(ang*5.-seed*5.)),30.);
            float s=max(0.,1.-r);
            float g=s*s*s*1.5+rays*s*s*1.4;
            float f=(1.-life)*(1.-life);
            o=vec4(mix(vec3(1.2,.4,.08),vec3(1.5,.95,.45),s*s)*g*f*.5,0.);
          }
          gl_FragColor=o*clear;
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }

  /** `skims` keeps it on a straight way without falling, and it comes to rest after `v / SKIM`. */
  private one(what: number, at: Vector3, v: Vector3, size: number, life: number, skims = false) {
    const i = this.next++ % this.most;
    // A little under way already, so that the held picture shows them leaving.
    this.from.setXYZW(i, at.x, at.y, at.z, this.clock - (what === FLASH ? 0 : 0.02));
    this.way.setXYZW(i, v.x, v.y, v.z, skims ? 1 : 0);
    this.kind.setXYZW(i, what, size, life, this.rand());
    this.until = Math.max(this.until, this.clock + life);
  }

  /**
   * What flies off where the edge bites. `away` leads on along the cut and off the blade, `out`
   * leaves the face. Everything goes that way in a narrow sheaf. `k` is about 1 for a blow.
   */
  throw(at: Vector3, out: Vector3, away: Vector3, k: number, isMetal: boolean) {
    const r = this.rand;
    const n = (x: number) => Math.max(1, Math.round((x * this.most) / 900));
    const side = new Vector3().crossVectors(out, away).normalize();
    const v = new Vector3(),
      p = new Vector3();
    const sheaf = (speed: number, wide: number, lift: number) =>
      v
        .copy(away)
        .addScaledVector(side, (r() - 0.5) * 2 * wide)
        .addScaledVector(out, lift * r())
        .normalize()
        .multiplyScalar(speed * (0.4 + 0.7 * r()));
    const from = () => p.copy(at).addScaledVector(away, 0.12 * r());
    const big = 0.8 + 0.2 * k;
    if (isMetal) {
      this.one(FLASH, p.copy(at).addScaledVector(away, 0.1), v.set(0, 0, 0), 0.4 * big, 0.12);
      for (let i = n(9 * k); i > 0; i--)
        this.one(SPARK, from(), sheaf(13 * big, 0.5, 0.3), 0.014 + 0.01 * r(), 0.15 + 0.22 * r());
      for (let i = n(5 * k); i > 0; i--)
        this.one(SHARD, from(), sheaf(8 * big, 0.6, 0.5), 0.035 + 0.05 * r() ** 2, 0.6 + 0.4 * r());
    }
    for (let i = n(10 * k); i > 0; i--)
      this.one(DROP, from(), sheaf(10 * big, 0.6, 0.4), 0.015 + 0.018 * r(), 0.3 + 0.35 * r());
    this.from.needsUpdate = this.way.needsUpdate = this.kind.needsUpdate = true;
  }

  /**
   * Spray, embers and bronze thrown out low over the face around a great fall. `run(turn, from,
   * far, a, b)` gives a way over that face, or false where there is none.
   */
  crown(run: (turn: number, from: number, far: number, a: Vector3, b: Vector3) => boolean) {
    const r = this.rand;
    const p = new Vector3(),
      v = new Vector3();
    const n = Math.round(this.most / 9);
    for (let i = 0; i < n; i++) {
      const what = [SPARK, DROP, SHARD, SPARK, DROP, MIST, SHARD, SPARK][i % 8];
      const start = 2.6 + r() * 1.2;
      if (!run(((i + r()) / n) * Math.PI * 2, start, 2 + 6 * r(), p, v)) continue;
      v.sub(p).multiplyScalar(SKIM);
      if (what === MIST) this.one(MIST, p, v, 0.45 + 0.35 * r(), 0.7 + 0.4 * r(), true);
      else if (what === SHARD) this.one(SHARD, p, v, 0.07 + 0.09 * r(), 0.7 + 0.5 * r(), true);
      else if (what === SPARK) this.one(SPARK, p, v, 0.03 + 0.02 * r(), 0.35 + 0.3 * r(), true);
      else this.one(DROP, p, v, 0.035 + 0.035 * r(), 0.5 + 0.35 * r(), true);
    }
    this.from.needsUpdate = this.way.needsUpdate = this.kind.needsUpdate = true;
  }

  step(dt: number) {
    this.clock += dt;
    this.mesh.material.uniforms.time.value = this.clock;
    this.mesh.visible = this.clock < this.until;
  }
}

/**
 * The outside of a drawn plate, laid flat: `s` runs across it and `t` up it, in metres. Around a
 * leg `s` goes all the way round.
 */
export class Skin {
  readonly shape: ReturnType<typeof shapeOf>;
  readonly isRound: boolean;
  /** Metres around, for armour that wraps a limb. */
  readonly girth: number;
  readonly half: number;
  readonly high: number;
  private readonly isFlat: boolean;
  private readonly isSide: boolean;
  private made: BufferGeometry | null = null;

  constructor(plate: Plate) {
    const { x, y, z } = plate.box.half;
    this.isFlat = plate.kind === "hand";
    this.isSide = plate.kind === "shoulder";
    this.isRound = plate.kind === "leg";
    this.high = this.isFlat ? z : y;
    // The plate on a hand is a breastplate laid down.
    this.shape = shapeOf(
      this.isFlat
        ? { kind: "chest", side: plate.side, box: { half: new Vector3(x, z, y) } }
        : plate,
    );
    this.girth = this.isRound ? Math.PI * 2 * this.shape.width : 0;
    this.half = this.isRound ? this.girth / 2 : this.shape.width;
  }

  /** The point of the surface at `s`, `t`, in the frame of the drawn plate. */
  point(s: number, t: number, raise: number, out: Vector3) {
    const { width, count, span, scale } = this.shape;
    let face = 0,
      x = s / width;
    if (this.isRound) {
      const turn = s / width;
      face = Math.round(turn / (Math.PI / 2));
      x = Math.tan(turn - face * (Math.PI / 2));
    }
    const k = clamp(Math.floor((t + this.high) / span), 0, count - 1);
    const [px, py, pz] = scale(face, k, x, clamp((t + this.high) / span - k), raise);
    return this.isFlat ? out.set(px, pz, -py) : out.set(px, py, pz);
  }
  /** Where on the surface a point in the frame of the drawn plate lies. */
  find(p: Vector3, out: Vector2) {
    if (this.isRound) return out.set(Math.atan2(p.x, p.z) * this.shape.width, p.y);
    if (this.isFlat) return out.set(p.x, -p.z);
    return out.set(this.isSide ? p.z : p.x, p.y);
  }
  /** How many metres of surface lie from `at` along `ds`, `dt`, at most `most`. */
  room(at: Vector2, ds: number, dt: number, most: number) {
    let room = most;
    if (Math.abs(dt) > 1e-3) room = Math.min(room, (Math.sign(dt) * this.high - at.y) / dt);
    if (!this.isRound && Math.abs(ds) > 1e-3)
      room = Math.min(room, (Math.sign(ds) * this.half - at.x) / ds);
    return Math.max(0, room);
  }
  /** A sheet just over every scale of the plate, with `s` and `t` for its uv. */
  get sheet() {
    if (this.made) return this.made;
    const { faces, count, span, width, scale } = this.shape;
    const cols = this.isRound ? 12 : 20,
      rows = 8;
    const pos: number[] = [],
      uv: number[] = [],
      index: number[] = [];
    for (let f = 0; f < faces; f++)
      for (let k = 0; k < count; k++) {
        const base = pos.length / 3;
        for (let j = 0; j <= rows; j++)
          for (let i = 0; i <= cols; i++) {
            const x = (i / cols) * 2 - 1,
              v = j / rows;
            const [px, py, pz] = scale(f, k, x, v, 0.3);
            if (this.isFlat) pos.push(px, pz, -py);
            else pos.push(px, py, pz);
            uv.push(
              this.isRound ? (f * Math.PI * 0.5 + Math.atan(x)) * width : x * width,
              -this.high + span * (k + v),
            );
            const n = base + j * (cols + 1) + i;
            if (i < cols && j < rows)
              index.push(n, n + 1, n + cols + 1, n + 1, n + cols + 2, n + cols + 1);
          }
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
    g.setIndex(index);
    this.made = g;
    return g;
  }
}
const skins = new WeakMap<Plate, Skin>();
export function skinOf(plate: Plate) {
  let s = skins.get(plate);
  if (!s) {
    s = new Skin(plate);
    skins.set(plate, s);
  }
  return s;
}

/**
 * The shock of a heavy blow, drawn on the struck armour itself and nowhere else: either the
 * splits and the wave of a great fall, or the one gash a cut leaves.
 */
class Scar {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private age = 9;
  private lasts = 1;
  private plate: Plate | null = null;
  private shell: Object3D | null = null;
  constructor(scene: Scene) {
    this.mesh = new Mesh(
      new BufferGeometry(),
      new ShaderMaterial({
        uniforms: {
          age: { value: 0 },
          tint: { value: new Color() },
          seed: { value: 0 },
          gash: { value: 0 },
          centre: { value: new Vector2() },
          along: { value: new Vector2(1, 0) },
          size: { value: 1 },
          girth: { value: 0 },
          clear: { value: 0 },
          grain: { value: weather },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        premultipliedAlpha: true,
        ...BEHIND,
        vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform float age,seed,gash,size,girth,clear;uniform vec3 tint;uniform vec2 centre,along;uniform sampler2D grain;varying vec2 st;
        float h(float n){return fract(sin(n*91.7+seed)*4375.85);}
        void main(){
          vec2 m=st-centre;
          if(girth>0.)m.x=mod(m.x+girth*.5,girth)-girth*.5;
          float far=length(m);
          float r=far/size;if(r>1.)discard;
          vec3 hot=mix(vec3(1.7,.85,.3),tint*1.2,min(1.,age*2.));
          vec3 col=vec3(0.);
          float alpha=0.;
          if(gash>0.){
            // One cut, opening ahead of the blade.
            float u=dot(m,along)/size,w=abs(dot(m,vec2(-along.y,along.x)))/size;
            float open=smoothstep(-.35,-.1,u)*(1.-smoothstep(.5,1.,u));
            float wide=.05*open*(1.-age*.6);
            float core=(1.-smoothstep(wide*.3,wide+.002,w))*open;
            col=hot*core*gash*(1.-age)+tint*exp(-w*14.)*open*.35*gash*(1.-age);
            alpha=(1.-smoothstep(wide,wide*2.+.02,w))*open*.6*(1.-age);
          }else{
            float ang=atan(m.y,m.x)/6.2832+.5;
            float open=smoothstep(clear*.7,clear,far);
            float edge=1.-smoothstep(.75,1.,r);
            // The wave over the surface, torn and gone quickly.
            float t=min(1.,age*3.+.1);
            float n=texture2D(grain,vec2(ang*.25,seed)).x;
            float gap=(1.-pow(1.-t,3.))*(.9+.1*n)-r;
            float wave=smoothstep(-.01,.01,gap)*exp(-max(gap,0.)*28.)*(1.-t);
            col=tint*wave*1.4;
            float glow=exp(-r*6.)*(1.-age)*(1.-age);
            col+=tint*glow*.6;
            // Splits of light that open outward and cool.
            float cells=ang*5.;
            float id=floor(cells);
            float len=(.6+.4*h(id))*min(1.,age*10.+.55);
            float seg=r*8.;
            float zig=(mix(h(floor(seg)+id*7.),h(floor(seg)+1.+id*7.),fract(seg))-.5)*.3;
            float off=abs(fract(cells)-.5+(h(id+3.)-.5)*.3+zig)*r*1.26;
            float wide=.016*(1.-r/max(len,.01))+.002;
            float on=step(r,len)*(1.-smoothstep(.5,1.,age));
            float core=(1.-smoothstep(wide*.4,wide,off))*on;
            alpha=(1.-smoothstep(wide,wide*2.5+.006,off))*on*.7;
            col+=hot*core*(1.-age*.6);
            col*=open*edge;alpha*=open*edge;
          }
          gl_FragColor=vec4(col,alpha);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.visible = this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }
  get isFree() {
    return this.age >= 1;
  }
  /** `along` makes it a gash that way; without it, it is the burst of a great fall. */
  start(
    plate: Plate,
    shell: Object3D | null,
    at: Vector2,
    size: number,
    lasts: number,
    tint: Color,
    clear: number,
    along: Vector2 | null = null,
    strength = 1,
  ) {
    const u = this.mesh.material.uniforms;
    const skin = skinOf(plate);
    this.plate = plate;
    this.shell = shell;
    this.mesh.geometry = skin.sheet;
    u.centre.value.copy(at);
    u.girth.value = skin.girth;
    u.size.value = size;
    u.clear.value = clear;
    u.tint.value.copy(tint);
    u.seed.value = Math.random() * 10;
    u.gash.value = along ? strength : 0;
    if (along) u.along.value.copy(along);
    this.age = 0;
    this.lasts = lasts;
  }
  step(dt: number) {
    this.age += dt / this.lasts;
    this.mesh.visible = this.age < 1 && !!this.plate;
    if (!this.mesh.visible || !this.plate) return;
    seatOf(this.plate, this.shell, this.mesh.matrixWorld);
    this.mesh.material.uniforms.age.value = this.age;
  }
}

/** Where the drawn plate is, or where it sat once it has come off. */
function seatOf(plate: Plate, shell: Object3D | null, out: Matrix4) {
  if (shell && !plate.broken) {
    shell.updateWorldMatrix(true, false);
    return out.copy(shell.matrixWorld);
  }
  const { pos, quat } = plate.box;
  return out.compose(pos, quat, seatScale.set(1, plate.kind === "hand" ? FLAT : 1, 1));
}
const seatScale = new Vector3();

/**
 * The mark on the plate a fall would go for: a ring with a blade pointing down into it. Drawn
 * over the stone that hides the plate, and at the edge of the picture when it lies outside.
 */
class Mark {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private shown = 0;
  private readonly at = new Vector3();
  constructor(scene: Scene) {
    this.mesh = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: {
          centre: { value: new Vector2() },
          size: { value: new Vector2(0.1, 0.1) },
          shown: { value: 0 },
          held: { value: 0 },
          time: { value: 0 },
          great: { value: 1 },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        vertexShader: `uniform vec2 centre,size;varying vec2 p;void main(){p=position.xy;gl_Position=vec4(centre+p*size,0.,1.);}`,
        fragmentShader: `uniform float shown,held,time,great;varying vec2 p;
        float ring(float r,float at,float w){return abs(r-at)-w;}
        void main(){
          float r=length(p);
          float ang=atan(p.y,p.x);
          // Four arcs that close in while the button is held.
          float gap=abs(fract(ang/1.5708+.5+time*.08)-.5);
          float arcs=max(ring(r,mix(.78,.62,held),.045),.12-gap);
          // The blade, point down.
          vec2 s=p-vec2(0.,.06*sin(time*5.)*(1.-held));
          float w=.13*clamp((s.y+.42)/.3,0.,1.);
          float blade=max(abs(s.x)-w,max(s.y-.2,-.42-s.y));
          float guard=max(abs(s.x)-.24,abs(s.y-.24)-.045);
          float grip=max(abs(s.x)-.045,abs(s.y-.36)-.12);
          float shape=min(arcs,min(blade,min(guard,grip)));
          // A great fall wears a second, broken ring.
          float outer=max(ring(r,.93,.025),abs(fract(ang/6.2832*12.-time*.5)-.5)-.3);
          shape=min(shape,mix(1.,outer,great));
          float fill=1.-smoothstep(-.01,.015,shape);
          float rim=1.-smoothstep(.03,.06,shape);
          float back=(1.-smoothstep(.3,.95,r))*.35;
          vec3 col=mix(vec3(1.,.62,.2),vec3(1.,.93,.7),held)*mix(1.3,2.2,held);
          vec3 o=mix(vec3(.04,.03,.05),col,fill);
          gl_FragColor=vec4(o,max(max(fill,rim*.85),back)*shown);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 20;
    scene.add(this.mesh);
  }
  draw(
    to: Vector3 | null,
    lens: PerspectiveCamera,
    held: boolean,
    great: boolean,
    dt: number,
    time: number,
  ) {
    this.shown = clamp(this.shown + (to ? dt * 8 : -dt * 6));
    this.mesh.visible = this.shown > 0;
    if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms;
    if (to) {
      this.at.copy(to);
      u.great.value = great ? 1 : 0;
    }
    u.held.value += ((held ? 1 : 0) - u.held.value) * follow(25, dt);
    u.shown.value = this.shown;
    u.time.value = time;
    a.copy(this.at).applyMatrix4(lens.matrixWorldInverse);
    const isBehind = a.z > -0.1;
    const far = a.length();
    if (isBehind) a.set(a.x, -Math.abs(a.y) - 0.5 * far, -0.1);
    a.applyMatrix4(lens.projectionMatrix);
    const px =
      (u.great.value ? 0.17 : 0.11) *
      Math.min(1, 0.4 + lens.aspect * 0.6) *
      (1 + 0.5 * (1 - this.shown));
    const sx = px / lens.aspect;
    // Clear of the hint below, and on an upright phone of the buttons.
    const low = lens.aspect < 1 ? 0.02 : 0.68 - px;
    const over = Math.max(1, Math.abs(a.x) / (0.95 - sx), a.y / (0.8 - px), -a.y / low);
    u.centre.value.set(a.x / over, a.y / over);
    u.size.value.set(sx, px);
  }
}

/**
 * The air rushing past at the edges of the picture in a great fall, and the one burst of lines
 * when it lands. The middle stays clear.
 */
class Rush {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  constructor(scene: Scene) {
    this.mesh = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: {
          rush: { value: 0 },
          hit: { value: 0 },
          time: { value: 0 },
          aspect: { value: 1 },
          centre: { value: new Vector2() },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        premultipliedAlpha: true,
        vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=vec4(p,0.,1.);}`,
        fragmentShader: `uniform float rush,hit,time,aspect;uniform vec2 centre;varying vec2 p;
        float h(float n){return fract(sin(n*127.1)*4375.85);}
        void main(){
          vec2 d=(p-centre)*vec2(aspect,1.);
          float r=length(d);
          float ang=atan(d.x,d.y)/6.2832+.5;
          float cell=floor(ang*140.);
          float f=abs(fract(ang*140.)-.5);
          float k=h(cell);
          float run=fract(r*.7-time*(2.5+2.*k)+k*7.);
          float line=step(.9,k)*(1.-smoothstep(.05,.3,f))*smoothstep(0.,.3,run)*(1.-smoothstep(.5,1.,run));
          float edge=smoothstep(.55,1.3,r);
          vec3 col=vec3(1.,.8,.55)*line*edge*rush*.35;
          // Lines thrown outward from the impact, once.
          float c2=floor(ang*120.);
          float k2=h(c2+11.);
          float f2=abs(fract(ang*120.)-.5);
          float from=.8+.6*k2+(1.-hit)*.6;
          float spike=step(.8,k2)*(1.-smoothstep(0.,.3*clamp((r-from)*2.5,0.,1.)+.001,f2))*step(from,r);
          col+=vec3(1.3,.65,.25)*spike*hit*.55;
          float dark=smoothstep(.6,1.6,r)*(.45*rush+.5*hit);
          gl_FragColor=vec4(col,dark);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 15;
    scene.add(this.mesh);
  }
  draw(rush: number, hit: number, x: number, y: number, aspect: number, time: number) {
    this.mesh.visible = rush + hit > 0.01;
    const u = this.mesh.material.uniforms;
    u.rush.value = rush;
    u.hit.value = hit;
    u.time.value = time;
    u.aspect.value = aspect;
    u.centre.value.set(x, y);
  }
}

// ---------------------------------------------------------------- in the hunter's hands

type Limb = (from: Vector3, to: Vector3, pole: Vector3, pitch: number) => void;
/** The parts of the drawn hunter that the sword moves. */
export interface Bearer {
  hero: Group;
  torso: Group;
  hair: Object3D;
  sides: { side: number; arm: Limb; leg: Limb; foot: Vector3; hand: Vector3 }[];
  tools: { group: Object3D }[];
  yaw(): number;
}

/** One pose of body and blade, in the frame of the hips. */
class Pose {
  readonly hand = new Vector3();
  readonly to = new Vector3(0, 1, 0);
  readonly chest = new Quaternion();
  /** How the hips are moved: coil back, drag after the blade, sink. */
  readonly shift = new Vector3();
  copy(o: Pose) {
    this.hand.copy(o.hand);
    this.to.copy(o.to);
    this.chest.copy(o.chest);
    this.shift.copy(o.shift);
    return this;
  }
  blend(o: Pose, t: number) {
    this.hand.lerp(o.hand, t);
    swing(this.to, o.to, t);
    this.chest.slerp(o.chest, t);
    this.shift.lerp(o.shift, t);
    return this;
  }
}

/** How the body is thrown about by each stroke: x to the leading side, y up, z ahead. */
const DRAG: Partial<Record<SwordForm, readonly [number, number, number]>> = {
  sweep: [-0.4, -0.1, 0.2],
  hew: [0.3, -0.15, 0.25],
  cleave: [0.1, -0.15, 0.35],
  crash: [-0.3, -0.1, 0.1],
  wheel: [-0.2, -0.1, 0.2],
};

const TRUE = new Color(1, 0.62, 0.16);
const RIM_HOT = new Color(1.5, 0.95, 0.55);

/** Faces steeper than this are cut across, as a wall is, even where the hunter stands on them. */
const STEEP = 0.85;
const lieX = new Vector3(),
  lieY = new Vector3(),
  lieZ = new Vector3();
/**
 * The turn that lays a stroke made for an upright wall onto the face whose outward way is `n`,
 * both in the frame of the hips. The top of the stroke points uphill.
 */
export function lieOn(n: Vector3, out: Quaternion) {
  lieZ.copy(n).negate();
  lieY.copy(UP).addScaledVector(lieZ, -lieZ.y);
  if (lieY.lengthSq() < 1e-4) lieY.set(0, 0, 1);
  lieY.normalize();
  lieX.crossVectors(lieY, lieZ);
  return out.setFromRotationMatrix(basis.makeBasis(lieX, lieY, lieZ));
}
/** Lays the pose of a wall stroke onto its face. */
export function layOn(lie: Quaternion, hand: Vector3, to: Vector3) {
  to.applyQuaternion(lie);
  hand.sub(PIVOT).applyQuaternion(q2.identity().slerp(lie, 0.5)).add(PIVOT);
}

const probeAt = new Vector3();
const PIVOT = new Vector3(0, 0.45, 0);
const tmp = new Vector3(),
  tmp2 = new Vector3(),
  tmp3 = new Vector3();

/** Seconds the picture holds when this blow lands. */
export const stopOf = (
  e: { move: Move; form?: string; feel: Feel; isTrue?: boolean },
  me: Fighter,
) =>
  holds(
    (e.form as SwordForm) ?? swordForm(e.move, me.moves.act?.index ?? 0),
    e.feel,
    !!e.isTrue,
    !!e.form,
  );
export function holds(form: SwordForm, feel: Feel, isTrue: boolean, onArmour = true) {
  const h = SWORD_LOOK[form];
  if (!onArmour) return form === "fall" ? 0.08 : 0.03;
  if (feel === "dull") return h.stop * 0.4;
  if (form === "fall") return isTrue ? h.stop : h.stop * 0.55;
  if (form === "reap") return 0.06;
  return h.stop * (feel === "deep" ? 1.15 : 0.9) * (isTrue ? 1.35 : 1);
}

const across = new Vector3(),
  upward = new Vector3(),
  other = new Vector3(),
  chosen = new Vector3();
/**
 * Which way the blade trails in flight, in the world: back against the flight, down, and out to
 * the right. `rope` is the way the cable leaves, or zero. It stays below the line of sight and
 * away from the cable.
 */
export function trailing(
  vel: Vector3,
  sight: Vector3,
  right: Vector3,
  rope: Vector3,
  out: Vector3,
) {
  across.crossVectors(sight, UP);
  if (across.lengthSq() < 1e-3) across.copy(right);
  across.normalize();
  upward.crossVectors(across, sight).normalize();
  const speed = vel.length();
  out.set(0, 0, 0);
  if (speed > 3) out.copy(vel).divideScalar(-speed);
  // Mostly across the picture, so that its length shows.
  out.addScaledVector(sight, -out.dot(sight) * 0.85);
  const side = right.dot(across) < -0.3 ? -1 : 1;
  out.multiplyScalar(0.6).addScaledVector(upward, -0.8).addScaledVector(across, side).normalize();
  const rise = out.dot(upward);
  if (rise > -0.35) out.addScaledVector(upward, -0.35 - rise).normalize();
  if (rope.lengthSq() === 0 || out.dot(rope) <= 0.2) return out;
  // The cable leaves that way: the nearest other way in the lower half of the picture.
  let best = -99;
  for (let i = 0; i < 27; i++) {
    const turn = (0.12 + (0.76 * (i % 9)) / 8) * Math.PI;
    other
      .copy(across)
      .multiplyScalar(Math.cos(turn))
      .addScaledVector(upward, -Math.sin(turn))
      .addScaledVector(sight, [0, -0.8, 0.8][Math.floor(i / 9)])
      .normalize();
    const score = other.dot(out) - 6 * Math.max(0, other.dot(rope) - 0.2);
    if (score > best) {
      best = score;
      chosen.copy(other);
    }
  }
  out.copy(chosen);
  return out;
}

/** While the computer plays, the view turns down toward a great fall in sight. */
export function fallLook(me: Fighter, out: Vector3) {
  const mark = me.wield?.foreseen;
  if (!mark?.isGreat) return false;
  out.subVectors(mark.to, me.pos);
  const pitch = clamp(out.y / (out.length() || 1), -0.75, 0);
  out.setY(0);
  if (out.length() < 4) return false;
  out
    .normalize()
    .multiplyScalar(Math.sqrt(1 - pitch * pitch))
    .setY(pitch);
  return true;
}

export class GreatSword {
  readonly model: FittedSword;
  readonly hold: Hold;
  private readonly glow = metal();
  private readonly now = new Pose();
  private readonly want = new Pose();
  private readonly left = new Pose();
  private readonly wall: Wall = { n: new Vector3(0, 1, 0), off: 0 };
  private readonly out = new Vector3(0, 1, 0);
  private readonly inverse = new Quaternion();
  private readonly edge = new Vector3(1, 0, 0);
  private readonly cut = new Vector3();
  private readonly feet = [new Vector3(), new Vector3()];
  private readonly frame = new Group();
  private readonly band = new Band(this.frame);
  private readonly streak: Streak;
  private readonly burst: Burst;
  private readonly scars: Scar[];
  private readonly rim: ReturnType<typeof rimOf>;
  private against: Wall | null = null;
  private readonly mark: Mark;
  private readonly rush: Rush;
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  /** The blow being shown. */
  private form: SwordForm = "sweep";
  private id = -1;
  private age = 99;
  private lands = 0;
  private time = 0;
  private isCarried = false;
  private isOn = false;
  private onWall = false;
  private isMiss = false;
  private isTrue = false;
  private isGreat = false;
  private flown = 0;
  /** Seconds since the pose changed its source, and how long the change takes. */
  private since = 9;
  private span = 0.2;
  private source = "";
  private owned = 0;
  private stand = 0;
  private both = 1;
  private laid = false;
  private bandFade = 0;
  private bandHead = 0;
  private bandTail = 0;
  private glint = 9;
  private wasCued = false;
  private charge = 0;
  private flip = 0;
  private spun = 0;
  private fresh = true;

  // The camera.
  private readonly push = new Vector3();
  private readonly pushV = new Vector3();
  private roll = 0;
  private rollV = 0;
  private zoom = 0;
  private zoomV = 0;
  private fov = 0;
  private struck = -1;
  private clock = 0;

  /** The sword for this hunter, or null when they carry something else. */
  static for(owner: Fighter | undefined, scene: Scene, body: () => Bearer) {
    if (!owner?.wield) return null;
    const { kind, level } = asked();
    return new GreatSword(scene, body(), kind, level);
  }

  constructor(
    scene: Scene,
    private readonly body: Bearer,
    kind = PLAIN,
    level = SHOWN,
    most = 900,
  ) {
    this.model = swordModel(kind, level, this.glow.m);
    this.hold = new Hold(this.model.measures, this.model.guard);
    this.model.mesh.renderOrder = 4;
    // What the hands held before makes room.
    for (const t of body.tools) t.group.removeFromParent();
    body.hero.add(this.model.root);
    this.streak = new Streak(scene);
    this.burst = new Burst(scene, most);
    this.scars = [new Scar(scene), new Scar(scene)];
    this.rim = rimOf(this.model);
    const o = this.model.outline;
    this.glow.blade.value.set(o.from, o.to - o.from || 1);
    for (let i = 0; i < SLICES; i++) this.glow.sides.value[i].set(o.spine[i], o.edge[i]);
    this.mark = new Mark(scene);
    this.rush = new Rush(scene);
    scene.add(this.frame);
  }

  tip(out: Vector3) {
    return this.model.tip.getWorldPosition(out);
  }

  private begin(form: SwordForm, lands: number, time: number) {
    this.form = form;
    this.age = 0;
    this.lands = lands;
    this.time = time;
    this.isOn = true;
    this.isMiss = this.isTrue = this.isGreat = false;
    this.laid = false;
    this.flown = 0;
    // In place before the cut begins, so that the blade is where its trail says.
    const lead = lands - SWORD_LOOK[form].sweep * BEFORE;
    this.change(`blow${++this.count}`, clamp(lead, 0.03, form === "cleave" ? 0.06 : 0.12));
  }
  private count = 0;
  private change(source: string, span: number) {
    if (source === this.source) return;
    this.source = source;
    this.left.copy(this.now);
    this.since = 0;
    this.span = span;
  }

  /** Reads from the rules which blow is under way. */
  private watch(me: Fighter, s: Sword<Plate>, dt: number) {
    const act: Act | null = me.moves.act;
    if (act) {
      if (act.id !== this.id) {
        this.id = act.id;
        const form = swordForm(act.move, act.index);
        const h = SWORD_LOOK[form];
        this.begin(form, Math.max(act.lands, h.sweep * BEFORE), act.time);
        this.isCarried = act.isCarried;
        this.isGreat = form === "fall" && s.isLed;
        if (form === "fall" && me.course?.box) {
          me.course.box.toWorld(me.course.local, tmp);
          this.isGreat ||= me.course.from - tmp.y >= FALL.great;
          let far = 0;
          const at = tmp2.copy(me.pos);
          for (const w of s.way) {
            far += at.distanceTo(tmp3.addVectors(tmp, w));
            at.copy(tmp3);
          }
          far += at.distanceTo(tmp);
          this.lasts = Math.max(0.3, far / me.cutter.dive.speed);
          this.goal.copy(tmp);
        }
      }
      if (act.isCarried) {
        this.flown += dt;
        // A reap cuts on the way past.
        if (this.form === "reap" && act.hasLanded) this.age += dt;
        else this.age = 0;
        return;
      }
      if (this.isCarried) {
        this.isCarried = false;
        if (this.form === "fall") {
          this.isGreat = s.dropped >= FALL.great;
          this.lands = 0;
          this.change(`land${this.count}`, 0.03);
        } else if (this.form === "reap") this.time = this.age + act.time;
      }
      if (this.form === "reap") this.age += dt;
      else this.age = act.age;
      if (this.form !== "reap") this.time = act.time;
      this.isMiss = s.hasMissed;
      this.isTrue = s.isTrue;
      return;
    }
    if (this.isCarried || (this.isOn && this.form !== "crash" && this.age < this.time - 0.1)) {
      // Broken off by a leap, the hook or a blow.
      if (!(this.form === "reap" && this.age > 0)) this.isOn = false;
      this.isCarried = false;
    }
    this.age += dt;
    if (this.age > this.time + 0.05) this.isOn = false;
  }

  /** How far through its cut the shown blow is. */
  private through() {
    const h = SWORD_LOOK[this.form];
    if (this.form === "fall")
      return this.isCarried ? 1 : 1 + 0.02 * Math.sin(this.age * 30) * Math.exp(-this.age * 8);
    if (this.isCarried && this.form !== "reap") return 0;
    let t = progress(h, this.age, this.lands, BEFORE);
    if (this.isMiss && this.age > this.lands) {
      const k = (this.age - this.lands) / SWORD_MISS.stumble;
      t += SWORD_MISS.overshoot * Math.sin(Math.PI * clamp(k) ** 0.6);
    }
    return t;
  }

  /** Fills `want` with the pose of the blow. */
  private strike(onWall: boolean) {
    const h = strokeFor(SWORD_LOOK[this.form], onWall);
    const t = this.through();
    const { want } = this;
    const start = this.lands - h.sweep * BEFORE;
    // Coiling: drawn back quickly at first, then further and further until the cut.
    const coil = this.form === "fall" ? 0 : start > 0.05 ? clamp(this.age / start) : 1;
    pathOf(h, t, want.hand, want.to);
    chestFor(h, t, onWall, euler);
    const wound = this.form === "cleave" ? 1 : ease(coil * 1.3) * (1 - ease(t * 2));
    if (t <= 0 && this.form !== "fall") {
      // The last of the wind-up creeps on past the start.
      pathOf(h, -0.06 * ease((coil - 0.4) / 0.6), want.hand, want.to);
      euler.y *= 1 + 0.2 * wound;
    }
    if (onWall) layOn(this.lie, want.hand, want.to);
    if (this.isMiss)
      euler.x +=
        SWORD_MISS.lean *
        (onWall ? 0.4 : 1) *
        Math.sin(Math.PI * clamp((this.age - this.lands) / 0.8));
    want.chest.setFromEuler(euler);
    const drag = DRAG[this.form];
    want.shift.set(0, 0, 0);
    if (drag) {
      read(drag, tmp);
      if (onWall) {
        tmp.y -= tmp.z * 0.8;
        tmp.z = 0;
        tmp.applyQuaternion(this.lie);
      }
      // Back against the cut while coiling, then hauled after it.
      const k = t <= 0 ? -0.6 * wound : mix(-0.6, 1, ease(t)) * (this.isMiss ? 1.5 : 1);
      want.shift
        .copy(tmp)
        .multiplyScalar(k * (1 + 0.25 * Math.sin(Math.PI * clamp((this.age - this.lands) / 0.4))));
    }
    if (!onWall) want.shift.y -= (h.sink ?? 0.08) * clamp(t) + 0.08 * wound;
    else want.shift.y -= (h.sink ?? 0.08) * 0.6 * clamp(t);
    return t;
  }

  /** How a wall stroke lies on the face under the hunter. */
  private readonly lie = new Quaternion();
  /** How far the body has turned uphill on a slope it stands on. */
  private uphill = 0;

  private rest(key: Key, chest: Quaternion) {
    read(key.hand, this.want.hand);
    read(key.to, this.want.to).normalize();
    this.want.chest.copy(chest);
    this.want.shift.set(0, 0, 0);
  }

  /** After the hunter's own pose of this frame: takes over chest, arms, and in a blow the legs. */
  draw(me: Fighter, giant: Giant | null, eye: Vector3, dt: number, time: number) {
    const s = me.wield;
    const { hero, torso, hair, sides } = this.body;
    // The camera eases on from the angle it had itself.
    if (this.lens) this.lens.fov -= this.fov;
    if (this.lens && this.isKept) this.lens.position.copy(this.kept);
    this.isKept = false;
    this.fov = 0;
    this.model.root.visible = !!s;
    if (!s) return;
    this.clock += dt;
    this.watch(me, s, dt);

    const on = me.state === "climb" ? me.on : null;
    const isDown = me.state === "down";
    const hanging = me.state === "tether" && !!me.hook?.hanging;
    const flies = me.state === "air" || me.state === "zip" || me.state === "swing" || hanging;
    if (on) faceNormal(on.face, on.box, this.out);
    else this.out.copy(UP);
    const onWall = !!on && this.out.y < STEEP;
    if (this.isOn && !this.laid) this.onWall = onWall;
    // Standing on a steep slope, the body braces against it for a blow as it does on a wall.
    const slopes = onWall && this.out.y > 0.55;
    const braces = slopes && (this.isOn || me.moves.charge > 0) ? 1 : 0;
    this.uphill += (braces - this.uphill) * follow(braces ? 25 : 8, dt);
    if (this.due.length && braces) this.uphill = 1;
    if (slopes && this.uphill > 0.01) {
      const turn = Math.atan2(-this.out.x, -this.out.z) - hero.rotation.y;
      hero.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * this.uphill;
      hero.position.y -= 0.19 * this.uphill;
    }
    if (onWall)
      lieOn(
        tmp.copy(this.out).applyQuaternion(this.inverse.copy(hero.quaternion).invert()),
        this.lie,
      );

    // The whole body: turned over in a great fall, spun in a wheel.
    const h = SWORD_LOOK[this.form];
    let flip = 0,
      spun = 0;
    if (this.isOn && this.form === "fall" && this.isCarried) {
      const k = clamp(this.flown / this.turn);
      flip = this.isGreat && !this.isCalm ? Math.PI * 2 * ease(k) : 0;
      this.flip += ((k >= 1 || !this.isGreat ? (h.plunge ?? 0) : 0) - this.flip) * follow(10, dt);
    } else this.flip *= Math.exp(-18 * dt);
    if (this.isOn && h.spin && !this.isCarried && !this.onWall) spun = this.spinAt(this.age);
    this.spun = spun;
    if (flip || this.flip > 0.01 || spun) {
      hero.rotation.set(
        hero.rotation.x + flip + this.flip,
        hero.rotation.y + this.spun,
        hero.rotation.z,
        "YZX",
      );
    }

    // Which pose.
    const charge = me.moves.charge;
    this.charge = charge;
    let t = 0;
    let owns = 0;
    let both = true;
    const base = torso.quaternion;
    const { want } = this;
    if (isDown) {
      this.change("down", 0.2);
      this.isOn = false;
      want.hand.set(LEAD * 0.5, 0.3, 0.1);
      want.to.set(LEAD * 0.5, 0.85, 0).normalize();
      want.chest.copy(base);
      want.shift.set(0, 0, 0);
      both = false;
    } else if (charge > 0) {
      this.isOn = false;
      this.form = "cleave";
      this.onWall = onWall;
      this.change("charge", 0.18);
      const c = strokeFor(SWORD_LOOK.cleave, onWall);
      const k = ease(charge * 1.4);
      // Past its top the weight sags.
      const sag = charge >= 1 && !s.isAtPeak ? 1 : 0;
      this.sag += (sag - this.sag) * follow(5, dt);
      pathOf(c, mix(0.12, -0.08, k) + 0.1 * this.sag, want.hand, want.to);
      if (onWall) layOn(this.lie, want.hand, want.to);
      chestFor(c, 0, onWall, euler);
      euler.x *= 0.4 + 0.8 * k - 0.5 * this.sag;
      euler.y *= 0.5 + k;
      want.chest.setFromEuler(euler);
      if (s.isAtPeak && !this.isCalm) want.hand.x += Math.sin(time * 80) * 0.012;
      want.shift.set(0, onWall ? 0.1 * k : -0.14 * k, onWall ? 0 : -0.15 * k);
      owns = 1;
    } else if (this.isOn) {
      t = this.strike(this.onWall);
      if (this.form === "fall" && this.isCarried) {
        const f = strokeFor(h, false);
        const k = this.isGreat
          ? ease((this.flown - this.turn * 0.55) / (this.turn * 0.5))
          : ease(this.flown / 0.15);
        pathOf(f, k, want.hand, want.to);
        chestFor(f, k * 0.5, false, euler);
        want.chest.setFromEuler(euler);
      }
      if (this.form === "reap" && this.age === 0) t = 0;
      // Held a moment where it ended, then heaved back over the shoulder.
      const over = clamp((this.age - (this.time - 0.28)) / 0.33);
      owns = this.isCarried ? 1 : 1 - ease(over);
      if (owns < 1) {
        this.left2.copy(want);
        this.idle(onWall && !slopes, flies, base, time);
        want.blend(this.left2, owns);
      }
    } else {
      this.change(
        flies ? "fly" : onWall && !slopes ? "wall" : "stand",
        this.source.startsWith("blow") || this.source.startsWith("land") ? 0.25 : 0.3,
      );
      this.idle(onWall && !slopes, flies, base, time);
    }
    // Trailing in flight, one hand holds it out clear of body, cable and sight.
    if (flies && !this.isOn && charge === 0) both = false;
    this.sag *= charge > 0 ? 1 : 0;

    this.since += dt;
    // By the time a cut is under way the blade follows it exactly.
    if (this.isOn && !this.isCarried && this.form !== "fall" && t > 0.3) this.since = this.span;
    const k = this.fresh ? 1 : ease(this.since / this.span);
    this.now.copy(this.left).blend(want, k);
    if (this.fresh) this.now.copy(want);
    this.owned += (owns - this.owned) * follow(owns > this.owned ? 30 : 12, dt);
    if (this.fresh) this.owned = owns;

    // Braced off the wall, so that the blade has room in front of the chest.
    const braced = onWall ? (slopes ? 0 : 0.12) + 0.22 * this.owned : 0;
    this.stand += (braced - this.stand) * follow(12, dt);
    if (onWall) hero.position.addScaledVector(this.out, this.stand);
    tmp.copy(this.now.shift).applyQuaternion(hero.quaternion);
    hero.position.add(tmp);

    torso.quaternion.copy(this.now.chest);
    if (this.owned > 0.01) {
      euler.setFromQuaternion(torso.quaternion, "YXZ");
      hair.rotation.x = mix(hair.rotation.x, -euler.x * 0.6 - 0.1, this.owned);
      hair.rotation.y = mix(hair.rotation.y, -euler.y * 0.6, this.owned);
    }
    this.inverse.copy(hero.quaternion).invert();

    // What the blade must stay out of.
    let wall: Wall | null = null;
    if (on || me.state === "ground") {
      const n = this.wall.n.copy(this.out).applyQuaternion(this.inverse);
      tmp.subVectors(me.pos, hero.position).applyQuaternion(this.inverse);
      // The drawn armour bulges out of its box.
      this.wall.off = n.dot(tmp) + (on ? 0.05 : 0);
      wall = this.wall;
    } else if (giant) wall = this.nearest(giant, hero.position);

    if (flies && !this.isOn && !isDown && charge === 0) this.trail(me, eye, dt, k);
    this.against = wall;
    const hold = this.hold.fit(this.now.hand, this.now.to, torso.quaternion, both, wall);

    // The edge leads through a cut. At rest the flat of the blade faces the eye.
    tmp2.subVectors(eye, hero.position).applyQuaternion(this.inverse).normalize();
    const cutting = this.isOn && !this.isCarried && this.form !== "fall";
    if (cutting) {
      const st = strokeFor(h, this.onWall);
      const u = clamp(t, 0.05, 0.95);
      pathOf(st, u - 0.05, tmp, tmp3);
      pathOf(st, u + 0.05, tmp, e);
      e.sub(tmp3);
      e.addScaledVector(hold.to, -e.dot(hold.to));
      if (this.onWall) e.applyQuaternion(this.lie);
      e.addScaledVector(hold.to, -e.dot(hold.to));
      if (e.lengthSq() > 1e-6) e.normalize();
      else e.set(0, 0, 1);
      this.cut.copy(e);
    } else {
      // Edge away from the body, a little forward.
      e.set(LEAD, -0.3, 0.5);
      e.addScaledVector(hold.to, -e.dot(hold.to));
      if (e.lengthSq() < 1e-4) e.set(0, 0, 1);
      e.normalize();
    }
    // Turned so that the broad side shows and the blade never thins to a line.
    tmp3.crossVectors(hold.to, tmp2);
    if (tmp3.lengthSq() > 0.05) {
      tmp3.normalize();
      if (tmp3.dot(e) < 0) tmp3.negate();
      e.lerp(tmp3, 0.9);
    }
    if (cutting && this.edge.dot(e) < 0) this.edge.copy(e);
    this.edge.lerp(e, this.fresh ? 1 : follow(cutting ? 60 : 10, dt));
    this.edge.addScaledVector(hold.to, -this.edge.dot(hold.to));
    if (this.edge.lengthSq() < 1e-4) this.edge.crossVectors(hold.to, X);
    this.edge.normalize();
    this.leads = cutting && this.edge.dot(this.cut) < 0 ? -1 : 1;
    basis.makeBasis(tmp.crossVectors(hold.to, this.edge), hold.to, this.edge);
    this.model.root.quaternion.setFromRotationMatrix(basis);
    this.model.root.position
      .copy(this.model.grip.position)
      .multiplyScalar(-this.model.scale)
      .applyQuaternion(this.model.root.quaternion)
      .add(hold.hand);

    // Arms and legs.
    this.both += ((both ? 1 : 0) - this.both) * follow(14, dt);
    for (const [i, side] of sides.entries()) {
      const isLead = side.side === LEAD;
      const from = isLead ? hold.lead : hold.far;
      if (isLead) side.hand.copy(hold.hand);
      else {
        tmp.subVectors(side.hand, from).clampLength(0, ARM).add(from);
        side.hand.lerpVectors(tmp, hold.other, this.both);
      }
      // Elbows out and down.
      tmp2.set(side.side * 0.9, -0.8, -0.2).applyQuaternion(torso.quaternion);
      side.arm(from, side.hand, tmp2, 0);
      this.step(i, side, onWall && !slopes, flies, dt, isDown);
    }
    this.fresh = false;
    hero.updateMatrixWorld(true);
    this.shine(me, s, t, eye, dt, time);
    if (this.due.length) this.land(me);
  }
  private sag = 0;
  /** Seconds the fall under way should take, and where it ends. */
  private lasts = 1;
  private readonly goal = new Vector3();
  private get turn() {
    return clamp(this.lasts * 0.6, 0.3, 0.65);
  }
  private readonly left2 = new Pose();

  private idle(onWall: boolean, flies: boolean, base: Quaternion, time: number) {
    const key = flies ? READY.sword.fly : onWall ? READY.sword.wall : READY.sword.stand;
    this.rest(key, base);
    // Carried with the chest, and breathing.
    this.want.hand.applyQuaternion(base);
    this.want.hand.y += Math.sin(time * 2.2) * 0.012;
    if (!flies) {
      euler.setFromQuaternion(base, "YXZ");
      euler.y += LEAD * 0.3;
      this.want.chest.setFromEuler(euler);
    }
  }

  /** In flight the blade trails low behind, clear of the cable and of the line of sight. */
  private trail(me: Fighter, eye: Vector3, dt: number, k: number) {
    const { hero } = this.body;
    const rope = tmp3.set(0, 0, 0);
    if (me.hook) me.hook.box.toWorld(me.hook.local, rope).sub(hero.position).normalize();
    const sight = d.subVectors(hero.position, eye).normalize();
    // The hunter's right in the world.
    const right = tmp2.set(LEAD, 0, 0).applyQuaternion(hero.quaternion);
    trailing(me.vel, sight, right, rope, tmp);
    if (this.trailed.lengthSq() === 0 || this.since <= dt) this.trailed.copy(tmp);
    else swing(this.trailed, tmp, follow(10, dt));
    tmp.copy(this.trailed).applyQuaternion(this.inverse);
    swing(this.now.to, tmp, k);
    // Held out from the right shoulder the way it trails, so that it clears the body.
    tmp2.set(LEAD * SHOULDER.x, SHOULDER.y, 0).applyQuaternion(this.body.torso.quaternion);
    tmp2.addScaledVector(tmp, 0.5);
    this.now.hand.lerp(tmp2, k);
  }
  private readonly trailed = new Vector3();

  /** The face of the nearest stone in flight, so that the blade slides along it. */
  private nearest(giant: Giant, at: Vector3): Wall | null {
    let best = 3;
    let found = false;
    const test = (box: Box) => {
      if (box.pos.distanceToSquared(at) > (box.half.length() + 3) ** 2) return;
      box.toLocal(at, tmp);
      tmp2.copy(tmp).clamp(tmp3.copy(box.half).negate(), box.half);
      tmp.sub(tmp2);
      const l = tmp.length();
      if (l >= best || l < 0.05) return;
      best = l;
      found = true;
      this.wall.n.copy(tmp).divideScalar(l).applyQuaternion(box.quat).applyQuaternion(this.inverse);
      this.wall.off = -l + 0.2;
    };
    for (const p of giant.parts) test(p);
    for (const p of giant.plates) if (!p.broken) test(p.box);
    return found ? this.wall : null;
  }

  private step(
    i: number,
    s: Bearer["sides"][number],
    onWall: boolean,
    flies: boolean,
    dt: number,
    isDown: boolean,
  ) {
    const foot = this.feet[i];
    const h = SWORD_LOOK[this.form];
    const side = s.side;
    const lead = side === LEAD ? 1 : -1;
    const sh = this.now.shift;
    let pitch = 0;
    const ground = -0.8 - sh.y;
    const kind = this.charge > 0 ? "wide" : h.feet;
    if (flies || kind === "tuck") {
      tmp.set(side * 0.2, -0.4 - lead * 0.12, 0.2 * lead);
      pitch = 0.8;
    } else if (onWall) {
      const z = 0.36 + this.stand;
      if (kind === "brace") tmp.set(side * 0.28, -0.25, z);
      else if (kind === "step") tmp.set(side * 0.28, lead < 0 ? -0.2 : -0.5, z);
      else tmp.set(side * 0.36, -0.4, z);
      tmp.x -= sh.x * 0.7;
      tmp.y -= sh.y * 0.7;
      pitch = -0.5;
    } else if (kind === "step") {
      tmp.set(side * 0.26 - sh.x * 0.5, ground, (lead < 0 ? 0.5 : -0.45) - sh.z * 0.5);
    } else if (kind === "brace") {
      tmp.set(side * 0.3, ground, lead < 0 ? 0.45 : -0.3);
    } else tmp.set(side * 0.4 - sh.x * 0.6, ground, side * 0.12 - sh.z * 0.6);
    if (this.form === "fall" && this.isOn && !this.isCarried && !onWall && !flies)
      tmp.set(side * 0.3, ground, lead < 0 ? 0.4 : -0.5);
    foot.lerp(tmp, this.fresh ? 1 : follow(22, dt));
    if (isDown) return;
    const w = this.owned;
    if (w < 0.01 && !(onWall && this.stand > 0.01)) return;
    tmp2.copy(s.foot);
    if (onWall) tmp2.z += this.stand;
    tmp2.lerp(foot, w);
    tmp2.clampLength(0, 0.87);
    s.leg(tmp3.set(side * 0.117, 0, 0), tmp2, e.set(side * 0.5, 0.2, 1), pitch * w);
  }

  /** Glow, trail and streak. */
  private shine(me: Fighter, s: Sword<Plate>, t: number, eye: Vector3, dt: number, time: number) {
    const h = SWORD_LOOK[this.form];
    const { hero } = this.body;
    // A glint runs up the blade when the next press is due and at the top of a wind-up.
    const cued = (s.isOnBeat && me.moves.charge === 0) || s.isAtPeak;
    if (cued && !this.wasCued) this.glint = 0;
    this.wasCued = cued;
    this.glint += dt;
    const { from, to } = this.model.outline;
    const len = to - from;
    this.glow.glint.value =
      this.glint < 0.3 ? from + len * ((this.glint / 0.3) * 1.3 - 0.2) : from - 9 * len;
    const falling = this.isOn && this.form === "fall" && this.isCarried;
    const heat = falling
      ? this.isGreat
        ? 1.6
        : 0.8
      : this.charge > 0
        ? this.charge * 0.7 + (s.isAtPeak ? 0.8 : 0)
        : s.swing * 0.6 + (this.isOn && this.isTrue ? 0.5 : 0);
    const g = this.glow.heat;
    g.value += (heat - g.value) * follow(12, dt);
    this.glow.tint.value.copy(
      falling || this.charge > 0 ? SWORD_LOOK.fall.tint : SWORD_LOOK.sweep.tint,
    );
    if (s.isOnBeat && s.untilBeat < BEAT.early)
      g.value = Math.max(g.value, 0.5 + 0.2 * Math.sin(time * 30));

    const rim = this.rim.material.uniforms;
    rim.tint.value.setRGB(1.15, 1.08, 0.95).lerp(RIM_HOT, clamp(g.value * 0.5));
    rim.grow.value = 1 + 0.3 * clamp(g.value);
    this.glow.lit.value.copy(rim.tint.value);

    // The band follows the blade's own path and ends on it.
    const cuts = this.isOn && !this.isCarried && this.form !== "fall" && this.form !== "reap";
    if (cuts && !this.laid && t > 0) {
      this.laid = true;
      this.lay(h);
    }
    if (cuts && this.laid && this.bandFade > 0) {
      this.bandHead = Math.max(this.bandHead, Math.min(REACH, t));
      if (this.age > this.lands + h.sweep * 0.3) {
        // The tail runs in to the blade, and all of it is gone before the blade is lifted.
        const left = Math.max(0.05, this.time - 0.3 - this.age);
        const rate = Math.max(3.5, this.bandFade / left);
        this.bandTail += dt * rate;
        this.bandFade = Math.max(0, this.bandFade - dt * rate);
      }
      this.frame.position.copy(hero.position);
      this.frame.quaternion.copy(hero.quaternion).multiply(q.setFromAxisAngle(UP, -this.spun));
      this.inverse.copy(this.frame.quaternion).invert();
      const hand = this.frame.worldToLocal(hero.localToWorld(this.bandHand.copy(this.hold.hand)));
      const dir = this.bandTo
        .copy(this.hold.to)
        .applyQuaternion(hero.quaternion)
        .applyQuaternion(this.inverse);
      this.inverse.copy(hero.quaternion).invert();
      // From the side of the blade that trails.
      const back = -this.leads * 0.6;
      this.frame.worldToLocal(hero.localToWorld(this.bladeAt(TIP, tmp, back * 0.3)));
      this.frame.worldToLocal(hero.localToWorld(this.bladeAt(ROOT, tmp2, back)));
      this.band.show(
        Math.max(this.bandTail, this.bandHead - 0.8),
        this.bandHead,
        hand,
        dir,
        tmp,
        tmp2,
        this.bandFade,
      );
    } else {
      this.bandFade = 0;
      this.band.hide();
    }

    const streaks =
      falling || (this.isOn && this.form === "reap" && (this.isCarried || this.age < 0.3));
    this.model.edgeTo.getWorldPosition(tmp);
    this.streak.draw(
      tmp,
      eye,
      streaks ? (this.isGreat ? 1 : 0.6) : 0,
      this.isGreat && falling ? 0.9 : 0.4,
      h.tint,
      dt,
    );
  }

  private readonly bandHand = new Vector3();
  private readonly bandTo = new Vector3();
  /** 1 while the edge leads through the cut, -1 while the spine does. */
  private leads = 1;

  /**
   * A point along the blade as it is held now, in the frame of the hips. 1 is the point. `side`
   * runs from the spine at -1 to the edge at 1.
   */
  private bladeAt(share: number, out: Vector3, side = 0) {
    const { guard, measures, outline, scale } = this.model;
    return out
      .copy(this.hold.hand)
      .addScaledVector(this.hold.to, mix(guard, measures.tip, share))
      .addScaledVector(
        this.edge,
        (acrossAt(outline, share, side) - this.model.grip.position.z) * scale,
      );
  }
  /** How far the head of the trail is from the blade, or null while none shows. */
  trailGap() {
    if (!this.band.mesh.visible) return null;
    const { hero } = this.body;
    let gap = 0;
    for (const k of [0, 1]) {
      const at = hero.worldToLocal(this.frame.localToWorld(this.band.head(k, new Vector3())));
      const on = this.bladeAt(k ? ROOT : TIP, new Vector3(), -this.leads * 0.6 * (k ? 1 : 0.3));
      gap = Math.max(gap, at.distanceTo(on));
    }
    return gap;
  }

  private lay(h: Handling) {
    const st = strokeFor(h, this.onWall);
    const pose = new Pose();
    const hold = new Hold(this.model.measures, this.model.guard);
    this.band.lay(
      (u, hand, to) => {
        pathOf(st, u, pose.hand, pose.to);
        pose.chest.setFromEuler(chestFor(st, u, this.onWall, euler));
        if (this.onWall) layOn(this.lie, pose.hand, pose.to);
        hold.fit(pose.hand, pose.to, pose.chest, true, this.against);
        hand.copy(hold.hand);
        to.copy(hold.to);
        if (this.spins) {
          const turn = this.spinAt(this.ageAt(u));
          hand.applyAxisAngle(UP, turn);
          to.applyAxisAngle(UP, turn);
        }
      },
      this.isTrue ? TRUE : h.tint,
      this.onWall ? 1.5 : 0,
    );
    this.bandHead = this.bandTail = 0;
    this.bandFade = this.isMiss ? 0.4 : 0.9;
  }
  private get spins() {
    return !!SWORD_LOOK[this.form].spin && !this.onWall;
  }
  private spinAt(age: number) {
    const h = SWORD_LOOK[this.form];
    return (
      -LEAD * (h.spin ?? 0) * Math.PI * 2 * ease((age - this.lands + h.sweep) / (h.sweep * 1.6))
    );
  }
  /** When the cut is `t` through, the other way round from `progress`. */
  private ageAt(t: number) {
    const h = SWORD_LOOK[this.form];
    return this.lands + h.sweep * (Math.min(1, t) ** (1 / (1 + h.heft)) - BEFORE);
  }

  /** Gives the drawn armour of a plate, so that what is drawn on it moves with it. */
  shellFor: (plate: Plate) => Object3D | null = () => null;
  private taken = 0;
  private impact = 0;
  /** Blows that landed since the last picture. They are shown once the blade is in place. */
  private readonly due: {
    f: SwordForm;
    k: number;
    isMetal: boolean;
    isTrue: boolean;
    feel: Feel;
    plate: Plate | null;
  }[] = [];

  /**
   * A blow landed. Returns how hard the camera shakes and the plate jolts. `form` is missing
   * where the blade met stone.
   */
  hit(move: Move, form: string | undefined, isTrue: boolean, feel: Feel, me: Fighter) {
    const s = me.wield!;
    const f = (form as SwordForm | undefined) ?? swordForm(move, me.moves.act?.index ?? 0);
    const h = SWORD_LOOK[f];
    const isMetal = !!form;
    const act = me.moves.act;
    if (f === "crash") {
      // Already under way, since the blow has landed.
      this.begin("crash", 0.16, 0.7);
      this.age = 0.1;
      this.span = 0.04;
      this.id = -3;
      this.isCarried = false;
    } else if (act && act.id !== this.id) this.watch(me, s, 0);
    else if (f === "reap" && (!this.isOn || this.form !== "reap")) {
      this.begin("reap", 0.1, 0.6);
      this.id = -4;
    }
    // One swing through several plates is one cut, felt once.
    const again = this.struck === this.clock && f !== "reap";
    this.struck = this.clock;
    const great = f === "fall" && isTrue;
    const k =
      (f === "fall" ? (great ? 3.2 : 1.5) : 0.6 + 0.8 * h.heft * h.heft) *
        (feel === "deep" ? 1.25 : feel === "dull" ? 0.45 : 1) *
        (isTrue && f !== "fall" ? 1.3 : 1) +
      (f === "cleave" ? 0.4 : 0);
    if (!again)
      this.due.push({
        f,
        k,
        isMetal,
        isTrue,
        feel,
        plate: isMetal ? (me.cut?.plate ?? null) : null,
      });
    if (again) return { shake: 0, jolt: 0 };
    return {
      shake: h.bump * (great ? 1.1 : 0.7) * (feel === "dull" ? 0.3 : 1),
      jolt: Math.min(2, k),
    };
  }

  /** Shows the blows that landed, from where the blade is now. */
  private land(me: Fighter) {
    const { hero } = this.body;
    for (const { f, k, isMetal, isTrue, feel, plate } of this.due) {
      const h = SWORD_LOOK[f];
      const great = f === "fall" && isTrue;
      const out = new Vector3(0, 1, 0);
      if (me.on) faceNormal(me.on.face, me.on.box, out);
      else if (plate) plate.outward(me.pos, out);
      const flat = (v: Vector3) => v.addScaledVector(out, -v.dot(out));
      const blade = this.hold.to.clone().applyQuaternion(hero.quaternion);
      const way = new Vector3();
      const isStroke = f !== "fall" && f !== "reap";
      if (isStroke) {
        const st = strokeFor(h, this.onWall);
        const u = clamp(this.through(), 0.1, 0.9);
        pathOf(st, u - 0.1, tmp, tmp2);
        pathOf(st, u + 0.1, tmp, way);
        way.sub(tmp2);
        if (this.onWall) way.applyQuaternion(this.lie);
        way.applyQuaternion(hero.quaternion);
      } else if (f === "reap") way.copy(me.vel);
      else way.set(0, -1, 0);
      flat(way);
      if (way.lengthSq() < 1e-3) way.crossVectors(out, Math.abs(out.y) > 0.9 ? X : UP);
      way.normalize();
      // On along the cut and outward past the point.
      const away = flat(blade.clone()).normalize().addScaledVector(way, 0.8);
      if (flat(away).lengthSq() < 1e-3) away.copy(way);
      away.normalize();
      // Where the leading edge bites, near the point.
      const spot = hero.localToWorld(this.bladeAt(0.88, new Vector3(), this.leads));
      const tint = isTrue && !great ? TRUE : h.tint;
      if (great) {
        if (plate) this.quake(plate, me.on ? me.pos : hero.position, tint);
        this.impact = 1;
      } else {
        this.burst.throw(spot, out, away, k, isMetal);
        if (plate && !plate.broken && feel !== "dull" && (f === "cleave" || f === "fall")) {
          const shell = this.shellFor(plate);
          const skin = skinOf(plate);
          const inv = seatOf(plate, shell, new Matrix4()).invert();
          const at = skin.find(tmp.copy(spot).applyMatrix4(inv), new Vector2());
          const on = skin.find(tmp.copy(spot).add(way).applyMatrix4(inv), new Vector2()).sub(at);
          if (skin.girth) on.x -= skin.girth * Math.round(on.x / skin.girth);
          if (on.lengthSq() > 1e-4)
            this.scar(false)?.start(
              plate,
              shell,
              at,
              2.6,
              0.6,
              tint,
              0,
              on.normalize(),
              isTrue ? 1 : 0.6,
            );
        }
      }
      if (!this.isCalm) {
        const force =
          h.bump *
          (great ? 2.2 : f === "fall" ? 0.8 : 1) *
          (feel === "dull" ? 0.4 : 1) *
          (isTrue ? 1.25 : 1);
        this.pushV.addScaledVector(way, 8 * force).addScaledVector(out, (great ? 10 : 6) * force);
        this.zoomV += 60 * force;
        tmp.crossVectors(out, UP);
        this.rollV += (way.dot(tmp) || 0.3) * (great ? 0.4 : 0.8) * force;
      }
    }
    this.due.length = 0;
  }
  /** The burst of a great fall, all of it on the armour that was struck. */
  private quake(plate: Plate, where: Vector3, tint: Color) {
    const shell = plate.broken ? null : this.shellFor(plate);
    const skin = skinOf(plate);
    const seat = seatOf(plate, shell, new Matrix4());
    const at = skin.find(tmp.copy(where).applyMatrix4(basis.copy(seat).invert()), new Vector2());
    at.y = clamp(at.y, -skin.high, skin.high);
    if (!skin.isRound) at.x = clamp(at.x, -skin.half, skin.half);
    this.scar(true).start(plate, shell, at, 12, 1.6, tint, 2.4);
    this.burst.crown((turn, from, far, a, b) => {
      const [ds, dt] = [Math.cos(turn), Math.sin(turn)];
      // Short of the rim, and on a leg short of the next corner.
      const room = skin.room(at, ds, dt, skin.isRound ? 9 : 12) - 1;
      if (room < from + 1) return false;
      const to = Math.min(room, from + far);
      skin.point(at.x + ds * from, at.y + dt * from, 0.6, a).applyMatrix4(seat);
      skin.point(at.x + ds * to, at.y + dt * to, 0.9, b).applyMatrix4(seat);
      return true;
    });
  }
  private scar(must: true): Scar;
  private scar(must: false): Scar | null;
  private scar(must: boolean) {
    return this.scars.find((w) => w.isFree) ?? (must ? this.scars[this.taken++ % 2] : null);
  }

  private lens: PerspectiveCamera | null = null;
  private readonly kept = new Vector3();
  private isKept = false;

  /** After the camera followed: it gives way to the blow, and draws back for a great fall. */
  sway(lens: PerspectiveCamera, world: World, me: Fighter, dt: number, time: number) {
    const s = me.wield;
    this.lens = lens;
    this.burst.step(dt);
    for (const w of this.scars) w.step(dt);
    if (!this.isCalm && dt > 0) {
      const n = Math.ceil(dt / 0.008);
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        this.pushV.addScaledVector(this.push, -160 * h).multiplyScalar(Math.exp(-16 * h));
        this.push.addScaledVector(this.pushV, h);
        this.zoomV = (this.zoomV - 140 * this.zoom * h) * Math.exp(-14 * h);
        this.zoom += this.zoomV * h;
        this.rollV = (this.rollV - 120 * this.roll * h) * Math.exp(-13 * h);
        this.roll += this.rollV * h;
      }
      if (world.outcome === "fighting") {
        this.kept.copy(lens.position);
        this.isKept = true;
        this.film(lens, world, dt);
        tmp2.copy(lens.position).add(this.push);
        tmp2.y = Math.max(0.6, tmp2.y);
        if (!near(world, tmp2, 0.6)) lens.position.copy(tmp2);
        lens.rotateZ(this.roll);
        // Drawn in while winding up.
        this.fov = this.zoom - 4 * ease(this.charge) + 6 * this.filmed;
        lens.fov += this.fov;
        lens.updateProjectionMatrix();
      }
    }
    lens.updateMatrixWorld();
    const falling = this.isOn && this.form === "fall" && this.isGreat && this.isCarried;
    this.rushed += ((falling ? 1 : 0) - this.rushed) * follow(falling ? 6 : 10, dt);
    this.impact = Math.max(0, this.impact - dt * 2.2);
    if (!this.isCalm && this.rushed + this.impact > 0.01) {
      tmp.copy(this.body.hero.position).project(lens);
      this.rush.draw(
        this.rushed,
        this.impact,
        clamp(tmp.x, -0.6, 0.6),
        clamp(tmp.y, -0.6, 0.6),
        lens.aspect,
        time,
      );
    } else this.rush.mesh.visible = false;
    const mark = world.outcome === "fighting" ? s?.foreseen : null;
    this.mark.draw(mark ? mark.to : null, lens, me.held.strike, !!mark?.isGreat, dt, time);
  }

  private rushed = 0;
  private filmed = 0;
  private back = 0;
  private readonly seen = new Quaternion();

  /**
   * For a great fall the camera draws back along its own line, which is known to be open, turns
   * down toward the mark, and stays wide for the impact.
   */
  private film(lens: PerspectiveCamera, world: World, dt: number) {
    const on = this.isOn && this.form === "fall" && this.isGreat;
    const want = !on ? 0 : this.isCarried ? 1 : 1 - ease((this.age - 0.6) / 0.7);
    this.filmed += (want - this.filmed) * follow(want > this.filmed ? 6 : 4, dt);
    if (on && !this.isCarried && want === 1) this.filmed = 1;
    if (this.filmed < 0.005) {
      this.filmed = this.back = 0;
      return;
    }
    const hero = this.body.hero.position;
    const way = tmp.subVectors(lens.position, hero);
    const d = way.length();
    way.divideScalar(d || 1);
    const more = (this.isCarried ? 4 : 7) * this.filmed;
    let free = 0;
    while (free < more) {
      probeAt.copy(lens.position).addScaledVector(way, free + 1);
      if (probeAt.y < 1 || near(world, probeAt, 2)) break;
      free += 1;
    }
    this.back += (free - this.back) * follow(free < this.back ? 15 : 5, dt);
    lens.position.addScaledVector(way, Math.min(this.back, free));
    // Toward the hunter, and on the way down a little toward the mark.
    tmp2.copy(hero);
    if (this.isCarried) {
      const k = clamp(this.flown / this.lasts);
      tmp2.add(tmp3.subVectors(this.goal, hero).clampLength(0, d * 0.35 * (1 - k)));
    }
    basis.lookAt(lens.position, tmp2, UP);
    this.seen.setFromRotationMatrix(basis);
    lens.quaternion.slerp(this.seen, this.filmed * 0.8);
  }
}
