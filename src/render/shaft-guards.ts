import {
  AdditiveBlending,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { random } from "../sim/boxes";
import type { ShaftFight } from "../sim/shaft-fight";
import { type Breed, type Guard, muzzle } from "../sim/shaft-guards";
import { worn } from "../sim/stages";
import { T } from "../sim/tuning";
import { noOutline } from "./look/outfit";
import { Sculpt, tau } from "./look/sculpt";
import { UP } from "./shapes";

const DARK = "#2e2833";
const SHELL = "#d8d2c4";
const BRONZE = "#4f8f84";
const SOFT = new Color(1.9, 0.75, 0.25);

/** A curved plate: part of a ball around the origin. */
function plate(
  s: Sculpt,
  color: string,
  r: [number, number, number],
  at: [number, number, number],
  a0: number,
  a1: number,
  b0: number,
  b1: number,
  rim = "#e9c27a",
) {
  s.grid(10, 6, (u, v) => {
    const a = a0 + (a1 - a0) * u;
    const b = b0 + (b1 - b0) * v;
    const edge = u === 0 || u === 1 || v === 1;
    return [
      [
        at[0] + Math.sin(a) * Math.cos(b) * r[0],
        at[1] + Math.sin(b) * r[1],
        at[2] + Math.cos(a) * Math.cos(b) * r[2],
      ],
      edge ? rim : color,
      0.7 + 0.4 * v + 0.1 * Math.sin(u * 30),
    ];
  });
}

/** A rough block of crystal. */
function block(
  s: Sculpt,
  color: string,
  [x, y, z]: [number, number, number],
  [w, h, d]: [number, number, number],
  rand: () => number,
) {
  const turn = rand() * 3;
  const cut = Array.from({ length: 5 }, () => 0.75 + rand() * 0.4);
  s.grid(5, 3, (u, _v, i, j) => {
    const a = u * tau + turn;
    const k = [0.5, 1, 0.85, 0.2][j] * cut[i % 5];
    return [
      [x + Math.sin(a) * w * k, y + (j / 1.5 - 1) * h, z + Math.cos(a) * d * k],
      color,
      0.7 + 0.15 * j,
    ];
  });
}

interface Model {
  body: Sculpt;
  /** Armour that cracks and hangs loose. */
  armour: Sculpt;
  /** The soft part that shows where to strike. */
  soft: Sculpt;
  limbs?: { s: Sculpt; at: [number, number, number]; side: number }[];
}

function model(breed: Breed): Model {
  const body = new Sculpt();
  const armour = new Sculpt();
  const soft = new Sculpt();
  const rand = random(breed.length * 7);
  if (breed === "spitter") {
    // A thin stalk on three legs with a swollen throat.
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * tau;
      body.sweep(DARK, [
        [0, 1.3, 0, 0.14],
        [Math.sin(a) * 0.7, 1.1, Math.cos(a) * 0.7, 0.12],
        [Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9, 0.03],
      ]);
    }
    body.sweep(
      DARK,
      [
        [0, 1.2, 0, 0.25],
        [0, 1.9, -0.1, 0.2],
        [0, 2.5, 0.1, 0.22],
      ],
      8,
    );
    body.sweep(
      SHELL,
      [
        [0, 2.5, 0, 0.3],
        [0, 2.6, 0.5, 0.26],
        [0, 2.55, 1.1, 0.12],
      ],
      8,
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * tau;
      plate(armour, "#bfe3e0", [0.62, 0.75, 0.62], [0, 1.9, 0], a, a + 1.0, -0.9, 0.9, "#ffffff");
    }
    soft.oval("#fff", [0, 1.9, 0], 0.45, 0.55, 0.45, 10);
    for (let i = -1; i <= 1; i++)
      body.sweep(
        SHELL,
        [
          [i * 0.15, 2.7, 0, 0.07],
          [i * 0.4, 3.3, -0.4, 0],
        ],
        4,
      );
    return { body, armour, soft };
  }
  if (breed === "leaper") {
    // A hard dome over long folded legs and a glowing belly.
    plate(
      armour,
      "#6f6a78",
      [1.7, 1.3, 1.9],
      [0, 1.5, 0],
      -Math.PI,
      Math.PI,
      0.05,
      1.55,
      "#cfc6b4",
    );
    for (let i = 0; i < 5; i++)
      armour.sweep(
        "#cfc6b4",
        [
          [0, 2.7 - Math.abs(i - 2) * 0.12, (i - 2) * 0.6, 0.2],
          [0, 3.3 - Math.abs(i - 2) * 0.2, (i - 2) * 0.7 - 0.2, 0],
        ],
        5,
      );
    body.oval(DARK, [0, 1.5, 0], 1.4, 0.5, 1.6, 10);
    body.oval(SHELL, [0, 1.6, 1.7], 0.5, 0.4, 0.5, 8);
    soft.oval("#fff", [0, 1.15, 0], 1.15, 0.45, 1.3, 10);
    for (const side of [-1, 1])
      for (const z of [-0.9, 0.9]) {
        const big = z < 0 ? 1.5 : 1;
        body.sweep(DARK, [
          [side * 1, 1.5, z, 0.25 * big],
          [side * 1.9, 2.6 * (z < 0 ? 1.1 : 0.8), z * 1.3, 0.2 * big],
          [side * 2.1, 0, z * 1.5, 0.05],
        ]);
      }
    return { body, armour, soft };
  }
  if (breed === "flier") {
    body.sweep(
      DARK,
      [
        [0, 1.2, -2.6, 0.05],
        [0, 1.3, -1, 0.4],
        [0, 1.4, 0.3, 0.7],
        [0, 1.4, 1.4, 0.45],
        [0, 1.2, 2.2, 0.1],
      ],
      8,
    );
    for (let i = 0; i < 4; i++)
      plate(
        armour,
        BRONZE,
        [0.8 - i * 0.1, 0.7, 0.6],
        [0, 1.45, 0.8 - i * 0.7],
        -1.6,
        1.6,
        0.1,
        1.5,
      );
    soft.oval("#fff", [0, 1.05, 0.3], 0.5, 0.4, 0.9, 8);
    const limbs = [-1, 1].map((side) => {
      const s = new Sculpt();
      s.sweep(
        DARK,
        [
          [0, 0, 0.3, 0.15],
          [side * 1.6, 0.4, 0.6, 0.12],
          [side * 3.2, 0.1, -0.4, 0.03],
        ],
        5,
      );
      s.grid(8, 4, (u, v) => {
        const x = side * (0.2 + u * 3);
        const lead = 0.3 + Math.sin(u * 2.6) * 0.5 - u * 0.6;
        const chord = (1.8 - u * 1.3) * (0.8 + 0.2 * Math.cos(u * 18));
        return [
          [x, Math.sin(u * 3) * 0.4 - v * 0.2, lead - v * chord],
          v > 0.9 ? "#f0c890" : "#a8505a",
          0.7 + 0.4 * u,
        ];
      });
      return { s, at: [side * 0.5, 1.6, 0.2] as [number, number, number], side };
    });
    return { body, armour, soft, limbs };
  }
  if (breed === "shell") {
    // Tall on its legs, a great pale shell in front and a bare, glowing back.
    for (const side of [-1, 1])
      body.sweep(
        DARK,
        [
          [side * 0.6, 1.8, -0.2, 0.35],
          [side * 1, 1, 0.1, 0.3],
          [side * 1, 0, -0.1, 0.25],
        ],
        7,
      );
    body.oval(DARK, [0, 2.5, -0.2], 1.1, 1.2, 0.9, 10);
    body.oval(SHELL, [0, 3.7, 0.1], 0.45, 0.4, 0.5, 8);
    plate(armour, "#e6dcc6", [2.3, 2.1, 1.3], [0, 2.2, 0.3], -1.25, 1.25, -0.75, 1.0, "#c99a4a");
    for (let i = -2; i <= 2; i++)
      armour.sweep(
        "#b8a888",
        [
          [i * 0.7, 0.9, 1.2 - Math.abs(i) * 0.15, 0.12],
          [i * 0.8, 2.2, 1.68 - Math.abs(i) * 0.25, 0.16],
          [i * 0.6, 3.6, 1.1 - Math.abs(i) * 0.15, 0.08],
        ],
        5,
      );
    soft.oval("#fff", [0, 2.6, -0.95], 0.7, 0.85, 0.35, 10);
    soft.oval("#fff", [0, 1.45, -0.1], 0.7, 0.3, 0.6, 8);
    soft.oval("#fff", [0, 3.55, -0.6], 0.4, 0.25, 0.35, 8);
    return { body, armour, soft };
  }
  // The brute: a hunched mass under thick, split blocks of salt, with light in the seams.
  for (const side of [-1, 1]) {
    body.sweep(
      DARK,
      [
        [side * 0.8, 1.5, 0, 0.6],
        [side * 1.05, 0.7, 0.1, 0.5],
        [side * 1.1, 0, 0.1, 0.65],
      ],
      7,
    );
    body.sweep(
      DARK,
      [
        [side * 1.4, 2.9, 0.2, 0.55],
        [side * 2.2, 1.8, 0.6, 0.5],
        [side * 2.2, 0.6, 1.1, 0.6],
      ],
      7,
    );
    block(armour, "#b9c0d0", [side * 2.2, 0.7, 1.1], [0.75, 0.7, 0.75], rand);
    block(armour, "#cdd3e0", [side * 1.7, 3.1, 0.1], [0.8, 0.6, 0.8], rand);
  }
  body.oval(DARK, [0, 2.4, 0], 1.5, 1.35, 1.2, 10);
  soft.oval("#fff", [0, 2.45, 0], 1.56, 1.4, 1.26, 12);
  for (let i = 0; i < 22; i++) {
    const b = -0.6 + (i / 22) * 2.1;
    const a = i * 2.4;
    const r = 0.42 + rand() * 0.16;
    block(
      armour,
      i % 2 ? "#d6dbe6" : "#b4bbcc",
      [Math.sin(a) * Math.cos(b) * 1.5, 2.45 + Math.sin(b) * 1.35, Math.cos(a) * Math.cos(b) * 1.2],
      [r, r, r],
      rand,
    );
  }
  for (let i = 0; i < 5; i++)
    armour.sweep(
      "#e4e8f0",
      [
        [(i - 2) * 0.5, 3.5, -0.4, 0.3],
        [(i - 2) * 0.7, 4.6 - Math.abs(i - 2) * 0.3, -0.9, 0],
      ],
      4,
    );
  body.oval(SHELL, [0, 3.0, 1.35], 0.45, 0.4, 0.35, 6);
  return { body, armour, soft };
}

const v = new Vector3();
const w = new Vector3();
const o3 = new Object3D();

/** Body, armour, soft parts and wings of one guard in a single mesh. */
function joined(m: Model) {
  const parts: [BufferGeometry, number][] = [
    [m.body.geometry(), 0],
    [m.armour.geometry(), 1],
    [m.soft.geometry(), 2],
  ];
  for (const { s, at, side } of m.limbs ?? [])
    parts.push([s.geometry().translate(...at), side > 0 ? 3 : 4]);
  return mergeGeometries(
    parts.map(([g, k]) => {
      g.deleteAttribute("uv");
      g.setAttribute(
        "part",
        new Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(k), 1),
      );
      return g;
    }),
  );
}

function hide() {
  const u = {
    hard: { value: new Color() },
    heat: { value: new Color() },
    loose: { value: new Vector3() },
    beat: { value: 0 },
    seam: { value: 0 },
  };
  const material = noOutline(
    new ShaderMaterial({
      vertexColors: true,
      side: DoubleSide,
      uniforms: u,
      vertexShader: `attribute float part; uniform vec3 loose; uniform float beat;
        varying vec3 tint; varying vec3 nrm; varying float kind; varying vec3 toEye; varying vec3 own;
        vec2 turn(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
        void main(){
          vec3 p=position; vec3 n=normal; kind=part; own=position; tint=color;
          if(part==1.){ p*=1.+loose.x*.08; p.xy=turn(p.xy,loose.y)+vec2(loose.x*.35,-loose.x*.25); n.xy=turn(n.xy,loose.y); }
          if(part>2.5){ float side=part<3.5?1.:-1.; vec2 o=vec2(side*.5,1.6); p.xy=turn(p.xy-o,side*beat)+o; n.xy=turn(n.xy,side*beat); }
          nrm=mat3(modelMatrix)*n; toEye=cameraPosition-(modelMatrix*vec4(p,1.)).xyz;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `uniform vec3 hard,heat; uniform float seam; varying vec3 tint; varying vec3 nrm; varying float kind; varying vec3 toEye; varying vec3 own;
        void main(){
          vec3 N=normalize(nrm); if(dot(N,toEye)<0.)N=-N;
          float key=max(0.,dot(N,normalize(vec3(-.5,.7,.3))));
          vec3 c=tint*(vec3(.3,.3,.4)*(.7+.3*N.y)+vec3(1.,.86,.7)*key);
          if(kind>.5&&kind<1.5)c+=hard;
          if(kind>1.5&&kind<2.5)c=heat;
          if(seam>0.){ float s=abs(own.x*.8+own.y*.6-own.z*.5-1.1+sin(own.y*7.)*.08); c=mix(c,vec3(.5,1.3,1.7),seam*(1.-smoothstep(.06,.14,s))); }
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  return { material, u };
}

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
          vec3 c=mix(vec3(1.8,.15,.08),vec3(1.6),step(.5,s.x));
          float a=s.y;
          ${
            shape === 0
              ? `float r=length(l.xz); if(r>1.)discard;
                 float edge=step(.9,r); float k=s.z; float inner=step(k*.92,r)*step(r,k);
                 a=max(max(edge,inner)*.9,a);`
              : shape === 2
                ? `float r=length(q*2.-1.); a*=pow(max(0.,1.-r),2.); c=s.x>1.5?vec3(1.,.39,.05):(s.x>.5?vec3(1.):vec3(1.,.05,.02));`
                : ""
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
  readonly root: Mesh;
  private readonly u: ReturnType<typeof hide>["u"];
  private gone = 0;
  private flinch = 0;
  private sink = 0;
  private spin = 0;

  constructor(
    readonly g: Guard,
    private readonly marks: Marks,
  ) {
    const { material, u } = hide();
    this.u = u;
    this.root = new Mesh(joined(model(g.breed)), material);
    this.root.renderOrder = 4;
    this.root.rotation.order = "YXZ";
  }

  draw(dt: number, time: number, calm: boolean) {
    const { g, root, u } = this;
    if (!g.alive) {
      this.gone += dt * 1.8;
      root.visible = this.gone < 1;
      this.spin += dt * 8;
      root.scale.setScalar(Math.max(0.01, 1 - this.gone));
      root.rotation.y = g.facing + this.spin;
      return;
    }
    const t = time + g.orbit;
    const wind = g.wound;
    const open = g.isOpen;
    if (g.sinceCut < dt * 1.5) this.flinch = 1;
    this.flinch = Math.max(0, this.flinch - dt * 5);
    this.sink += ((open ? 1 : wind * 0.6) - this.sink) * (1 - Math.exp(-10 * dt));
    root.position.copy(g.pos);
    if (g.flies) root.position.y += Math.sin(t * 3) * 0.2 - (open ? 0.5 : 0);
    const wide = 1 + this.sink * 0.08 + this.flinch * 0.1;
    root.scale.set(wide, 1 - this.sink * 0.18 + Math.sin(t * 2.5) * 0.03, 1 + this.sink * 0.08);
    root.rotation.set(
      g.mood === "attack" ? 0.3 : open ? 0.25 : -wind * 0.2,
      g.facing,
      g.doing === "shake" && !calm
        ? Math.sin(t * 50) * 0.25 * (wind || 1)
        : g.mood === "stagger"
          ? Math.sin(t * 9) * 0.15
          : 0,
    );
    u.beat.value = open ? -0.7 : g.mood === "attack" ? 0.9 : Math.sin(t * 9) * 0.55 + wind * 0.5;
    // Cracked armour glows along its seams; loose armour hangs off and rattles.
    const stage = g.stage;
    const k = worn(g);
    if (g.sinceBlocked < 0.2) u.hard.value.setRGB(0.6, 0.6, 0.7);
    else if (stage === "whole") u.hard.value.setRGB(0.04, 0.04, 0.04);
    else u.hard.value.setRGB(0.14 + k * 0.16, 0.05 + k * 0.06, 0.02);
    // An open seam shows in the same blue as on armour outside.
    u.seam.value = g.seam ? 1 : 0;
    const loose = stage === "loose" ? 1 : stage === "cracked" ? 0.25 : 0;
    u.loose.value.set(loose, loose * (0.22 + (calm ? 0 : Math.sin(t * 13) * 0.05)), 0);
    u.heat.value
      .copy(SOFT)
      .multiplyScalar((open ? 1.5 : 0.8) + this.flinch + 0.15 * Math.sin(t * 5));

    o3.position.copy(g.box.pos);
    o3.quaternion.identity();
    o3.scale.setScalar(3 + g.box.half.x * 1.5 + wind * 2);
    this.marks.glows.add(
      wind > 0 ? (g.isSet ? 1 : 0) : 2,
      wind > 0 ? 0.2 + wind * 0.4 : open ? 0.3 : 0.15,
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
        if (g.mood === "windup")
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

  draw(dt: number, time: number) {
    for (const s of this.all) s.mesh.count = 0;
    for (const l of this.looks) l.draw(dt, time, this.isCalm);
    let i = 0;
    for (const s of this.fight.spits) {
      if (i >= 16) break;
      if (s.isLob) this.looks.find((l) => l.g === s.by)?.lobbed(s.at, s.life / T.shaft.crust.lob);
      o3.position.copy(s.pos);
      o3.quaternion.setFromUnitVectors(UP, v.copy(s.vel).normalize());
      if (s.isLob) o3.scale.setScalar(2.4);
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
