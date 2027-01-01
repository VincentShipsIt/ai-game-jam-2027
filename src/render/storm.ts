import {
  BackSide,
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  LineSegments,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import { reflect } from "./look/tide";
import { SKY } from "./shapes";

export const breakLight = new Vector3(-0.14, 0.78, -1).normalize();

// Tileable, filtered noise keeps distant flecks from crawling across the sky and sea.
function grain() {
  const size = 256,
    rand = random(721);
  const bytes = new Uint8Array(size * size * 4);
  for (let i = 0; i < bytes.length; i++) bytes[i] = rand() * 256;
  const tile = new DataTexture(bytes, size, size);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.needsUpdate = true;
  return tile;
}
export const weather = grain();

export function sky() {
  const mesh = new Mesh(
    new SphereGeometry(1500, 32, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        grain: { value: weather },
        sun: { value: breakLight },
        fog: { value: SKY },
        time: { value: 0 },
        calm: { value: 0 },
        direct: { value: true },
      },
      vertexShader: `varying vec3 ray;
        void main(){
          ray=position;
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
          gl_Position.z=gl_Position.w;
        }`,
      fragmentShader: `varying vec3 ray; uniform vec3 sun,fog; uniform sampler2D grain;uniform float time,calm;uniform bool direct;
        vec4 field(vec2 p){return texture2D(grain,(p+.5)/256.);}
        void main(){
          vec3 d=normalize(ray);
          vec2 p=d.xz*4.2/(.18+max(.0,d.y))+vec2(time*.019,0.);
          p+=field(p*.78).rg*.91+field(p*2.7).ba*.29;
          float cloud=dot(vec4(field(p).x,field(p*2.27).y,field(p*5.6).b,field(p*14.).a),vec4(.45,.28,.18,.09));
          // The high deck glows through the opening. A slower, nearer bank
          // cuts across it, catching light on the side facing the gap.
          vec2 q=vec2(d.x,d.y)*vec2(9.,14.)+vec2(time*.031,2.4);
          q+=field(q*.7).ba*.69;
          float veil=.47*field(q).r+.27*field(q*2.4).g+.17*field(q*5.3).b+.09*field(q*12.).a;
          float gap=length((d-sun)*vec3(.87,1.22,1.));
          float edge=gap+.24*(veil-.5)+.117*(cloud-.5);
          float openSky=1.-smoothstep(.006,.138,edge);
          float shine=exp(-gap*6.4);
          float bank=smoothstep(.22,.74,.72*cloud+.28*veil);
          float rim=exp(-24.*abs(edge-.142))*(.25+.75*bank);
          vec3 base=mix(vec3(.012,.023,.039),vec3(.124,.167,.234),bank*bank);
          base+=vec3(.57,.65,.79)*shine*(.15+bank*1.22)+vec3(.31,.33,.38)*rim;
          base=mix(base,vec3(1.84,1.67,1.49)*(1.-.49*veil),openSky);
          // Hanging veils of silver rain fan out from the gap.
          float x=(d.x-sun.x+.23*(sun.y-d.y))/(.21+abs(sun.y-d.y));
          float shafts=smoothstep(.15,.55,-d.z)*(field(vec2(x*13.,time*.075)).x*.58+field(vec2(x*39.,time*.12)).y*.22+.2);
          base+=vec3(.61,.65,.73)*shafts*exp(-abs(x)*2.9)*smoothstep(0.,.19,sun.y-d.y);
          base*=.74+.45*veil;
          base+=calm*vec3(.11,.14,.16);
          // Direct renders (including the light preset) skip the HDR finish.
          // Roll off the highlights before converting to display colour.
          if(direct) base/=1.+.56*max(0.,max(base.r,base.b)-.17);
          gl_FragColor=vec4(mix(fog,base,smoothstep(.0,.32,d.y+.07*(cloud-.5))),1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.onBeforeRender = (renderer) => {
    mesh.material.uniforms.direct.value =
      renderer.getRenderTarget()?.texture.type !== HalfFloatType;
  };
  reflect(mesh);
  return mesh;
}

/** A repeating volume in world space. Keep the streaks attached to the wind when the lens turns. */
export function rain() {
  const rand = random(113),
    lines = [];
  for (let i = 0; i < 3400; i++) {
    const x = rand(),
      y = rand(),
      z = rand();
    lines.push(x, y, z, 0, x, y, z, 1);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("drop", new Float32BufferAttribute(lines, 4));
  geo.setDrawRange(0, lines.length / 4);
  const streaks = new LineSegments(
    geo,
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 } },
      vertexShader: `attribute vec4 drop; uniform float time; varying float alpha;
      void main(){
        vec3 wind=vec3(-7.,-19.,2.);
        vec3 size=vec3(35.,23.,35.);
        vec3 rel=(fract(drop.xyz+(time*wind-cameraPosition)/size)-.5)*size;
        vec3 world=rel+cameraPosition+wind*(drop.w*.019);
        float dist=length(rel);
        alpha=.19*drop.w*smoothstep(1.7,5.,dist)*(1.-smoothstep(12.,17.,dist))*smoothstep(0.,.5,world.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader: `varying float alpha;
      void main(){
        gl_FragColor=vec4(.55,.64,.78,alpha);
        #include <colorspace_fragment>
      }`,
    }),
  );
  streaks.frustumCulled = false;
  return streaks;
}
