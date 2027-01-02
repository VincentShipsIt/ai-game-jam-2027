import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Points,
  PointsMaterial,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Inside } from "../sim/inside";
import { BUD, MOUTH, OUTLET, PASSAGE, type Pillar, ROOM } from "../sim/shaft";
import type { ShaftFight } from "../sim/shaft-fight";
import { T } from "../sim/tuning";
import { Debris } from "./effects";
import { halo } from "./look/coast";
import type { Gap } from "./look/country";
import { type Point, paint, Sculpt, tau } from "./look/sculpt";
import { SaltLedges } from "./look/shaft-salt";
import { around, GATE, GOLD_AT, grow, SKIN, wave } from "./look/shaft-stone";
import { noise } from "./look/tide";
import { GuardLooks } from "./shaft-guards";
import { glow } from "./shapes";

const { half: W, front: F, back: B, floor: G, roof: R } = ROOM;
const DEEP = (F - B) / 2;
const f1 = (v: number) => `(${v.toFixed(1)})`;
/** How thick the walls are between the room and the halls around it. */
const HIDE = SKIN + 3;
const THROAT = new CatmullRomCurve3([new Vector3(0, GATE, B - 1), ...PASSAGE.slice(1)]);
const throat = THROAT.getSpacedPoints(24);
/** The stretch the shaft takes out of the hall. */
export const GAP: Gap = {
  front: F + HIDE - 1,
  back: B - HIDE + 1,
  // The roof arches over the passage and comes down again behind it.
  lift: (z) => 0.75 * Math.max(0, Math.min(1, (z - (B - 70)) / 40)),
  walls() {
    const s = new Sculpt();
    hide(s, F + HIDE, 1, G + 9, MOUTH.half + 2.5, 14);
    hide(s, B - HIDE, -1, GATE, OUTLET.half + 2.5, 10.5);
    return s.geometry();
  },
};

const vec = (v: Vector3) => `vec3(${f1(v.x)},${f1(v.y)},${f1(v.z)})`;
/** Stone, bone and salt of the shaft. Its light is its own: gold from the top, cool from below. */
function stone(time: { value: number }, seen: { value: Vector3 }) {
  return new ShaderMaterial({
    side: DoubleSide,
    vertexColors: true,
    uniforms: { time, glow: { value: 1 }, seen },
    vertexShader: `varying vec3 at; varying vec3 nrm; varying vec3 tint;
      void main(){ at=position; nrm=normal; tint=color; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 at; varying vec3 nrm; varying vec3 tint; uniform float time,glow; uniform vec3 seen; ${noise}
    void main(){
      vec3 eye=cameraPosition-at; float far=length(eye); eye/=far;
      // What still comes between the lens and the hunter thins out, in this same pass.
      vec3 axis=seen-cameraPosition; float len=length(axis); axis/=max(len,.01);
      float along=-dot(eye,axis)*far;
      if(along<len-1.2&&at.y>seen.y-1.){
        float off=length(eye*far+axis*along);
        float keep=smoothstep(.7,1.8,off);
        float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
        if(keep*.85+.15<grain)discard;
      }
      vec3 N=normalize(nrm); if(dot(N,eye)<0.)N=-N;
      vec3 an=abs(N);
      vec2 q=an.y>.65?at.xz:(an.x>an.z?at.zy:at.xy);
      float grain=n(q*.4)*.55+n(q*1.6)*.3+n(q*5.)*.15;
      float strata=smoothstep(.35,.65,n(vec2(q.x*.12,at.y*1.1+grain*2.5)));
      vec3 base=tint*(.65+.6*grain);
      float top=smoothstep(.6,.85,N.y);
      base*=mix(.8+.35*strata,1.,top);
      if(top>0.){
        vec2 cell=at.xz*.38+grain*.5; vec2 id=floor(cell); float d1=8.,d2=8.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 k=id+vec2(float(i),float(j));
          float d=length(k+.15+.7*vec2(h(k),h(k+31.))-cell);
          d2=min(d2,max(d1,d)); d1=min(d1,d);
        }
        base*=mix(1.,.7+.3*smoothstep(.0,.07,d2-d1)+.15*(1.-d1),top);
      }
      vec3 toGold=${vec(GOLD_AT)}-at; float d=length(toGold); vec3 L=toGold/d;
      float gold=max(0.,dot(N,L)*.8+.2)*glow*(1.3/(1.+d*d*.0016));
      vec3 key=normalize(vec3(-.45,.8,.4));
      float sky=max(0.,dot(N,key));
      float up=smoothstep(${f1(G)},${f1(R)},at.y);
      vec3 light=vec3(.10,.12,.2)*(.65+.35*N.y)+vec3(.32,.36,.5)*sky*(.6+.6*up)+vec3(1.,.6,.25)*gold;
      light+=vec3(.05,.07,.12)*max(0.,-N.y);
      vec3 c=base*light;
      float rimL=pow(1.-max(0.,dot(N,eye)),3.);
      c+=vec3(1.,.62,.3)*rimL*.12*up*glow;
      c=mix(c,mix(vec3(.035,.04,.075),vec3(.16,.09,.08),up),(1.-exp(-far*far*.00012))*.8);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
}

function skin(time: { value: number }) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { time },
    vertexShader: `varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `varying vec3 p; uniform float time; ${noise}
    void main(){
      vec2 u=vec2((p.x+p.z)*.11,p.y*.13);
      u+=vec2(n(u*.8),n(u*.7+9.))*1.6;
      float vein=abs(n(u*1.3)-.5);
      float fine=abs(n(u*3.1)-.5);
      float up=smoothstep(${f1(G)},${f1(R)},p.y);
      vec3 c=mix(vec3(.03,.035,.07),vec3(.2,.06,.09),up*(.4+n(u*.6)));
      c*=.5+.5*smoothstep(.0,.14,vein);
      c*=.75+.25*smoothstep(.0,.1,fine);
      float run=smoothstep(.6,.85,n(vec2(u.x*3.,p.y*.04)))*smoothstep(.35,.7,n(u*2.));
      c=mix(c,vec3(.22,.24,.3)*(.5+.7*up),run*.5);
      float pulse=pow(.5+.5*sin(time*2.4-p.y*.08),6.);
      float gold=exp(-distance(p,vec3(${f1(GOLD_AT.x)},${f1(GOLD_AT.y)},${f1(GOLD_AT.z)}))*.05);
      c+=vec3(1.,.52,.18)*gold*.6*(.45+.55*(1.-smoothstep(.0,.12,vein)))*(.8+.3*pulse);
      float d=distance(p,cameraPosition);
      c=mix(c,vec3(.07,.07,.12),1.-exp(-d*d*.00005));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
}

/** A wall of flesh across the vault, with one opening. `out` is the side it faces. */
function hide(s: Sculpt, z: number, out: number, cy: number, rx: number, ry: number) {
  s.grid(48, 10, (u, v) => {
    const a = u * tau;
    const sx = Math.sin(a);
    const sy = Math.cos(a);
    const far = 1 / Math.hypot(sx / 66, sy / (out < 0 && sy > 0 ? 90 : 60));
    const k = v ** 1.6;
    const x = sx * (rx + (far - rx) * k);
    const y = cy + sy * (ry + (far - ry) * k) - cy * k;
    const fold = Math.sin(a * 11 + v * 3) * 0.5 + wave(x * 0.15, y * 0.15);
    const bulge = Math.sin(v * Math.PI) * 2.5 + fold * 1.2 * Math.min(1, v * 4);
    return [[x, y, z + out * (bulge - (v === 0 ? 3 : 0))], "#fff"];
  });
}

/** Leaves the openings of the way in and the way out in a shell around the room. */
function pierce(g: BufferGeometry) {
  const p = g.attributes.position;
  const index = g.index!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
    const y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    const z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
    const mouth =
      z > F && Math.hypot(x / (MOUTH.half + 2.5), (y - G - 6) / (MOUTH.top - G - 3)) < 1;
    const outlet = z < B && Math.hypot(x / (OUTLET.half + 2.5), (y - GATE) / 10.5) < 1;
    if (!mouth && !outlet) kept.push(a, b, c);
  }
  g.setIndex(kept);
  return g;
}

function pillarGeometry(long: number, seed: number) {
  const s = new Sculpt();
  const rand = random(seed);
  const spike = (x: number, z: number, r: number, l: number, y0: number) =>
    s.loft(
      "#f2f5fa",
      [
        [y0 - l, 0, 0, x, z],
        [y0 - l * 0.6, r * 0.55, r * 0.55, x, z],
        [y0 - l * 0.25, r, r, x, z],
        [y0 - 0.9, r * 0.8, r * 0.8, x, z],
        [y0, r * 0.3, r * 0.3, x, z],
      ],
      7,
    );
  spike(0, 0, 1.35, long, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * tau + rand();
    spike(
      Math.sin(a) * 0.9,
      Math.cos(a) * 0.9,
      0.5 + rand() * 0.3,
      long * (0.3 + rand() * 0.4),
      -0.8,
    );
  }
  return s.geometry();
}

const o3 = new Object3D();

export class ShaftLook {
  private readonly time = { value: 0 };
  private readonly stone: ShaderMaterial;
  private readonly crusts: SaltLedges;
  private readonly seen = { value: new Vector3() };
  private readonly pillars: InstancedMesh;
  private readonly necks: InstancedMesh;
  /** The scenery of the halls around the shaft. */
  private readonly outside = new Group();
  private readonly mouth: Mesh;
  private readonly outlet: Mesh;
  private readonly beam: ShaderMaterial;
  private readonly fire = halo(glow(), 40, "#ffb347");
  private readonly light = new PointLight("#ffb45a", 250, 70, 1.4);
  private readonly motes: Points;
  private readonly chips = new Debris(160, "#c9cfdb", 20);
  readonly guards: GuardLooks;
  private readonly group = new Group();
  private shut = 0;
  private opened = 0;
  private readonly isCalm =
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  constructor(
    scene: Scene,
    private readonly fight: ShaftFight,
    detail: boolean,
  ) {
    for (const o of [...scene.children])
      if (!("isLight" in o) && o.type !== "Object3D") this.outside.add(o);
    scene.add(this.outside);
    const shell = new Sculpt();
    shell.grid(96, 40, (u, v) => [around(u * tau, G - 6 + v * (R + 28 - G), SKIN + 1.5), "#fff"]);
    this.group.add(new Mesh(pierce(shell.geometry()), skin(this.time)));

    this.stone = stone(this.time, this.seen);
    const mesh = new Mesh(grow(fight.shaft).geometry(), this.stone);
    mesh.castShadow = false;
    this.group.add(mesh);

    // The passage down to the heart.
    const tube = new Sculpt();
    const curve = THROAT;
    const pts = throat;
    tube.grid(20, 24, (u, v, _i, k) => {
      const dir = curve.getTangentAt(v);
      const up = new Vector3(1, 0, 0).cross(dir).normalize();
      const r = 11.5 + Math.sin(k * 1.6) * 0.7;
      const q = pts[k].clone().addScaledVector(up, Math.cos(u * tau) * r);
      q.x += Math.sin(u * tau) * r;
      return [q.toArray() as Point, k % 3 ? "#7a5046" : "#a07a60", 1];
    });
    const passage = tube.mesh(
      new MeshStandardMaterial({
        vertexColors: true,
        side: DoubleSide,
        emissive: "#24140a",
        roughness: 0.9,
      }),
    );
    passage.castShadow = false;
    this.group.add(passage);

    const fold = (rx: number, ry: number) => {
      const s = new Sculpt();
      s.grid(24, 6, (u, v) => {
        const a = u * tau;
        return [
          [Math.sin(a) * rx * v, Math.cos(a) * ry * v, Math.sin(a * 8) * 0.5 * v + (1 - v) * 1.5],
          v < 0.5 ? "#8a4c55" : "#5e3640",
          0.8 + 0.3 * Math.sin(a * 8),
        ];
      });
      const f = s.mesh(paint());
      f.castShadow = false;
      this.group.add(f);
      return f;
    };
    this.mouth = fold(MOUTH.half + 4, 17);
    this.mouth.position.set(0, G + 10, F + 2.5);
    this.outlet = fold(OUTLET.half + 4, 12);
    this.outlet.position.set(0, GATE, B - 2.5);

    this.crusts = new SaltLedges(fight.shaft.crusts, fight.shaft, this.isCalm);
    this.group.add(this.crusts.mesh);

    const ice = new MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.35,
      emissive: "#39414f",
      side: DoubleSide,
    });
    const neckMat = new MeshBasicMaterial({ color: new Color(2.2, 1.5, 0.7) });
    const many = fight.shaft.pillars.length;
    this.pillars = new InstancedMesh(pillarGeometry(8, 3), ice, many);
    this.necks = new InstancedMesh(
      new CylinderGeometry(0.55, 0.75, 0.7, 8).translate(0, -0.5, 0),
      neckMat,
      many,
    );
    this.pillars.frustumCulled = this.necks.frustumCulled = false;
    this.group.add(this.pillars, this.necks);

    // Gold light falls from the top through the whole height.
    this.beam = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { time: this.time, strength: { value: 1 } },
      vertexShader: `varying vec2 q; varying float rim; varying float far;
        void main(){ q=uv; vec4 p=modelViewMatrix*vec4(position,1.); rim=abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz))); far=length(p.xyz); gl_Position=projectionMatrix*p; }`,
      fragmentShader: `varying vec2 q; varying float rim; varying float far; uniform float time,strength; ${noise}
        void main(){
          float band=.6+.4*n(vec2(q.x*30.,q.y*3.+time*.25));
          float a=(.1+pow(q.y,1.8))*band*smoothstep(.0,.8,rim)*smoothstep(10.,40.,far)*strength*.35;
          gl_FragColor=vec4(vec3(1.,.66,.28)*a,a);
        }`,
    });
    const tall = R + 12 - G;
    const beam = new Mesh(new CylinderGeometry(4, 9, tall, 32, 1, true), this.beam);
    beam.position.set(BUD.x, G + tall / 2, BUD.z + 6);
    beam.rotation.x = -0.1;
    const core = halo(glow(), 14, "#ffe0a0");
    core.material.color.multiplyScalar(1.3);
    this.fire.add(core);
    core.scale.setScalar(0.4);
    this.fire.position.copy(GOLD_AT);
    this.light.position.set(BUD.x, BUD.y + 4, BUD.z + 8);
    this.group.add(beam, this.fire);
    // Beside the group, so that hiding the shaft leaves the number of lights as it is.
    if (detail) scene.add(this.light);

    const rand = random(8);
    const dust = new Float32Array(500 * 3);
    for (let i = 0; i < 500; i++)
      dust.set([(rand() - 0.5) * W * 2, G + rand() * (R - G), B + rand() * DEEP * 2], i * 3);
    this.motes = new Points(
      new BufferGeometry().setAttribute("position", new BufferAttribute(dust, 3)),
      new PointsMaterial({
        map: glow(),
        color: "#ffd28a",
        size: 0.35,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.group.add(this.motes, this.chips.mesh);
    scene.add(this.group);
    this.guards = new GuardLooks(fight);
    this.group.add(this.guards.group);
  }

  /** Scenery added later that belongs to the other halls. */
  elsewhere(o: Object3D) {
    this.outside.add(o);
  }
  /** Whether the walls hide everything outside. */
  get isClosed() {
    return !this.outside.visible;
  }
  /**
   * Draws everything once, also what only shows later, so that no shader is built in the middle
   * of the fight or on the way out.
   */
  warm(scene: Scene, draw: () => void) {
    const kept: [Object3D, boolean, boolean][] = [];
    scene.traverse((o) => {
      kept.push([o, o.visible, o.frustumCulled]);
      o.visible = true;
      o.frustumCulled = false;
    });
    draw();
    this.outside.visible = false;
    draw();
    for (const [o, visible, culled] of kept) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  }

  burst(at: Vector3, count: number, speed = 9, size = 0.18) {
    this.chips.burst(at, count, speed, size * 0.6, 1);
  }

  draw(hall: Inside, me: Fighter, eye: Vector3, dt: number, time: number) {
    const { shaft } = this.fight;
    this.time.value = time;
    const S = T.inside.salt;
    this.crusts.draw(time);
    this.seen.value.set(me.pos.x, me.pos.y + 1.2, me.pos.z);

    shaft.pillars.forEach((p: Pillar, i) => {
      const grows = p.state === "gone" ? Math.max(0, 1 - (S.back - p.clock) / 3) : 1;
      o3.position.set(p.home.x, p.state === "falls" ? p.tip + p.long : p.home.y, p.home.z);
      if (p.state === "trembles" && !this.isCalm) o3.position.x += Math.sin(time * 70) * 0.12;
      o3.rotation.set(0, i * 1.7, 0);
      o3.scale.set(grows, (grows * p.long) / 8, grows);
      o3.updateMatrix();
      this.pillars.setMatrixAt(i, o3.matrix);
      if (p.state !== "hangs" && p.state !== "trembles") o3.matrix.makeScale(0, 0, 0);
      this.necks.setMatrixAt(i, o3.matrix);
    });
    this.pillars.instanceMatrix.needsUpdate = this.necks.instanceMatrix.needsUpdate = true;

    this.shut += ((shaft.mouth.isThere ? 1 : 0) - this.shut) * (1 - Math.exp(-5 * dt));
    this.mouth.visible = this.shut > 0.02;
    this.mouth.scale.set(1, Math.max(0.01, this.shut), 1);
    this.opened += ((hall.buds[1].open ? 1 : 0) - this.opened) * (1 - Math.exp(-2 * dt));
    this.outlet.visible = this.opened < 0.98;
    this.outlet.scale.set(1 + this.opened * 0.2, Math.max(0.01, 1 - this.opened), 1);

    const open = hall.buds[1].open ? 1 : 0;
    this.beam.uniforms.strength.value = 0.8 + open * 0.6;
    this.stone.uniforms.glow.value = 1 + open * 0.3;
    // Bright from afar, gentle up close.
    const far = Math.min(1, Math.max(0.15, (eye.distanceTo(GOLD_AT) - 8) / 40));
    this.fire.material.opacity = (0.7 + open * 0.2 + Math.sin(time * 2.4) * 0.05) * far;
    (this.fire.children[0] as typeof this.fire).material.opacity = far;
    this.motes.position.y = this.isCalm ? 0 : Math.sin(time * 0.3) * 1.5;
    this.chips.update(dt, eye);
    // With both ways shut, nothing of the other halls can be seen from in here.
    // Through the open way out only the passage shows, until you are in it.
    this.outside.visible = !(
      this.fight.isOn &&
      this.shut > 0.9 &&
      !(this.fight.isCarried(me) && me.pos.z < B + 6)
    );
    this.group.visible = hall.area < 2 || me.pos.z > B - 80;
    this.guards.group.visible = hall.area < 2;
    if (hall.area < 2) this.guards.draw(dt, time);
  }
}
