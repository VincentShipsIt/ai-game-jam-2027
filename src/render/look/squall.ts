import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";

/** A drop stays fixed to its gust as the camera turns. Stretch along its
 * motion relative to the lens, including the radial component on a sprint. */
export class Squall {
  private readonly reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  private readonly previous = new Vector3();
  private readonly velocity = new Vector3();
  private readonly delta = new Vector3();
  private readonly gust = new Vector3();
  private readonly uniforms = {
    lamp: { value: new Vector3() },
    motion: { value: this.velocity },
    gust: { value: this.gust },
    time: { value: 0 },
  };
  readonly mesh;

  constructor(detail: boolean) {
    const rand = random(113);
    const count = detail ? 6800 : 960;
    const drops = new Float32Array(count * 4);
    for (let i = 0; i < drops.length; i++) drops[i] = rand();
    const geo = new InstancedBufferGeometry();
    const card = new PlaneGeometry(2, 2);
    geo.index = card.index;
    geo.setAttribute("position", card.attributes.position);
    geo.setAttribute("drop", new InstancedBufferAttribute(drops, 4));
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.uniforms,
        vertexShader: `attribute vec4 drop;
        uniform vec3 gust,motion,lamp;
        uniform float time;
        varying vec2 q;
        varying vec4 tint;
        void main(){
          float salt=step(.68,drop.w);
          float flake=step(.966,drop.w);
          float layer=mix(18.,9.2,salt);
          vec3 size=vec3(2.,1.31,2.)*layer;
          vec3 wind=vec3(-10.,-24.,2.)*(.86+.27*drop.z);
          if(salt>.5)wind=vec3(-8.-5.*drop.y,-.35,1.8);
          vec3 r=(fract(drop.xyz+(time*wind+gust-cameraPosition)/size)-.5)*size;
          float wrap=1.-smoothstep(.41,.5,abs(r.y)/size.y);
          r.y+=salt*.45*sin(time*3.+drop.x*47.);
          vec3 view=mat3(viewMatrix)*r;
          // The rain reads as one gust. Perspective streaks only develop
          // when the lens is travelling fast enough to overtake the spray.
          float rush=smoothstep(15.,34.,length(motion));
          vec3 v=mat3(viewMatrix)*(wind-motion*rush);
          vec2 vel=v.xy+view.xy*v.z*rush/max(.4,-view.z);
          float d=length(r);
          vec2 axis=normalize(vel+vec2(.0001));
          float edge=smoothstep(.22,.96,length(view.xy)/max(.1,-view.z));
          float speed=smoothstep(3.,14.,length(motion));
          float opacity=mix(.12+.32*drop.x,.37+.24*speed,salt)*(.31+.69*edge);
          opacity*=mix(1.,.32+.68*(1.-smoothstep(1.,4.,cameraPosition.y+r.y)),salt);
          opacity*=wrap*smoothstep(.72,2.,d)*(1.-smoothstep(.64,1.,d/layer))*smoothstep(.03,.46,cameraPosition.y+r.y);
          float width=(.007+.009*drop.y+.001*d)*mix(1.,.51+drop.x*.69+flake,salt);
          float span=width+min(.69,length(vel)*mix(.007+.007*rush,.0006+.002*speed*edge+.009*rush,salt)*(.55+drop.y));
          q=position.xy;
          view.xy+=axis*q.y*span+vec2(axis.y,-axis.x)*q.x*width;
          vec3 shine=vec3(.58,.69,.84)*(1.+1.8*salt)+vec3(1.9,.61,.09)*exp(-.73*distance(r+cameraPosition,lamp));
          tint=vec4(mix(shine,vec3(.02,.036,.048),flake),opacity);
          gl_Position=projectionMatrix*vec4(view,1.);
        }`,
        fragmentShader: `varying vec2 q;varying vec4 tint;
        void main(){
          float a=(1.-abs(q.x))*(1.-abs(q.y))*(1.+q.y*.7);
          gl_FragColor=vec4(tint.rgb,tint.a*a);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
  }

  draw(eye: Vector3, lamp: Vector3, time: number, dt: number, detail: boolean, calm: boolean) {
    this.mesh.visible = !calm;
    this.uniforms.lamp.value.copy(lamp);
    const geo = this.mesh.geometry;
    geo.instanceCount = Math.min(geo.attributes.drop.count, detail ? 6800 : 960);
    this.delta.subVectors(eye, this.previous);
    if (!this.reduced && dt > 0 && this.delta.lengthSq() < 144)
      this.velocity.lerp(this.delta.divideScalar(dt).clampLength(0, 68), 1 - Math.exp(-13 * dt));
    else this.velocity.setScalar(0);
    this.previous.copy(eye);
    this.gust.set(3.2 * Math.sin(time * 1.37), 0, 1.5 * Math.cos(time * 1.16));
    this.uniforms.time.value = time;
  }
}
