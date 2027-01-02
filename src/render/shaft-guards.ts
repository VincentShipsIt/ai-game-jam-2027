import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import type { ShaftFight } from "../sim/shaft-fight";
import { type Guard, muzzle, placeUnder } from "../sim/shaft-guards";
import { worn } from "../sim/stages";
import { T } from "../sim/tuning";
import { BODIES, type GuardBody, type Pose, type Wear } from "./look/shaft-bodies";
import { UP } from "./shapes";

const v = new Vector3();
const w = new Vector3();
const o3 = new Object3D();

/** Many marks of one shape in one draw. */
class Signs {
  readonly mesh: InstancedMesh;
  private readonly data: InstancedBufferAttribute;
  constructor(geo: BufferGeometry, shape: number, count = 24) {
    this.data = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    geo.setAttribute("sign", this.data);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      vertexShader: `attribute vec4 sign; varying vec4 s; varying vec2 q; varying vec3 l;
        void main(){ s=sign; q=uv; l=position;
          ${
            shape === 2
              ? `vec4 c=viewMatrix*instanceMatrix*vec4(0.,0.,0.,1.); c.xy+=position.xy*length(instanceMatrix[0].xyz); gl_Position=projectionMatrix*c;`
              : `gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);`
          } }`,
      fragmentShader: `varying vec4 s; varying vec2 q; varying vec3 l;
        void main(){
          vec3 c=s.x>1.5?vec3(1.8,1.2,.4):mix(vec3(1.8,.15,.08),vec3(1.6),step(.5,s.x));
          float a=s.y;
          ${
            shape === 0
              ? `float r=length(l.xz); if(r>1.)discard;
                 float edge=step(.9,r); float k=s.z; float inner=step(k*.92,r)*step(r,k);
                 a=max(max(edge,inner)*.9,a);`
              : shape === 2
                ? `float r=length(q*2.-1.); a*=pow(max(0.,1.-r),2.); c=s.x>1.5?vec3(1.,.39,.05):(s.x>.5?vec3(1.):vec3(1.,.05,.02));`
                : `if(s.x>1.5)a*=(1.-q.y)*(1.-q.y);`
          }
          gl_FragColor=vec4(c,a);
          #include <colorspace_fragment>
        }`,
      blending: shape === 2 ? AdditiveBlending : NormalBlending,
    });
    this.mesh = new InstancedMesh(geo, material, count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.count = 0;
  }
  add(kind: number, alpha: number, k = 0) {
    const i = this.mesh.count;
    if (i >= this.data.count) return;
    o3.updateMatrix();
    this.mesh.setMatrixAt(i, o3.matrix);
    this.data.setXYZW(i, kind, alpha, k, 0);
    this.mesh.count++;
  }
  done() {
    this.mesh.visible = this.mesh.count > 0;
    if (!this.mesh.visible) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.data.needsUpdate = true;
  }
}

interface Marks {
  discs: Signs;
  lanes: Signs;
  strips: Signs;
  glows: Signs;
}

class GuardLook {
  readonly root: Object3D;
  private readonly body: GuardBody;
  private readonly pose: Pose = {
    time: 0,
    wind: 0,
    sink: 0,
    flinch: 0,
    lean: 0,
    roll: 0,
    flutter: 0,
    strikes: false,
    gone: 0,
  };
  private readonly wear: Wear = {
    stage: "whole",
    worn: 0,
    open: false,
    seam: false,
    blocked: false,
    lit: 0,
    calm: false,
  };

  constructor(
    readonly g: Guard,
    private readonly marks: Marks,
  ) {
    this.body = BODIES[g.breed](g.box.half);
    this.root = this.body.root;
  }

  draw(dt: number, time: number, calm: boolean, lit: number) {
    const { g, root, pose, wear } = this;
    if (!g.alive) {
      pose.gone = Math.min(1, pose.gone + dt * 1.8);
      root.visible = pose.gone < 1;
      if (root.visible) this.body.pose(pose, wear);
      return;
    }
    const t = time + g.orbit;
    const wind = g.wound;
    const open = g.isOpen;
    pose.time = t;
    pose.wind = wind;
    pose.flinch = g.sinceCut < dt * 1.5 ? 1 : Math.max(0, pose.flinch - dt * 5);
    pose.sink += ((open ? 1 : wind * 0.6) - pose.sink) * (1 - Math.exp(-10 * dt));
    pose.strikes = g.mood === "attack";
    pose.flutter = g.slip >= 0 ? 1 : 0;
    pose.lean = pose.strikes ? 0.3 : open ? 0.25 : -wind * 0.2;
    // It banks into the slip.
    const bank =
      g.slip >= 0 ? Math.sign(g.aside.x * Math.cos(g.facing) - g.aside.z * Math.sin(g.facing)) : 0;
    pose.roll =
      g.doing === "shake" && !calm
        ? Math.sin(t * 50) * 0.25 * (wind || 1)
        : g.mood === "stagger"
          ? Math.sin(t * 9) * 0.15
          : -bank * 0.5;
    wear.stage = g.stage;
    wear.worn = worn(g);
    wear.open = open;
    wear.seam = g.seam;
    wear.blocked = g.sinceBlocked < 0.2;
    wear.lit = lit;
    wear.calm = calm;
    root.position.copy(g.pos);
    if (g.flies) root.position.y += Math.sin(t * 3) * 0.2 - (open ? 0.5 : 0);
    root.rotation.y = g.facing;
    this.body.pose(pose, wear);

    o3.position.copy(g.box.pos);
    o3.quaternion.identity();
    o3.scale.setScalar(3 + g.box.half.x * 1.5 + wind * 2 + lit * 6 + (g.flies ? 4 : 0));
    this.marks.glows.add(
      wind > 0 ? (g.isSet ? 1 : 0) : 2,
      wind > 0 ? 0.2 + wind * 0.4 : (open ? 0.3 : g.flies ? 0.4 : 0.15) + lit * 0.5,
    );
    this.warn(time);
  }

  private mark(at: Vector3, r: number, k: number, set: boolean) {
    o3.position.set(at.x, at.y + 0.12, at.z);
    o3.quaternion.identity();
    o3.scale.setScalar(r);
    this.marks.discs.add(set ? 1 : 0, 0.12, 0.15 + 0.85 * k);
  }
  private line(from: Vector3, to: Vector3, r: number, opacity: number) {
    o3.position.copy(from);
    v.subVectors(to, from);
    const d = v.length();
    o3.quaternion.setFromUnitVectors(UP, v.divideScalar(d || 1));
    o3.scale.set(r, d, r);
    this.marks.lanes.add(this.g.isSet ? 1 : 0, opacity);
  }
  private warn(time: number) {
    const { g } = this;
    if (!g.isComing) return;
    const k = g.mood === "attack" ? 1 : g.wound;
    const S = T.shaft;
    switch (g.breed) {
      case "spitter":
        if (g.mood === "windup")
          this.line(muzzle(g, g.aim, w), g.aim, g.isSet ? 0.08 : 0.05, 0.35 + k * 0.4);
        break;
      case "leaper":
        this.mark(g.aim, S.leaper.radius, g.mood === "attack" ? 1 : k * 0.8, g.isSet);
        break;
      case "crust":
        if (g.doing === "quake")
          this.mark(g.aim, S.crust.radius, g.mood === "attack" ? 1 : k * 0.8, g.isSet);
        else if (g.mood === "windup")
          this.mark(g.aim, g.doing === "lob" ? 3.5 : S.crust.radius, k, g.isSet);
        break;
      case "flier":
        if (g.doing === "shake") this.mark(g.box.pos, 4.5, k, g.isSet);
        else if (g.mood === "windup")
          this.line(g.box.pos, w.copy(g.aim).setY(g.aim.y + 1.3), 0.3 + k * 0.9, 0.06 + k * 0.1);
        break;
      case "shell":
        if (g.mood === "windup") {
          o3.position.set(g.pos.x, g.pos.y + 0.12, g.pos.z);
          o3.quaternion.setFromAxisAngle(UP, g.facing);
          o3.scale.set(S.shell.radius * 2, 1, S.shell.dash * S.shell.rush + 1.8 + S.shell.radius);
          this.marks.strips.add(g.isSet ? 1 : 0, 0.2 + k * 0.3 + Math.sin(time * 20) * 0.05);
        }
        break;
    }
  }
  /** A thrown lump of salt keeps its mark until it lands. */
  lobbed(at: Vector3, left: number) {
    this.mark(at, 3.5, 1 - left * 0.5, true);
  }
}

export class GuardLooks {
  readonly group = new Group();
  private readonly looks: GuardLook[];
  private shown: Guard | null = null;
  private lit = 0;
  private readonly spits: InstancedMesh;
  private readonly marks: Marks = {
    discs: new Signs(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), 0),
    lanes: new Signs(new CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0), 1),
    strips: new Signs(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), 1),
    glows: new Signs(new PlaneGeometry(1, 1), 2),
  };
  private readonly all = Object.values(this.marks) as Signs[];
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(private readonly fight: ShaftFight) {
    this.looks = fight.guards.map((g) => new GuardLook(g, this.marks));
    for (const l of this.looks) this.group.add(l.root);
    for (const s of this.all) this.group.add(s.mesh);
    this.spits = new InstancedMesh(
      new IcosahedronGeometry(0.5, 1),
      new MeshBasicMaterial({ color: new Color(2.4, 1.2, 0.6), fog: false }),
      16,
    );
    this.spits.frustumCulled = false;
    this.group.add(this.spits);
  }

  /** A column of light and a ring on the ledge of the next guard. */
  private beacon(g: Guard) {
    const place = g.flies ? null : placeUnder(this.fight.shaft, g.pos);
    const y = place ? place.top : g.pos.y;
    o3.position.set(g.pos.x, y, g.pos.z);
    o3.quaternion.identity();
    o3.scale.set(1.2, 24, 1.2);
    this.marks.lanes.add(2, 0.22 * this.lit);
    if (!place) return;
    o3.position.y = y + 0.15;
    o3.scale.setScalar(Math.min(7, (place.x1 - place.x0) / 2, (place.z1 - place.z0) / 2 + 1));
    this.marks.discs.add(2, 0.3 * this.lit, 0.6);
  }

  draw(dt: number, time: number) {
    for (const s of this.all) s.mesh.count = 0;
    const herald = this.fight.herald;
    // Quick to light and a little slower to fade.
    if (herald) {
      this.shown = herald.guard;
      this.lit = Math.min(1, this.lit + dt * 10);
    } else this.lit = Math.max(0, this.lit - dt * 4);
    for (const l of this.looks) l.draw(dt, time, this.isCalm, l.g === this.shown ? this.lit : 0);
    if (this.lit > 0 && this.shown?.alive) this.beacon(this.shown);
    let i = 0;
    for (const s of this.fight.spits) {
      if (i >= 16) break;
      if (s.isLob) this.looks.find((l) => l.g === s.by)?.lobbed(s.at, s.life / T.shaft.crust.lob);
      o3.position.copy(s.pos);
      o3.quaternion.setFromUnitVectors(UP, v.copy(s.vel).normalize());
      if (s.isLob) o3.scale.setScalar(1.5);
      else o3.scale.set(0.8, 2.2, 0.8);
      o3.updateMatrix();
      this.spits.setMatrixAt(i++, o3.matrix);
    }
    this.spits.count = i;
    this.spits.visible = i > 0;
    if (i > 0) this.spits.instanceMatrix.needsUpdate = true;
    for (const s of this.all) s.done();
  }
}
