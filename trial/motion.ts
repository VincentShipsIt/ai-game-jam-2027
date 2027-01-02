import {
  AnimationMixer,
  Color,
  Float32BufferAttribute,
  LoopOnce,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PointLight,
  Quaternion,
  type Scene,
  type SkinnedMesh,
  SphereGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { HunterLook } from "../src/render/hunter";
import { halo } from "../src/render/look/coast";
import { dyeCloth } from "../src/render/look/dye";
import { noOutline, oilskin } from "../src/render/look/outfit";
import { paint, Sculpt } from "../src/render/look/sculpt";
import { glow } from "../src/render/shapes";
import { Box, joint } from "../src/sim/boxes";
import { Fighter } from "../src/sim/fighter";
import { DYES } from "../src/sim/town";
import { T } from "../src/sim/tuning";
import { Gear } from "./gear";
import { currentEdge, skinnedOutline } from "./outline";
import { type Pose, type Sample, smooth } from "./sequence";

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
const bladeRotation = new Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2);
// Sample garment paint in bind space. Only vertices weighted to coat joints
// need the leg clearance pass, even during a spin or an inverted roll.
function finish(mesh: SkinnedMesh) {
  const g = mesh.geometry;
  if (!g.hasAttribute("normal")) g.computeVertexNormals();
  const position = g.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = (position.getX(i) + 0.48 * position.getZ(i)) * 1.35;
    uv[i * 2 + 1] = (position.getY(i) - 0.61 * position.getZ(i)) * 1.35;
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const skin = oilskin();
  mesh.material = skin;
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  dyeCloth(mesh, DYES.storm);
  const id = (name: string) => mesh.skeleton.bones.findIndex((b) => b.name === name);
  const panels = ["coat_l", "coat_r", "hem_l", "hem_r"].map(id);
  const indices = g.getAttribute("skinIndex"),
    weights = g.getAttribute("skinWeight");
  const hem = new Float32Array(indices.count);
  for (let i = 0; i < hem.length; i++)
    for (let k = 0; k < 4; k++) {
      const index = indices.getComponent(i, k);
      if (panels.includes(index)) hem[i] += weights.getComponent(i, k);
    }
  g.setAttribute("hem", new Float32BufferAttribute(hem, 1));
  const jointAt = (name: string) => {
    const index = id(name);
    const rest = v().setFromMatrixPosition(mesh.skeleton.boneInverses[index].clone().invert());
    return `(bindMatrixInverse*getBoneMatrix(${index}.0)*vec4(${rest
      .toArray()
      .map((x) => x.toFixed(5))
      .join(",")},1.)).xyz`;
  };
  const helpers = `
 attribute float hem;
 vec3 clearLeg(vec3 p,vec3 a,vec3 b,float radius){
   vec3 link=b-a;
   vec3 diff=p-a-link*clamp(dot(p-a,link)/dot(link,link),0.,1.);
   return p+normalize(diff+vec3(.00001))*max(0.,radius-length(diff));
 }
 `;
  const cloth = `
 if(hem>0.){
   vec3 cloth=transformed;
   ${["l", "r"]
     .map(
       (side) => `
   cloth=clearLeg(cloth,${jointAt(`thigh_${side}`)},${jointAt(`calf_${side}`)},.124);
   cloth=clearLeg(cloth,${jointAt(`calf_${side}`)},${jointAt(`foot_${side}`)},.113);
   `,
     )
     .join("")}
   float below=min(0.,(modelMatrix*vec4(cloth,1.)).y-.018);
   cloth-=transpose(mat3(modelMatrix))*vec3(0.,below,0.);
   transformed=mix(transformed,cloth,hem);
 }`;
  const oil = skin.onBeforeCompile.bind(skin);
  skin.onBeforeCompile = (shader, renderer) => {
    oil(shader, renderer);
    shader.vertexShader =
      helpers +
      shader.vertexShader.replace(
        "#include <skinning_vertex>",
        `#include <skinning_vertex>\n${cloth}`,
      );
  };
  return skinnedOutline(mesh, helpers, cloth);
}
const fire = new Mesh(
  new SphereGeometry(0.071, 8, 6),
  noOutline(new MeshBasicMaterial({ color: new Color("#ffdf81").multiplyScalar(3.2) })),
);
const shine = halo(glow(), 0.43, "#ff921c");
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
const strikes = ["Heavy", "Flight", "Dive", "Rising", "Counter", "Wrench", "Sword", "Lance"];
const free = [
  "Hit_Chest",
  "Hit_Knockback",
  "Idle_Loop",
  "Walk_Loop",
  "Sprint_Loop",
  "Jump_Start",
  "Jump_Loop",
  "Jump_Land",
  "Roll",
];
function edge(sign: number, m: Pose) {
  const spread = m.name === "Sprint_Loop" ? 0.92 : 0.76;
  return v(sign * spread, -0.3, m.anchor ? -0.72 : 0.69).normalize();
}
// Comparison adapter only. The existing renderer has one strike and a grounded dodge.
export class Current {
  readonly me = new Fighter(0);
  readonly fighters = [this.me];
  readonly look: HunterLook;
  readonly gear?: Gear;
  private edge: ReturnType<typeof currentEdge>;
  readonly lamp: Object3D;
  private last = -1;
  private right = new Object3D();
  private left = new Object3D();
  private belt = new Object3D();
  private wall = new Box("wall", v(2, 2, 2));
  constructor(scene: Scene, comparison = true) {
    this.me.facing = 0;
    this.look = new HunterLook(scene, this);
    this.look.dye(DYES.storm);
    this.lamp = this.look.lance.parent!.getObjectByProperty("type", "PointLight")!.parent!;
    const solid: Mesh[] = [];
    if (comparison) this.look.lance.visible = false;
    this.look.lance.parent!.traverseVisible((n) => {
      if (n instanceof Mesh && n.renderOrder === 4) solid.push(n);
    });
    this.edge = currentEdge(scene, solid);
    if (comparison) {
      const strap = new Sculpt();
      strap.sweep(
        "#684735",
        [
          [0.233, 0, 0.053, 0.02],
          [0.315, -0.037, 0.024, 0.017],
          [0.346, -0.089, 0.013, 0.014],
        ],
        6,
      );
      this.belt.add(strap.mesh(noOutline(paint().clone())));
      scene.add(this.right, this.left, this.belt);
      this.gear = new Gear(scene, this.right, this.left, this.belt);
    }
  }
  draw(m: Pose, dt: number, camera: Vector3) {
    const { name, progress: p, speed, height, anchor, t } = m,
      me = this.me;
    me.pos.y = height;
    me.vel.set(0, 0, Math.abs(speed));
    me.on = ["Climb", "Ceiling", "Shake"].includes(name)
      ? { box: this.wall, face: { axis: name === "Ceiling" ? 1 : 2, sign: -1 }, local: v() }
      : null;
    me.state = me.on
      ? "climb"
      : name === "Down"
        ? "down"
        : name === "Zip"
          ? "zip"
          : name === "Swing"
            ? "swing"
            : height > 0
              ? "air"
              : "ground";
    me.isSliding = name === "Slide";
    me.dodge = name === "Roll" ? 0.15 : 0;
    if (p < this.last) this.last = -1;
    const hits = name === "Quick" ? [0.12, 0.39, 0.69] : strikes.includes(name) ? [0.47] : [];
    if (hits.some((h) => this.last < h && p >= h)) this.look.strike();
    this.last = p;
    this.look.draw(this, me, forward, camera, dt, t);
    if (!this.gear) {
      this.edge.follow(true);
      return;
    }
    const hero = this.look.lance.parent!;
    this.belt.position.copy(hero.localToWorld(v(0, 0.078, -0.17)));
    this.belt.quaternion.copy(rotation(hero));
    // Both actors use the side drop, outside the reel's housing.
    const pin = this.belt.localToWorld(v(0.346, -0.089, 0.013));
    this.lamp.position.copy(this.lamp.parent!.worldToLocal(pin));
    this.lamp.updateMatrixWorld(true);
    this.edge.follow(true);
    for (const [sign, hand, grip] of [
      [-1, hero.children[2], this.right],
      [1, hero.children[8], this.left],
    ] as const) {
      grip.position.copy(world(hand));
      grip.quaternion.copy(knifeFrame(sign, edge(sign, m))).multiply(bladeRotation);
      if (sign === -1 && (name === "Sword" || name === "Lance" || (hits.length && p > 0.1)))
        grip.quaternion.copy(rotation(this.look.lance));
    }
    this.gear.show(name, anchor, t);
  }
}
export class Rigged {
  readonly body: Object3D;
  readonly gear: Gear;
  readonly joints: Record<string, Object3D> = {};
  readonly outlines: SkinnedMesh[];
  private mixer: AnimationMixer;
  private actions;
  private unposed: [Object3D, Quaternion][] = [];
  constructor(scene: Scene, asset: GLTF) {
    const body = clone(asset.scene);
    this.body = body;
    scene.add(body);
    body.traverse((n) => {
      this.joints[n.name] = n;
      if ("isBone" in n) this.unposed.push([n, n.quaternion.clone()]);
    });
    const j = this.joints;
    this.outlines = finish(j.Oilskin as SkinnedMesh);
    const flame = fire.clone(),
      glow = shine.clone(),
      light = new PointLight("#ffab41", 0.46, 6, 1.15);
    flame.position.y = -0.184;
    flame.scale.y = 1.27;
    glow.position.set(0, -0.183, -0.09);
    light.position.set(0.03, -0.21, -0.105);
    j.lamp.add(flame, glow, light);
    this.gear = new Gear(scene, j["grip-right"], j["grip-left"], j.belt);
    this.mixer = new AnimationMixer(body);
    this.actions = Object.fromEntries(
      asset.animations.map((clip) => [
        clip.name,
        this.mixer.clipAction(clip).setLoop(LoopOnce, 1).play(),
      ]),
    );
  }
  private sample(m: Pose) {
    for (const action of Object.values(this.actions)) action.enabled = false;
    const apply = ({ name, progress }: Sample, weight: number) => {
      const action = this.actions[name];
      action.enabled = true;
      action.time = progress * action.getClip().duration;
      action.setEffectiveWeight(weight);
    };
    const blend = m.previous && m.previous.name !== m.name ? m.weight : 1;
    if (m.previous && blend < 1) apply(m.previous, 1 - blend);
    apply(m, blend);
    // PropertyMixer skips writes on repeated samples. Undo just the procedural layer.
    for (const [n, q] of this.unposed) n.quaternion.copy(q);
    this.mixer.update(0);
    for (const [n, q] of this.unposed) q.copy(n.quaternion);
  }
  private twoHands(m: Pose) {
    const j = this.joints,
      p = m.progress;
    const sword = m.name === "Sword",
      weapon = sword ? this.gear.sword : this.gear.lance;
    const sweep = smooth((p - 0.39) / 0.28),
      recover = smooth((p - 0.71) / 0.29);
    const ready = smooth(p / 0.37) - recover;
    const turn = sweep - recover;
    const angle = 0.64 - 1.42 * ready + 2.42 * turn;
    const axis = v(-0.25 * ready + 0.45 * turn, Math.cos(angle), Math.sin(angle)).normalize();
    const center = world(j.spine_03).add(
      v(
        -0.08 - 0.19 * ready + 0.42 * turn,
        -0.06 + 0.415 * ready - 0.54 * turn,
        0.35 - 0.1 * ready + 0.16 * turn,
      ),
    );
    const hands = ([-1, 1] as const).map((sign) => {
      const side = sign < 0 ? "r" : "l",
        socket = j[sign < 0 ? "grip-right" : "grip-left"];
      const upper = j[`upperarm_${side}`],
        lower = j[`lowerarm_${side}`],
        hand = j[`hand_${side}`];
      const q = knifeFrame(sign, axis);
      const delta = socket.position
        .clone()
        .applyQuaternion(q)
        .negate()
        .addScaledVector(axis, sign * weapon.grip2.position.y * 0.5);
      const shoulder = world(upper),
        a = lower.position.length(),
        b = hand.position.length();
      return { sign, q, upper, lower, hand, shoulder, a, b, delta };
    });
    // Both wrist targets must be reachable at once. Project their shared midpoint
    // onto the intersection of the two reach spheres before solving either elbow.
    for (let i = 0; i < 5; i++)
      for (const { shoulder, delta, a, b } of hands) {
        const reach = center.clone().add(delta).sub(shoulder);
        if (reach.length() > a + b - 0.014)
          center
            .copy(shoulder)
            .sub(delta)
            .add(reach.setLength(a + b - 0.014));
      }
    for (const { sign, q, upper, lower, hand, shoulder, a, b, delta } of hands) {
      const wrist = center.clone().add(delta);
      const elbow = joint(shoulder, wrist, a, b, v(sign, -0.72, -0.54), v());
      aim(upper, elbow.sub(shoulder));
      aim(lower, wrist.sub(world(lower)));
      orient(hand, q, 1);
    }
  }
  draw(m: Pose) {
    const { height, t, name, anchor, turn, speed, progress: p } = m,
      j = this.joints;
    this.sample(m);
    const rush = (Math.abs(speed) - T.swing.flow) / (T.swing.fast - T.swing.flow);
    const skin = (j.Oilskin as SkinnedMesh).material as ReturnType<typeof oilskin>;
    skin.userData.rush.value = height > 0 ? Math.min(1, Math.max(0, rush)) : 0;
    this.body.position.set(0, height, 0);
    this.body.quaternion.identity();
    const wind = Math.min(
      1,
      Math.abs(speed) / 9 +
        Number(["Flight", "Dive", "Jump_Start", "Jump_Loop", "Wrench"].includes(name)) * 0.72,
    );
    if (anchor && name !== "Wrench") {
      const pivot = world(j.belt);
      this.body.rotateZ(0.36 * turn);
      this.body.rotateX(-0.022 * speed);
      this.body.position.add(pivot.sub(world(j.belt)));
      j.spine_02.rotateY(0.42 * turn);
      j.Head.rotateY(0.57 * turn);
      j.Head.rotateX(-0.011 * speed + 0.08 * Math.sin(3 * t));
      for (const s of [-1, 1]) {
        const side = s < 0 ? "r" : "l";
        j[`thigh_${side}`].rotateX(s * (0.19 * Math.sin(4 * t) + 0.014 * speed) + 0.18 * turn);
        j[`clavicle_${side}`].rotateX(s * (0.15 * Math.sin(3 * t) + turn * 0.21));
        j[`upperarm_${side}`].rotateZ(s * (0.11 * Math.sin(5 * t) + 0.014 * speed));
      }
    }
    if (name === "Sword" || name === "Lance") this.twoHands(m);
    for (const s of [-1, 1]) {
      const side = s < 0 ? "r" : "l";
      if (free.includes(name)) {
        // The new channel projects outboard of the wool belt. Recover wrist
        // clearance when an unarmed library pose passes through that band.
        const upper = j[`upperarm_${side}`];
        const wrist = world(j[`hand_${side}`]);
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
        orient(j[`hand_${side}`], knifeFrame(s, edge(s, m)), 1);
      }
      const panel = j[`coat_${side}`],
        hem = j[`hem_${side}`];
      const ankle = j.belt.worldToLocal(world(j[`foot_${side}`]));
      const trail = Math.max(0, Math.atan2(-ankle.z - 0.15, -ankle.y));
      const crouch = smooth((0.85 - world(j.pelvis).y) / 0.43);
      const flap = Math.sin(9.42 * t + s * 1.57);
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
      hem.rotateZ(s * (0.085 * wind + 0.053 * Math.sin(t * 4 + s)));
    }
    j.curls.rotateX(-0.11 * wind + 0.085 * Math.sin(13 * t) + 0.12 * wind * Math.sin(19 * t));
    j.curls.rotateY(0.11 * Math.sin(8 * t) + 0.14 * turn);
    j.lamp.rotateX(0.42 + 0.12 * Math.sin(5 * t) + wind * (0.26 + 0.18 * Math.sin(t * 9.425)));
    // The cage swings out on its side hinge as the belt pitches over.
    // Keep the drop clear of the drum even during a shoulder roll.
    const vertical = up.clone().applyQuaternion(rotation(j.belt));
    const tilt = Math.hypot(vertical.x, vertical.z);
    j.lamp.rotateZ(0.39 + 0.8 * tilt + 0.08 * Math.sin(t * 6));
    if (name === "Roll") this.body.position.y += 0.116 * Math.sin(p * Math.PI) ** 4;
    // The boots are longer than the source feet. Resolve their toe and heel
    // contacts in the new bind frame. Check the hanging cage during a tumble.
    if (height < 0.4) {
      let floor = 0;
      for (const foot of [j.foot_l, j.foot_r]) {
        const q = rotation(foot).multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), -2.107));
        const ankle = world(foot);
        for (const z of [-0.079, 0.176]) {
          const y = v(0, -0.103, z).applyQuaternion(q).y;
          floor = Math.min(floor, ankle.y + y);
        }
      }
      const cage = j.lamp.localToWorld(v(0, -0.19, 0));
      floor = Math.min(floor, cage.y - 0.093, world(this.gear.reel.drum).y - 0.119);
      this.body.position.y -= floor;
    }
    this.gear.show(name, anchor, t);
  }
}
