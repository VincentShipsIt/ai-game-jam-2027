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
import { stageOf } from "../../sim/stages";
import { Form, ss } from "./breakpalm-form";
import { grip, wrist } from "./breakpalm-grip";
import { head, type Jaw } from "./breakpalm-head";
import { layDepth, skin } from "./breakpalm-hide";
import { foot, foreArm, hand, leg, upperArm } from "./breakpalm-limbs";
import { rills } from "./breakpalm-rills";
import { outcrop } from "./breakpalm-steps";
import { trunk } from "./breakpalm-trunk";
import { falls } from "./falls";
import { reflect } from "./tide";

/** Whatever moves the plates. */
export interface Plates {
  mount(body: Object3D, plates: Plate[], reflection: boolean): void;
  rip(plate: Plate, toward?: Vector3): void;
  draw(dt: number, time: number): void;
}

let grown: ReturnType<typeof grow> | undefined;

/** Shapes are grown once and shared by every Breakpalm on screen. */
function grow(g: Giant) {
  const gather = () => {
    const all = new Form();
    const order: string[] = [];
    const add = (box: Box, f: Form) => {
      const b = order.length;
      order.push(box.name);
      for (let i = 0; i < f.bones.length; i += 3) {
        f.bones[i] = b;
        f.bones[i + 1] = b;
      }
      const from = all.count;
      all.add(f);
      if (!f.parts.length) all.own(box.name, from);
    };
    return { all, order, add };
  };
  const body = gather(),
    low = gather();
  body.add(g.torso, trunk(g));
  for (const [i, { box }] of g.steps.entries()) body.add(box, outcrop(box.half, i));
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    for (const [box, thigh] of [
      [g.thigh[i], true],
      [g.shin[i], false],
    ] as const) {
      const p = g.plates.find((q) => q.part === box)!;
      body.add(box, leg(box.half, side, thigh, { y: p.local.y, r: p.box.half.x, h: p.box.half.y }));
    }
    body.add(g.upper[i], upperArm(g.upper[i].half, side));
    low.add(g.foot[i], foot(g.foot[i].half, side));
    low.add(g.hand[i], hand(g.hand[i].half, side));
  }
  // A second weight on the neck gathers the hide behind the ears. Keep
  // the shoulders clear of the wound and the walkable ledges.
  const neck = body.all.parts.find((p) => p.name === g.torso.name)!;
  for (let i = neck.from; i < neck.to; i++) {
    const y = body.all.pos[i * 3 + 1],
      z = body.all.pos[i * 3 + 2];
    body.all.bones[i * 3 + 1] = body.order.length;
    body.all.bones[i * 3 + 2] = ss(4, 12, y) * ss(-4, 6, z) * ss(34, 24, z);
  }
  const { hard, soft } = body.all.sift();
  return {
    body: hard.geometry(true),
    soft: soft.geometry(true),
    order: body.order,
    low: low.all.geometry(true),
    lowOrder: low.order,
    fore: [0, 1].map((i) => foreArm(g.fore[i].half, i ? 1 : -1).geometry()),
  };
}

/**
 * How Breakpalm looks. The rules own its shape and movement: every part follows a box. Kelp and
 * water are meshes of their own, marked `userData.soft`. Where one mesh holds several parts,
 * `geometry.userData.parts` says which corners belong to which box.
 */
export class Breakpalm {
  private readonly parts: [Box, Object3D][] = [];
  private readonly bones: [Box, Bone][] = [];
  private readonly streams: ReturnType<typeof falls>[] = [];
  private readonly wrists: (() => void)[] = [];
  private readonly shrug = new Bone();
  private readonly flexing = [false, false];
  private readonly rills = rills();
  readonly head: ReturnType<typeof head>;
  readonly setHandCurl: ReturnType<typeof grip>;
  /** Set it to turn the jaws by the rules' angles; unset, the drawing opens them by mood. */
  jaw?: Jaw;

  constructor(
    scene: Scene,
    private readonly g: Giant,
    private readonly armour: Plates,
  ) {
    grown ??= grow(g);
    const { material } = skin("", "", [grown.body, grown.soft, grown.low, ...grown.fore]);
    const rig = (geo: BufferGeometry, order: string[], name: string) => {
      const mesh = new SkinnedMesh(geo, material);
      mesh.name = name;
      const bones = order.map((part) => {
        const b = new Bone();
        b.name = part;
        mesh.add(b);
        this.bones.push([g.parts.find((p) => p.name === part)!, b]);
        return b;
      });
      if (geo === grown?.body) {
        bones[0].add(this.shrug);
        bones.push(this.shrug);
      }
      mesh.bind(
        new Skeleton(
          bones,
          bones.map(() => new Matrix4()),
        ),
        new Matrix4(),
      );
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      layDepth(mesh);
      scene.add(mesh);
      return mesh;
    };
    const whole = rig(grown.body, grown.order, "body");
    const soft = new SkinnedMesh(grown.soft, material);
    soft.name = "kelp";
    soft.customDepthMaterial = whole.customDepthMaterial;
    soft.userData.soft = true;
    soft.bind(whole.skeleton, new Matrix4());
    soft.frustumCulled = false;
    soft.castShadow = soft.receiveShadow = true;
    whole.add(soft);
    const low = rig(grown.low, grown.lowOrder, "feet and hands");
    reflect(low);
    this.setHandCurl = grip(low, grown.low, g.hand);
    this.head = head(g.head.half);

    for (const part of g.parts) {
      const body = new Group();
      body.name = part.name;
      if (part === g.head) {
        body.add(this.head.group);
        reflect(this.head.mesh);
      }
      if (part === g.torso) body.add(this.rills.mesh);
      const fore = g.fore.indexOf(part);
      if (fore >= 0) {
        const mesh = new Mesh(grown.fore[fore].clone(), material);
        mesh.name = part.name;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        layDepth(mesh);
        this.wrists.push(wrist(mesh, part, g.hand[fore]));
        body.add(mesh);
      }
      const flank = g.flanks.indexOf(part);
      if (flank >= 0) {
        const stream = falls(flank ? 1 : -1, part.half);
        stream.mesh.name = "falls";
        stream.mesh.userData.soft = true;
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
    this.rills.draw(time, g.chest.pressed, stageOf(g.chest) === "loose");
    this.rills.mesh.visible = !g.lying;
    // Both arms can be up during a handover. The departing arm still
    // protects the chin until it has pulled clear of the wound.
    const guard = Math.max(g.arms[0].hold, g.arms[1].hold);
    this.shrug.position.set(0, 0.78 * guard, 0.49 * guard);
    for (const side of [0, 1] as const) {
      const arm = g.arms[side];
      const raised = arm.hold;
      const brace = arm.stroke ? 0 : guard;
      if (!raised && !brace && !this.flexing[side]) continue;
      // Seat the tips as the wipe ends. A full grip would pierce the plate.
      const curl = raised * ss(10, 0, Math.abs(arm.along));
      this.setHandCurl(side, 0.04 * curl, brace);
      this.flexing[side] = curl > 0 || brace > 0;
    }
    const angry = g.shaken !== null || g.slapIn !== null || g.stompIn !== null;
    this.head.draw(g.mood, dt, time, angry, this.jaw, guard);
    this.armour.draw(dt, time);
  }
}
