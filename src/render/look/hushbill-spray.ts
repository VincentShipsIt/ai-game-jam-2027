import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial, Vector3 } from "three";
import { random } from "../../sim/boxes";
import type { Hushbill } from "../../sim/hushbill";
import { T } from "../../sim/tuning";
import { breakLight, weather } from "../storm";

const H = T.hushbill;
const STREAMS = 9;

const vertex = `
attribute vec4 seed;
// x: 0 a stream, 1 a droplet, 2 mist. y: which stream. z: 1 for the burst of the stab.
attribute vec3 role;
uniform vec3 mouth, ground, struck, sun, fore;
uniform float clock, suck, pull, age;
varying vec2 q;
varying vec4 look;
varying vec3 flow;

float hash(float n){return fract(sin(n*91.345)*47453.5453);}

// The way one stream takes: off the sea in front of the bill, round and up into the throat.
vec3 stream(float t,float jet,vec2 spread){
  float h1=hash(jet+1.), h2=hash(jet+17.);
  vec3 side=vec3(-fore.z,0.,fore.x);
  float a=(jet/${(STREAMS - 1).toFixed(1)}-.5)*3.4+(h1-.5)*.4;
  float far=30.+45.*h2;
  // It winds inward as it rises.
  float turn=a+t*(.8+.6*h1);
  float r=far*pow(1.-t,1.15)+1.5;
  vec3 dir=fore*cos(turn)+side*sin(turn);
  vec3 p=mix(ground,mouth,smoothstep(0.,1.,t));
  p.xz+=dir.xz*r;
  p.y=mix(.5,mouth.y,pow(t,1.3+1.2*h2))+sin(t*3.14)*(2.+10.*h1);
  float loose=(1.-t*.85);
  p+=side*spread.x*loose+vec3(0.,spread.y,0.)*loose+fore*spread.x*.5*loose;
  p.y=max(.3,p.y);
  return p;
}
// Water thrown up in jets where the bill strikes.
vec3 thrown(float t,float jet,vec2 spread,out float life){
  float h=hash(jet*3.1+floor(struck.x));
  float a=jet*.785+h*.5;
  float up=26.+34.*h;
  float away=12.+20.*(1.-h);
  life=2.*up/40.;
  float r=7.+away*t;
  vec3 d=vec3(cos(a),0.,sin(a));
  vec3 s=vec3(-d.z,0.,d.x);
  return struck+d*(r+spread.x*(.5+t))+s*spread.y*(.5+t)+vec3(0.,up*t-20.*t*t+spread.x*.6*t,0.);
}
void main(){
  q=position.xy;
  float kind=role.x, jet=role.y;
  bool hit=role.z>.5;
  vec3 p,n; float size,alpha;
  float along=q.y*.5+.5;
  float t=0.;
  vec2 spread=(seed.xy-.5)*2.;
  float gust=.55+.45*pull;
  if(hit){
    float life;
    float lag=seed.z*.25;
    if(kind<.5){
      // A sheet of water that tears apart as it flies.
      t=max(age-lag*.4-(1.-along)*.35,0.);
      p=thrown(t,jet,spread*3.,life); n=thrown(t+.03,jet,spread*3.,life);
      size=(1.5+2.*seed.x)*(1.+t*.8);
      alpha=step(0.,age)*(1.-smoothstep(life*.4,life,age))*.8;
    }else{
      t=max(age-lag,0.);
      vec2 sp=spread*(kind>1.5?6.:7.);
      float sp2=.6+.5*seed.w;
      p=thrown(t*sp2,jet,sp,life); n=thrown(t*sp2+.02,jet,sp,life);
      alpha=step(lag,age)*(1.-smoothstep(life*.5,life,t*sp2));
      if(kind>1.5){ p.y*=.55; size=6.+6.*seed.z+t*6.; alpha*=.2; }
      else { size=.18+.35*seed.w*seed.w; alpha*=.9; }
    }
    flow=vec3(t,seed.x*50.,kind);
  }else{
    float speed=.32+.12*hash(jet+5.);
    if(kind<.5){
      // A length of torn water carried along its stream.
      float len=.16+.14*seed.w;
      float head=fract(clock*speed/(1.+len)+seed.z)*(1.+len);
      t=head-(1.-along)*len;
      float tc=clamp(t,0.,1.);
      p=stream(tc,jet,spread*3.); n=stream(min(tc+.01,1.),jet,spread*3.);
      if(tc>.99){ n=p; p=stream(.98,jet,spread*3.); vec3 m=n-p; p=n; n=p+m; }
      size=mix(2.4+2.2*seed.x,.7,tc);
      alpha=suck*gust*smoothstep(0.,.15,t)*(1.-smoothstep(.75,.97,t))*.36;
    }else{
      t=fract(clock*speed*(.9+.25*seed.w)+seed.z);
      vec2 sp=spread*(kind>1.5?5.:9.)*(.4+.6*fract(seed.w*7.));
      p=stream(t,jet,sp); n=stream(min(t+.01,1.),jet,sp);
      alpha=suck*gust*smoothstep(0.,.15,t)*(1.-smoothstep(.85,1.,t));
      if(kind>1.5){ size=mix(6.+5.*seed.z,3.,t); alpha*=.07; }
      else { size=(.08+.18*fract(seed.x*13.1))*(1.-.3*t); alpha*=.7; }
    }
    flow=vec3(t,seed.x*50.+jet*7.,kind);
  }
  vec4 e=viewMatrix*vec4(p,1.), f=viewMatrix*vec4(n,1.);
  vec2 d=f.xy-e.xy; d=length(d)>1e-5?normalize(d):vec2(0.,1.);
  vec2 across=vec2(d.y,-d.x);
  if(kind<.5) e.xy+=across*q.x*size;
  else if(kind<1.5){
    // Fine droplets keep at least a pixel, and fade as they shrink below it.
    float px=-e.z*.0016;
    float s=max(size,px);
    alpha*=size/s;
    e.xy+=d*q.y*s*1.8+across*q.x*s;
  } else e.xy+=q*size;
  alpha*=smoothstep(6.,30.,-e.z);
  float back=pow(max(0.,dot(normalize(p-cameraPosition),sun)),4.);
  look=vec4(alpha,seed.y,back,seed.w);
  gl_Position=alpha<.003&&kind>.5?vec4(2.,2.,2.,1.):projectionMatrix*e;
}`;

const fragment = `
uniform sampler2D grain;
varying vec2 q;
varying vec4 look;
varying vec3 flow;
float nz(vec2 p){return texture2D(grain,p/256.).r;}
void main(){
  float a;
  vec3 c=mix(vec3(.42,.52,.64),vec3(.85,.93,1.02),look.y);
  if(flow.z<.5){
    // Torn water: soft across, drawn out into fibres along the flow and broken into shreds.
    float along=q.y*.5+.5;
    float ends=smoothstep(0.,.45,along)*(1.-smoothstep(.7,1.,along));
    vec2 w=vec2(q.x*2.2+flow.y,flow.x*14.);
    float shred=nz(w)*.6+nz(w*2.7+3.)*.4;
    float fibre=nz(vec2(q.x*7.+flow.y,flow.x*5.))*.6+nz(vec2(q.x*15.,flow.x*14.+flow.y))*.4;
    float body=1.-abs(q.x+(shred-.5)*.8);
    body=smoothstep(0.,.9,body)*(1.-smoothstep(.7,1.,abs(q.x)));
    float torn=smoothstep(.38,.8,shred*.6+fibre*.55);
    a=body*ends*torn*look.x;
    c=mix(vec3(.4,.5,.62),vec3(.8,.88,.98),fibre);
  }else if(flow.z<1.5){
    float r=dot(q,q);
    a=exp(-r*3.5)*(1.-smoothstep(.6,1.,r))*look.x;
  }else{
    float r=dot(q,q);
    vec2 n=texture2D(grain,(q*2.+look.w*90.)/256.).rg;
    a=(1.-smoothstep(0.,1.,r))*smoothstep(.3,.8,n.x*.6+n.y*.5)*look.x;
    c*=.7;
  }
  c+=vec3(.7,.45,.25)*look.z;
  gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;

/** Strips for the streams and small cards for droplets and mist, all in one geometry. */
function shapes() {
  const rand = random(77);
  const pos: number[] = [],
    seed: number[] = [],
    role: number[] = [],
    idx: number[] = [];
  const add = (kind: number, jet: number, hit: number, cuts: number) => {
    const s = [rand(), rand(), rand(), rand()];
    const first = pos.length / 3;
    for (let j = 0; j <= cuts; j++)
      for (const x of [-1, 1]) {
        pos.push(x, (j / cuts) * 2 - 1, 0);
        seed.push(...s);
        role.push(kind, jet, hit);
      }
    for (let j = 0; j < cuts; j++) {
      const a = first + j * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  };
  for (const [hit, jets, streams, drops, mist] of [
    [0, STREAMS, 4, 200, 6],
    [1, 8, 4, 160, 8],
  ])
    for (let jet = 0; jet < jets; jet++) {
      for (let i = 0; i < mist; i++) add(2, jet, hit, 1);
      for (let i = 0; i < streams; i++) add(0, jet, hit, 10);
      for (let i = 0; i < drops; i++) add(1, jet, hit, 1);
    }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("seed", new BufferAttribute(new Float32Array(seed), 4));
  geo.setAttribute("role", new BufferAttribute(new Float32Array(role), 3));
  geo.setIndex(idx);
  return geo;
}

const v = new Vector3();

/** Spray that Hushbill's breath tears off the sea, and the burst where its bill strikes. */
export class HushbillSpray {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly u = {
    mouth: { value: new Vector3() },
    ground: { value: new Vector3() },
    fore: { value: new Vector3(0, 0, 1) },
    struck: { value: new Vector3() },
    sun: { value: breakLight },
    grain: { value: weather },
    clock: { value: 0 },
    suck: { value: 0 },
    pull: { value: 0 },
    age: { value: 99 },
  };

  constructor() {
    this.mesh = new Mesh(
      shapes(),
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
    g.head.toWorld(v.set(0, -3, 10), u.mouth.value);
    u.ground.value.copy(g.gullet.at).setY(0);
    v.set(0, 0, 1).applyQuaternion(g.head.quat).setY(0);
    if (v.lengthSq() > 1e-3) u.fore.value.copy(v).normalize();
  }
}
