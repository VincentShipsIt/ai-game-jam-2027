import {
  BackSide,
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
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
      },
      vertexShader: `varying vec3 ray;
        void main(){
          ray=position;
          gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
          gl_Position.z=gl_Position.w;
        }`,
      fragmentShader: `varying vec3 ray; uniform vec3 sun,fog; uniform sampler2D grain;uniform float time,calm;
        vec4 field(vec2 p){return texture2D(grain,(p+.5)/256.);}
        void main(){
          vec3 d=normalize(ray);
          vec2 p=d.xz*4.2/(.18+max(.0,d.y))+vec2(time*.019,0.);
          p+=field(p*.78).rg*.91+field(p*2.7).ba*.29;
          float cloud=dot(vec4(field(p).x,field(p*2.27).y,field(p*5.6).b,field(p*14.).a),vec4(.45,.28,.18,.09));
          float edge=field(p*27.).r-.5;
          float gap=length((d-sun)*vec3(.87,1.36,1.))+.31*(cloud-.47)+.046*edge;
          float shine=exp(-max(.0,gap)*6.);
          float rim=smoothstep(.35,.8,cloud+.09*edge);
          vec3 base=mix(vec3(.016,.029,.048),vec3(.115,.155,.224),rim*rim);
          base+=vec3(.76,.81,.94)*shine*(.54+rim*1.35);
          base+=vec3(2.65,2.44,2.28)*(1.-smoothstep(.002,.086,gap));
          // Hanging veils of silver rain fan out from the gap.
          float x=(d.x-sun.x+.23*(sun.y-d.y))/(.16+abs(sun.y-d.y));
          float shafts=smoothstep(.15,.55,-d.z)*(field(vec2(x*13.,time*.075)).x*.58+field(vec2(x*39.,time*.12)).y*.22+.2);
          base+=vec3(.36,.43,.53)*shafts*exp(-abs(x)*2.8)*smoothstep(0.,.21,sun.y-d.y);
          base+=calm*vec3(.11,.14,.16);
          gl_FragColor=vec4(mix(fog,base,smoothstep(.0,.32,d.y+.07*(cloud-.5))),1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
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
