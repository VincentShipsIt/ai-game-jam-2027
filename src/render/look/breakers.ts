import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  type Vector3,
  Vector4,
} from "three";
import { type Box, random } from "../../sim/boxes";
import { breakLight, weather } from "../storm";

const vertex = `
attribute vec4 seed;
uniform vec4 source,fire;
uniform vec3 sun;
uniform float age,depth;
varying vec2 q;
varying vec4 spray;
varying vec2 light;
void main(){
  float a=seed.x*6.283185+source.x*.12;
  vec2 dir=vec2(cos(a),sin(a));
  float scale=source.z;
  float t=max(0.,age-seed.y*.07);
  float veil=step(.96,seed.w);
  float sheet=1.-step(.115,seed.w);
  float fan=.76+.26*sin(a*7.+source.x)+.16*sin(a*13.);
  float speed=(.55+.75*seed.y)*fan*scale;
  vec2 rim=dir*vec2(source.w,depth);
  float flight=.72+.48*seed.y;
  float lift=26.*speed;
  float spread=9.+speed*13.;
  // The lowest drops race out ahead of the collapsing skirt.
  if(seed.w>.77&&veil<.5){
    spread+=13.;
    lift*=.31;
  }
  float radius=t*spread;
  float y=t*lift*(1.-t/flight);
  float width=(.015+.044*seed.z*seed.z)*scale;
  float lengthwise=width*(1.12+abs(lift*(1.-2.*t/flight))*.054);
  float opacity=.96;
  q=position.xy;
  if(sheet>.5){
    // A low dark lip in front, with higher broken wings at either side.
    vec2 sight=normalize(cameraPosition.xz-source.xy+.0001);
    float facing=max(0.,dot(dir,sight));
    float top=.5+.5*q.y;
    y=(.28+t*(31.-35.*t)*speed)*(1.-.69*pow(facing,4.))*top;
    radius=.54+t*(3.+speed*8.*top);
    width=(.74+1.23*seed.z)*(1.+t)*(1.24-.67*top);
    opacity=(1.-smoothstep(.31,.91,t))*.82;
  }else if(veil>.5){
    y=scale*(.29+1.45*seed.z)+t*.75;
    radius=scale*(1.+seed.y*7.)*(1.-exp(-t*4.));
    width=scale*(4.+4.*seed.y+t*2.);
    lengthwise=width*.38;
    opacity=.084*smoothstep(.04,.44,t)*(1.-smoothstep(.46,2.7,t));
  }
  vec2 xz=source.xy+rim+dir*radius;
  vec3 p=vec3(xz.x-t*t*mix(1.7,3.8,veil),y,xz.y);
  vec4 eye=viewMatrix*vec4(p,1.);
  light=vec2(pow(max(0.,dot(normalize(p-cameraPosition),sun)),4.),fire.w*exp(-.076*distance(p,fire.xyz)));
  if(sheet>.5){
    eye.xyz+=mat3(viewMatrix)*vec3(-dir.y,0.,dir.x)*q.x*width;
  }else{
    vec2 v=(mat3(viewMatrix)*vec3(dir.x*spread-3.4*t,lift*(1.-2.*t/flight),dir.y*spread)).xy;
    vec2 axis=mix(normalize(v+vec2(.0001)),vec2(0.,1.),veil);
    eye.xy+=axis*q.y*lengthwise+vec2(axis.y,-axis.x)*q.x*width;
  }
  opacity*=smoothstep(.85,3.8,-eye.z)*mix(1.,smoothstep(2.,mix(10.,26.,veil),-eye.z),sheet+veil)*smoothstep(-.05,.26,y+.27*sheet);
  spray=vec4(opacity*min(1.,scale)*(1.-smoothstep(95.,241.,-eye.z)),seed.x*381.,sheet,veil);
  gl_Position=projectionMatrix*eye;
}`;

const fragment = `
uniform sampler2D grain;
uniform float age;
varying vec2 q;
varying vec4 spray;
varying vec2 light;
void main(){
  vec2 uv=q*vec2(5.,3.)+spray.y-vec2(0.,age*3.);
  vec2 billow=texture2D(grain,uv/256.).rg;
  float fleck=.59*billow.r+.41*texture2D(grain,(uv*4.+billow)/256.).b;
  float edge=1.-smoothstep(.08,1.,dot(q,q));
  float density=.82+.18*fleck;
  vec3 water=mix(vec3(.31,.48,.65),vec3(2.4,2.54,2.61),fleck*fleck+.13);
  if(spray.z>.5){
    vec2 lace=texture2D(grain,(uv*vec2(8.,6.)+billow*2.)/256.).xy;
    float lip=q.y+.42*(.5-fleck)+.17*(lace.x-.5);
    float rim=smoothstep(.34,.88,lip+.45*(lace.y-.5));
    float flute=smoothstep(.51,.81,billow.x+.25*(lace.y-.5));
    edge=(1.-smoothstep(.43,1.,abs(q.x)))*(1.-smoothstep(.72,.99,lip));
    density=smoothstep(.14,.55,fleck+.47*(lace.x-.5)-.08*q.y);
    water=mix(vec3(.012,.024,.044),vec3(.1,.18,.24),fleck*fleck+.31*flute);
    water+=vec3(.45,.6,.75)*(rim+.24*flute*fleck);
    water+=vec3(2.1,1.62,1.04)*(.25+.88*light.x)*rim*(.23+lace.r);
    // The thin torn edge transmits light even on a shaded landing.
    water+=vec3(1.7,1.44,1.12)*smoothstep(.56,.84,lip)*(.29+lace.y);
  }else if(spray.w>.5) {
    density=smoothstep(.08,.84,fleck);
    water=vec3(.27,.44,.55);
  }
  water*=.76+.74*light.x;
  water+=vec3(1.46,.38,.057)*light.y*(.24+fleck+.48*q.y);
  gl_FragColor=vec4(water,spray.x*edge*density);
  #include <colorspace_fragment>
}`;

/** Recycle a small set of impacts. All jets in a burst share a draw and
 * the same immutable launch data, including at the lighter setting. */
export class Breakers {
  private cursor = 0;
  private readonly pool;
  private readonly limbs;
  constructor(scene: Scene, contacts: Box[], wakes: Vector4[], fire: Vector4, detail: boolean) {
    this.limbs = contacts.map((part) => ({
      part,
      raised: false,
      landed: -Infinity,
      contact: Infinity,
    }));
    const rand = random(347);
    const geo = new InstancedBufferGeometry();
    const card = new PlaneGeometry(2, 2);
    geo.index = card.index;
    geo.setAttribute("position", card.attributes.position);
    const seeds = new Float32Array((detail ? 1450 : 295) * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    // Stratify each hundred so light mode retains mist, sheets and drops.
    for (let i = 3; i < seeds.length; i += 4) seeds[i] = (((i >> 2) % 100) + 0.5) / 100;
    geo.setAttribute("seed", new InstancedBufferAttribute(seeds, 4));
    this.pool = wakes.map((wake) => {
      const mesh = new Mesh(
        geo,
        new ShaderMaterial({
          uniforms: {
            grain: { value: weather },
            fire: { value: fire },
            sun: { value: breakLight },
            age: { value: 0 },
            depth: { value: 0 },
            source: { value: new Vector4() },
          },
          vertexShader: vertex,
          fragmentShader: fragment,
          transparent: true,
          side: DoubleSide,
          forceSinglePass: true,
          depthWrite: false,
        }),
      );
      mesh.frustumCulled = mesh.visible = false;
      scene.add(mesh);
      return { mesh, wake, start: -Infinity };
    });
  }

  burst(at: Vector3, size: number, time: number, plate = false) {
    // A plate can land right beside a foot. It still needs its own splash.
    let nearest: (typeof this.limbs)[number] | undefined;
    let distance = 9 * 9;
    if (!plate)
      for (const limb of this.limbs) {
        const p = limb.part.pos;
        const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2;
        if (d < distance) {
          nearest = limb;
          distance = d;
        }
      }
    if (nearest) {
      if (time - nearest.landed < 0.42) return;
      nearest.landed = time;
      this.launch(nearest.part.pos, size, time, nearest.part.half);
    } else this.launch(at, size, time);
  }

  private launch(at: Vector3, size: number, time: number, half?: Vector3) {
    const item = this.pool[this.cursor++ % this.pool.length];
    item.start = time;
    const u = item.mesh.material.uniforms;
    u.age.value = 0;
    u.depth.value = half ? half.z * 1.04 : 5;
    u.source.value.set(at.x, at.z, Math.min(1.45, 0.31 + size * 0.026), half ? half.x * 1.04 : 5);
  }

  draw(time: number, detail: boolean, dt: number) {
    for (const limb of this.limbs) {
      const { part } = limb;
      // A foot can touch down a tick before its impact event. Give the
      // weighted impact priority and only fill in otherwise silent landings.
      if (time - limb.contact >= 0.03) {
        this.burst(part.pos, Math.min(28, part.half.x * 2.2), time);
        limb.contact = Infinity;
      }
      const lift = part.pos.y - part.half.y;
      if (lift > 0.6 && !limb.raised) {
        this.launch(part.pos, 7, time, part.half);
        limb.raised = true;
      } else if (lift <= 0.001 && limb.raised) {
        limb.contact = time;
        limb.raised = false;
      }
    }
    const geo = this.pool[0].mesh.geometry;
    geo.instanceCount = Math.min(geo.attributes.seed.count, detail ? 1450 : 295);
    for (const { mesh, wake, start } of this.pool) {
      // The battle clock can stop while the last impact is on screen.
      const age = Math.max(time - start, mesh.material.uniforms.age.value + dt);
      mesh.visible = age < 2.7;
      if (mesh.visible) {
        const source = mesh.material.uniforms.source.value;
        wake.set(source.x, source.y, source.w + age * 10, source.z * (1 - age / 2.7));
        mesh.material.uniforms.age.value = age;
      } else wake.w = 0;
    }
  }
}
