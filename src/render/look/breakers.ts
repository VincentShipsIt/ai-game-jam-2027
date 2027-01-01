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
import { weather } from "../storm";

const vertex = `
attribute vec4 seed;
uniform vec4 source;
uniform float age;
varying vec2 q;
varying vec4 spray;
void main(){
  float a=seed.x*6.283185+source.x*.12;
  vec2 dir=vec2(cos(a),sin(a));
  float scale=source.z;
  float t=max(0.,age-seed.y*.07);
  float veil=step(.96,seed.w);
  float sheet=1.-step(.115,seed.w);
  float fan=.68+.23*sin(a*7.+source.x)+.16*sin(a*13.);
  float speed=(.55+.75*seed.y)*fan*scale;
  float lift=min(36.,24.*speed);
  float radius=source.w+t*speed*17.;
  float y=t*(lift-15.*t);
  float width=(.014+.071*seed.z*seed.z)*scale;
  float lengthwise=width*(1.15+abs(lift-30.*t)*.084);
  float opacity=.91*(1.-smoothstep(2.35,2.7,t));
  q=position.xy;
  if(sheet>.5){
    // Each tongue sweeps from the foot to the top of a jet. Its trailing
    // edge collapses first, leaving free drops to finish the parabola.
    float top=.5+.5*q.y;
    y=(.15+t*(lift*1.14-19.*t))*top;
    radius=source.w+t*speed*(6.+11.*top);
    width=scale*(.52+1.23*seed.z)*(1.+t)*(1.12-.62*top);
    opacity=(1.-smoothstep(.12,.72,t))*.43;
  }else if(veil>.5){
    y=scale*(1.+3.*seed.z)+t*2.7;
    radius=source.w+scale*(1.+seed.y*7.)*(1.-exp(-t*4.));
    width=scale*(4.+4.*seed.y+t*2.);
    lengthwise=width*.64;
    opacity=.091*smoothstep(.04,.44,t)*(1.-smoothstep(.46,2.7,t));
  }
  vec3 p=vec3(source.x+dir.x*radius,y,source.y+dir.y*radius);
  p.x-=t*t*mix(1.7,3.8,veil);
  vec4 eye=viewMatrix*vec4(p,1.);
  if(sheet>.5){
    eye.xyz+=mat3(viewMatrix)*vec3(-dir.y,0.,dir.x)*q.x*width;
  }else{
    vec2 v=(mat3(viewMatrix)*vec3(dir.x*speed*17.-3.4*t,lift-30.*t,dir.y*speed*17.)).xy;
    vec2 axis=mix(normalize(v+vec2(.0001)),vec2(0.,1.),veil);
    eye.xy+=axis*q.y*lengthwise+vec2(axis.y,-axis.x)*q.x*width;
  }
  opacity*=smoothstep(3.,mix(14.,32.,veil),-eye.z)*smoothstep(-.05,.26,y+.27*sheet);
  spray=vec4(opacity*min(1.,scale),seed.x*381.,sheet,veil);
  gl_Position=projectionMatrix*eye;
}`;

const fragment = `
uniform sampler2D grain;
uniform float age;
varying vec2 q;
varying vec4 spray;
void main(){
  vec2 uv=q*vec2(5.,3.)+spray.y-vec2(0.,age*3.);
  vec2 billow=texture2D(grain,uv/256.).rg;
  float fleck=.59*billow.r+.41*texture2D(grain,(uv*4.+billow)/256.).b;
  float edge=1.-smoothstep(.08,1.,dot(q,q));
  float density=.81+.19*fleck;
  if(spray.z>.5){
    edge=(1.-smoothstep(.24,1.,abs(q.x)))*(1.-smoothstep(.32,1.,q.y+.54*(.5-fleck)));
    float lace=texture2D(grain,(uv*vec2(7.,11.)+billow*2.)/256.).x;
    density=smoothstep(.23,.71,fleck+.39*(lace-.5)-.13*q.y);
  }else if(spray.w>.5) density=smoothstep(.08,.84,fleck);
  vec3 water=mix(vec3(.15,.28,.42),vec3(1.54,1.62,1.69),fleck*fleck+.13);
  gl_FragColor=vec4(water,spray.x*edge*density);
  #include <colorspace_fragment>
}`;

/** Recycle a small set of impacts. All jets in a burst share a draw and
 * the same immutable launch data, including at the lighter setting. */
export class Breakers {
  private cursor = 0;
  private readonly pool;
  private readonly raised: boolean[];
  constructor(
    scene: Scene,
    private readonly feet: Box[],
    wakes: Vector4[],
    detail: boolean,
  ) {
    this.raised = feet.map(() => false);
    const rand = random(347);
    const geo = new InstancedBufferGeometry();
    const card = new PlaneGeometry(2, 2);
    geo.index = card.index;
    geo.setAttribute("position", card.attributes.position);
    const seeds = new Float32Array((detail ? 1450 : 295) * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = rand();
    geo.setAttribute("seed", new InstancedBufferAttribute(seeds, 4));
    this.pool = wakes.map((wake) => {
      const mesh = new Mesh(
        geo,
        new ShaderMaterial({
          uniforms: {
            grain: { value: weather },
            age: { value: 0 },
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

  burst(at: Vector3, size: number, time: number, radius = 6 + size * 0.18) {
    const item = this.pool[this.cursor++ % this.pool.length];
    item.start = time;
    item.mesh.material.uniforms.age.value = 0;
    item.mesh.material.uniforms.source.value.set(
      at.x,
      at.z,
      Math.min(1.45, 0.31 + size * 0.026),
      radius,
    );
  }

  draw(time: number, detail: boolean, dt: number) {
    for (let i = 0; i < this.feet.length; i++) {
      const foot = this.feet[i];
      const up = foot.pos.y - foot.half.y > 0.35;
      if (up && !this.raised[i]) this.burst(foot.pos, 6, time, foot.half.x);
      this.raised[i] = up;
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
