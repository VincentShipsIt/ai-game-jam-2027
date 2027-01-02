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
import model from "../../../../assets/game/hunter.glb?url";
import { faceNormal, joint } from "../../../sim/boxes";
import type { Fighter } from "../../../sim/fighter";
import { DYES } from "../../../sim/town";
import { T } from "../../../sim/tuning";
import type { Cable } from "../../cable";
import { glow } from "../../shapes";
import { halo } from "../coast";
import { dyeCloth } from "../dye";
import { noOutline } from "../outfit";
import { along, takesPart } from "../strokes";
import { reflect } from "../tide";
import { Brace } from "./brace";
import { finish } from "./cloth";
import { Pin, rigEnabled } from "./contact";
import { closePose, type Duel, defend, rollFrame, stepTarget } from "./duel";
import { cutPose, Gear, sweep } from "./gear";
import { clamp, Motion, smooth } from "./motion";

// Original hunter and combat poses. Locomotion and hits adapted from Quaternius
// Universal Animation Library Standard 1 and 2 (CC0).
let loaded: Promise<GLTF> | undefined;
export function player(
  scene: Scene,
  owner: Fighter | undefined,
  cable: Cable,
  sheathed: boolean,
  splash?: Splash,
) {
  if (!owner || !rigEnabled) return;
  loaded ??= new GLTFLoader().loadAsync(model);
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
  aim(b, target.clone().sub(world(b)));
}

export class Player {
  readonly motion = new Motion();
  readonly gear: Gear;
  private body;
  private lantern;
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
  private turns: { time: number; yaw: number }[] = [];
  private tangent = new Vector3(0, 1, 0);
  private skim = 0;
  private brace = new Brace();
  private center = new Pin();
  private feet = [new Pin(), new Pin()];
  private hands = [new Pin(), new Pin()];
  private tension = 0;
  private release = 1;
  private cast = 0;
  private pulled = false;
  private airborne = false;
  private facing = new Quaternion();
  private transition = 1;
  private attached = false;
  private liftFrom = v();
  private lastHip = v();
  private pushOff = v();
  private depart = v();
  private catching = 1;
  private leftPlate = false;
  private takeoff = 1;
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
    light.position.set(-0.03, -0.21, -0.105);
    j.lamp.add(flame, shine, light);
    this.lantern = { flame, shine, light };
    this.gear = new Gear(scene, body, j.belt, [j["grip-right"], j["grip-left"]], owner, sheathed);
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
    // The knees and pelvis lead by 34 ms. The chest finishes at the end of the blend.
    const lead = pose.plunge ? 0.034 : 0;
    const hips = lead ? smooth(this.elapsed / (blend - lead)) : weight;
    const chest = lead ? smooth((this.elapsed - lead) / (blend - lead)) : weight;
    for (const { node, raw, from } of this.bones) {
      raw.copy(node.quaternion);
      // The hinge and both coat panels are posed entirely after sampling.
      // Blending their previous swing in here would apply it twice.
      if (
        node === j.lamp ||
        node === j.coat_l ||
        node === j.coat_r ||
        node === j.hem_l ||
        node === j.hem_r
      )
        continue;
      const lower =
        node === j.pelvis ||
        node === j.thigh_l ||
        node === j.thigh_r ||
        node === j.calf_l ||
        node === j.calf_r;
      const follow = lower ? hips : chest;
      if (follow < 1) node.quaternion.slerp(from, 1 - follow);
    }
    j.pelvis.position.lerp(this.pelvis, 1 - hips);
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
    duel?: Duel,
  ) {
    const { body, joints: j, motion } = this;
    const { state, hook, vel, pos, on, moves } = me;
    const speed = vel.length();
    const normal = on ? faceNormal(on.face, on.box, v()) : up;
    const wall = state === "climb" && normal.y <= 0.55;

    const previous = body.quaternion.clone();
    const stride = Math.floor(2 * motion.stride);
    const close = closePose(me, duel);
    const pose = motion.next(me, dt, time, wall, shaking, reduced, direct || !!duel);
    if (close && "air" in close) {
      // Keep a stable base for the airborne pair. The long-distance diving
      // clip turns head first, which would take the edges past a close target.
      pose.name = "Idle_Loop";
      pose.progress = (time / 2.5) % 1;
      pose.id = moves.act?.id ?? -3;
      pose.blend = moves.act?.hasLanded ? 0 : 0.065;
      pose.plunge = false;
    }
    if (close?.guard) {
      const parry = close.guard === "parry";
      Object.assign(pose, {
        name: "Idle_Loop",
        progress: (time / 2.5) % 1,
        id: parry ? -2 : -1,
        blend: parry ? 0.025 : 0.085,
      });
    }
    if (
      duel?.reply === "hit" &&
      duel.wounds &&
      duel.reels > 0 &&
      me.alive &&
      !close &&
      !me.dodge &&
      !moves.act
    ) {
      pose.name = duel.wounds.kind === "thrown" ? "Hit_Knockback" : "Hit_Chest";
      pose.progress = 1 - duel.wounds.strength;
    }
    const { flame, shine, light } = this.lantern;
    light.intensity = duel ? 0 : 0.46;
    shine.visible = !duel;
    flame.material.color.set("#ffdf81").multiplyScalar(duel ? 0.72 : 3.2);
    this.skin.userData.wick.value = duel ? 0 : 1;
    const roll = duel && pose.name === "Roll" ? rollFrame(me, pose.progress) : undefined;
    if (roll) pose.progress = roll.sample;
    const { name, progress: p } = pose;
    const weight = this.sample(pose, dt);
    if (duel?.wounds?.isLow && name === "Idle_Loop" && !close) {
      const breath = reduced ? 0 : Math.sin(time * 2.2);
      j.spine_01.rotateX((0.31 + 0.07 * breath) * weight);
      j.spine_02.rotateY(0.18 * weight);
      j.Head.rotateX(-0.15 * weight);
    }
    if (roll) j.pelvis.quaternion.premultiply(new Quaternion().setFromAxisAngle(forward, roll.yaw));
    const flying = state === "air" || state === "zip" || state === "swing" || !!hook?.hanging;
    const ground = state === "ground" || (state === "tether" && !hook?.hanging);
    const line = hook ? hook.box.toWorld(hook.local, v()).sub(pos) : null;
    const aimAt =
      flying && !close && Math.hypot(vel.x, vel.z) > 2
        ? vel
        : (line ?? (!duel && (moves.act || moves.charge) ? look : null));
    const yaw = aimAt ? Math.atan2(aimAt.x, aimAt.z) : me.facing;
    const turn = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
    this.yaw += turn * (duel && close ? 1 : 1 - Math.exp(-dt * 20));
    // Sample the continuous heading 100 ms earlier, independent of frame rate.
    const turns = this.turns;
    const earlier = time - 0.1;
    if (!turns.length || time > turns[turns.length - 1].time) turns.push({ time, yaw: this.yaw });
    while (turns.length > 1 && turns[1].time <= earlier) turns.shift();
    const [a, b] = turns;
    const past =
      b && b.time > a.time
        ? a.yaw + (b.yaw - a.yaw) * clamp((earlier - a.time) / (b.time - a.time))
        : a.yaw;
    const lag = reduced ? 0 : Math.atan2(Math.sin(past - this.yaw), Math.cos(past - this.yaw));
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
    const mounting = wall && !this.attached;
    const dismounting = !wall && this.attached;
    if (wall !== this.attached) {
      this.facing.copy(previous);
      this.transition = 0;
      this.attached = wall;
    }
    this.transition += dt;
    const surfaceFrame = body.quaternion.clone();
    body.quaternion.slerp(this.facing, 1 - smooth(this.transition / 0.12));
    const anchor = body.position.clone();
    if (on && state === "climb" && me.alive) {
      const chest = v(0, wall ? 0.95 : 0, 0).applyQuaternion(surfaceFrame);
      const center = body.position.clone().add(chest);
      body.position
        .copy(this.center.hold(on, center, normal, wall ? 0.46 : 0, 3.8, 0.038, dt))
        .sub(chest);
      anchor.copy(this.center.destination).sub(chest);
    } else {
      this.center.release();
    }
    const rush = clamp((speed - T.swing.flow) / (T.swing.fast - T.swing.flow));
    const edge = this.skin.userData.rush;
    edge.value += ((flying ? rush : 0) - edge.value) * (1 - Math.exp(-6 * dt));
    const held = this.skin.userData.held;
    held.value += ((me.onGiant ? 1 : 0) - held.value) * (1 - Math.exp(-6 * dt));
    const t = reduced ? 0 : time;
    const wind = reduced ? 0 : clamp(speed / 9);
    const bank = reduced ? 0 : Math.sin(turn);
    const casting = !!hook && hook.flight > 0;
    const pulled = !!line && flying && !casting;
    this.cast += (Number(casting) - this.cast) * (1 - Math.exp(-dt * 23));
    this.tension += (Number(pulled) - this.tension) * (1 - Math.exp(-dt * 18));
    this.release = this.pulled && !pulled && state === "air" ? 0 : this.release + dt;
    this.takeoff = !this.airborne && state === "air" && !this.pulled ? 0 : this.takeoff + dt;
    this.airborne = flying;
    this.pulled = pulled;
    const drag = pulled ? this.tension : 0;
    const leap = flying ? 1 - smooth(this.takeoff / 0.19) : 0;
    const letGo = flying && !line ? 1 - smooth(this.release / 0.34) : 0;
    const pull = pulled ? line.clone().add(pos).sub(world(this.gear.reel.drum)).normalize() : null;
    if (pull) {
      // Rotate around the loaded drum. The shoulders lag the belt and
      // the trailing boot line follows gravity plus the opposite of tension.
      const pivot = world(this.gear.reel.drum);
      const local = pull.clone().applyQuaternion(body.quaternion.clone().invert());
      body.rotateZ(drag * (0.19 * bank + 0.32 * local.x));
      body.rotateX(-drag * (0.57 * local.z + 0.13 * wind));
      body.position.add(pivot.sub(world(this.gear.reel.drum))).addScaledVector(pull, 0.19 * drag);
      j.spine_02.rotateY(drag * (0.29 * bank + 0.27));
      j.Head.rotateX(-drag * 0.25);
    } else if (this.cast > 0.01) {
      j.spine_02.rotateY(0.46 * this.cast);
      j.spine_02.rotateX(0.21 * this.cast);
    } else if (leap && !close) {
      body.rotateX(0.27 * leap);
      j.spine_02.rotateX(-0.29 * leap);
    }
    const cut = cutPose(me, motion.arrival, motion.impact);
    if (close) {
      // The armature's root turns local Z up and -Y forward.
      j.pelvis.position.lerp(v(close.shift, -close.advance, close.height), weight);
      j.spine_01.rotateX(close.lean * weight);
      j.spine_02.rotateY(close.twist * weight);
      j.Head.rotateX(-close.lean * weight * 0.7);
      if (close.stroke) {
        cut.arcing = !!moves.act;
        cut.stroke = close.stroke;
        cut.progress = close.progress;
      } else cut.arcing = false;
    }
    const wide =
      !!close?.stroke || (cut.arcing && cut.move !== "dive") || moves.isDrawn || !!moves.charge;
    const through = cut.progress;
    if (wide && !close) {
      const [from, to] = cut.stroke.twist;
      j.spine_02.rotateY(
        (cut.stroke.by === "next" ? 1 : -1) *
          (0.48 * (from + (to - from) * through) + 0.18 * (1 - 2 * through)) *
          weight,
      );
    }
    if (wide && !close && cut.move === "counter") {
      const fold = Math.sin(Math.PI * through);
      j.spine_01.rotateX(0.27 * fold);
      j.spine_02.rotateY(0.37 * fold);
      j.Head.rotateX(-0.14 * fold);
    }
    if (motion.recoil > 0) {
      const recoil = motion.recoil * (reduced ? 0.35 : 1);
      j.spine_01.rotateX(-0.33 * recoil);
      j.spine_02.rotateX(-0.23 * recoil);
      j.spine_02.rotateY((cut.move === "counter" ? 0.34 : -0.19) * recoil);
      j.Head.rotateX(0.18 * recoil);
    }
    // Carry the last visible hip across the change of reference frame.
    // On release the rear boot extends against the previous foothold.
    if (mounting) this.leftPlate = false;
    if (dismounting) {
      this.depart.copy(this.lastHip).sub(world(j.pelvis));
      this.leftPlate = true;
    }
    if (this.leftPlate && !wall) {
      body.position.addScaledVector(this.depart, 1 - smooth(this.transition / 0.137));
      if (this.transition >= 0.137) this.leftPlate = false;
    }
    const braced = this.brace.draw(me, body, dt, this.feet);
    if (braced) {
      const { weight, lean } = this.brace;
      j.spine_01.rotateX(-weight * (0.22 + 0.43 * lean));
      j.spine_02.rotateX(-weight * 0.22 * lean);
      j.Head.rotateX(0.42 * weight);
    }
    const planted = state === "climb" && on && me.alive ? on : null;
    const soles =
      braced ??
      (planted
        ? this.feet.map((pin, i) => {
            const side = i ? 1 : -1;
            const at = wall
              ? v(0.245 * side, 0.415 + 0.084 * side, 0.29)
              : v(0.17 * side, 0.11, 0.09 * side);
            return pin.hold(
              planted,
              at.applyQuaternion(surfaceFrame).add(anchor),
              normal,
              wall ? 0.17 : 0.11,
              0.74,
              i ? 0.39 : 0.29,
              dt,
            );
          })
        : null);
    if (soles && (!braced || this.brace.weight === 1)) {
      // Shorten the stance at a step up instead of sliding an ankle
      // toward an unreachable hip during the wind-up.
      for (let k = 0; k < 2; k++)
        for (const [i, target] of soles.entries()) {
          const hip = world(i ? j.thigh_l : j.thigh_r);
          const delta = target.clone().sub(hip);
          const length = delta.length();
          if (length > 0.9) body.position.addScaledVector(delta, 1 - 0.9 / length);
        }
    }
    this.catching = mounting ? dt : this.catching + dt;
    if (mounting) this.liftFrom.copy(this.lastHip).sub(world(j.pelvis));
    const caught = wall ? smooth(this.catching / 0.084) : 1;
    if (wall) body.position.addScaledVector(this.liftFrom, 1 - caught);
    if (planted && soles && !braced) this.brace.stand(planted.box, body, soles, wall);
    if (!soles) for (const pin of this.feet) pin.release();
    const climbing = name === "Climb" || name === "Shake";
    const haul = line && this.gear.sheathed && !wall && hook?.flight === 0 && me.alive;
    if (haul) this.gear.guide(me, this.cable);
    const ring = haul ? world(this.gear.reel.ring) : null;
    const sprint = name === "Sprint_Loop";
    const swing = sprint
      ? Math.tanh(
          2.4 * (body.worldToLocal(world(j.foot_l)).z - body.worldToLocal(world(j.foot_r)).z),
        )
      : 0;
    if (sprint) j.spine_02.rotateY(0.24 * swing * weight);
    for (const s of [-1, 1]) {
      const side = s < 0 ? "r" : "l";
      const hand = j[`hand_${side}`],
        upper = j[`upperarm_${side}`];
      const i = s > 0 ? 1 : 0;
      const pin = this.hands[i];
      if (!climbing || !planted) pin.release();
      const pole = v(s, -0.75, -0.42).applyQuaternion(body.quaternion);
      if (close?.guard) {
        const wrist = v(),
          axis = v();
        defend(close, s, wrist, axis);
        plant(
          upper,
          j[`lowerarm_${side}`],
          hand,
          world(hand).lerp(body.localToWorld(wrist), weight),
          pole,
        );
        orient(hand, knifeFrame(s, axis).premultiply(body.quaternion), weight);
      } else if (braced) {
        const { weight, lean } = this.brace;
        const target = body.localToWorld(
          v(s * (0.29 + 0.12 * lean), 1.16 + 0.15 * s, 0.42 - 0.27 * lean),
        );
        plant(upper, j[`lowerarm_${side}`], hand, world(hand).lerp(target, weight), pole);
        const axis = v(s * 0.8, -0.4 + 0.24 * s, -0.22).normalize();
        orient(hand, knifeFrame(s, axis).premultiply(body.quaternion), weight);
      } else if (ring && line) {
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
      } else if (wide && takesPart(cut.stroke, i, 2)) {
        const target = v(),
          axis = v();
        if (close?.stroke) {
          along(close.stroke, s, through, target, axis);
          const meet = Math.sin(Math.PI * through);
          // Bring the pair together at the centre of the descending blow.
          if (cut.move === "dive") target.x *= 1 - 0.48 * meet;
          target.z += 0.36 * meet;
          target.y += close.height + 0.07;
          target.y += (close.contact - target.y) * meet;
        } else {
          sweep(cut, s, through, target, axis);
          target.y += 0.95;
        }
        if (wall) axis.z = Math.min(axis.z, (0.49 - target.z) / this.gear.length);
        axis.normalize();
        const blend = moves.charge ? smooth(moves.charge * 3) : weight;
        plant(
          upper,
          j[`lowerarm_${side}`],
          hand,
          world(hand).lerp(body.localToWorld(target), blend),
          pole,
        );
        // The edge passes straight ahead at contact. Use a vertical reference
        // there so the grip cannot flip as the edge crosses the forward axis.
        const x = close
          ? v(0, -1, 0).cross(axis).normalize()
          : forward.clone().projectOnPlane(axis).normalize().multiplyScalar(-s);
        const q = new Quaternion().setFromRotationMatrix(
          new Matrix4().makeBasis(x, v().crossVectors(axis, x), axis),
        );
        orient(hand, q.premultiply(body.quaternion), blend);
      } else if (wide && (cut.move === "quick" || close?.stroke)) {
        // The free hand counterbalances the cut, away from its silhouette.
        const target = body.localToWorld(v(s * 0.69, 1.22, -0.12));
        plant(upper, j[`lowerarm_${side}`], hand, world(hand).lerp(target, weight), pole);
        orient(
          hand,
          knifeFrame(s, v(s * 0.72, close ? -0.38 : -0.63, -0.25).normalize()).premultiply(
            body.quaternion,
          ),
          weight,
        );
      } else if (climbing && planted) {
        const target = v(s * 0.26, 1.45 + s * 0.07, 0.38)
          .applyQuaternion(surfaceFrame)
          .add(anchor);
        const grip = pin.hold(planted, target, normal, 0.095, 0.64, i ? 0.29 : 0.39, dt);
        plant(upper, j[`lowerarm_${side}`], hand, world(hand).lerp(grip, weight), pole);
        orient(
          hand,
          knifeFrame(s, v(s * 0.93, 0.37, -0.08).normalize()).premultiply(body.quaternion),
          weight,
        );
      } else if (!moves.act && !moves.isOut && (this.cast > 0.05 || pull || letGo)) {
        const lift = s > 0 ? this.cast : 0;
        const target = body.localToWorld(
          v(
            s * (0.55 + 0.25 * letGo),
            1.28 + 0.5 * lift + 0.37 * letGo - 0.23 * drag,
            0.51 * lift - 0.4 * drag,
          ),
        );
        const blend = Math.max(this.cast, drag, letGo);
        plant(upper, j[`lowerarm_${side}`], hand, world(hand).lerp(target, blend), pole);
        const axis = v(
          s * 0.81,
          0.38 * letGo - 0.36 * drag + 0.34 * lift,
          -0.72 * drag,
        ).normalize();
        orient(hand, knifeFrame(s, axis).premultiply(body.quaternion), blend);
      } else if (sprint) {
        // Drive each glove from the opposite boot. The edge pivots with the
        // forearm, so its silhouette changes as well as the hand's depth.
        const pump = -s * swing;
        const wrist = body.localToWorld(
          v(s * (0.38 - 0.05 * pump), 1.19 + 0.21 * pump, 0.13 + 0.47 * pump),
        );
        plant(upper, j[`lowerarm_${side}`], hand, world(hand).lerp(wrist, weight), pole);
        const axis = v(s * 0.76, -0.22 + 0.33 * pump, -0.3 + 0.82 * pump).normalize();
        orient(hand, knifeFrame(s, axis).premultiply(body.quaternion), weight);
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
        const axis = roll
          ? v(s, 0.16, -0.22).normalize().applyAxisAngle(up, roll.yaw)
          : v(s * 0.76, -0.3, line ? -0.72 : 0.69).normalize();
        orient(hand, knifeFrame(s, axis).premultiply(body.quaternion), weight);
      }
      const foot = j[`foot_${side}`];
      const thigh = j[`thigh_${side}`],
        calf = j[`calf_${side}`];
      if (close) {
        const target = body.localToWorld(stepTarget(close, s));
        plant(
          thigh,
          calf,
          foot,
          world(foot).lerp(target, weight),
          v(s * 0.38, 0, 1).applyQuaternion(body.quaternion),
        );
        orient(
          foot,
          body.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), 2.107)),
          weight,
        );
      } else if (soles) {
        plant(
          thigh,
          calf,
          foot,
          world(foot).lerp(soles[i], braced ? this.brace.weight : caught),
          v(s, -0.1, 0.2).applyQuaternion(body.quaternion),
        );
        orient(
          foot,
          body.quaternion
            .clone()
            .multiply(
              new Quaternion().setFromAxisAngle(
                v(1, 0, 0),
                wall || (braced && !this.brace.upright) ? 1.81 : 2.107,
              ),
            ),
          1,
        );
      } else if (pull || leap || letGo) {
        const trailing = v(s * 0.23, -0.85, 0.13 * s).applyQuaternion(body.quaternion);
        if (pull)
          trailing.addScaledVector(pull, -0.9).addScaledVector(vel.clone().normalize(), -0.44);
        else trailing.z -= 0.25;
        const length = s < 0 ? 0.89 : 0.64;
        const target = world(thigh).add(trailing.setLength(length));
        if (this.leftPlate && s < 0) target.lerp(this.pushOff, 1 - smooth(this.transition / 0.13));
        plant(
          thigh,
          calf,
          foot,
          world(foot).lerp(target, Math.max(drag, leap, letGo)),
          v(s * 0.28, 0, 1).applyQuaternion(body.quaternion),
        );
      }
      if (flying && !braced && !ring && !reduced && !wall && name !== "Wrench") {
        const flutter = Math.sin(t * 7.4 + s * 1.1) * (0.04 + 0.055 * wind);
        const follow = Math.tanh(lag);
        const turnLimb = (limb: Object3D, amount: number) => {
          const q = new Quaternion().setFromAxisAngle(up, follow * amount);
          orient(limb, q.multiply(rotation(limb)), 1);
        };
        if (!cut.arcing) {
          turnLimb(upper, 0.66);
          upper.rotateZ(flutter);
        }
        turnLimb(thigh, 0.84);
        thigh.rotateX(0.14 * follow + s * flutter);
        calf.rotateX(-0.13 * wind + 0.1 * Math.sin(t * 6.2 + s * 1.4));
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
    j.lamp.rotateZ(-0.39 - 0.8 * tilt - 0.08 * Math.sin(t * 6));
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
    j.pelvis.getWorldPosition(this.lastHip);
    if (wall) j.foot_r.getWorldPosition(this.pushOff);
    this.lamp(this.skin.userData.lamp.value);
    this.gear.draw(me, this.cable, dt, time, reduced, motion.arrival, cut, !!duel);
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
