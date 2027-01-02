import "./canvas";
import {
  type BufferAttribute,
  type BufferGeometry,
  type InstancedMesh,
  type InterleavedBufferAttribute,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  Scene,
  type SkinnedMesh,
  Vector3,
} from "three";
import { FriendsLook } from "../../src/render/friends";
import { GiantLook } from "../../src/render/giant";
import { HushbillLook } from "../../src/render/hushbill";
import { KeelpickerLook } from "../../src/render/keelpicker";
import type { Box } from "../../src/sim/boxes";
import type { Colossus } from "../../src/sim/colossus";
import type { Friend } from "../../src/sim/friend";
import { Giant, type Plate } from "../../src/sim/giant";
import { Hushbill } from "../../src/sim/hushbill";
import { Keelpicker } from "../../src/sim/keelpicker";
import { type Near, near, Solid } from "./solid";

/** What every look of a giant offers. */
export interface Look {
  draw(dt: number, time: number): void;
  rip?(plate: Plate): void;
  mend?(plate: Plate): void;
  jolt?(plate: Plate, amount: number): void;
}
/** The boxes a look is drawn around. */
export interface Frame {
  readonly parts: readonly Box[];
  readonly plates?: readonly Plate[];
}
export type MakeLook = (scene: Scene, giant: Colossus) => Look;

export const NAMES = ["Breakpalm", "Keelpicker", "Hushbill"];

export const makeLook: MakeLook = (scene, g) => {
  const land = () => {};
  if (g instanceof Giant) return new GiantLook(scene, g, land, true);
  if (g instanceof Keelpicker) return new KeelpickerLook(scene, g, land);
  if (g instanceof Hushbill) return new HushbillLook(scene, g, land);
  throw new Error("No look is known for this giant");
};

/** One line of the list of meshes that were used or left out. */
export interface Listed {
  part: string;
  material: string;
  triangles: number;
  copies: number;
  shells: number;
  /** Shells that enclose space. The others are sheets. */
  solid: number;
  weed: number;
  used: boolean;
  why: string;
  bends: boolean;
}

/** One drawn copy of a mesh, placed in the world. */
export class Piece {
  readonly world = new Matrix4();
  private readonly inverse = new Matrix4();
  isTurned = true;
  least = 1;
  get back() {
    if (this.isTurned) {
      this.inverse.copy(this.world).invert();
      this.isTurned = false;
    }
    return this.inverse;
  }
  readonly before = new Matrix4();
  readonly centre = new Vector3();
  radius = 0;
  /** Metres in the world for one unit of the mesh. */
  scale = 1;
  isShown = false;
  isPlaced = false;
  constructor(
    readonly source: Source,
    readonly copy: number,
  ) {}
}

interface Source {
  mesh: Mesh;
  /** The joint this piece of a jointed mesh follows, or null for a mesh that moves as one. */
  joint: number | null;
  /** The corners of its triangles: all of the mesh, or only those of its joint. */
  index: ArrayLike<number> | null;
  root: Object3D;
  solid: Solid;
  /** The box this mesh follows, when it follows exactly one. */
  box: Box | null;
  plate: Plate | null;
  isGone: boolean;
  version: number;
  morph: number[];
  isStale: boolean;
  listed: Listed;
  pieces: Piece[];
  corners: Float32Array;
}

export interface Hit {
  /** Signed distance in metres, negative inside. */
  d: number;
  piece: Piece | null;
  /** Nearest point of the surface, in the world. */
  at: Vector3;
}
export const hit = (): Hit => ({ d: Infinity, piece: null, at: new Vector3() });

const p = new Vector3();
const q = new Vector3();
const r = new Vector3();
const m = new Matrix4();
const n: Near = near();
const n2: Near = near();

// Checked by flag, so that a look built with another copy of three works too.
const isMesh = (o: object): o is Mesh => "isMesh" in o && o.isMesh === true;
const isMany = (o: object): o is InstancedMesh =>
  "isInstancedMesh" in o && o.isInstancedMesh === true;
const isJointed = (o: object): o is SkinnedMesh => "isSkinnedMesh" in o && o.isSkinnedMesh === true;
const isNode = (o: object): o is Object3D => "isObject3D" in o && o.isObject3D === true;

const len = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);

const versionOf = (a: BufferAttribute | InterleavedBufferAttribute) =>
  "version" in a ? a.version : a.data.version;

function cornersOf(mesh: Mesh, out?: Float32Array) {
  const g: BufferGeometry = mesh.geometry;
  const a = g.attributes.position;
  const all = out ?? new Float32Array(a.count * 3);
  const morphs = g.morphAttributes.position;
  const weights = mesh.morphTargetInfluences;
  if (morphs && weights) {
    for (let i = 0; i < a.count; i++) {
      // Without the joints, which `place` adds: a jointed mesh would bend here as well.
      Mesh.prototype.getVertexPosition.call(mesh, i, p);
      p.toArray(all, i * 3);
    }
  } else if ("isInterleavedBufferAttribute" in a) {
    for (let i = 0; i < a.count; i++) p.fromBufferAttribute(a, i).toArray(all, i * 3);
  } else all.set(a.array.subarray(0, a.count * 3));
  return all;
}

/**
 * A jointed mesh taken apart, so that every piece moves rigidly with one joint. A triangle belongs
 * to the joint that pulls its corners most.
 */
function jointsOf(mesh: Mesh): { joint: number | null; index: ArrayLike<number> | null }[] {
  const g: BufferGeometry = mesh.geometry;
  const all = g.index?.array ?? null;
  if (!isJointed(mesh)) return [{ joint: null, index: all }];
  const { skinIndex, skinWeight } = g.attributes;
  const count = all?.length ?? g.attributes.position.count;
  const pieces = new Map<number, number[]>();
  const pull = new Map<number, number>();
  for (let i = 0; i < count; i += 3) {
    pull.clear();
    let most = 0,
      joint = 0;
    for (let k = 0; k < 3; k++) {
      const corner = all ? all[i + k] : i + k;
      for (let c = 0; c < 4; c++) {
        const j = skinIndex.getComponent(corner, c);
        const sum = (pull.get(j) ?? 0) + skinWeight.getComponent(corner, c);
        pull.set(j, sum);
        if (sum > most) {
          most = sum;
          joint = j;
        }
      }
    }
    let list = pieces.get(joint);
    if (!list) {
      list = [];
      pieces.set(joint, list);
    }
    for (let k = 0; k < 3; k++) list.push(all ? all[i + k] : i + k);
  }
  return [...pieces].map(([joint, index]) => ({ joint, index }));
}

/** Why a drawn thing is no stone or armour, or "" when it is. */
export function leftOut(o: Object3D): string {
  if (o.userData.solid === false) return "marked as not solid";
  if (o.userData.soft === true) return "marked as soft: kelp or water";
  if (!isMesh(o)) return `${o.type.toLowerCase()}: glow, mist or spray`;
  if ("isBatchedMesh" in o) return "batch that repeats other meshes";
  if (o.userData.solid === true) return "";
  const mat: Material = Array.isArray(o.material) ? o.material[0] : o.material;
  if (!mat.visible) return "invisible material";
  if (mat.transparent || !mat.depthWrite || mat.opacity < 1)
    return "see-through: water, mist or glow";
  if (mat.type === "MeshBasicMaterial") return "unlit: light, lamp or wound";
  if (mat.type.includes("Shader")) return "shader effect: water or mist";
  if (!o.geometry.attributes.position?.count) return "empty";
  return "";
}

/** Signed distance from a point to a box of the rules. */
export function toBox(box: Box, at: Vector3) {
  box.toLocal(at, r);
  const x = Math.abs(r.x) - box.half.x,
    y = Math.abs(r.y) - box.half.y,
    z = Math.abs(r.z) - box.half.z;
  const ox = Math.max(x, 0),
    oy = Math.max(y, 0),
    oz = Math.max(z, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(x, y, z), 0);
}

export function nearestBox(boxes: readonly Box[], at: Vector3) {
  let best: Box | null = null,
    least = Infinity;
  for (const b of boxes) {
    const d = toBox(b, at);
    if (d < least) {
      least = d;
      best = b;
    }
  }
  return best;
}

/** Finds which top-level object of the scene a look keeps for each plate. */
function platesIn(look: object, scene: Object3D, plates: readonly Plate[]) {
  const found = new Map<Object3D, Plate>();
  const known = new Set<unknown>(plates);
  const take = (v: unknown, plate: Plate, depth: number) => {
    if (!v || typeof v !== "object") return;
    if (isNode(v)) {
      if (v.parent === scene) found.set(v, plate);
      return;
    }
    if (depth > 0) for (const w of Object.values(v)) take(w, plate, depth - 1);
  };
  const seek = (v: unknown, depth: number) => {
    if (!v || typeof v !== "object" || isNode(v)) return;
    if (v instanceof Map) {
      for (const [k, w] of v) if (known.has(k)) take(w, k as Plate, 1);
      return;
    }
    if (depth > 0 && !Array.isArray(v) && !ArrayBuffer.isView(v))
      for (const w of Object.values(v)) if (!known.has(w)) seek(w, depth - 1);
  };
  seek(look, 2);
  // Looks that keep no such list: whatever stands exactly where a plate is.
  const taken = new Set(found.values());
  for (const plate of plates) {
    if (taken.has(plate)) continue;
    const root = scene.children.find(
      (c) => !found.has(c) && c.position.distanceToSquared(plate.box.pos) < 1e-6,
    );
    if (root) found.set(root, plate);
  }
  return found;
}

/** Shapes are the same in every hunt against the same giant, so rigid ones are kept. */
const kept = new Map<string, Solid>();

/** The giant as it is drawn, ready to be asked what is inside it. */
export class Drawn {
  readonly scene = new Scene();
  readonly look: Look;
  readonly listed: Listed[] = [];
  readonly pieces: Piece[] = [];
  private readonly sources: Source[] = [];
  private readonly roots = new Set<Object3D>();
  private readonly friends: FriendsLook | null = null;
  private readonly boxes: readonly Box[];
  private readonly plates: readonly Plate[];

  constructor(
    frame: Frame,
    make: (scene: Scene) => Look,
    private readonly key = "",
    friends: readonly Friend[] = [],
  ) {
    this.boxes = frame.parts;
    this.plates = frame.plates ?? [];
    this.look = make(this.scene);
    this.look.draw(0, 0);
    if (friends.length) {
      this.friends = new FriendsLook(this.scene, () => {});
      this.friends.sync(friends);
    }
    this.scene.updateMatrixWorld(true);
    this.collect();
    this.place();
  }

  private collect() {
    const owned = platesIn(this.look, this.scene, this.plates);
    let count = this.listed.length;
    for (const root of this.scene.children) {
      if (this.roots.has(root)) continue;
      this.roots.add(root);
      const plate = owned.get(root) ?? null;
      const box =
        plate?.box ?? this.boxes.find((b) => b.pos.distanceToSquared(root.position) < 1e-6) ?? null;
      root.traverse((o) => {
        if (!isMesh(o) && !("isPoints" in o || "isSprite" in o || "isLine" in o)) return;
        const why = leftOut(o);
        const mesh = isMesh(o) ? o : null;
        const mat = (o as Object3D & { material?: Material | Material[] }).material;
        const g = mesh?.geometry;
        const first: Listed = {
          part: box?.name ?? o.name,
          material: (Array.isArray(mat) ? mat[0] : mat)?.type ?? o.type,
          triangles: g ? (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3 : 0,
          copies: mesh && isMany(mesh) ? mesh.count : 1,
          shells: 0,
          solid: 0,
          weed: 0,
          used: !why,
          why,
          bends: false,
        };
        this.listed.push(first);
        count++;
        if (!first.part) first.part = nearestBox(this.boxes, root.position)?.name ?? "?";
        if (why || !mesh || !g) return;
        for (const [nth, { joint, index }] of jointsOf(mesh).entries())
          this.add(mesh, root, nth ? { ...first } : first, joint, index, box, plate, count);
      });
    }
  }

  /** Takes in one mesh, or the piece of a jointed mesh that follows one joint. */
  private add(
    mesh: Mesh,
    root: Object3D,
    listed: Listed,
    joint: number | null,
    index: ArrayLike<number> | null,
    around: Box | null,
    plate: Plate | null,
    count: number,
  ) {
    let box = around;
    if (joint !== null && isJointed(mesh)) {
      q.setFromMatrixPosition(mesh.skeleton.bones[joint].matrixWorld);
      box = this.boxes.find((b) => b.pos.distanceToSquared(q) < 1e-6) ?? around;
      if (box) listed.part = box.name;
      listed.triangles = (index?.length ?? 0) / 3;
      if (!this.listed.includes(listed)) this.listed.push(listed);
    }
    const corners = cornersOf(mesh);
    const id = this.key && `${this.key}:${count}:${joint ?? ""}:${corners.length}`;
    let solid = id ? kept.get(id) : undefined;
    if (!solid) {
      solid = new Solid(corners, index);
      if (
        solid.shells.length > 2 &&
        solid.shells.length <= 24 &&
        solid.shells.every((s) => !s.solid)
      ) {
        const whole = new Solid(corners, index, true);
        if (whole.shells[0].solid) solid = whole;
      }
      solid.prepare();
      if (id) kept.set(id, solid);
    }
    listed.shells = solid.shells.length;
    listed.solid = solid.shells.filter((s) => s.solid).length;
    listed.weed = solid.weed;
    const source: Source = {
      mesh,
      joint,
      index,
      root,
      solid,
      box,
      plate,
      isGone: false,
      version: versionOf(mesh.geometry.attributes.position),
      morph: [...(mesh.morphTargetInfluences ?? [])],
      isStale: false,
      listed,
      pieces: [],
      corners,
    };
    // A mesh that covers several boxes is named by the box nearest to each spot.
    if (box && !plate) {
      const reach = Math.hypot(...[0, 1, 2].map((a) => solid.max[a] - solid.min[a])) / 2;
      const own = box.half.length();
      const others = this.boxes.filter((b) => b !== box && b.pos.distanceTo(box.pos) < reach);
      let spread = false;
      if (isMany(mesh))
        for (let i = 0; i < mesh.count && !spread; i++) {
          mesh.getMatrixAt(i, m);
          spread = q.setFromMatrixPosition(m).length() > own * 1.5;
        }
      if (spread || (reach > own * 1.8 && others.length > 2)) {
        source.box = null;
        listed.part = `${box.name} and others`;
      }
    }
    if (!box) listed.part = "several";
    for (let i = 0; i < listed.copies; i++) {
      const piece = new Piece(source, i);
      source.pieces.push(piece);
      this.pieces.push(piece);
    }
    this.sources.push(source);
  }

  rip(plate: Plate) {
    this.look.rip?.(plate);
    for (const s of this.sources) if (s.plate === plate && this.look.rip) s.isGone = true;
  }
  mend(plate: Plate) {
    this.look.mend?.(plate);
    this.look.draw(0, 0);
    this.scene.updateMatrixWorld(true);
    this.collect();
  }

  /** Poses the look as the rules stand now. */
  pose(dt: number, time: number) {
    this.look.draw(dt, time);
    this.friends?.draw(dt, time);
    this.scene.updateMatrixWorld(true);
    this.place();
  }

  private place() {
    for (const s of this.sources) {
      let shown = !s.isGone;
      for (let o: Object3D | null = s.mesh; o && shown; o = o.parent) {
        shown = o.visible;
        if (!o.parent && o !== this.scene) shown = false;
      }
      if (shown) {
        const v = versionOf(s.mesh.geometry.attributes.position);
        const w = s.mesh.morphTargetInfluences;
        if (v !== s.version || w?.some((x, i) => x !== s.morph[i])) {
          s.version = v;
          if (w) s.morph = [...w];
          s.isStale = true;
          s.listed.bends = true;
        }
      }
      for (const piece of s.pieces) {
        piece.isShown = shown;
        if (!shown) {
          piece.isPlaced = false;
          continue;
        }
        piece.before.copy(piece.world);
        if (isMany(s.mesh)) {
          if (piece.copy >= s.mesh.count) {
            piece.isShown = false;
            continue;
          }
          s.mesh.getMatrixAt(piece.copy, m);
          piece.world.multiplyMatrices(s.mesh.matrixWorld, m);
        } else {
          piece.world.copy(s.mesh.matrixWorld);
          if (s.joint !== null && isJointed(s.mesh)) {
            const { bones, boneInverses } = s.mesh.skeleton;
            piece.world
              .multiply(s.mesh.bindMatrixInverse)
              .multiply(bones[s.joint].matrixWorld)
              .multiply(boneInverses[s.joint])
              .multiply(s.mesh.bindMatrix);
          }
        }
        if (!piece.isPlaced) piece.before.copy(piece.world);
        piece.isPlaced = true;
        piece.isTurned = true;
        this.bound(piece);
      }
    }
  }

  private bound(piece: Piece) {
    const { min, max } = piece.source.solid;
    const e = piece.world.elements;
    const sx = len(e[0], e[1], e[2]),
      sy = len(e[4], e[5], e[6]),
      sz = len(e[8], e[9], e[10]);
    piece.scale = Math.cbrt(sx * sy * sz) || 1;
    piece.least = Math.max(1e-3, Math.min(sx, sy, sz));
    piece.centre
      .set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
      .applyMatrix4(piece.world);
    piece.radius = len((max[0] - min[0]) * sx, (max[1] - min[1]) * sy, (max[2] - min[2]) * sz) / 2;
    // Until it is worked out again, a bending mesh may have grown.
    if (piece.source.isStale) piece.radius += 12;
  }

  /** The shape of a piece as it is now. Bent meshes are worked out again only when asked. */
  solidOf(piece: Piece) {
    const s = piece.source;
    if (s.isStale) {
      s.isStale = false;
      const before = s.corners.slice();
      cornersOf(s.mesh, s.corners);
      let moved = false;
      for (let i = 0; i < before.length && !moved; i++) moved = before[i] !== s.corners[i];
      if (moved) {
        // Its own copy, so that the kept rigid shape stays as it was.
        if (s.solid.isPrepared) s.solid = new Solid(s.corners, s.index);
        else s.solid.bend(s.corners);
      }
      for (const other of s.pieces) this.bound(other);
    }
    return s.solid;
  }

  /** Is `at` near enough to the bounds of the piece to be worth a look? */
  private isNear(piece: Piece, at: Vector3, reach: number) {
    if (!piece.isShown) return false;
    const far = piece.radius + reach;
    if (piece.centre.distanceToSquared(at) > far * far) return false;
    const { min, max } = this.solidOf(piece);
    p.copy(at).applyMatrix4(piece.back);
    const k = reach / piece.least;
    return (
      p.x > min[0] - k &&
      p.x < max[0] + k &&
      p.y > min[1] - k &&
      p.y < max[1] + k &&
      p.z > min[2] - k &&
      p.z < max[2] + k
    );
  }
  /** Signed distance to one piece. */
  one(piece: Piece, at: Vector3, reach: number, out: Hit, exact = false): Hit {
    out.d = reach;
    out.piece = null;
    if (!this.isNear(piece, at, reach)) return out;
    const solid = piece.source.solid;
    const k = reach / piece.least;
    if (exact) solid.exact(p.x, p.y, p.z, k, n);
    else solid.distance(p.x, p.y, p.z, k, n);
    if (n.shell < 0) {
      if (n.d < 0) {
        out.d = n.d * piece.scale;
        out.piece = piece;
        out.at.copy(at);
      }
      return out;
    }
    out.at.set(n.x, n.y, n.z).applyMatrix4(piece.world);
    const d = out.at.distanceTo(at);
    if (n.d >= 0 && d >= reach) return out;
    out.d = n.d < 0 ? -d : d;
    out.piece = piece;
    return out;
  }

  private readonly each = hit();

  /** Signed distance to the whole giant, up to `reach`. */
  distance(at: Vector3, reach: number, out: Hit, exact = false): Hit {
    out.d = reach;
    out.piece = null;
    for (const piece of this.pieces) {
      const h = this.one(piece, at, Math.max(0, out.d), this.each, exact);
      if (!h.piece || h.d >= out.d) continue;
      out.d = h.d;
      out.piece = piece;
      out.at.copy(h.at);
      if (h.d < 0 && !exact) break;
    }
    return out;
  }

  /** A new piece with only some shells of another, for measuring one box of a shared mesh. */
  part(piece: Piece, keep: (shell: number) => boolean): Piece | null {
    const solid = this.solidOf(piece);
    const list: number[] = [];
    solid.shells.forEach((s, i) => {
      if (s.isWeed || !keep(i)) return;
      for (let k = s.first * 9; k < s.end * 9; k++) list.push(solid.tri[k]);
    });
    if (!list.length) return null;
    const corners = new Float32Array(list);
    // Each kept shell stays apart: give every shell its own corners.
    const index: number[] = [];
    const pos: number[] = [];
    solid.shells.forEach((s, i) => {
      if (s.isWeed || !keep(i)) return;
      const seen = new Map<string, number>();
      const first = pos.length / 3;
      for (let k = s.first * 9; k < s.end * 9; k += 3) {
        const key = `${solid.tri[k]},${solid.tri[k + 1]},${solid.tri[k + 2]}`;
        let id = seen.get(key);
        if (id === undefined) {
          id = pos.length / 3;
          seen.set(key, id);
          pos.push(solid.tri[k], solid.tri[k + 1], solid.tri[k + 2]);
        }
        index.push(id);
      }
      // Ties the shell together even where corners of it do not meet.
      const end = pos.length / 3;
      for (let id = first + 1; id < end; id++) index.push(first, id, id);
    });
    const sub = new Piece(
      { ...piece.source, solid: new Solid(pos, index), corners, pieces: [] },
      0,
    );
    sub.source.pieces.push(sub);
    sub.world.copy(piece.world);

    sub.isShown = true;
    this.bound(sub);
    return sub;
  }

  holds(piece: Piece, at: Vector3) {
    return this.isNear(piece, at, 0) && piece.source.solid.holder(p.x, p.y, p.z) >= 0;
  }

  /** The piece that holds this point. */
  holder(at: Vector3): Piece | null {
    for (const piece of this.pieces)
      if (this.isNear(piece, at, 0) && piece.source.solid.holder(p.x, p.y, p.z) >= 0) return piece;
    return null;
  }

  /**
   * How deep a point lies inside the union of all shells: the shortest way out to open air. A
   * face buried in another shell is no way out.
   */
  depth(at: Vector3, out = new Vector3()) {
    const piece = this.holder(at);
    if (!piece) return 0;
    const solid = piece.source.solid;
    p.copy(at).applyMatrix4(piece.back);
    const id = solid.holder(p.x, p.y, p.z);
    solid.surface(p.x, p.y, p.z, Infinity, n2, id);
    const first = new Vector3(n2.x, n2.y, n2.z).applyMatrix4(piece.world);
    let best = first.distanceTo(at);
    const way = first.clone().sub(at).normalize();
    const beyond = first.clone().addScaledVector(way, 0.05);
    out.copy(way);
    if (best > 1e-6 && !this.holder(beyond)) return best;
    best = Infinity;
    const probe = new Vector3();
    for (const dir of WAYS_OUT) {
      let t = 0.25,
        last = 0;
      while (t < Math.min(best, 60)) {
        if (!this.holder(probe.copy(at).addScaledVector(dir, t))) {
          for (let i = 0; i < 6; i++) {
            const mid = (t + last) / 2;
            if (this.holder(probe.copy(at).addScaledVector(dir, mid))) last = mid;
            else t = mid;
          }
          if (t < best) {
            best = t;
            out.copy(dir);
          }
          break;
        }
        last = t;
        t = t * 1.35 + 0.1;
      }
    }
    return best === Infinity ? 60 : best;
  }

  /** Distance along a ray to the first drawn surface, or Infinity. */
  ray(
    from: Vector3,
    dir: Vector3,
    far: number,
    only?: (piece: Piece) => boolean,
    among: readonly Piece[] = this.pieces,
  ) {
    let best = far;
    let found = false;
    const end = new Vector3();
    for (const piece of among) {
      if (!piece.isShown || (only && !only(piece))) continue;
      const along = Math.max(0, Math.min(best, q.copy(piece.centre).sub(from).dot(dir)));
      if (q.copy(from).addScaledVector(dir, along).distanceTo(piece.centre) > piece.radius)
        continue;
      const solid = this.solidOf(piece);
      q.copy(from).applyMatrix4(piece.back);
      end.copy(from).addScaledVector(dir, best).applyMatrix4(piece.back).sub(q);
      const len = end.length();
      if (len < 1e-9) continue;
      end.divideScalar(len);
      const t = solid.ray(q.x, q.y, q.z, end.x, end.y, end.z, len);
      if (t < Infinity) {
        best = (t / len) * best;
        found = true;
      }
    }
    return found ? best : Infinity;
  }

  /** The box of the rules that a spot on a piece belongs to. */
  boxOf(piece: Piece, at: Vector3): Box | null {
    return piece.source.box ?? nearestBox(this.boxes, at);
  }
  nameOf(piece: Piece, at: Vector3) {
    return this.boxOf(piece, at)?.name ?? "unknown";
  }

  /** Speed of the spot of a piece that is at `at` now, over the last pose. */
  velocity(piece: Piece, at: Vector3, dt: number, out: Vector3) {
    const box = piece.source.listed.bends ? this.boxOf(piece, at) : null;
    if (box) return box.velocityAt(box.toLocal(at, q), dt, out);
    q.copy(at).applyMatrix4(piece.back).applyMatrix4(piece.before);
    return out
      .copy(at)
      .sub(q)
      .divideScalar(dt || 1);
  }
}

const WAYS_OUT: Vector3[] = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++) if (x || y || z) WAYS_OUT.push(new Vector3(x, y, z).normalize());
