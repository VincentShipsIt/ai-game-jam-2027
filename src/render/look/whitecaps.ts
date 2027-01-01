import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from "three";
import { random } from "../../sim/boxes";
import { openWater } from "./tide";

/** A tile of windblown beads follows the crests. Near the giant the
 * returning water feeds a second, higher jet around the moving ankle. */
export function whitecaps(sea: ShaderMaterial, detail: boolean) {
  const rand = random(216);
  const geo = new InstancedBufferGeometry();
  const card = new PlaneGeometry(2, 2);
  geo.index = card.index;
  geo.setAttribute("position", card.attributes.position);
  const seeds = Float32Array.from({ length: 4 * (detail ? 15000 : 1800) }, rand);
  geo.setAttribute("seed", new InstancedBufferAttribute(seeds, 4));
  const mesh = new Mesh(
    geo,
    new ShaderMaterial({
      uniforms: sea.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `
    attribute vec4 seed;
    uniform vec4 feet[4];
    uniform vec3 sun,lamp;
    uniform float time;
    varying vec2 q;
    varying vec4 tint;
    ${openWater}
    void main(){
      float t=fract(seed.z+time*(1.22+.83*seed.w));
      float arc=4.*t*(1.-t);
      vec2 drift=vec2(-2.2,1.3)*t;
      vec2 xz=cameraPosition.xz+(fract(seed.xy+(drift-cameraPosition.xz)/56.)-.5)*56.;
      float d=distance(xz,cameraPosition.xz);
      float crest=dot(sin(phases(xz)),vec3(.56,.29,.15));
      float strength=smoothstep(.14,.57,crest)*(1.-smoothstep(19.,28.,d));
      float height=arc*(.08+.68*seed.w*seed.w);
      if(seed.w>.78){
        vec4 foot=feet[int(seed.y*2.)];
        float a=seed.x*6.283;
        vec2 dir=vec2(sin(a),cos(a));
        xz=foot.xy+dir*vec2(1.,1.29)*(foot.z-1.+t*(1.+seed.z*5.))+drift;
        strength=.51+.49*(1.-foot.w);
        height=arc*(.22+seed.z*seed.z*(1.4+3.1*(1.-foot.w)));
      }
      float y=waveHeight(xz)+swellAt(xz)+height;
      vec3 p=vec3(xz.x,y,xz.y);
      vec4 view=viewMatrix*vec4(p,1.);
      float lane=exp(-length(normalize(xz-cameraPosition.xz+.0001)-normalize(sun.xz))*11.);
      float lampLight=exp(-.51*distance(p,lamp));
      float glint=smoothstep(.43,.88,seed.z)*lane;
      vec3 color=vec3(.68,.86,1.)+vec3(14.,11.8,9.1)*glint+vec3(2.4,1.22,.39)*lampLight;
      float alpha=arc*strength*smoothstep(1.7,4.2,-view.z)*(1.-smoothstep(36.,77.,-view.z));
      tint=vec4(color,alpha);
      q=position.xy;
      float radius=(.012+.043*seed.z*seed.z)*min(1.,.13*abs(view.z));
      view.xy+=radius*vec2(q.x-.45*q.y,q.y*(1.5+abs(.5-t)*4.));
      gl_Position=projectionMatrix*view;
    }`,
      fragmentShader: `varying vec2 q;varying vec4 tint;
    void main(){
      gl_FragColor=vec4(tint.rgb,tint.a*(1.-smoothstep(.05,1.,dot(q,q))));
      #include <colorspace_fragment>
    }`,
    }),
  );
  // The opaque sea has already selected the live or light reflection.
  // Follow it when adaptive quality falls during a hunt.
  mesh.onBeforeRender = () => {
    geo.instanceCount = sea.uniforms.liveReflection.value ? seeds.length / 4 : 1800;
  };
  mesh.frustumCulled = false;
  return mesh;
}
