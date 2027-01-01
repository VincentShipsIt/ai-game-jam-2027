import {
  AdditiveBlending,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { type Box, random } from "../../sim/boxes";
import type { Giant, Plate } from "../../sim/giant";
import type { Debris } from "../effects";
import { weather } from "../storm";
import { coastRadius } from "./coast";
import { Sculpt, tau } from "./sculpt";

/** Water draining from a lifted foot. Start inside the stone, then fall in
 * world space, separating into strands that trail behind the moving foot. */
function runoff(foot: Box, seed: number) {
  const rand = random(seed),
    s = new Sculpt();
  for (let i = 0; i < 42; i++) {
    const a = ((i + rand()) / 42) * tau;
    const r = coastRadius(a, 3.4) * (0.78 + rand() * 0.16);
    const span = 0.038 + rand() ** 2 * 0.19;
    s.grid(2, 7, (u, v) => {
      const angle = a + span * (u - 0.5) * (1 + v);
      return [
        [Math.sin(angle) * r * foot.half.x, -foot.half.y * 0.56, Math.cos(angle) * r * foot.half.z],
        "#ffffff",
      ];
    });
  }
  const mesh = s.mesh(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      forceSinglePass: true,
      side: DoubleSide,
      uniforms: {
        time: { value: 0 },
        grain: { value: weather },
        drift: { value: new Vector3() },
        strength: { value: 0 },
      },
      vertexShader: `varying vec2 q; varying float seed,fade;uniform float time,strength;uniform vec3 drift;
    void main(){
      q=uv;
      seed=position.x+.27*position.z;
      vec3 p=(modelMatrix*vec4(position,1.)).xyz;
      float drop=(p.y+.14)*q.y;
      p.y-=drop;
      p.xz+=drop*(drift.xz+vec2(-.085,.024)+.034*sin(vec2(1.,1.4)*drop-time*4.+seed));
      fade=strength*smoothstep(1.7,6.,distance(p,cameraPosition));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
      fragmentShader: `varying vec2 q;varying float seed,fade;uniform float time;uniform sampler2D grain;
    void main(){
      vec2 p=vec2(seed*9.,sqrt(q.y)*6.-time*6.);
      float drops=texture2D(grain,p/256.).r*.67+texture2D(grain,p/85.).b*.33;
      float spray=texture2D(grain,vec2(seed*14.,q.y*25.-time*23.)/256.).b;
      float a=fade*smoothstep(.26+q.y*.19,.68,drops+.42*(spray-.5))*(1.-abs(q.x*2.-1.));
      a*=.98*(1.-smoothstep(.72,1.02,q.y+.12*(spray-.5)));
      gl_FragColor=vec4(mix(vec3(.23,.36,.53),vec3(1.31,1.4,1.5),drops),a);
      #include <colorspace_fragment>
    }`,
    }),
  );
  mesh.castShadow = mesh.frustumCulled = mesh.visible = false;
  return { foot, mesh, liftedAt: 0 };
}

function seam(plate: Plate) {
  const strip = new Sculpt();
  const h = plate.box.half;
  for (const band of [-h.y, 0])
    strip.grid(80, 1, (u, v) => {
      const a = u * tau,
        r = coastRadius(a, 6) * h.x;
      const x = Math.abs(Math.tan(a - Math.round(a / (tau / 4)) * (tau / 4)));
      const notch = 1.6 * Math.min(1, x * 4) - 1.2 * x * x - 0.55 + 0.11 * Math.sin(a * 25);
      return [[Math.sin(a) * r, band + notch + 1.65 * (v - 0.5), Math.cos(a) * r], "#ffffff"];
    });
  const mesh = strip.mesh(
    new ShaderMaterial({
      transparent: true,
      blending: AdditiveBlending,
      side: DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      uniforms: { grain: { value: weather }, heat: { value: 0 }, time: { value: 0 } },
      vertexShader: `varying vec2 q;
    void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;uniform float heat,time;uniform sampler2D grain;
    void main(){
      vec2 p=vec2(q.x*83.,time*3.);
      vec2 grit=texture2D(grain,p/256.).rg;
      float d=abs(q.y-.5+.13*(grit.x-.5));
      float a=(1.-smoothstep(.0,.45,d))*(.36+grit.y)*heat;
      vec3 fire=mix(vec3(1.7,.43,.045),vec3(6.,3.6,.77),1.-smoothstep(0.,.11,d));
      gl_FragColor=vec4(fire,a);
      #include <colorspace_fragment>
    }`,
    }),
  );
  mesh.castShadow = mesh.visible = false;
  return { plate, mesh, flash: 0, debris: chips(h.x, h.y, mesh.material) };
}

// Small chips come free along the open seam before the whole plate tears.
// Keep them in the same local frame as the moving band.
function chips(radius: number, halfHeight: number, seam: ShaderMaterial) {
  const rand = random(45);
  const geo = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(2, 2);
  geo.index = quad.index;
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute(
    "seed",
    new InstancedBufferAttribute(Float32Array.from({ length: 192 * 4 }, rand), 4),
  );
  const mesh = new Mesh(
    geo,
    new ShaderMaterial({
      uniforms: { ...seam.uniforms, radius: { value: radius }, halfHeight: { value: halfHeight } },
      vertexShader: `attribute vec4 seed;
    uniform float heat,time,radius,halfHeight;
    varying vec2 q;
    varying vec3 tint;
    void main(){
      float t=fract(seed.y+time*(.54+.34*seed.z));
      float a=seed.x*6.283;
      vec2 dir=vec2(cos(a),sin(a));
      float spin=a+t*seed.w*12.;
      vec2 axis=vec2(sin(spin),cos(spin));
      float spread=radius*1.13+t*(2.+seed.z*9.);
      vec3 p=vec3(dir.x*spread,-halfHeight+t*(3.-t*18.),dir.y*spread);
      vec4 view=modelViewMatrix*vec4(p,1.);
      float size=(.07+.26*seed.w*seed.w)*sin(t*3.14159)*smoothstep(.07,.38,heat)*smoothstep(2.,6.,-view.z);
      q=position.xy;
      view.xy+=size*(axis*q.x+vec2(-axis.y,axis.x)*q.y*.63);
      tint=mix(vec3(.015,.028,.041),vec3(.41,.34,.23),seed.z*seed.z);
      tint+=vec3(3.2,1.25,.25)*max(0.,cos(spin))*(1.-smoothstep(.0,.63,t));
      gl_Position=projectionMatrix*view;
    }`,
      fragmentShader: `varying vec2 q;varying vec3 tint;
    void main(){
      if(abs(q.x)+abs(q.y)*.45>1.)discard;
      gl_FragColor=vec4(tint*(.48+.65*step(q.x,q.y)),1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
  mesh.frustumCulled = mesh.visible = false;
  return mesh;
}

/** Secondary motion only. The existing tear, lift and rip events own the timing. */
export class Runoff {
  private readonly seams;
  private readonly streams;
  constructor(scene: Scene, g: Giant) {
    this.seams = g.plates.filter((p) => p.kind === "leg").map(seam);
    this.streams = g.foot.map((part, i) => runoff(part, 951 + i));
    for (const { mesh, debris } of this.seams) scene.add(mesh, debris);
    for (const { mesh } of this.streams) scene.add(mesh);
  }

  rip(plate: Plate, stones: Debris) {
    const torn = this.seams.find((s) => s.plate === plate);
    if (!torn) return;
    torn.flash = 1;
    const at = new Vector3(),
      h = plate.box.half;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * tau,
        r = coastRadius(a, 6) * h.x * 1.1;
      plate.box.toWorld(at.set(Math.sin(a) * r, -h.y, Math.cos(a) * r), at);
      stones.burst(at, 4, 10, 0.39, 0.45);
    }
  }

  draw(dt: number, time: number, detail: boolean) {
    for (const item of this.seams) {
      const { mesh, plate: p } = item;
      item.flash = Math.max(0, item.flash - dt * 1.4);
      const pull = p.broken ? item.flash : Math.min(1, p.tear / p.toughness);
      mesh.visible = pull > 0.06;
      item.debris.visible = detail && mesh.visible && !p.broken;
      if (item.debris.visible) {
        item.debris.position.copy(p.box.pos);
        item.debris.quaternion.copy(p.box.quat);
      }
      if (!mesh.visible) continue;
      mesh.position.copy(p.box.pos);
      mesh.quaternion.copy(p.box.quat);
      const spread = 1.045 + 0.097 * pull * pull;
      mesh.scale.set(spread, 1, spread);
      mesh.material.uniforms.heat.value = pull * (0.86 + item.flash);
      mesh.material.uniforms.time.value = time;
    }
    for (const item of this.streams) {
      const { mesh, foot } = item;
      const lift = foot.pos.y - foot.half.y;
      if (lift < 0.2) item.liftedAt = 0;
      else if (!item.liftedAt) item.liftedAt = time;
      const age = time - item.liftedAt;
      mesh.visible = detail && lift > 0.25 && age < 2.4;
      if (!mesh.visible) continue;
      mesh.position.copy(foot.pos);
      mesh.quaternion.copy(foot.quat);
      const u = mesh.material.uniforms;
      u.time.value = time;
      u.strength.value = Math.min(1, lift * 0.44, 2.4 - age);
      u.drift.value.subVectors(foot.prevPos, foot.pos).multiplyScalar(2).clampLength(0, 0.64);
    }
  }
}
