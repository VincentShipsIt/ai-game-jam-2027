import {
  Bone,
  type BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  type Object3D,
  type Scene,
  Skeleton,
  SkinnedMesh,
  type Vector3,
} from "three";
import type { Box } from "../../sim/boxes";
import type { Giant, Plate } from "../../sim/giant";
import { Form } from "./breakpalm-form";
import { type HeadKind, head } from "./breakpalm-head";
import { skin } from "./breakpalm-hide";
import { foot, foreArm, hand, leg, upperArm } from "./breakpalm-limbs";
import { rills } from "./breakpalm-rills";
import { Shells } from "./breakpalm-shell";
import { trunk } from "./breakpalm-trunk";
import { falls } from "./falls";
import { wrist } from "./limbs";
import { reflect } from "./tide";

/** Whatever moves the plates. */
export interface Plates {
  mount(body: Object3D, plates: Plate[], reflection: boolean): void;
  rip(plate: Plate, toward?: Vector3): void;
  jolt?(plate: Plate, amount: number): void;
  draw(dt: number, time: number): void;
}

let grown: ReturnType<typeof grow> | undefined;

/** Shapes are grown once and shared by every Breakpalm on screen. */
function grow(g: Giant) {
  const body = new Form();
  const order: string[] = [];
  const add = (box: Box, f: Form) => {
    const b = order.length;
    order.push(box.name);
    for (let i = 0; i < f.bones.length; i += 3) {
      f.bones[i] = b;
      f.bones[i + 1] = b;
    }
    body.add(f);
  };
  add(g.torso, trunk(g));
  const low = new Form();
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    for (const [box, thigh] of [
      [g.thigh[i], true],
      [g.shin[i], false],
    ] as const) {
      const p = g.plates.find((q) => q.part === box)!;
      add(box, leg(box.half, side, thigh, { y: p.local.y, r: p.box.half.x, h: p.box.half.y }));
    }
    add(g.upper[i], upperArm(g.upper[i].half, side));
  }
  const lowOrder: string[] = [];
  const addLow = (box: Box, f: Form) => {
    const b = lowOrder.length;
    lowOrder.push(box.name);
    for (let i = 0; i < f.bones.length; i += 3) f.bones[i] = f.bones[i + 1] = b;
    low.add(f);
  };
  for (const i of [0, 1]) {
    addLow(g.foot[i], foot(g.foot[i].half, i ? 1 : -1));
    addLow(g.hand[i], hand(g.hand[i].half, i ? 1 : -1));
  }
  return {
    body: body.geometry(true),
    order,
    low: low.geometry(true),
    lowOrder,
    fore: [0, 1].map((i) => foreArm(g.fore[i].half, i ? 1 : -1).geometry()),
  };
}

/** How Breakpalm looks. The rules own its shape and movement: every part follows a box. */
export class Breakpalm {
  private readonly parts: [Box, Object3D][] = [];
  private readonly bones: [Box, Bone][] = [];
  private readonly streams: ReturnType<typeof falls>[] = [];
  private readonly wrists: (() => void)[] = [];
  private readonly rills = rills();
  readonly head: ReturnType<typeof head>;
  readonly armour: Plates;

  constructor(
    scene: Scene,
    private readonly g: Giant,
    onLand: ((at: Vector3, size: number) => void) | Plates,
    kind?: HeadKind,
  ) {
    this.armour = typeof onLand === "function" ? new Shells(scene, onLand) : onLand;
    grown ??= grow(g);
    const { material } = skin();
    const rig = (geo: BufferGeometry, order: string[]) => {
      const mesh = new SkinnedMesh(geo, material);
      const bones = order.map((name) => {
        const b = new Bone();
        mesh.add(b);
        this.bones.push([g.parts.find((p) => p.name === name)!, b]);
        return b;
      });
      mesh.bind(
        new Skeleton(
          bones,
          bones.map(() => new Matrix4()),
        ),
        new Matrix4(),
      );
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    rig(grown.body, grown.order);
    reflect(rig(grown.low, grown.lowOrder));
    this.head = head(g.head.half, kind);

    for (const part of g.parts) {
      const body = new Group();
      if (part === g.head) {
        body.add(this.head.group);
        reflect(body);
      }
      if (part === g.torso) body.add(this.rills.mesh);
      const fore = g.fore.indexOf(part);
      if (fore >= 0) {
        const mesh = new Mesh(grown.fore[fore].clone(), material);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.wrists.push(wrist(mesh, part, g.hand[fore]));
        body.add(mesh);
      }
      const flank = g.flanks.indexOf(part);
      if (flank >= 0) {
        const stream = falls(flank ? 1 : -1, part.half);
        this.streams.push(stream);
        body.add(stream.mesh);
      }
      this.armour.mount(
        body,
        g.plates.filter((p) => p.part === part),
        g.shin.includes(part),
      );
      if (!body.children.length) continue;
      scene.add(body);
      this.parts.push([part, body]);
    }
  }

  rip(plate: Plate, toward?: Vector3) {
    this.armour.rip(plate, toward);
    this.head.roar();
  }

  jolt(plate: Plate, amount: number) {
    this.armour.jolt?.(plate, amount);
  }

  draw(dt: number, time: number) {
    for (const [part, o] of this.parts) {
      o.position.copy(part.pos);
      o.quaternion.copy(part.quat);
    }
    for (const [part, b] of this.bones) {
      b.position.copy(part.pos);
      b.quaternion.copy(part.quat);
    }
    for (const flex of this.wrists) flex();
    for (const s of this.streams) s.material.uniforms.time.value = time;
    const g = this.g;
    this.rills.material.uniforms.time.value = time;
    this.rills.mesh.visible = !g.lying;
    this.head.draw(g.mood, dt, time, angry(g));
    this.armour.draw(dt, time);
  }
}

/** Blows and shudders that a later fight deals while the giant walks on. */
function angry(g: Giant) {
  const later = g as Giant & {
    shaken?: number | null;
    slapIn?: number | null;
    stompIn?: number | null;
  };
  return later.shaken != null || later.slapIn != null || later.stompIn != null;
}
