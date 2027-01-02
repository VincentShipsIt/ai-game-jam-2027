import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { T } from "../../sim/tuning";
import { breakLight, weather } from "../storm";

const H = T.hushbill;
const COUNT = 1100;

const vertex = `
attribute vec4 seed;
uniform vec3 mouth, ground, struck, sun;
uniform float clock, suck, pull, age;
varying vec2 q;
varying vec4 look;
varying float back;

// Water torn off the sea and carried up into the mouth in a few streams.
vec3 sucked(float t,float jet){
  float a=jet*2.4+(seed.x-.5)*.5+t*1.2;
  float r=mix(20.+45.*seed.y,3.,pow(t,.8));
  vec3 p=mix(ground,mouth,t*t*(3.-2.*t));
  p.xz+=vec2(cos(a),sin(a))*r;
  p.y=max(.3,mix(.3,mouth.y+(seed.z-.5)*8.,pow(t,1.8))+sin(t*3.14)*3.*seed.z);
  return p;
}
// Water thrown up in jets where the bill strikes.
vec3 thrown(float t,float jet,out float life){
  float h=fract(sin(jet*12.9+struck.x)*437.5);
  float a=jet*.785+(seed.x-.5)*.45;
  float up=(24.+36.*h)*(.55+.55*seed.y);
  float away=(10.+22.*(1.-h))*(.6+.6*seed.z);
  life=2.*up/40.;
  float r=7.+away*t;
  return struck+vec3(cos(a)*r,up*t-20.*t*t,sin(a)*r);
}
void main(){
  q=position.xy;
  bool hit=seed.w<.55;
  float pick=fract(seed.w*37.13);
  float mist=step(.92,pick);
  float jet=floor(fract(seed.w*91.7)*8.);
  vec3 p,n; float size,alpha,stretch;
  if(hit){
    float life; float t=age-seed.z*.1;
    p=thrown(max(t,0.),jet,life); n=thrown(max(t,0.)+.03,jet,life);
    alpha=step(0.,t)*(1.-smoothstep(life*.55,life,t))*.9;
    size=mix(.1+.32*seed.y*seed.y,4.+4.*seed.z+t*4.,mist);
    if(mist>.5){ p.y*=.5; alpha*=.18; }
    stretch=mix(4.5,1.,mist);
  }else{
    float t=fract(clock*(.5+.3*seed.z)+seed.y*7.);
    p=sucked(t,jet); n=sucked(t+.01,jet);
    alpha=suck*smoothstep(0.,.2,t)*(1.-smoothstep(.7,.92,t))*(.55+.45*pull)*.85;
    size=mix(.1+.25*fract(seed.x*13.),4.+5.*seed.z,mist)*(1.-.4*t);
    if(mist>.5) alpha*=.18;
    stretch=mix(6.,1.,mist);
  }
  vec4 e=viewMatrix*vec4(p,1.), f=viewMatrix*vec4(n,1.);
  vec2 d=f.xy-e.xy; d=length(d)>1e-4?normalize(d):vec2(0.,1.);
  e.xy+=d*q.y*size*stretch+vec2(d.y,-d.x)*q.x*size;
  alpha*=smoothstep(8.,35.,-e.z);
  look=vec4(alpha,seed.x*97.,mist,seed.y);
  back=pow(max(0.,dot(normalize(p-cameraPosition),sun)),4.);
  gl_Position=alpha<.003?vec4(2.,2.,2.,1.):projectionMatrix*e;
}`;

const fragment = `
uniform sampler2D grain;
varying vec2 q;
varying vec4 look;
varying float back;
void main(){
  float r=dot(q,q);
  float edge=1.-smoothstep(0.,1.,r);
  vec2 n=texture2D(grain,(q*2.5+look.y)/256.).rg;
  float a=edge*look.x*mix(1.,smoothstep(.35,.8,n.x*.6+n.y*.5),look.z);
  vec3 c=mix(vec3(.45,.58,.72),vec3(1.3,1.4,1.5),look.w*(1.-look.z*.7));
  c+=vec3(.9,.6,.35)*back;
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;

const v = new Vector3();

/** Spray that Hushbill's breath tears off the sea, and the burst where its bill strikes. */
export class HushbillSpray {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly u = {
    mouth: { value: new Vector3() },
    ground: { value: new Vector3() },
    struck: { value: new Vector3() },
    sun: { value: breakLight },
    grain: { value: weather },
    clock: { value: 0 },
    suck: { value: 0 },
    pull: { value: 0 },
    age: { value: 99 },
  };

  constructor() {
    const rand = random(77);
    const card = new PlaneGeometry(2, 2);
    const geo = new InstancedBufferGeometry();
    geo.index = card.index;
    geo.setAttribute("position", card.attributes.position);
    geo.setAttribute(
      "seed",
      new InstancedBufferAttribute(Float32Array.from({ length: COUNT * 4 }, rand), 4),
    );
    geo.instanceCount = COUNT;
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        uniforms: this.u,
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        forceSinglePass: true,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
  }

  draw(g: Hushbill, pull: number, dt: number, time: number) {
    const u = this.u;
    const want = g.breath === "in" ? 1 : 0;
    u.suck.value += (want - u.suck.value) * (1 - Math.exp(-(want ? 4 : 5) * dt));
    u.pull.value = pull;
    u.clock.value = time;
    const age = g.mood === "stab" ? g.clock - H.fall : 99;
    u.age.value = age < 0 ? 99 : age;
    if (g.mood === "stab") u.struck.value.copy(g.aim).setY(0);
    this.mesh.visible = u.suck.value > 0.01 || u.age.value < 3.5;
    if (!this.mesh.visible) return;
    g.head.toWorld(v.set(0, -4, 16), u.mouth.value);
    u.ground.value.copy(g.gullet.at).setY(0);
  }
}
