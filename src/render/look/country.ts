import {
  CircleGeometry,
  Color,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { HEART, type Inside } from "../../sim/inside";
import { mist } from "./banks";
import { Sculpt } from "./sculpt";
import { island, terraces } from "./terraces";
import { noise, reflect, tide } from "./tide";
import { undergrowth } from "./undergrowth";
import { vault } from "./vault";

export const dusk = new Color("#af8d96");
/** The air in a dead body: cold, and green from the sea. */
export const drowned = new Color("#587079");

/** `tideAt` gives the height of the rising sea in a small dungeon. */
export function country(scene: Scene, hall: Inside, living: boolean, tideAt?: () => number) {
  const air = living ? dusk : drowned;
  const rand = random(57);
  const { material: water, pool } = tide(air, true);
  // Keep the shared tide camera and quality switch. Sheltered pools have much shorter ripples.
  water.uniforms.heart = { value: HEART };
  water.uniforms.pulse = { value: 0 };
  water.uniforms.hunter = { value: new Vector3() };
  water.uniforms.guardian = { value: hall.guardian?.pos ?? new Vector3(0, -999, 0) };
  water.fragmentShader = `
  varying vec3 p;
  varying vec4 reflected;
  uniform sampler2D image;
  uniform bool liveReflection;
  uniform vec3 eyeAt,heart,fog,hunter,guardian;
  uniform float time,pulse;
  ${noise}
  vec2 wake(vec3 at,float scale) {
    float r=distance(at.xz,p.xz)/scale;
    float weight=(1.-smoothstep(.15,1.5,abs(p.y-at.y)))*(1.-smoothstep(.3,2.4,r));
    return vec2((1.-smoothstep(.1,.76,r))*weight,sin(r*13.-time*6.)*weight);
  }
  void main(){
    vec3 ray=p-eyeAt;
    vec2 ripples=wake(hunter,.72)+wake(guardian,1.27);
    float d=length(ray);
    vec2 dir=normalize(ray.xz+.0001);
    float low=n(p.xz*.52+vec2(time*.23,0.))-.5;
    vec2 q=vec2(p.x+low,p.z+low*.13);
    float ripple=n(q*vec2(1.15,7.3)+time*vec2(.26,1.13))-.5;
    float silk=n(q*vec2(2.4,16.)-vec2(0.,time*1.7))-.5;
    float crossWave=n(q*vec2(4.,1.4)+vec2(time*.67,0.))-.5;
    float slope=(.32*low+.56*ripple+.26*silk+.23*crossWave+.16*ripples.y)/(1.+d*.018);
    float shine=pow(1.-clamp(-ray.y/d,0.,1.),2.);
    vec3 reflection=fog*(.34+.44*n(q*.12+low*.13));
    if(liveReflection){
      vec2 uv=reflected.xy/reflected.w*.5+.5+vec2(.011*ripple,slope*.098);
      reflection=texture2D(image,clamp(uv,.002,.998)).rgb;
    }
    vec3 bed=vec3(.023,.037,.052)*(.56+n(q*.34));
    vec3 c=mix(bed,reflection,clamp(.19+.57*shine+slope*.27,.12,.87));
    vec2 light=normalize(heart.xz-eyeAt.xz+.001);
    float path=exp(-abs(dir.x*light.y-dir.y*light.x+slope*.15)*19.)*max(0.,dot(dir,light));
    float glow=path*(.055+smoothstep(.055,.36,slope)*1.27)*(.34+.66*shine);
    float ring=distance(p.xz,heart.xz+vec2(-.68,0.));
    float wave=ring-9.*fract(time*.51+.018);
    glow+=exp(-ring*.46)*(.69+.26*cos(wave*6.)*exp(-abs(wave)));
    c+=vec3(1.,.452,.155)*glow*pulse;
    c+=vec3(.29,.32,.4)*smoothstep(.18,.48,slope)*.3;
    c+=vec3(.46,.31,.24)*smoothstep(.71,1.,ripples.y);
    c*=1.-.56*clamp(ripples.x,0.,1.);
    gl_FragColor=vec4(mix(c,fog,1.-exp(-d*d*.000061)),1.);
    #include <colorspace_fragment>
  }`;
  const time = water.uniforms.time;
  const garden = undergrowth(scene, time);
  const falls = new Sculpt();
  const rays = vault(scene, air, living, time, rand, falls);
  scene.add(mist(rand, true, time));
  const deep = new Mesh(new PlaneGeometry(160, 400).rotateX(-Math.PI / 2), water);
  deep.position.set(0, -10, -110);
  deep.frustumCulled = false;
  pool(
    deep,
    (eye) =>
      tideAt?.() ?? hall.floors.find((f) => f.wet && Math.abs(eye.z - f.z) < f.hz + 16)?.top ?? -10,
  );
  scene.add(deep);
  for (const f of hall.floors) {
    // Overflow at the exposed lip of a high, dry terrace. Leave its centre clear for the zip.
    if (!f.wet && f.hx > 12) {
      for (const [x, width] of [
        [-0.73, 0.19],
        [-0.57, 0.053],
        [0.46, 0.14],
      ]) {
        falls.grid(6, 9, (u, v) => [
          [
            (x + width * u) * f.hx,
            f.top + 0.095 - (f.top + 11) * v,
            f.z + f.hz - 0.34 + Math.sqrt(v) * 2.6,
          ],
          "#fff",
        ]);
      }
    }
    if (f.round)
      for (const angle of [-1.32, -0.81, -0.73, 0.27, 0.39, 0.98, 1.69, 2.38]) {
        falls.grid(6, 9, (u, v) => {
          const a = angle + 0.13 * u,
            r = f.hx - 0.16 + 2.42 * Math.sqrt(v);
          return [
            [f.x + Math.sin(a) * r, f.top + 0.13 - v * (f.top + 11), f.z + Math.cos(a) * r],
            "#fff",
          ];
        });
      }
    scene.add(island(f, rand, garden, hall));
    if (!f.wet) continue;
    const wet = new Mesh(
      (f.round ? new CircleGeometry(f.hx, 96) : new PlaneGeometry(f.hx * 2, f.hz * 2)).rotateX(
        -Math.PI / 2,
      ),
      water,
    );
    wet.position.set(f.x, f.top + 0.014, f.z);
    scene.add(wet);
  }
  const { banks, fringe } = terraces(rand, garden, falls, !!tideAt);
  scene.add(banks, fringe);
  reflect(banks);
  if (!tideAt) garden.pine(-10.14, -0.31, 6.63, 9.15, -0.06);
  const sway = garden.finish();
  const stream = falls.mesh(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: { time },
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q; uniform float time;${noise}
    void main(){float a=n(vec2(q.x*34.,sqrt(q.y)*10.-time*2.3));
      a*=.47+.83*n(vec2(q.x*17.,q.y-time*.43));
      float edge=smoothstep(.0,.19,min(q.x,1.-q.x))*(1.-smoothstep(.61,1.,q.y));
      gl_FragColor=vec4(vec3(.67,.74,.85),edge*(.11+.78*a));
      #include <colorspace_fragment>
    }`,
    }),
  );
  stream.castShadow = false;
  scene.add(stream);
  return {
    water,
    deep,
    breathe(lean: number, detail: boolean, eye: Vector3) {
      sway(lean, detail, eye);
      rays.visible = fringe.visible = detail;
    },
  };
}
