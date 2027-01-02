import {
  AnimationMixer,
  BatchedMesh,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  LoopOnce,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PointLight,
  Quaternion,
  type Scene,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { HunterLook } from "../src/render/hunter";
import { halo } from "../src/render/look/coast";
import { paint } from "../src/render/look/sculpt";
import { glow } from "../src/render/shapes";
import { joint } from "../src/sim/boxes";
import { Fighter } from "../src/sim/fighter";
import { Gear } from "./gear";

const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const pi = Math.PI;
export const smooth = (x: number) => {
  const a = Math.min(1, Math.max(0, x));
  return a * a * (3 - 2 * a);
};
export const duration = 24;
const windowed = (t: number, a: number, b: number, r = 0.2) =>
  smooth((t - a) / r) * smooth((b - t) / r);
export function motion(t: number) {
  const run = windowed(t, 1.8, 5.15, 0.32) + windowed(t, 20.8, 23.75, 0.4);
  const jump = windowed(t, 5.24, 7.49, 0.18);
  const swing = windowed(t, 9.3, 12.42, 0.65);
  const rope = windowed(t, 7.02, 12.58, 0.33);
  const combo = windowed(t, 14, 17.4, 0.2);
  const heavy = windowed(t, 17.43, 19.86, 0.42);
  const roll = windowed(t, 19.84, 21.14, 0.18);
  const arc = Math.sin((t - 9.3) * 2.6) * swing;
  const height =
    Math.max(0, 1.04 * (1 - ((t - 6.49) / 0.94) ** 2)) +
    windowed(t, 6.52, 13.13, 0.77) * (0.73 + 0.49 * arc * arc);
  const speed = 8.88 * run;
  const ground =
    Math.max(0, Math.min(t - 1.96, 3.03)) * 8.88 +
    Math.max(0, Math.min(t - 21, 2.55)) * 8.88 +
    smooth((t - 20.02) / 0.77) * 3.95 +
    smooth((t - 9.3) / 3.3) * 10;
  return { t, run, jump, swing, rope, combo, heavy, roll, arc, height, speed, ground };
}
export type Motion = ReturnType<typeof motion>;
const up = v(0, 1, 0);
function edge(sign: number, m: Motion) {
  const air = Math.max(m.rope, 0.75 * windowed(m.t, 5.2, 7.53, 0.39));
  const slope = -0.37 + 0.22 * m.run - 0.12 * air;
  return v(sign * (0.76 + 0.16 * m.run - 0.17 * air), slope, 0.69 - 1.42 * air).normalize();
}
function knifeFrame(sign: number, axis: Vector3) {
  const x = v()
    .crossVectors(v(0, -1, 0), axis)
    .normalize();
  const y = v().crossVectors(axis, x);

  const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, axis));
  return q.multiply(new Quaternion().setFromAxisAngle(forward, sign * 0.15));
}
const bladeRotation = new Quaternion().setFromAxisAngle(v(1, 0, 0), pi / 2);
function pull(m: Motion) {
  return new Quaternion()
    .setFromAxisAngle(v(1, 0, 0), -0.62 * m.rope + 0.41 * m.arc)
    .multiply(new Quaternion().setFromAxisAngle(forward, 0.26 * m.arc));
}
const forward = v(0, 0, 1);
export class Current {
  readonly me = new Fighter(0);
  readonly fighters = [this.me];
  readonly look: HunterLook;
  private gear?: Gear;
  private last = -1;
  constructor(scene: Scene, count = 1, comparison = true) {
    this.me.facing = 0;
    for (let i = 1; i < count; i++) {
      const f = new Fighter(i);
      f.pos.copy(place(i));
      f.facing = 0;
      this.fighters.push(f);
    }
    this.look = new HunterLook(scene, this);
    if (comparison) {
      this.gear = new Gear(scene);
      this.look.lance.visible = false;
      scene.traverse((o) => {
        if (o instanceof BatchedMesh) o.layers.disableAll();
      });
    }
  }
  draw(m: Motion, dt: number, camera: Vector3) {
    const { t, height, speed, arc, swing, rope, roll } = m;
    const me = this.me;
    me.pos.y = height;
    me.vel.set(0, 0, speed * 1.08);
    me.hook = null;
    me.state = height > 0 ? "air" : "ground";
    me.dodge = roll > 0.34 ? 0.15 : 0;
    if (rope > 0.25) me.vel.z = swing * 26;
    const hero = this.look.lance.parent!;
    hero.rotation.x = hero.rotation.z = 0;
    for (const time of [14.37, 14.83, 15.77, 18.55])
      if (this.last < time && t >= time) this.look.strike();
    this.last = t;
    this.look.draw(this, me, forward, camera, dt, t);
    if (this.gear) {
      const g = this.gear;
      // The old renderer exposes the lance. Its parent holds the two sets of
      // six articulated meshes in creation order, with each glove third.
      const right = hero.children[2],
        left = hero.children[8];
      const center = hero.localToWorld(v(0, 0.067, 0));
      hero.quaternion.premultiply(pull(m));
      hero.position.add(center.clone().sub(hero.localToWorld(v(0, 0.067, 0))));
      hero.updateMatrixWorld();
      g.belt(center.add(v(0, 0.036, -0.084)), rotation(hero), rope, arc);
      g.show(t);
      g.heavy.position.copy(world(right));
      g.heavy.quaternion.copy(rotation(this.look.lance));
      g.heavy.rotateY(1.03);
      const slash = windowed(t, 14.33, 14.72, 0.13) + windowed(t, 15.75, 16.09, 0.13);
      const counter = windowed(t, 14.77, 15.16, 0.14);
      for (const [sign, hand, blade] of [
        [-1, right, g.right],
        [1, left, g.left],
      ] as const) {
        blade.position.copy(world(hand));
        blade.quaternion.copy(knifeFrame(sign, edge(sign, m))).multiply(bladeRotation);
        blade.quaternion.slerp(rotation(this.look.lance), sign === 1 ? counter : slash);
      }
    }
  }
}
export function place(i: number) {
  return i ? v((((i - 1) % 6) - 2.5) * 1.8, 0, 4 + Math.floor((i - 1) / 6) * 2.5) : v();
}
const skin = new MeshStandardMaterial({
  side: DoubleSide,
  flatShading: true,
  vertexColors: true,
  roughness: 0.78,
});
// Sample garment paint in bind space. Only vertices weighted to coat joints
// need the leg clearance pass, even during a spin or an inverted roll.
function finish(mesh: SkinnedMesh) {
  const g = mesh.geometry;
  if (g.hasAttribute("hem")) return;
  const id = (name: string) => mesh.skeleton.bones.findIndex((b) => b.name === name);
  const left = id("coat_l"),
    right = id("coat_r");
  const indices = g.getAttribute("skinIndex"),
    weights = g.getAttribute("skinWeight");
  const hem = new Float32Array(indices.count);
  for (let i = 0; i < hem.length; i++)
    for (let k = 0; k < 4; k++) {
      const index = indices.getComponent(i, k);
      if (index === left || index === right) hem[i] += weights.getComponent(i, k);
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
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.pigment = { value: paint().map };
    shader.vertexShader =
      `
 attribute float hem;
 varying vec3 dyeAt;
 vec3 clearLeg(vec3 p,vec3 a,vec3 b,float radius){
   vec3 link=b-a;
   vec3 diff=p-a-link*clamp(dot(p-a,link)/dot(link,link),0.,1.);
   return p+normalize(diff+vec3(.00001))*max(0.,radius-length(diff));
 }
 ` +
      shader.vertexShader.replace(
        "#include <skinning_vertex>",
        `
 #include <skinning_vertex>
 dyeAt=position;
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
 }`,
      );
    shader.fragmentShader =
      "varying vec3 dyeAt; uniform sampler2D pigment;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
 #include <color_fragment>
 vec2 grain=dyeAt.xy+vec2(.48,-.61)*dyeAt.z;
 vec3 brush=texture2D(pigment,grain*1.35).rgb;
 diffuseColor.rgb*=max(vec3(.48),brush*1.9-.48);
 `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
 float rim=1.-abs(dot(normal,normalize(vViewPosition)));
 outgoingLight+=vec3(.18,.26,.38)*pow(rim,5.)*smoothstep(-.4,.85,normal.y);
 #include <opaque_fragment>`,
        );
  };
}
const fire = new Mesh(
  new SphereGeometry(0.071, 8, 6),
  new MeshBasicMaterial({ color: new Color("#ffdf81").multiplyScalar(3.2) }),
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
export class Rigged {
  travel = 0;
  readonly body: Object3D;
  private mixer: AnimationMixer;
  private actions;
  private joints: Record<string, Object3D> = {};
  private rest: Record<string, Quaternion> = {};
  private origin = v();
  private gear: Gear;
  private unposed: [Object3D, Quaternion][] = [];
  private rootZ = 0;
  constructor(scene: Scene, asset: GLTF, i = 0) {
    const body = clone(asset.scene);
    this.body = body;
    body.position.copy(place(i));
    this.origin.copy(body.position);
    scene.add(body);
    body.traverse((n) => {
      this.joints[n.name] = n;
      this.rest[n.name] = n.quaternion.clone();
      if (n instanceof SkinnedMesh) {
        finish(n);
        n.material = skin;
        n.frustumCulled = false;
      }
    });
    // The mixer skips writes for unchanged samples, including held frames.
    // Restore only the channels that we layer a procedural pose over.
    for (const name of [
      "upperarm_l",
      "lowerarm_l",
      "hand_l",
      "upperarm_r",
      "lowerarm_r",
      "hand_r",
      "spine_02",
      "thigh_l",
      "thigh_r",
    ]) {
      const bone = this.joints[name];
      this.unposed.push([bone, bone.quaternion.clone()]);
    }
    const lamp = this.joints.lamp;
    const flame = fire.clone();
    flame.position.y = -0.184;
    flame.scale.y = 1.27;
    lamp.add(flame);
    if (!i) {
      const glow = shine.clone();
      glow.position.set(0, -0.183, -0.09);
      const light = new PointLight("#ffab41", 0.46, 6, 1.15);
      light.position.set(0.03, -0.21, -0.105);
      lamp.add(glow, light);
    }
    this.gear = new Gear(scene);
    this.mixer = new AnimationMixer(body);
    this.actions = Object.fromEntries(
      asset.animations.map((clip) => [
        clip.name,
        this.mixer.clipAction(clip).setLoop(LoopOnce, 1).play(),
      ]),
    );
  }
  private pose(m: Motion) {
    const { t, run, combo, heavy, roll } = m;
    // Explicit local times also allow frame-exact seeking through every blend.
    for (const a of Object.values(this.actions)) a.enabled = false;
    let left = 1;
    const sample = (name: string, time: number, w: number) => {
      if (!w) return;
      const a = this.actions[name];
      a.enabled = true;
      a.time = Math.min(a.getClip().duration, Math.max(0, time));
      a.setEffectiveWeight(w * left);
      left *= 1 - w;
    };
    sample("Roll", (t - 20) * 1.31, roll);
    sample("TreeChopping_Loop", (t - 18.22) * 0.49, heavy);
    sample("Sword_Regular_Combo", t - 14.18, combo);
    sample("Jump_Land", (t - 13.08) * 1.16, windowed(t, 12.86, 14.22, 0.21));
    sample("Jump_Loop", (t - 6.55) % 2.5, windowed(t, 6.42, 13.16, 0.27));
    sample("Jump_Start", (t - 5.45) * 1.09, windowed(t, 5.18, 6.8, 0.26));
    sample("Sprint_Loop", ((t < 10 ? t - 1.8 : t - 20.8) + 2) % (2 / 3), run);
    sample("Idle_Loop", t % 2.5, 1);
    for (const [bone, q] of this.unposed) bone.quaternion.copy(q);
    this.joints.root.position.z = this.rootZ;
    this.mixer.update(0);
    this.rootZ = this.joints.root.position.z;
    for (const [bone, q] of this.unposed) q.copy(bone.quaternion);
    // The tracking camera absorbs the combo's forward travel. The stage moves
    // underneath both actors to preserve ground contacts.
    this.travel = t < 14.18 ? 0 : t > 17.18 ? 2.342 : this.joints.root.position.z + 0.066;
    this.joints.root.position.z = 0;
  }
  private hold(side: string, center: Vector3, axis: Vector3, weight: number) {
    const sign = side === "l" ? 1 : -1;
    const upper = this.joints[`upperarm_${side}`],
      lower = this.joints[`lowerarm_${side}`],
      hand = this.joints[`hand_${side}`];
    const shoulder = world(upper);
    const x = v(-1, 0, 0).addScaledVector(axis, axis.x).normalize();
    const y = v().crossVectors(axis, x);
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, axis));
    const wrist = center.clone().sub(v(sign * 0.034, 0.073, 0).applyQuaternion(q));
    const elbow = joint(shoulder, wrist, 0.27444, 0.27264, v(sign, -0.72, -0.54), v());
    const a = upper.quaternion.clone(),
      b = lower.quaternion.clone(),
      c = hand.quaternion.clone();
    aim(upper, elbow.sub(shoulder));
    aim(lower, wrist.sub(world(lower)));
    orient(hand, q, 1);
    for (const [bone, initial] of [
      [upper, a],
      [lower, b],
      [hand, c],
    ] as const)
      bone.quaternion.slerp(initial, 1 - weight);
  }
  draw(m: Motion) {
    const { t, height, run, swing, arc, rope, heavy, roll } = m;
    const j = this.joints;
    this.pose(m);
    this.body.position.y =
      height + 0.002 + 0.022 * (m.combo + heavy) + 0.15 * windowed(t, 20.29, 20.65, 0.115);
    this.body.quaternion.identity();

    this.body.position.x = this.origin.x;
    this.body.position.z = this.origin.z;
    const pivot = j.pelvis.localToWorld(v(0, 0.076, 0.007));
    this.body.quaternion.copy(pull(m));
    this.body.position.add(pivot.sub(j.pelvis.localToWorld(v(0, 0.076, 0.007))));
    j.thigh_l.rotateX(rope * (0.45 + 0.54 * arc));
    j.thigh_r.rotateX(-rope * (0.25 + 0.3 * arc));
    j.spine_02.rotateY(0.31 * arc);
    const wind = run + swing + 0.43 * m.jump;
    const down = windowed(t, 13, 13.7, 0.28) + 0.56 * m.combo;
    for (const [name, sign] of [
      ["coat_l", 1],
      ["coat_r", -1],
    ] as const) {
      const phase = t * 3 * pi + (sign * pi) / 2;
      j[name].quaternion.copy(this.rest[name]);
      j[name].rotateX(
        0.014 +
          0.038 * wind +
          0.045 * Math.sin(t * 5 + sign) +
          0.095 * run * Math.sin(phase) +
          0.59 * rope +
          0.61 * windowed(t, 5.44, 6.87, 0.28) +
          0.24 * down -
          0.38 * roll,
      );
      j[name].rotateZ(
        sign * (0.018 + 0.19 * wind + 0.17 * m.jump + 0.046 * Math.sin(phase) + 0.094 * down),
      );
    }
    j.curls.quaternion.copy(this.rest.curls);
    j.curls.rotateX(-0.11 * wind + 0.085 * Math.sin(13 * t) + 0.12 * wind * Math.sin(19 * t));
    j.curls.rotateY(0.11 * Math.sin(8 * t) + 0.14 * arc);
    j.lamp.quaternion.copy(this.rest.lamp);
    j.lamp.rotateX(
      0.39 +
        0.67 * windowed(t, 5.44, 6.87, 0.28) +
        0.14 * Math.sin(t * 5) +
        wind * (0.15 + 0.18 * Math.sin(t * 9.425)),
    );
    j.lamp.rotateZ(0.22 + 0.09 * Math.sin(t * 6));
    const g = this.gear;
    g.show(t);
    const belt = rotation(j.pelvis).multiply(new Quaternion().setFromAxisAngle(v(1, 0, 0), -0.253));
    g.belt(j.pelvis.localToWorld(v(0, 0.076, 0.007)), belt, rope, arc);
    // The library combo leads with the right. Drive the offhand through a
    // counter-cut during the return, then blend back into the turning finish.
    const second = windowed(t, 14.56, 15.28, 0.21);
    const sweep = smooth((t - 14.73) / 0.36);
    const chest = world(j.spine_03);
    if (second) {
      this.hold(
        "l",
        chest
          .clone()
          .add(v(0.37 - 0.71 * sweep, 0.17 - 0.4 * sweep, 0.28 + 0.16 * Math.sin(pi * sweep))),
        v(0.77 - 1.57 * sweep, 0.36 - 0.66 * sweep, 0.52).normalize(),
        second,
      );
    }
    for (const [sign, hand, blade] of [
      [-1, j.hand_r, g.right],
      [1, j.hand_l, g.left],
    ] as const) {
      const q = knifeFrame(sign, edge(sign, m));
      orient(hand, q, (1 - roll) * (1 - (sign < 0 ? m.combo : second)));
      blade.position.copy(hand.localToWorld(v(sign * 0.034, 0.073, 0)));
      blade.quaternion.copy(rotation(hand)).multiply(bladeRotation);
      blade.rotateY(-0.74 * sign);
    }
    if (heavy) {
      const strike = smooth((t - 18.37) / 0.34);
      const recover = smooth((t - 18.98) / 0.55);
      const angle = -0.95 + strike * 2.89 - recover * 0.79;
      const axis = v(-0.18, Math.cos(angle), Math.sin(angle)).normalize();
      const center = chest.add(
        v(-0.104, 0.363 - 0.57 * strike + 0.07 * recover, 0.317 + 0.072 * strike - 0.06 * recover),
      );
      this.hold("r", center.clone().addScaledVector(axis, 0.075), axis, heavy);
      this.hold("l", center.clone().addScaledVector(axis, -0.075), axis, heavy);
      const right = j.hand_r.localToWorld(v(-0.034, 0.073, 0));
      const left = j.hand_l.localToWorld(v(0.034, 0.073, 0));
      g.heavy.position.copy(right).lerp(left, 0.5 * heavy);
      g.heavy.quaternion.setFromUnitVectors(
        up,
        right
          .clone()
          .sub(left)
          .normalize()
          .lerp(axis, 1 - heavy)
          .normalize(),
      );
      g.heavy.rotateY(0.45);
    }
  }
}
