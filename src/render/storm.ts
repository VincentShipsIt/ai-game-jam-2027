import {
  BackSide,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import { reflect } from "./look/tide";
import { SKY } from "./shapes";

export const breakLight = new Vector3(-0.09, 0.53, -1).normalize();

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
          vec3 fromSun=d-sun;
          float gap=length(fromSun*vec3(.75,1.26,.84));
          vec2 rag=field(q*1.72+vec2(time*.013,0.)).xy-.5;
          float folds=.64*(veil-.5)+.39*(cloud-.5)+.095*rag.x;
          float edge=gap+folds+.047*rag.y;
          float window=1.-smoothstep(.052,.24,edge);
          vec2 banks=vec2(d.x+.23*d.y,d.y)*vec2(6.1,13.)+vec2(time*.061,-time*.018);
          banks+=field(banks*.77).rg*.91;
          float lower=direct?veil:dot(vec4(field(banks).r,field(banks*2.35).b,field(banks*5.7).g,field(banks*13.).a),vec4(.49,.27,.15,.09));
          float cover=smoothstep(.32,.68,lower+.95*gap-.095*exp(-gap*6.));
          float billow=smoothstep(.22,.78,.62*cloud+.38*veil);
          float silver=exp(-abs(edge-.211)*mix(5.,18.,1.-smoothstep(.15,.43,gap)))*(1.-smoothstep(.29,.64,gap));
          float radius=exp(-gap*4.8);
          vec3 base=mix(vec3(.003,.007,.019),vec3(.076,.124,.194),billow*billow);
          base+=vec3(.28,.37,.52)*radius*(.21+billow);
          base+=vec3(1.73,.91,.32)*silver*radius*(.45+veil);
          base=mix(base,vec3(2.6,1.6,.69)*(.38+.86*cloud)+vec3(3.3)*radius*radius,window*(1.-.97*cover));
          // Project streamers from the same opening all the way to the sea.
          float drop=sun.y-d.y;
          float x=(d.x-sun.x+.08*drop)/(.14+abs(drop));
          vec2 beams=vec2(x+.074*sin(time*.16)+.07*(cloud-.5),time*.035+.14*drop);
          float shafts=field(beams*vec2(5.,1.)).x*.59+field(beams*vec2(17.,2.)).y*.29
                       +field(beams*vec2(61.,3.)).w*.12;
          float rays=smoothstep(.1,.8,-d.z)*smoothstep(-.05,.17,drop)*exp(-abs(x)*1.57);
          float drift=smoothstep(.22,.51,drop);
          shafts=mix(shafts,.48*shafts+.28*cloud+.24*veil,drift);
          rays*=1.-drift*(.24+.32*(.5-veil));
          base+=mix(vec3(.26,.41,.62),vec3(3.21,2.41,1.37),smoothstep(.21,.89,shafts+.14*(cloud-.5)))*rays;
          base*=.63+.54*veil;
          base+=vec3(.91,.42,.13)*radius*2.7*cover*(1.-cover)*window;
          base+=calm*vec3(.11,.14,.16);
          // Direct renders (including the light preset) skip the HDR finish.
          // Roll off the highlights before converting to display colour.
          if(direct) base/=1.+.53*max(0.,max(base.r,base.b)-.17);
          gl_FragColor=vec4(mix(fog*.57,base,smoothstep(-.075,.23,d.y+.08*(cloud-.5))),1.);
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
