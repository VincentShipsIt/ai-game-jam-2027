import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
  ShaderChunk,
  Vector4,
} from "three";
import { random } from "../../sim/boxes";

const N = 512;

/** Value noise that tiles. */
function tiled(seed: number, px: number, py = px) {
  const rand = random(seed);
  const g = Float32Array.from({ length: px * py }, rand);
  return (u: number, v: number) => {
    const x = u * px,
      y = v * py;
    const i = Math.floor(x),
      j = Math.floor(y);
    let fx = x - i,
      fy = y - j;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const i0 = ((i % px) + px) % px,
      i1 = (i0 + 1) % px,
      j0 = (((j % py) + py) % py) * px,
      j1 = ((((j + 1) % py) + py) % py) * px;
    const a = g[j0 + i0] + (g[j0 + i1] - g[j0 + i0]) * fx;
    const b = g[j1 + i0] + (g[j1 + i1] - g[j1 + i0]) * fx;
    return a + (b - a) * fy;
  };
}

/** Cells that tile. Gives the distance to the nearest and the next centre. */
function cells(seed: number, n: number) {
  const rand = random(seed);
  const pts = Float32Array.from({ length: n * n * 3 }, rand);
  const out = [0, 0, 0];
  return (u: number, v: number) => {
    const x = u * n,
      y = v * n,
      i = Math.floor(x),
      j = Math.floor(y);
    let d1 = 9,
      d2 = 9,
      id = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const k = ((((j + b) % n) + n) % n) * n * 3 + ((((i + a) % n) + n) % n) * 3;
        const dx = i + a + 0.15 + pts[k] * 0.7 - x,
          dy = j + b + 0.15 + pts[k + 1] * 0.7 - y;
        const d = dx * dx + dy * dy;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          id = pts[k + 2];
        } else if (d < d2) d2 = d;
      }
    out[0] = Math.sqrt(d1);
    out[1] = Math.sqrt(d2);
    out[2] = id;
    return out;
  };
}

let grain: DataTexture | undefined;
/** Four kinds of grain in one tile: pebbled hide, fibre, cloud and cracks. */
function grains() {
  if (grain) return grain;
  const data = new Uint8Array(N * N * 4);
  const n4 = tiled(1, 4),
    n8 = tiled(2, 8),
    n16 = tiled(3, 16),
    n32 = tiled(4, 32),
    n64 = tiled(5, 64),
    n128 = tiled(6, 128);
  const f1 = tiled(7, 48, 4),
    f2 = tiled(8, 128, 8),
    f3 = tiled(9, 16, 2);
  const c1 = cells(10, 14),
    c2 = cells(11, 6);
  const byte = (x: number) => Math.max(0, Math.min(255, x * 255));
  // Cracks are broad, so half the detail is enough for them.
  const M = N / 2,
    cracks = new Float32Array(M * M);
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++) {
      const u = x / M,
        v = y / M;
      const c = c2(
        u + 0.08 * (n8(u, v) - 0.5) + 0.02 * (n32(u, v) - 0.5),
        v + 0.08 * (n8(v, u) - 0.5),
      );
      cracks[y * M + x] = Math.min(1, (c[1] - c[0]) * 2.2);
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N,
        v = y / N;
      const a4 = n4(u, v),
        a8 = n8(u, v),
        a16 = n16(u, v),
        a32 = n32(u, v);
      const cloud = 0.42 * a4 + 0.28 * a8 + 0.16 * a16 + 0.09 * a32 + 0.05 * n64(u, v);
      const c = c1(u + 0.03 * (a8 - 0.5), v + 0.03 * (a16 - 0.5));
      const edge = Math.min(1, (c[1] - c[0]) * 3.2);
      const pebble =
        Math.sqrt(edge) * (0.65 + 0.35 * c[2]) * (1 - 0.5 * c[0]) + 0.12 * (n128(u, v) - 0.5);
      const fu = u + 0.04 * (a4 - 0.5) + 0.012 * (a16 - 0.5);
      const fibre = 0.4 * f1(fu, v) + 0.35 * f2(fu, v) + 0.25 * f3(fu, v);
      const i = (x >> 1) % M,
        j = (y >> 1) % M,
        i1 = (i + (x & 1)) % M,
        j1 = (j + (y & 1)) % M;
      const crack =
        (cracks[j * M + i] + cracks[j * M + i1] + cracks[j1 * M + i] + cracks[j1 * M + i1]) / 4;
      const k = (y * N + x) * 4;
      data[k] = byte(pebble);
      data[k + 1] = byte((fibre - 0.5) * 1.7 + 0.5);
      data[k + 2] = byte((cloud - 0.5) * 1.9 + 0.5);
      data[k + 3] = byte(crack);
    }
  grain = new DataTexture(data, N, N, RGBAFormat);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.magFilter = LinearFilter;
  grain.minFilter = LinearMipmapLinearFilter;
  grain.generateMipmaps = true;
  grain.anisotropy = 4;
  grain.needsUpdate = true;
  return grain;
}

const vertexHead = `
attribute vec4 surf;
varying vec4 vSurf;
varying vec2 vGrain;
varying vec3 vHome;
varying vec3 vHomeN;
`;
const fragmentHead = `
uniform sampler2D grain;
uniform vec4 mood;
varying vec4 vSurf;
varying vec2 vGrain;
varying vec3 vHome;
varying vec3 vHomeN;
vec3 kpBump(vec3 pos, vec3 nor, float h, float fd){
  vec3 sx=dFdx(pos), sy=dFdy(pos);
  vec2 dh=vec2(dFdx(h),dFdy(h));
  vec3 r1=cross(sy,nor), r2=cross(nor,sx);
  float det=dot(sx,r1)*fd;
  vec3 g=sign(det)*(dh.x*r1+dh.y*r2);
  return normalize(abs(det)*nor-g);
}
`;

// mood: x glow, y tear, z life of the eyes, w shine of the edges.
const surface = `
float kind=vSurf.x, wear=vSurf.y, open=vSurf.z, glow=vSurf.w;
vec2 q=vGrain;
vec3 albedo=diffuseColor.rgb;
float rough=.7, metal=0., hgt=0., shine=0.;
vec3 emit=vec3(0.);
float far=length(vViewPosition);
vec4 big=texture2D(grain,q/61.);
float gloss=0., gilt=0.;
if(kind<1.5){
  vec3 bw=pow(abs(normalize(vHomeN)),vec3(4.));bw/=bw.x+bw.y+bw.z;
  vec3 P=vHome;
  vec2 dom=bw.x>bw.y&&bw.x>bw.z?P.zy:(bw.y>bw.z?P.xz:P.xy);
  vec4 fine=texture2D(grain,dom/8.);
  vec4 mid=texture2D(grain,P.zy/23.+.37)*bw.x+texture2D(grain,P.xz/23.+.37)*bw.y+texture2D(grain,P.xy/23.+.37)*bw.z;
  big=texture2D(grain,(P.zy+P.x*.7)/67.);
  float hard=smoothstep(.3,.7,kind+(mid.b-.5)*.8+(fine.g-.5)*.4);
  float crease=smoothstep(0.,.3,mid.a);
  float hideH=fine.r*.05+mid.r*.1+crease*.04;
  vec3 hideC=albedo*(.9+.18*fine.r)*(.8+.4*big.b)*mix(.9,1.,crease)*(.94+.12*mid.r);
  hideC*=mix(vec3(.94,.99,1.08),vec3(1.06,1.,.95),mid.b);
  float fib=mix(fine.g,mid.g,.6);
  float lines=.5+.5*sin(q.y*1.1+mid.b*10.);
  float hornH=fib*.08+lines*.04+mid.b*.3+fine.b*.1;
  vec3 hornC=albedo*(.85+.3*fib)*(.94+.12*lines)*(.75+.5*big.b)*(.85+.3*mid.b);
  float w=smoothstep(.3,.9,wear+(mid.b-.5)*.6+(fib-.5)*.35);
  hornC=mix(hornC,hornC*1.3+vec3(.015),w*.6);
  albedo=mix(hideC,hornC,hard);
  hgt=mix(hideH,hornH,hard);
  rough=mix(.5+.3*(1.-fine.r)+.1*(mid.b-.5),mix(.55,.4,w),hard);
  gloss=mix(.6,.8+.5*w,hard);
  emit=vec3(1.,.42,.08)*glow*mood.x;
}else if(kind<2.5){
  // Shell rich in metal. q.y runs across the growth rings.
  vec4 mid=texture2D(grain,q/21.);
  vec4 fine=texture2D(grain,q/5.);
  vec4 fib=texture2D(grain,vec2(q.x/16.,q.y/40.));
  float r=q.y*.42+mid.b*.9+fib.g*.08;
  float ring=fract(r);
  float stp=smoothstep(0.,.85,ring)*smoothstep(1.,.9,ring);
  float fineRing=.5+.5*sin(r*31.+mid.b*3.);
  hgt=stp*.3+fineRing*.015+fib.g*.06+mid.b*.35;
  float patina=smoothstep(.3,.75,mid.b*.8+big.b*.4+(1.-stp)*.25-.15);
  albedo=mix(albedo*vec3(1.3,1.05,.75),albedo*vec3(.85,1.06,.95),patina);
  albedo*=(.6+.65*stp)*(.9+.2*fib.g)*(.94+.12*fineRing)*(.9+.2*fine.b);
  float w=smoothstep(.45,.85,wear+(mid.b-.5)*.7+(fine.b-.5)*.4);
  albedo=mix(albedo,vec3(.62,.47,.26),w*.9);
  metal=mix(.3,.7,w);
  rough=mix(mix(.4,.6,patina),.32,w);
  shine=w;
  emit=vec3(1.,.42,.07)*glow*mood.x;
}else if(kind<3.5){
  // Wood. q.y runs along the grain.
  float fib=texture2D(grain,vec2(q.x/16.,q.y/70.)).g;
  float fib2=texture2D(grain,vec2(q.x/40.,q.y/110.)+.3).g;
  vec4 mid=texture2D(grain,vec2(q.x/20.,q.y/40.));
  float split=smoothstep(.2,.1,fib2)*smoothstep(.4,.65,mid.b);
  hgt=fib*.05+fib2*.12-split*.2;
  albedo*=(.85+.3*fib)*(.75+.5*fib2)*(.75+.5*mid.b)*(1.-.6*split)*.85;
  float tar=smoothstep(.45,.62,wear+(mid.b-.5)*.8+(fib2-.5)*.3);
  albedo=mix(albedo,vec3(.03,.027,.025)*(.7+.6*fib),tar*.88);
  rough=mix(.85,.42,tar);
  albedo+=vec3(.025)*smoothstep(.55,.9,fib2*mid.b*1.7)*(1.-tar);
  emit=vec3(1.,.4,.06)*glow*mood.x;
}else if(kind<4.5){
  float r=length(q);
  float iris=smoothstep(.95,.8,r);
  float pupil=smoothstep(.2,.32,length(q*vec2(1.3,.8)));
  vec3 c=mix(vec3(.02,.018,.016),albedo*(.4+.8*smoothstep(.9,.3,r)),iris);
  c*=mix(.08,1.,pupil);
  c*=mix(1.,.25,smoothstep(-.3,.6,q.y));
  albedo=c*mix(.3,1.,mood.z);
  emit=c*.18*mood.z*iris;
  float glint=smoothstep(.22,.04,length(q-vec2(.28,.18)));
  emit+=vec3(.7,.75,.8)*glint*.7*mood.z;
  rough=.12;
}else if(kind<5.5){
  vec4 mid=texture2D(grain,vHome.zy/14.+vHome.x*.05);
  albedo*=.2;
  emit=diffuseColor.rgb*glow*mood.x*(.7+.6*mid.b);
  rough=.6;
}else if(kind<6.5){
  vec4 fib=texture2D(grain,vec2(q.x/6.,q.y/20.));
  albedo*=.6+.8*fib.g;
  hgt=fib.g*.2;
  rough=.45;
  gloss=.6;
}else if(kind<7.5){
  // Split layers like slate. q.y runs toward the free end.
  vec4 mid=texture2D(grain,q/17.);
  vec4 fine=texture2D(grain,q/6.);
  float fib=texture2D(grain,vec2(q.x/14.,q.y/40.)).g;
  float lay=q.y*.45+mid.b*1.4+fib*.2;
  float stp=fract(lay);
  float ledge=smoothstep(0.,.12,stp)*smoothstep(1.,.3,stp);
  float crack=smoothstep(0.,.12,mid.a+(fine.b-.5)*.1);
  crack=mix(1.,crack,smoothstep(.6,.8,big.b+mid.b*.3-.15)*.8);
  hgt=ledge*.08+fib*.06+mid.b*.25-(1.-crack)*.2;
  albedo*=(.85+.25*ledge)*(.85+.3*fib)*(.8+.4*big.b)*mix(.6,1.,crack);
  albedo*=mix(vec3(.9,.98,1.14),vec3(1.05,1.,.97),mid.b);
  float w=smoothstep(.5,.85,wear+(mid.b-.5)*.8+(fine.b-.5)*.4);
  albedo=mix(albedo,vec3(.42,.29,.13)*(.8+.4*fib),w*.65);
  rough=mix(.5,.35,w);
  gloss=.7+.8*w;
  gilt=w;
}else{
  // Wet flesh inside the mouth.
  vec4 mid=texture2D(grain,vec2(q.x/10.,q.y/16.));
  float fold=.5+.5*sin(q.y*1.6+mid.b*5.);
  hgt=fold*.12+mid.b*.3;
  albedo*=(.8+.3*fold)*(.7+.6*mid.b);
  rough=.18;
  gloss=2.2;
}
if(mood.y>.001){
  // Cracks creep out from under the hold as the plate is torn.
  vec2 c=vHome.zy+vec2(1.5,-1.);
  float rad=length(c*vec2(.8,1.));
  float T=mood.y;
  vec4 n1=texture2D(grain,c/52.+vec2(.37,.11)+step(0.,vHome.x)*.3);
  vec4 n2=texture2D(grain,c/13.+.63);
  float reach=(4.+T*16.)*(.6+.8*n1.b);
  float inside=smoothstep(reach,reach*.55,rad);
  float e=n1.a+(n2.g-.5)*.06+(n2.b-.5)*.05;
  float wd=(.025+.07*T)*inside;
  float split=smoothstep(wd,wd*.3,e)*step(.01,inside);
  float e2=texture2D(grain,c/27.+.8).a+(n2.g-.5)*.05;
  split=max(split,smoothstep(wd*.8,wd*.2,e2)*smoothstep(.45,.9,T)*inside);
  float halo=smoothstep(wd*3.+.02,0.,e)*inside;
  float heat=smoothstep(.15,1.,T);
  emit+=vec3(1.,.34,.04)*(split*(.5+3.*heat*heat)+halo*.2*heat);
  albedo*=1.-max(split,halo*.4)*.9;
}
diffuseColor.rgb=albedo;
`;

const lighting = `
vec3 kpV=normalize(vViewPosition);
vec3 kpN=normalize((vec4(normal,0.)*viewMatrix).xyz);
float facing=clamp(dot(normal,kpV),0.,1.);
// The sun stands behind the giant. Light off the clouds and the water models its front.
vec3 keyD=normalize(vec3(.55,.75,.4));
float kd=max(dot(kpN,keyD)*.95+.05,0.);
// Broad planes of light, as if cut and painted.
float st=kd*4.;
float key=mix(kd,(floor(st)+smoothstep(.35,.65,fract(st)))/4.,.7);
float key2=max(dot(kpN,normalize(vec3(-.8,.25,.55))),0.);
float sky=.5+.5*kpN.y;
vec3 fillL=vec3(.6,.78,1.18)*(.05+.28*sky*sky)+vec3(1.25,1.,.76)*key*key*2.5+vec3(.42,.6,.95)*key2*.45;
fillL+=vec3(.2,.35,.55)*max(-kpN.y,0.)*.4;
float occ=open*open;
vec3 lit=totalDiffuse;
float lum=max(lit.r,max(lit.g,lit.b));
lit/=1.+lum*.8;
totalDiffuse=lit*mix(.25,1.,occ)+diffuseColor.rgb*fillL*occ*(1.-metal*.5);
totalSpecular*=mix(.15,1.,occ);
totalSpecular/=1.+max(totalSpecular.r,max(totalSpecular.g,totalSpecular.b))*.8;
float rimL=pow(1.-facing,3.);
// A cool rim from the storm and a warm one low on the other side.
totalSpecular+=vec3(.5,.68,1.)*rimL*.26*occ*(.2+.8*sky);
totalSpecular+=vec3(1.,.6,.3)*rimL*.08*occ*smoothstep(.2,.9,dot(kpN,normalize(vec3(.8,-.1,-.5))));
vec3 rf=reflect(-normalize((vec4(kpV,0.)*viewMatrix).xyz),kpN);
if(gloss>0.){
  float sh=gloss>1.5?50.:34.;
  float sp=pow(max(dot(rf,keyD),0.),sh)+pow(max(dot(rf,normalize(vec3(-.7,.4,.6))),0.),sh)*.7;
  float wet=smoothstep(.35,.7,big.b)*.8+.4;
  vec3 tint=mix(vec3(.8,.88,1.),vec3(1.,.75,.4),gilt);
  totalSpecular+=tint*sp*gloss*(gloss>1.5?.28:.28)*wet*mix(.4,1.,occ);
  totalSpecular+=vec3(.3,.42,.6)*smoothstep(.2,.9,rf.y)*.05*gloss*occ;
  totalSpecular+=vec3(1.,.7,.35)*gilt*(.03+.1*rimL+.04*sky)*occ;
}
if(kind>1.5&&kind<2.5){
  // A dull sky in the metal, and a glint along worn edges that carries far.
  vec3 env=mix(vec3(.04,.05,.06),vec3(.4,.46,.55),smoothstep(-.2,.8,rf.y));
  env+=vec3(1.,.85,.65)*pow(max(dot(rf,normalize(vec3(.45,.75,.5))),0.),10.);
  env+=vec3(.6,.7,.9)*pow(max(dot(rf,normalize(vec3(-.7,.35,.6))),0.),10.);
  env+=vec3(.7,.6,.45)*pow(max(dot(rf,normalize(vec3(.6,.3,-.7))),0.),8.);
  totalSpecular+=env*diffuseColor.rgb*(.5+1.2*shine)*occ;
  float carry=smoothstep(60.,240.,far);
  totalSpecular+=vec3(1.,.74,.4)*shine*mood.w*(.08+.2*rimL+.08*sky+.9*carry);
  totalDiffuse+=diffuseColor.rgb*vec3(.7,.8,.68)*carry*1.1*mood.w;
}
`;

// The fire that hangs before the snout would paint the horn orange. Let hide and horn take less of it.
const lights = ShaderChunk.lights_fragment_begin.replace(
  "getPointLightInfo( pointLight, geometryPosition, directLight );",
  `getPointLightInfo( pointLight, geometryPosition, directLight );
  if((kind<1.5||kind>6.5)&&directLight.color.r>directLight.color.b*2.){
    float pl=directLight.color.r;
    directLight.color=mix(directLight.color,vec3(pl)*vec3(.75,.75,.75),.7)*(.3/(1.+pl*.3));
  }`,
);

export interface Skin {
  material: MeshStandardMaterial;
  mood: Vector4;
}

/** The one surface of Keelpicker and all it carries. */
export function hideMaterial(): Skin {
  const material = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
  const mood = new Vector4(1, 0, 1, 1);
  const map = grains();
  material.customProgramCacheKey = () => "keelpicker-hide";
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: map };
    shader.uniforms.mood = { value: mood };
    shader.vertexShader =
      vertexHead +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvSurf=surf;vGrain=uv;vHome=position;vHomeN=normal;",
      );
    shader.fragmentShader =
      fragmentHead +
      shader.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>\n${surface}`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(rough,.05,1.);")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
        .replace(
          "#include <normal_fragment_maps>",
          "normal=kpBump(-vViewPosition,normal,hgt*(1.-smoothstep(120.,320.,far)*.7),faceDirection);",
        )
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance=emit;")
        .replace("#include <lights_fragment_begin>", lights)
        .replace(
          "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;",
          `${lighting}\nvec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;`,
        );
  };
  return { material, mood };
}
