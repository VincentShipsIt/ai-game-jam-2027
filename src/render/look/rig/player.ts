import {
  AnimationMixer,
  Color,
  LoopOnce,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PointLight,
  Quaternion,
  type Scene,
  type SkinnedMesh,
  SphereGeometry,
  Vector3,
} from "three";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { faceNormal, joint } from "../../../sim/boxes";
import type { Fighter } from "../../../sim/fighter";
import { DYES } from "../../../sim/town";
import { T } from "../../../sim/tuning";
import type { Cable } from "../../cable";
import { glow } from "../../shapes";
import { halo } from "../coast";
import { dyeCloth } from "../dye";
import { noOutline } from "../outfit";
import { reflect } from "../tide";
import { finish } from "./cloth";
import { contact } from "./contact";
import { Gear } from "./gear";
import { clamp, Motion, smooth } from "./motion";

// Original hunter and combat poses. Locomotion and hits adapted from Quaternius
// Universal Animation Library Standard 1 and 2 (CC0). The optional GLB is
// self-contained. Parse bytes directly so an unpacked build needs no requests.
const models = import.meta.glob<string>("./*.glb", {
  query: "?inline&url",
  import: "default",
  eager: true,
});
let loaded: Promise<GLTF> | undefined;
async function decode(url: string) {
  const raw = atob(url.slice(url.indexOf(",") + 1));
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new GLTFLoader().parseAsync(bytes.buffer, "");
}
export function player(
  scene: Scene,
  owner: Fighter | undefined,
  cable: Cable,
  sheathed: boolean,
  splash?: Splash,
) {
  const model = models["./hunter.glb"];
  if (!owner || !model || new URLSearchParams(location.search).get("hunter") !== "new") return;
  loaded ??= decode(model);
  return loaded.then((asset) => new Player(scene, asset, owner, cable, sheathed, splash));
}
type Splash = (at: Vector3, speed: number) => void;
const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const up = v(0, 1, 0),
  forward = v(0, 0, 1);
function knifeFrame(sign: number, axis: Vector3) {
  const x = v()
    .crossVectors(v(0, -1, 0), axis)
    .normalize();
  const y = v().crossVectors(axis, x);

  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, axis));
  return q.multiply(new Quaternion().setFromAxisAngle(forward, sign * 0.15));
}
const world = (node: Object3D) => node.getWorldPosition(v());
const rotation = (node: Object3D) => node.getWorldQuaternion(new Quaternion());
function orient(node: Object3D, q: Quaternion, weight: number) {
  node.quaternion.slerp(rotation(node.parent!).invert().multiply(q), weight);
}
function aim(node: Object3D, delta: Vector3) {
  const q = rotation(node);
  orient(
    node,
    new Quaternion()
      .setFromUnitVectors(up.clone().applyQuaternion(q), delta.normalize())
      .multiply(q),
    1,
  );
}
// Solve in world space so contacts remain on the moving face as it turns.
function plant(a: Object3D, b: Object3D, c: Object3D, target: Vector3, pole: Vector3) {
  const origin = world(a);
  const mid = joint(origin, target, b.position.length(), c.position.length(), pole, v());
  aim(a, mid.sub(origin));
  aim(b, target.sub(world(b)));
}

export class Player {
  readonly motion = new Motion();
  readonly gear: Gear;
  private body;
  private joints: Record<string, Object3D> = {};
  private skin;
  private mixer;
  private actions;
  private bones: { node: Object3D; raw: Quaternion; from: Quaternion }[] = [];
  private pelvis = v();
  private rawPelvis = v();
  private last = "";
  private elapsed = 0;
  private yaw = 0;
  private tangent = new Vector3(0, 1, 0);
  private skim = 0;
  constructor(
    scene: Scene,
    asset: GLTF,
    owner: Fighter,
    private cable: Cable,
    sheathed: boolean,
    private splash?: Splash,
  ) {
    const body = clone(asset.scene);
    this.body = body;
    const j = this.joints;
    body.traverse((n) => {
      j[n.name] = n;
      if ("isBone" in n)
        this.bones.push({ node: n, raw: n.quaternion.clone(), from: n.quaternion.clone() });
    });
    this.rawPelvis.copy(j.pelvis.position);
    const mesh = j.Oilskin as SkinnedMesh;
    mesh.geometry = mesh.geometry.clone();
    this.skin = finish(mesh);
    this.dye(DYES.storm);
    const flame = new Mesh(
      new SphereGeometry(0.071, 8, 6),
      noOutline(new MeshBasicMaterial({ color: new Color("#ffdf81").multiplyScalar(3.2) })),
    );
    const shine = halo(glow(), 0.43, "#ff921c"),
      light = new PointLight("#ffab41", 0.46, 6, 1.15);
    flame.position.y = -0.184;
    flame.scale.y = 1.27;
    shine.position.set(0, -0.183, -0.09);
    light.position.set(0.03, -0.21, -0.105);
    j.lamp.add(flame, shine, light);
    this.gear = new Gear(scene, j.belt, [j["grip-right"], j["grip-left"]], owner, sheathed);
    this.mixer = new AnimationMixer(body);
    this.actions = Object.fromEntries(
      asset.animations.map((clip) => {
        const action = this.mixer.clipAction(clip).setLoop(LoopOnce, 1);
        action.clampWhenFinished = true;
        return [clip.name, action];
      }),
    );
    reflect(body);
    for (const pass of mesh.children) pass.layers.disable(1);
    scene.add(body);
  }
  dye(color: string) {
    dyeCloth(this.joints.Oilskin, color);
  }
  lamp(out: Vector3) {
    return this.joints.lamp.localToWorld(out.set(0, -0.184, 0));
  }
  // Snapshot what was actually visible, including interrupted blends. Restore
  // the raw sample before seeking since PropertyMixer skips repeated writes.
  private sample(pose: ReturnType<Motion["next"]>, dt: number) {
    const { name, progress, blend, id } = pose;
    const key = name + id;
    const j = this.joints;
    if (this.last !== key) {
      for (const { node, from } of this.bones) from.copy(node.quaternion);
      this.pelvis.copy(j.pelvis.position);
      this.elapsed = this.last ? 0 : blend;
      this.mixer.stopAllAction();
      this.actions[name].reset().play();
      this.last = key;
    }
    for (const { node, raw } of this.bones) node.quaternion.copy(raw);
    j.pelvis.position.copy(this.rawPelvis);
    const action = this.actions[name];
    action.time = progress * action.getClip().duration;
    this.mixer.update(0);
    this.rawPelvis.copy(j.pelvis.position);
    this.elapsed += dt;
    const weight = blend ? smooth(this.elapsed / blend) : 1;
    for (const { node, raw, from } of this.bones) {
      raw.copy(node.quaternion);
      if (weight < 1) node.quaternion.slerp(from, 1 - weight);
    }
    j.pelvis.position.lerp(this.pelvis, 1 - weight);
    return weight;
  }

  draw(
    me: Fighter,
    look: Vector3,
    dt: number,
    time: number,
    reduced: boolean,
    direct: boolean,
    shaking: boolean,
  ) {
    const { body, joints: j, motion } = this;
    const { state, hook, vel, pos, on, moves } = me;
    const speed = vel.length();
    const normal = on ? faceNormal(on.face, on.box, v()) : up;
    const wall = state === "climb" && normal.y <= 0.55;

    const stride = Math.floor(2 * motion.stride);
    const pose = motion.next(me, dt, time, wall, shaking, reduced, direct);
    const { name, progress: p } = pose;
    const weight = this.sample(pose, dt);
    const flying = state === "air" || state === "zip" || state === "swing" || !!hook?.hanging;
    const ground = state === "ground" || (state === "tether" && !hook?.hanging);
    const line = hook ? hook.box.toWorld(hook.local, v()).sub(pos) : null;
    const aimAt =
      flying && Math.hypot(vel.x, vel.z) > 2
        ? vel
        : (line ?? (moves.act || moves.charge ? look : null));
    const yaw = aimAt ? Math.atan2(aimAt.x, aimAt.z) : me.facing;
    const turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += turn * (1 - Math.exp(-dt * 20));
    body.position.copy(pos);
    body.rotation.set(0, this.yaw, 0);
    if (!wall) this.tangent.copy(up);
    if (wall) {
      const z = normal.clone().negate();
      // Carry the previous up direction across a horizontal underside.
      // Switching to the camera direction here can invert a climbing hunter.
      const y = up.clone().projectOnPlane(z);
      const carried = this.tangent.clone().projectOnPlane(z);
      if (y.lengthSq() < 0.04) y.copy(carried);
      if (y.lengthSq() < 0.001) y.copy(look).projectOnPlane(z);
      if (y.lengthSq() < 0.001) y.copy(forward).projectOnPlane(z);
      y.normalize();
      if (normal.y < -0.93 && y.dot(carried) < 0) y.negate();
      this.tangent.copy(y);
      const x = v().crossVectors(y, z);
      body.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
      // The simulation keeps an upright fighter clear of an overhang. Fold
      // that standing clearance back into the surface frame for a prone climb.
      body.position.addScaledVector(
        normal,
        0.46 - (direct ? T.cut.off + Math.max(0, -normal.y) * 2 : 0),
      );
      body.position.addScaledVector(y, -0.94 * smooth((-normal.y - 0.72) / 0.28));
      this.yaw = Math.atan2(z.x, z.z);
    } else if (state === "climb") {
      body.quaternion.premultiply(new Quaternion().setFromUnitVectors(up, normal));
      if (direct) body.position.addScaledVector(normal, -T.cut.off);
    }
    if (on && state === "climb") {
      const chest = v(0, wall ? 0.95 : 0, 0).applyQuaternion(body.quaternion);
      const center = body.position.clone().add(chest);
      contact(on.box, center, normal, wall ? 0.46 : 0, 3.8);
      body.position.copy(center.sub(chest));
    }
    const rush = clamp((speed - T.swing.flow) / (T.swing.fast - T.swing.flow));
    const edge = this.skin.userData.rush;
    edge.value += ((flying ? rush : 0) - edge.value) * (1 - Math.exp(-6 * dt));
    const t = reduced ? 0 : time;
    const wind = reduced ? 0 : clamp(speed / 9);
    const bank = reduced ? 0 : Math.sin(turn);
    if (line && flying && !moves.act && !moves.isOut && !moves.isDrawn) {
      const pivot = world(j.belt);
      body.rotateZ(bank * 0.34);
      body.rotateX(-Math.min(speed * 0.012, 0.39));
      body.position.add(pivot.sub(world(j.belt)));
      j.spine_02.rotateY(0.37 * bank);
      j.Head.rotateY(0.48 * bank);
      j.Head.rotateX(-0.13 * wind + 0.08 * Math.sin(3 * t));
    }
    const climbing = name === "Climb" || name === "Shake";
    const haul = line && this.gear.sheathed && !wall && hook?.flight === 0 && me.alive;
    if (haul) this.gear.guide(me, this.cable);
    const ring = haul ? world(this.gear.reel.ring) : null;
    for (const s of [-1, 1]) {
      const side = s < 0 ? "r" : "l";
      const hand = j[`hand_${side}`],
        upper = j[`upperarm_${side}`];
      if (ring && line) {
        const to = pos.clone().add(line).sub(ring).normalize();
        const point = ring
          .clone()
          .addScaledVector(to, (s > 0 ? 0.69 : 0.48) - 0.17 * clamp(me.strike * 2));
        plant(
          upper,
          j[`lowerarm_${side}`],
          hand,
          point,
          v(s, -0.75, -0.42).applyQuaternion(body.quaternion),
        );
      } else if (climbing && on) {
        const target = body.worldToLocal(world(hand));
        target.z = 0.39;
        plant(
          upper,
          j[`lowerarm_${side}`],
          hand,
          contact(on.box, body.localToWorld(target), normal, 0.078, 0.43),
          v(s, -0.7, -0.5).applyQuaternion(body.quaternion),
        );
        orient(
          hand,
          knifeFrame(s, v(s * 0.93, 0.37, -0.08).normalize()).premultiply(body.quaternion),
          weight,
        );
      } else if (
        name.endsWith("_Loop") ||
        name.startsWith("Jump_") ||
        name.startsWith("Hit_") ||
        name === "Roll"
      ) {
        const wrist = world(hand);
        const local = j.belt.worldToLocal(wrist.clone());
        const out =
          smooth((0.27 - Math.abs(local.y)) / 0.2) *
          smooth((0.39 - Math.abs(local.z - 0.17)) / 0.25);
        if (out > 0) {
          local.x += s * out * Math.max(0, 0.394 - s * local.x);
          const target = j.belt.localToWorld(local);
          const q = new Quaternion().setFromUnitVectors(
            wrist.sub(world(upper)).normalize(),
            target.sub(world(upper)).normalize(),
          );
          orient(upper, q.multiply(rotation(upper)), 1);
        }
        const axis = v(
          s * (name === "Sprint_Loop" ? 0.92 : 0.76),
          -0.3,
          line ? -0.72 : 0.69,
        ).normalize();
        orient(hand, knifeFrame(s, axis).premultiply(body.quaternion), weight);
      }
      if (wall && on) {
        const foot = j[`foot_${side}`];
        const point = body.worldToLocal(world(foot));
        point.z = 0.29;
        point.y = Math.max(0.31, point.y);
        point.x = s * 0.24;
        plant(
          j[`thigh_${side}`],
          j[`calf_${side}`],
          foot,
          contact(on.box, body.localToWorld(point), normal, 0.17, 0.48),
          v(s, -0.1, 0.2).applyQuaternion(body.quaternion),
        );
        orient(
          foot,
          body.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), 1.81)),
          1,
        );
      }
      // Turn the cutting edge into the face at contact. Keep its tangential
      // direction from the authored stroke and let it clear on recovery.
      const act = moves.act;
      if (wall && on && act && !act.isCarried && act.move !== "wrench") {
        const k = smooth(1 - Math.abs(act.age - act.lands) / 0.092);
        const active = act.move !== "quick" || act.index >= 2 || act.index === (s < 0 ? 0 : 1);
        if (k > 0 && active) {
          const axis = forward.clone().applyQuaternion(rotation(hand)).projectOnPlane(normal);
          if (axis.lengthSq() < 0.001) axis.set(s, 0, 0).applyQuaternion(body.quaternion);
          const edge = contact(on.box, world(hand), normal, 0, 1.3);
          const depth = clamp(world(hand).sub(edge).dot(normal) / 0.82 + 0.14);
          axis.setLength(Math.sqrt(1 - depth * depth)).addScaledVector(normal, -depth);
          const turn = new Quaternion().setFromUnitVectors(
            forward.clone().applyQuaternion(rotation(hand)),
            axis,
          );
          orient(hand, turn.multiply(rotation(hand)), k);
        }
      }
      const panel = j[`coat_${side}`],
        hem = j[`hem_${side}`];
      const ankle = j.belt.worldToLocal(world(j[`foot_${side}`]));
      const trail = Math.max(0, Math.atan2(-ankle.z - 0.15, -ankle.y));
      const crouch = smooth((0.85 - body.worldToLocal(world(j.pelvis)).y) / 0.43);
      const flap = reduced ? 0 : Math.sin(9.42 * t + s * 1.57);
      const flare = Math.max(wind * 0.29, Math.min(trail * 0.51, 0.75), crouch * 0.85);
      const gravity = rotation(j.belt);
      const back = v(0, 0, -1).applyQuaternion(gravity);
      const lean = Math.asin(back.y);
      // The leg bones already carry the pitch of the pelvis. Let the skirts
      // stream aft without rotating them upward by the same angle twice.
      panel.rotateX(-lean * (name === "Slide" ? 1 : 0.57));
      panel.rotateX(0.01 + flare + 0.035 * Math.sin(t * 5 + s) + wind * 0.077 * flap);
      panel.rotateZ(s * (0.025 + 0.21 * wind + 0.047 * flap + 0.17 * crouch));
      hem.rotateX(-0.24 * flare + 0.094 * Math.sin(t * 6 + s) + 0.11 * wind * flap);
      if (name === "Roll") {
        const fold = Math.sin(p * Math.PI);
        panel.rotateX(fold * (0.24 * Math.sin(p * 7 + s * 0.4) - 0.14));
        hem.rotateX(fold * (0.43 * Math.sin(p * 7 - 1 + s * 0.4) - 0.19));
      }
      hem.rotateZ(s * (0.085 * wind + 0.053 * Math.sin(t * 4 + s)));
    }
    j.curls.rotateX(-0.11 * wind + 0.085 * Math.sin(13 * t) + 0.12 * wind * Math.sin(19 * t));
    j.curls.rotateY(0.11 * Math.sin(8 * t) + 0.14 * bank);
    j.lamp.rotateX(0.42 + 0.12 * Math.sin(5 * t) + wind * (0.26 + 0.18 * Math.sin(t * 9.425)));
    // The cage swings out on its side hinge as the belt pitches over.
    // Keep the drop clear of the drum even during a shoulder roll.
    const vertical = up.clone().applyQuaternion(rotation(j.belt));
    const tilt = Math.hypot(vertical.x, vertical.z);
    j.lamp.rotateZ(0.39 + 0.8 * tilt + 0.08 * Math.sin(t * 6));
    if (name === "Roll") this.body.position.y += 0.116 * Math.sin(p * Math.PI) ** 4;
    // The boots are longer than the source feet. Resolve their toe and heel
    // contacts in the new bind frame. Check the hanging cage during a tumble.
    if (ground) {
      let floor = 0;
      for (const foot of [j.foot_l, j.foot_r]) {
        const q = rotation(foot).multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), -2.107));
        const ankle = world(foot);
        for (const z of [-0.079, 0.176]) {
          const y = v(0, -0.103, z).applyQuaternion(q).y;
          floor = Math.min(floor, ankle.y - pos.y + y);
        }
      }
      const cage = j.lamp.localToWorld(v(0, -0.19, 0));
      floor = Math.min(floor, cage.y - pos.y - 0.093, world(this.gear.reel.drum).y - pos.y - 0.119);
      this.body.position.y -= floor;
    }
    this.gear.draw(me, this.cable, dt, time, reduced, motion.arrival);
    this.cable.trail(this.lamp(v()), reduced ? 0 : edge.value, dt);
    if (stride !== Math.floor(2 * motion.stride)) {
      const foot = world(stride % 2 ? j.foot_l : j.foot_r);
      if (state === "climb" && speed > T.fighter.climbTop) this.cable.scrape(foot, vel);
      if (ground && pos.y < 0.15 && speed > 3) this.splash?.(foot, 4.5 * wind);
    }
    this.skim = Math.max(0, this.skim - dt);
    if (!this.skim && (flying || me.isSliding) && pos.y < 1.1 && speed > T.swing.flow) {
      this.splash?.(pos, 5 + 3 * rush);
      this.skim = 0.045;
    }
  }
}
