import {
  type BufferGeometry,
  DataTexture,
  DoubleSide,
  Frustum,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  type Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshStandardMaterial,
  type Object3D,
  RepeatWrapping,
  ShaderChunk,
  Vector4,
} from "three";
import { random } from "../../sim/boxes";
import { breakLight } from "../storm";
import { clamp, ss } from "./breakpalm-form";

const N = 512;

/** Tileable value noise over a square of `N` texels. */
function field(fx: number, fy: number, rand: () => number) {
  const g = Float32Array.from({ length: fx * fy }, rand);
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const v = (y / N) * fy,
      j = Math.floor(v);
    let t = v - j;
    t = t * t * (3 - 2 * t);
    const r0 = (j % fy) * fx,
      r1 = ((j + 1) % fy) * fx;
    for (let x = 0; x < N; x++) {
      const u = (x / N) * fx,
        i = Math.floor(u);
      let s = u - i;
      s = s * s * (3 - 2 * s);
      const i1 = (i + 1) % fx;
      const a = g[r0 + i] + (g[r0 + i1] - g[r0 + i]) * s,
        b = g[r1 + i] + (g[r1 + i1] - g[r1 + i]) * s;
      out[y * N + x] = a + (b - a) * t;
    }
  }
  return out;
}

function octaves(fx: number, fy: number, count: number, rand: () => number) {
  const out = new Float32Array(N * N);
  let amp = 0.5,
    total = 0;
  for (let o = 0; o < count; o++) {
    const f = field(fx << o, fy << o, rand);
    for (let i = 0; i < out.length; i++) out[i] += f[i] * amp;
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] = clamp((out[i] / total - 0.5) * 1.8 + 0.5);
  return out;
}

/** Cells of skin: distance to the nearest centre and to the border between two. */
function cells(cx: number, cy: number, rand: () => number, warp?: Float32Array, amount = 0) {
  const px = Float32Array.from({ length: cx * cy }, () => 0.15 + rand() * 0.7),
    py = Float32Array.from({ length: cx * cy }, () => 0.15 + rand() * 0.7),
    id = Float32Array.from({ length: cx * cy }, rand);
  const near = new Float32Array(N * N),
    edge = new Float32Array(N * N),
    who = new Float32Array(N * N);
  const aspect = cx / cy;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x;
      const w = warp ? (warp[k] - 0.5) * amount : 0;
      const u = (x / N) * cx + w + cx,
        v = (y / N) * cy + w * 0.7 + cy;
      const i = Math.floor(u),
        j = Math.floor(v);
      let d1 = 9,
        d2 = 9,
        best = 0;
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          const c = ((j + b) % cy) * cx + ((i + a) % cx);
          const dx = (i + a + px[c] - u) / aspect,
            dy = j + b + py[c] - v;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            best = c;
          } else if (d < d2) d2 = d;
        }
      near[k] = d1;
      edge[k] = d2 - d1;
      who[k] = id[best];
    }
  return { near, edge, who };
}

function stamp(f: Float32Array, x: number, y: number, r: number, depth: number) {
  const R = Math.ceil(r);
  for (let b = -R; b <= R; b++)
    for (let a = -R; a <= R; a++) {
      const d = Math.hypot(a, b) / r;
      if (d >= 1) continue;
      const k = ((Math.round(y) + b + N) % N) * N + ((Math.round(x) + a + N) % N);
      const val = depth * (1 - d * d);
      f[k] = Math.abs(val) > Math.abs(f[k]) ? val : f[k];
    }
}

function stroke(
  f: Float32Array,
  x: number,
  y: number,
  a: number,
  len: number,
  r: number,
  d: number,
  bend = 0,
) {
  for (let s = 0; s < len; s += 0.7) {
    const t = s / len;
    const taper = Math.sin(Math.PI * t) ** 0.6;
    stamp(f, x, y, Math.max(0.8, r * taper), d * taper);
    a += bend;
    x += Math.cos(a) * 0.7;
    y += Math.sin(a) * 0.7;
  }
}

function tile(h: Float32Array, m1: Float32Array, m2: Float32Array, strength: number) {
  const data = new Uint8Array(N * N * 4);
  const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x;
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength,
        dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      data[k * 4] = clamp(0.5 - dx * 0.5) * 255;
      data[k * 4 + 1] = clamp(0.5 - dy * 0.5) * 255;
      data[k * 4 + 2] = clamp(m1[k]) * 255;
      data[k * 4 + 3] = clamp(m2[k]) * 255;
    }
  const t = new DataTexture(data, N, N);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let tiles: ReturnType<typeof grow> | undefined;

function grow() {
  const rand = random(1871);
  // Hide: soft wrinkles running across the limb, with finer pebbling between them.
  const broad = octaves(4, 4, 5, rand);
  const fine = octaves(16, 16, 3, rand);
  const warp = octaves(6, 6, 3, rand);
  const pebble = cells(40, 48, rand, broad, 2.5);
  const folds = new Float32Array(N * N);
  for (let i = 0; i < 70; i++)
    stroke(
      folds,
      rand() * N,
      rand() * N,
      (rand() - 0.5) * 0.7,
      40 + rand() * 160,
      2.5 + rand() * 5,
      0.35 + rand() * 0.5,
      (rand() - 0.5) * 0.012,
    );
  for (let i = 0; i < 160; i++)
    stroke(
      folds,
      rand() * N,
      rand() * N,
      (rand() - 0.5) * 1.2,
      12 + rand() * 40,
      1.2 + rand() * 1.5,
      0.3,
      (rand() - 0.5) * 0.03,
    );
  const warts = new Float32Array(N * N);
  for (let i = 0; i < 220; i++)
    stamp(warts, rand() * N, rand() * N, 2 + rand() ** 2 * 7, 0.4 + rand() * 0.6);
  const hideH = new Float32Array(N * N),
    hideC = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const dome = ss(0, 0.4, pebble.edge[i]) * (0.5 + 0.5 * pebble.who[i]) * ss(0.3, 0.7, warp[i]);
    hideH[i] = dome * 0.22 + fine[i] * 0.3 + broad[i] * 0.5 - folds[i] * 0.7 + warts[i] * 0.5;
    hideC[i] = clamp(
      0.55 + (dome - 0.3) * 0.25 - folds[i] * 0.6 + warts[i] * 0.3 + (fine[i] - 0.5) * 0.35,
    );
  }
  const mottle = octaves(3, 3, 5, rand);
  const spots = cells(7, 7, rand, warp, 1.6);
  const m2 = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++)
    m2[i] = clamp(
      mottle[i] * 0.75 + (spots.who[i] > 0.55 ? ss(0.55, 0.2, spots.near[i]) * 0.35 : 0),
    );

  // Shell: hammered, pitted metal with scratches and blooms of verdigris.
  const dents = cells(14, 14, rand, broad, 1.2);
  const pits = new Float32Array(N * N);
  for (let i = 0; i < 22; i++) {
    const cx = rand() * N,
      cy = rand() * N;
    for (let j = 0; j < 9; j++)
      stamp(
        pits,
        cx + (rand() - 0.5) * 70,
        cy + (rand() - 0.5) * 70,
        1.2 + rand() ** 3 * 6,
        0.6 + rand() * 0.4,
      );
  }
  for (let i = 0; i < 120; i++) stamp(pits, rand() * N, rand() * N, 1 + rand() * 2.2, 0.4);
  const cuts = new Float32Array(N * N);
  for (let i = 0; i < 26; i++) {
    const x = rand() * N,
      y = rand() * N,
      a = 0.9 + (rand() - 0.5) * 1.4,
      len = 30 + rand() * 110;
    const n = 1 + Math.floor(rand() * 4);
    for (let j = 0; j < n; j++)
      stroke(
        cuts,
        x + j * 5 * Math.sin(a),
        y - j * 5 * Math.cos(a),
        a + (rand() - 0.5) * 0.08,
        len * (0.5 + rand() * 0.6),
        1.1 + rand() * 1.3,
        0.6 + rand() * 0.4,
        (rand() - 0.5) * 0.004,
      );
  }
  const grain = octaves(32, 32, 3, rand);
  const bloom = octaves(5, 5, 5, rand);
  const drip = octaves(24, 3, 3, rand);
  const shellH = new Float32Array(N * N),
    verd = new Float32Array(N * N),
    bare = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    shellH[i] =
      dents.near[i] * 0.35 + grain[i] * 0.12 + bloom[i] * 0.3 - pits[i] * 0.8 - cuts[i] * 0.5;
    verd[i] = clamp(bloom[i] * 0.7 + drip[i] * 0.35 + pits[i] * 0.3 - 0.05);
    bare[i] = cuts[i];
  }
  return { hide: tile(hideH, hideC, m2, 5), shell: tile(shellH, verd, bare, 5) };
}

const query = typeof location === "undefined" ? null : new URLSearchParams(location.search);
/** `?clay` shows the shape alone, in plain grey. */
export const clay = !!query?.has("clay");

export interface Skin {
  material: MeshStandardMaterial;
  /** x: strength of the gold light, z: share of warm lamplight, w: extra fill. */
  light: { value: Vector4 };
  /** x: how soft the shell still is, y: heat in the cracks, z: scratches, w: how far cracks gape. */
  state: { value: Vector4 };
}

const VERT_HEAD = `
attribute vec4 stuff; attribute vec4 flesh;
varying vec4 vStuff; varying vec4 vFlesh; varying vec2 vSkin;
`;

const FRAG_HEAD = `
uniform sampler2D hideTex, shellTex; uniform vec4 glowU, stateU; uniform vec3 sunDir;
varying vec4 vStuff; varying vec4 vFlesh; varying vec2 vSkin;
mat3 frameOf(vec3 p, vec3 n, vec2 uv){
  vec3 dp1=dFdx(p), dp2=dFdy(p); vec2 d1=dFdx(uv), d2=dFdy(uv);
  vec3 a=cross(dp2,n), b=cross(n,dp1);
  vec3 t=a*d1.x+b*d2.x, s=a*d1.y+b*d2.y;
  float k=inversesqrt(max(max(dot(t,t),dot(s,s)),1e-20));
  return mat3(t*k,s*k,n);
}
vec3 skyIn(vec3 r, float rough){
  // What polished metal and wet hide mirror: dark sea below, a pale band, storm above.
  float w=.04+rough*.6;
  vec3 sea=vec3(.05,.07,.09), band=vec3(.75,.85,1.), top=vec3(.16,.21,.3);
  vec3 c=mix(sea,band,smoothstep(-w-.25,w*.3+.02,r.y));
  c=mix(c,top,smoothstep(.1,.6+w,r.y));
  // Broken cloud, so that curved metal shows streaks of light.
  c*=.65+.7*smoothstep(-.3,.6,sin(r.x*5.+r.y*3.)*sin(r.z*4.-r.y*6.));
  float s=max(dot(r,sunDir),0.);
  c+=vec3(1.,.72,.4)*(pow(s,mix(60.,4.,rough))*mix(5.,.8,rough));
  float f=max(dot(r,normalize(vec3(.5,.55,.65))),0.);
  c+=vec3(.6,.72,.9)*pow(f,mix(30.,3.,rough))*mix(1.6,.5,rough);
  return c;
}
`;

const FRAG_COLOR = `
float bone=max(vStuff.x,0.), kelp=max(-vStuff.x,0.), shellK=max(vStuff.y,0.), slate=max(-vStuff.y,0.);
float glowK=vStuff.z, wear=max(vStuff.w,0.);
float raw=max(vFlesh.x,0.), taut=max(-vFlesh.x,0.), wet=vFlesh.y, occ=vFlesh.z;
vec2 suv=vSkin;
vec4 hA=texture2D(hideTex,suv/11.);
vec4 hB=texture2D(hideTex,suv/37.+.37);
vec4 hC=texture2D(hideTex,suv/3.1+.11);
float far=length(vViewPosition);
float close=1.-smoothstep(20.,80.,far);
float distant=smoothstep(22.,56.,far);
vec3 base=diffuseColor.rgb;
vec2 bump=(hA.xy-.5)*1.0+(hB.xy-.5)*1.1+(hC.xy-.5)*.6*close;
float cav=mix(hA.z,hB.z,.45);
float mott=hB.w*.65+hA.w*.35;
vec3 col=base*(.74+.55*cav);
col*=mix(vec3(.78,.84,.94),vec3(1.18,1.14,1.1),smoothstep(.2,.8,mott));
float rough=mix(.7,.42,wet)+(cav-.5)*.2;
float metal=0.;
// Salt settles where the hide is worn.
float salt=smoothstep(.5,.8,wear+(mott-.45)*1.1+(hC.z-.55)*.6+(hA.w-.45)*.4);
col=mix(col,vec3(.56,.53,.46)*(.65+.6*cav),salt*.8);
rough=mix(rough,.9,salt);
if(HAS_taut&&taut>.01){
  vec3 tc=base*(.85+.3*hB.w)*(.92+.16*hA.z);
  col=mix(col,tc,taut);
  bump*=1.-.85*taut;
  rough=mix(rough,.48,taut);
  cav=mix(cav,.55,taut);
}
if(HAS_slate&&slate>.01){
  // Hard hide split in thin leaves, like slate.
  vec4 q1=texture2D(shellTex,suv*vec2(.05,.16));
  vec4 q2=texture2D(shellTex,suv/9.);
  float leaf=fract(vFlesh.w+(q1.z-.5)*.8);
  float leafAA=1.-smoothstep(.3,.7,fwidth(vFlesh.w));
  float seam=(1.-smoothstep(0.,.1,leaf))*leafAA;
  vec3 qc=base*(.82+.36*q1.z)*(.9+.2*hB.w)*(1.+(leaf-.5)*.18*leafAA)*(1.-seam*.4);
  qc=mix(qc,qc*vec3(.85,.95,1.1),smoothstep(.55,.8,q2.z)*.6);
  qc*=(1.-.3*q2.w)*(1.-.23*close*(1.-wear));
  qc=mix(qc,vec3(.5,.5,.47),salt*.5);
  col=mix(col,qc,slate);
  bump=mix(bump,(q1.xy-.5)*.6+(q2.xy-.5)*.3+vec2(0.,(leaf-.5)*.25*leafAA),slate);
  rough=mix(rough,.59+(q1.z-.5)*.25-wet*.1-.14*wear,slate);
  cav=mix(cav,.4+q1.z*.3,slate);
}
if(HAS_kelp&&kelp>.01){
  vec3 kc=base*(.38+.32*hA.w)*(.75+.4*hC.z);
  col=mix(col,kc,kelp);
  bump=mix(bump,(hA.xy-.5)*.5,kelp);
  rough=mix(rough,.8-.18*hA.w,kelp);
  cav=mix(cav,.55,kelp);
}
if(HAS_bone&&bone>.01){
  vec4 g1=texture2D(shellTex,suv*vec2(.11,.03));
  vec4 g2=texture2D(shellTex,suv/13.);
  vec3 bc=base*(.75+.5*g1.z)*(.85+.3*hB.w);
  bc=mix(bc,bc*vec3(.6,.55,.5),smoothstep(.55,.8,g2.z)*.5);
  bc*=1.-.3*g1.w;
  bc=mix(bc,vec3(.6,.57,.5),salt*.45);
  col=mix(col,bc,bone);
  bump=mix(bump,(g1.xy-.5)*.8+(g2.xy-.5)*.4,bone);
  rough=mix(rough,.55+(g1.z-.5)*.3-wet*.15,bone);
}
if(HAS_raw&&raw>.01){
  vec4 r1=texture2D(hideTex,suv*vec2(.25,.06));
  vec3 rc=base*(.5+1.*r1.z)*(.75+.5*r1.w);
  col=mix(col,rc,raw);
  bump=mix(bump,(r1.xy-.5)*1.6,raw);
  rough=mix(rough,.28,raw);
}
if(HAS_shellK&&shellK>.01){
  vec4 s1=texture2D(shellTex,suv/6.);
  vec4 s2=texture2D(shellTex,suv/17.+.5);
  // Growth rings: fine steps around the oldest point of each scute.
  float rp=vFlesh.w*1.6+(s2.z-.5)*1.6+(s1.z-.5)*.35;
  float rf=fract(rp);
  float detail=smoothstep(.18,.62,wear-.54*min(glowK,0.)+1.15*(s2.z-.42)+.55*s1.w);
  float ringAA=(1.-smoothstep(.25,.6,fwidth(rp)))*(.14+.86*detail);
  float stp=smoothstep(0.,.15,rf)*(1.-smoothstep(.15,1.,rf)*.8);
  float ringLine=(1.-smoothstep(0.,.12,rf))*ringAA;
  float verd=smoothstep(.52,.8,s1.z*.5+s2.z*.62+(1.-occ)*.5-wear*.6+ringLine*.1);
  float worn=smoothstep(.36,.78,wear+(s1.z-.5)*.26+(hC.z-.55)*.2);
  float scr=max(s1.w*.7,s2.w*.5);
  scr=max(scr,texture2D(shellTex,suv.yx/7.3+.2).w*stateU.z);
  worn=max(worn,scr*wear*.32);
  vec3 dark=base*(.55+.9*s2.z)*(.85+.3*stp*ringAA);
  vec3 green=mix(vec3(.027,.088,.071),vec3(.095,.244,.202),s1.z)*(.75+.45*hA.z);
  vec3 sc=mix(dark,green,verd*.85);
  sc*=1.+.56*close*smoothstep(.35,.8,occ)*(1.-wear);
  sc*=1.-ringLine*.36;
  sc=mix(sc,vec3(.53,.285,.085)*(.8+.4*s1.z),worn);
  // Exposed bronze reflects the storm. Oxide and dirt scatter its light.
  float bare=mix((1.-smoothstep(.05,.46,verd))*smoothstep(.4,.96,occ),1.,worn);
  float sr=mix(.76,mix(.51,.37,worn),bare);
  float sm=mix(.06,.86,bare);
  // Young shell is thin, pale and wet; it darkens from the oldest growth outward.
  float soft=stateU.x<=0.?0.:stateU.x>=1.?1.:smoothstep(0.,1.,clamp(stateU.x*1.6-(1.-s2.z)*.6,0.,1.));
  float vein=smoothstep(.5,.8,hB.w)*.7+(1.-smoothstep(.25,.45,hA.z))*.5;
  vec3 young=mix(vec3(.78,.62,.44),vec3(.7,.38,.3),saturate(vein*.8+(1.-occ)*.5))*(.85+.3*hA.z)*(1.-ringLine*.15);
  sc=mix(sc,young,soft);
  sr=mix(sr,.16,soft); sm=mix(sm,0.,soft);
  occ=mix(occ,max(occ,.7),soft);
  col=mix(col,sc,shellK);
  bump=mix(bump,((s1.xy-.5)*.65+(s2.xy-.5)*.38+vec2(0.,(rf-.5)*.35*ringAA))*(1.-.75*soft),shellK);
  rough=mix(rough,sr,shellK); metal=sm*shellK;
  cav=mix(cav,.55,shellK);
}
// Salt and wet graphite frame the bronze. Take the shine off the hide
// at climbing distance, keeping the storm reflection on the silhouette.
if(HAS_slate && !HAS_shellK && glowU.w<.5){
  float hide=(1.-saturate(bone+raw+kelp))*(1.-distant);
  float grey=dot(col,vec3(.3,.55,.15));
  col=mix(col,grey*vec3(.96,.88,.79),hide*.72);
  rough=mix(rough,max(rough,.64-.16*wear*slate),hide);
}
if(glowU.w>.5){
  float cheek=(1.-saturate(bone+raw+kelp))*smoothstep(.15,.55,glowU.w);
  rough=mix(rough,.76-.34*smoothstep(.68,.84,hC.z),cheek);
}
if(glowK<0. && glowK>=-1.2){
  float charred=smoothstep(.15,.95,-glowK)*stateU.y;
  col*=1.-.8*charred;
  rough=mix(rough,.86,charred);
}
diffuseColor.rgb=col;
`;

const FRAG_LIGHT = `
{
  vec3 V=normalize(vViewPosition);
  vec3 wn=inverseTransformDirection(normal,viewMatrix);
  vec3 wv=inverseTransformDirection(V,viewMatrix);
  float nv=saturate(dot(normal,V));
  float ao=clamp(occ,0.,1.25)*mix(.75,1.12,cav);
  reflectedLight.indirectDiffuse*=ao*.8;
  reflectedLight.directDiffuse*=mix(1.,ao,.65);
  reflectedLight.directSpecular*=ao*mix(.6,1.,metal);
  vec3 r=reflect(-wv,wn);
  vec3 f0=mix(vec3(.03),diffuseColor.rgb,metal);
  vec3 F=f0+(max(vec3(1.-rough),f0)-f0)*pow(1.-nv,5.);
  float gloss=(1.-rough);
  reflectedLight.indirectSpecular+=skyIn(r,rough)*F*gloss*gloss*min(ao,1.)*mix(.6,1.5,metal);
  // A broad light from the open sky in front keeps the big shapes readable against the sun.
  // Pale storm blue on the planes that face it, deep blue on the others, as if painted in.
  vec3 key=normalize(vec3(.55,.7,.5));
  float wrapL=saturate(dot(wn,key)*.6+.4);
  float lit=smoothstep(.38,.92,wrapL);
  vec3 paint=mix(vec3(.05,.08,.16),vec3(.66,.75,.94),lit);
  // A low warm light from the other side, like the last of the day under the storm.
  vec3 warmD=normalize(vec3(-.85,.25,.45));
  float warm=smoothstep(.45,.95,saturate(dot(wn,warmD)*.6+.4));
  paint+=vec3(.8,.42,.17)*warm;
  float edgeL=pow(1.-nv,3.)*saturate(wn.y*.6+.6);
  paint+=mix(vec3(1.,.62,.3),vec3(.55,.7,1.),smoothstep(-.4,.4,wn.x))*edgeL*.7;
  // Cool skylight in the patina keeps the plate distinct in the shadow
  // under the mantle. Leave the polished edges to the direct light.
  if(HAS_shellK) paint+=vec3(.04,.19,.15)*shellK*(1.-lit)*(1.-wear);
  // glowU.w lifts the head a little out of the gloom.
  paint*=1.+glowU.w*.3;
  reflectedLight.indirectDiffuse+=diffuseColor.rgb*(1.-metal*.6)*paint*ao*mix(1.,ao,.75);
  // Wet glints from the same two lights.
  float sh=mix(14.,110.,gloss);
  float g1=pow(saturate(dot(r,key)),sh), g2=pow(saturate(dot(r,warmD)),sh);
  vec3 tintS=mix(vec3(1.),diffuseColor.rgb*3.,metal);
  reflectedLight.indirectSpecular+=(vec3(.75,.85,1.)*g1+vec3(1.,.6,.28)*g2)*tintS*gloss*gloss*min(ao,1.)*1.8;
  // The storm already colours the animal. Keep the sky reflection on wet
  // graphite broad and nearly silver, especially in the shade of the mantle.
  if(HAS_slate && !HAS_shellK){
    float hide=1.-saturate(bone+raw+kelp);
    vec3 balance=mix(vec3(1.),vec3(1.11,1.05,.86),hide);
    reflectedLight.indirectDiffuse*=balance;
    reflectedLight.directDiffuse*=balance;
    reflectedLight.indirectSpecular*=mix(vec3(1.),vec3(.94,1.,.83),hide);
  }
}
`;

const FRAG_GLOW = `
{
  float g=max(glowK,0.)*glowU.x;
  // Negative values glow only while the shell is cracked.
  if(glowK<0.){
    float core=max(0.,-glowK-1.2);
    g=(core*core+.024*min(1.,glowK*glowK))*mix(.32,1.45,distant)*stateU.y;
  }
  else if(raw>.01) {
    g+=vFlesh.w*stateU.y*.9;
    if(glowU.w<.5) g*=mix(.22,1.,distant);
  }
  g*=.75+.5*hA.z;
  vec3 gold=mix(vec3(1.,.2,.02),vec3(1.,.5,.12),saturate(g-.5));
  totalEmissiveRadiance+=gold*g*1.6;
}
`;

const KINDS = ["taut", "slate", "kelp", "bone", "raw", "shellK"] as const;

/** Which kinds of surface these shapes are made of, so that the rest costs nothing to draw. */
function kindsOf(shapes: BufferGeometry[]) {
  const has = new Set<string>();
  for (const g of shapes) {
    const a = g.attributes.stuff.array,
      b = g.attributes.flesh.array;
    for (let i = 0; i < a.length; i += 4) {
      if (b[i] < -0.01) has.add("taut");
      if (a[i + 1] < -0.01) has.add("slate");
      if (a[i] < -0.01) has.add("kelp");
      if (a[i] > 0.01) has.add("bone");
      if (b[i] > 0.01) has.add("raw");
      if (a[i + 1] > 0.01) has.add("shellK");
    }
  }
  return KINDS.filter((k) => has.has(k));
}
const known = new WeakMap<BufferGeometry, string[]>();

/**
 * The one material of the whole animal: hide, bone, horn, raw flesh and bronze shell. Given the
 * shapes it will cover, it leaves out every kind of surface they do not have.
 */
export function skin(head = "", move = "", shapes: BufferGeometry[] = []): Skin {
  tiles ??= grow();
  const kinds = new Set<string>(shapes.length ? [] : KINDS);
  for (const g of shapes) {
    let k = known.get(g);
    if (!k) {
      k = kindsOf([g]);
      known.set(g, k);
    }
    for (const one of k) kinds.add(one);
  }
  const has = KINDS.map((k) => `const bool HAS_${k}=${kinds.has(k)};`).join("");
  const light = { value: new Vector4(1, 0, 0, 0) };
  const state = { value: new Vector4() };
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    metalness: 0,
    side: DoubleSide,
  });
  material.userData.light = light;
  material.userData.state = state;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hideTex = { value: tiles!.hide };
    shader.uniforms.shellTex = { value: tiles!.shell };
    shader.uniforms.glowU = light;
    shader.uniforms.stateU = state;
    shader.uniforms.sunDir = { value: breakLight };
    shader.vertexShader = `${VERT_HEAD}${head}\n${shader.vertexShader}`
      .replace(
        "#include <beginnormal_vertex>",
        `#include <beginnormal_vertex>\nvec3 moved=position;\n${move}`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed=moved; vStuff=stuff; vFlesh=flesh; vSkin=uv;`,
      );
    const body = clay
      ? shader.fragmentShader.replace(
          "#include <color_fragment>",
          `float occ=vFlesh.z; float cav=.5; float rough=.7; float metal=0.; float glowK=vStuff.z; vec4 hA=vec4(.5); vec2 bump=vec2(0.); vec2 suv=vSkin;
          diffuseColor.rgb=vec3(.32);`,
        )
      : shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>\n${FRAG_COLOR}`,
        );
    shader.fragmentShader = (has + FRAG_HEAD + body)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(rough,.08,1.);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
      .replace(
        "#include <normal_fragment_maps>",
        `normal=normalize(frameOf(-vViewPosition,normal,suv)*vec3(bump,1.));`,
      )
      .replace("#include <emissivemap_fragment>", FRAG_GLOW)
      .replace(
        "#include <lights_fragment_begin>",
        // glowU.z tames the warm lamp the scene hangs before the head.
        ShaderChunk.lights_fragment_begin.replace(
          "getPointLightInfo( pointLight, geometryPosition, directLight );",
          "getPointLightInfo( pointLight, geometryPosition, directLight ); if(glowU.z>0.&&directLight.color.r>directLight.color.b*2.) directLight.color*=glowU.z;",
        ),
      )
      .replace("#include <aomap_fragment>", FRAG_LIGHT);
  };
  material.customProgramCacheKey = () => `breakpalm${move.length}${head.length}${has}`;
  return { material, light, state };
}

/** Writes depth alone, a hair behind the surface so that the surface itself always passes. */
function depthOnly(head: string, move: string, state?: { value: Vector4 }) {
  const m = new MeshBasicMaterial({
    colorWrite: false,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
  });
  if (move && state) {
    m.onBeforeCompile = (shader) => {
      shader.uniforms.stateU = state;
      shader.vertexShader = `${head}\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        `vec3 moved=position;\n${move}\nvec3 transformed=moved;`,
      );
    };
    m.customProgramCacheKey = () => `breakpalm-depth${move.length}`;
  }
  return m;
}
// Switching a material between rigid, skinned and morphing geometry forces
// Three to select a program again under the lights of the current scene.
// Keep each vertex layout on its own material in both depth passes.
const plainDepth = depthOnly("", "");
const bodyDepth = depthOnly("", "");
const headDepth = depthOnly("", "");
const bodyShadow = new MeshDepthMaterial();
const headShadow = new MeshDepthMaterial();

/** The meshes of each scene whose depth is laid ahead, and the picture it was last laid for. */
const layered = new WeakMap<object, { frame: number; all: Map<Mesh, MeshBasicMaterial> }>();
const frustum = new Frustum();
const seen = new Matrix4();

/** Whether a mesh still hangs in that scene and shows. */
function shows(o: Object3D | null, scene: Object3D) {
  for (; o; o = o.parent) {
    if (!o.visible) return false;
    if (o === scene) return true;
  }
  return false;
}

/**
 * Slabs and scutes lie many deep. The first of these meshes drawn in a picture lays the depth of
 * them all, so that the costly surface is worked out once for each pixel. The lightest picture,
 * drawn straight to the screen, goes without.
 */
export function layDepth(mesh: Mesh, head = "", move = "", state?: { value: Vector4 }) {
  let depth = move ? depthOnly(head, move, state) : plainDepth;
  if (mesh.geometry.hasAttribute("skinIndex")) {
    const morph = !!mesh.geometry.morphAttributes.position;
    depth = morph ? headDepth : bodyDepth;
    mesh.customDepthMaterial = morph ? headShadow : bodyShadow;
  }
  mesh.renderOrder = -1;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (camera.layers.mask !== 1 || !renderer.getRenderTarget() || scene.overrideMaterial) return;
    let here = layered.get(scene);
    if (!here) {
      here = { frame: -1, all: new Map() };
      layered.set(scene, here);
    }
    here.all.set(mesh, depth);
    const frame = renderer.info.render.frame;
    if (frame === here.frame) return;
    here.frame = frame;
    frustum.setFromProjectionMatrix(
      seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    for (const [m, d] of here.all) {
      if (!shows(m, scene) || (m.frustumCulled && !frustum.intersectsObject(m))) continue;
      m.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, m.matrixWorld);
      renderer.renderBufferDirect(camera, scene, m.geometry, d, m, null as never);
    }
  };
}

/** Colours of the animal. */
export const HIDE = "#595e5c";
export const BACK = "#3c4041";
export const BELLY = "#807f78";
export const SLATE = "#4a504f";
export const SLATE2 = "#6c7170";
export const GAP = "#151b19";
export const KELP = "#3a4426";
export const KELP2 = "#5a4e2a";
export const TAUT = "#696d6a";
export const SCAR = "#a88c86";
export const TOOTH = "#b9ab8c";
export const BONE = "#b3a78e";
export const OLD_BONE = "#7a705e";
export const HORN = "#3b342c";
export const GUM = "#45201f";
export const DEEP = "#120c0e";
export const RAW = "#6e2a26";
