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

function tile(data: Uint8Array) {
  const t = new DataTexture(data, N, N, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** The steepest slope, in height per tile, that each pair of slope channels holds. */
const STEEP = [60, 60, 10, 36];

let grain: { height: DataTexture; slopeA: DataTexture; slopeB: DataTexture } | undefined;
/**
 * Four kinds of grain in one tile: pebbled hide, fibre, cloud and cracks. Their slopes are
 * measured here, across whole texels and before rounding, and stored beside them. Measuring
 * slopes between neighbouring pixels would turn each rounding step of the heights into a stair.
 */
function grains() {
  if (grain) return grain;
  const field = [0, 1, 2, 3].map(() => new Float32Array(N * N));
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
  const unit = (x: number) => Math.max(0, Math.min(1, x));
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
        Math.sqrt(edge) * (0.65 + 0.35 * c[2]) * (1 - 0.5 * c[0]) + 0.08 * (n128(u, v) - 0.5);
      const fu = u + 0.04 * (a4 - 0.5) + 0.012 * (a16 - 0.5);
      const fibre = 0.4 * f1(fu, v) + 0.35 * f2(fu, v) + 0.25 * f3(fu, v);
      const i = (x >> 1) % M,
        j = (y >> 1) % M,
        i1 = (i + (x & 1)) % M,
        j1 = (j + (y & 1)) % M;
      const crack =
        (cracks[j * M + i] + cracks[j * M + i1] + cracks[j1 * M + i] + cracks[j1 * M + i1]) / 4;
      const k = y * N + x;
      field[0][k] = unit(pebble);
      field[1][k] = unit((fibre - 0.5) * 1.7 + 0.5);
      field[2][k] = unit((cloud - 0.5) * 1.9 + 0.5);
      field[3][k] = unit(crack);
    }
  const height = new Uint8Array(N * N * 4),
    slopeA = new Uint8Array(N * N * 4),
    slopeB = new Uint8Array(N * N * 4);
  const code = (s: number, c: number) =>
    Math.round(128 + 127 * Math.max(-1, Math.min(1, s / STEEP[c])));
  for (let c = 0; c < 4; c++) {
    const f = field[c],
      out = c < 2 ? slopeA : slopeB,
      o = (c & 1) * 2;
    // The broad cloud is measured across a wider span, so that its gentle slopes stay smooth.
    const r = c === 2 ? 3 : 1;
    for (let y = 0; y < N; y++) {
      const up = ((y + r) % N) * N,
        dn = ((y - r + N) % N) * N,
        row = y * N;
      for (let x = 0; x < N; x++) {
        const k = row + x;
        height[k * 4 + c] = Math.round(f[k] * 255);
        const dx = ((f[row + ((x + r) % N)] - f[row + ((x - r + N) % N)]) * N) / (2 * r);
        const dy = ((f[up + x] - f[dn + x]) * N) / (2 * r);
        out[k * 4 + o] = code(dx, c);
        out[k * 4 + o + 1] = code(dy, c);
      }
    }
  }
  grain = { height: tile(height), slopeA: tile(slopeA), slopeB: tile(slopeB) };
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
uniform sampler2D grain, slopeA, slopeB;
uniform vec4 mood;
varying vec4 vSurf;
varying vec2 vGrain;
varying vec3 vHome;
varying vec3 vHomeN;
vec3 kpR1, kpR2, kpDx, kpDy;
vec2 kpQx, kpQy;
float kpDet;
// How a value that changes by (x, y) per pixel rises through space, per metre.
vec3 kpRise(vec2 d){ return (kpR1*d.x+kpR2*d.y)/kpDet; }
vec4 kpSlopes(sampler2D t, vec2 uv, vec2 gx, vec2 gy, vec2 steep){
  vec4 s=(textureGrad(t,uv,gx,gy)*255.-128.)/127.;
  return s*steep.xxyy;
}
// One look at the grain laid over the surface's own coordinates, 'size' metres to a tile.
vec4 kpGrain(vec2 size, vec2 off){ return textureGrad(grain,vGrain/size+off,kpQx/size,kpQy/size); }
// Slopes of pebble (xy) and fibre (zw), or of cloud (xy) and cracks (zw), per metre.
vec4 kpA(vec2 size, vec2 off){ return kpSlopes(slopeA,vGrain/size+off,kpQx/size,kpQy/size,vec2(${STEEP[0]}.,${STEEP[1]}.))/size.xyxy; }
vec4 kpB(vec2 size, vec2 off){ return kpSlopes(slopeB,vGrain/size+off,kpQx/size,kpQy/size,vec2(${STEEP[2]}.,${STEEP[3]}.))/size.xyxy; }
// A layer that rises slowly and drops at its end: height and its slope.
vec2 kpLayer(float r, float drop, float wide){
  float f=fract(r), a=1.-drop;
  vec2 o;
  if(f<a){ float t=f/a; o=vec2(t*t*(3.-2.*t),6.*t*(1.-t)/a); }
  else { float t=(f-a)/drop; o=vec2(1.-t*t*(3.-2.*t),-6.*t*(1.-t)/drop); }
  // Layers finer than a few pixels melt into their average.
  return mix(o,vec2(.5,0.),smoothstep(.08,.3,wide));
}
`;

// mood: x glow, y tear, z life of the eyes, w shine of the edges.
const surface = `
float kind=vSurf.x, wear=vSurf.y, open=vSurf.z, glow=vSurf.w;
vec2 q=vGrain;
vec3 albedo=diffuseColor.rgb;
float rough=.7, metal=0., shine=0.;
vec3 emit=vec3(0.);
float far=length(vViewPosition);
vec3 kpP=-vViewPosition;
kpDx=dFdx(kpP); kpDy=dFdy(kpP);
kpQx=dFdx(q); kpQy=dFdy(q);
vec3 kpHx=dFdx(vHome), kpHy=dFdy(vHome);
vec3 kpG=normalize(cross(kpDx,kpDy));
kpR1=cross(kpDy,kpG); kpR2=cross(kpG,kpDx);
kpDet=dot(kpDx,kpR1);
if(abs(kpDet)<1e-12) kpDet=1e-12;
vec3 gU=kpRise(vec2(kpQx.x,kpQy.x)), gV=kpRise(vec2(kpQx.y,kpQy.y));
float layerW=length(vec2(kpQx.y,kpQy.y));
vec2 tilt=vec2(0.);
vec3 bend=vec3(0.);
vec4 big=kpGrain(vec2(61.),vec2(0.));
float gloss=0., gilt=0., fleshK=0.;
if(kind<1.5){
  vec3 bw=pow(abs(normalize(vHomeN)),vec3(4.));bw/=bw.x+bw.y+bw.z;
  vec3 P=vHome;
  // The grain is laid on from all three sides and blended, so that it never breaks.
  vec2 ux=P.zy, uy=P.xz, uz=P.xy;
  vec2 dxx=kpHx.zy, dyx=kpHy.zy, dxy=kpHx.xz, dyy=kpHy.xz, dxz=kpHx.xy, dyz=kpHy.xy;
  const float S1=11., S2=26.;
  vec4 fine=textureGrad(grain,ux/S1,dxx/S1,dyx/S1)*bw.x+textureGrad(grain,uy/S1,dxy/S1,dyy/S1)*bw.y+textureGrad(grain,uz/S1,dxz/S1,dyz/S1)*bw.z;
  vec4 mid=textureGrad(grain,ux/S2+.37,dxx/S2,dyx/S2)*bw.x+textureGrad(grain,uy/S2+.37,dxy/S2,dyy/S2)*bw.y+textureGrad(grain,uz/S2+.37,dxz/S2,dyz/S2)*bw.z;
  vec2 ub=(P.zy+P.x*.7)/67.;
  big=textureGrad(grain,ub,(dxx+kpHx.x*.7)/67.,(dyx+kpHy.x*.7)/67.);
  float hard=smoothstep(.3,.7,kind+(mid.b-.5)*.6);
  float crease=smoothstep(0.,.3,mid.a);
  vec3 hideC=albedo*(.88+.22*fine.r)*(.78+.44*big.b)*mix(.88,1.,crease)*(.9+.2*mid.r);
  // Kelp green gathers in patches and salt dries pale on the hide.
  float kelp=smoothstep(.55,.8,mid.b*.6+big.g*.5);
  hideC=mix(hideC,hideC*vec3(.85,1.15,.8),kelp*.6);
  float salt=smoothstep(.62,.9,fine.b*.5+big.b*.6)*smoothstep(.3,.7,mid.r);
  hideC=mix(hideC,vec3(.2,.22,.22),salt*.3);
  float fib=mix(fine.g,mid.g,.6);
  float la=q.y*1.1+mid.b*10.;
  float lines=.5+.5*sin(la);
  vec3 hornC=albedo*(.85+.3*fib)*(.94+.12*lines)*(.78+.44*big.b)*(.85+.3*mid.b);
  float w=smoothstep(.3,.9,wear+(mid.b-.5)*.6+(fib-.5)*.35);
  hornC=mix(hornC,hornC*1.3+vec3(.012,.01,.007),w*.6);
  albedo=mix(hideC,hornC,hard);
  vec4 ka=vec4(${STEEP[0]}.,${STEEP[0]}.,${STEEP[1]}.,${STEEP[1]}.)/S1;
  vec4 kb=vec4(${STEEP[2]}.,${STEEP[2]}.,${STEEP[3]}.,${STEEP[3]}.)/S2;
  vec2 wa=mix(vec2(.07,0.),vec2(0.,.04),hard), wb=mix(vec2(.15,.05),vec2(.3,0.),hard);
  vec4 sa=kpSlopes(slopeA,ux/S1,dxx/S1,dyx/S1,vec2(1.))*ka, sb=kpSlopes(slopeB,ux/S2+.37,dxx/S2,dyx/S2,vec2(1.))*kb;
  vec2 sx=(sa.xy*wa.x+sa.zw*wa.y+sb.xy*wb.x+sb.zw*wb.y)*bw.x;
  sa=kpSlopes(slopeA,uy/S1,dxy/S1,dyy/S1,vec2(1.))*ka; sb=kpSlopes(slopeB,uy/S2+.37,dxy/S2,dyy/S2,vec2(1.))*kb;
  vec2 sy=(sa.xy*wa.x+sa.zw*wa.y+sb.xy*wb.x+sb.zw*wb.y)*bw.y;
  sa=kpSlopes(slopeA,uz/S1,dxz/S1,dyz/S1,vec2(1.))*ka; sb=kpSlopes(slopeB,uz/S2+.37,dxz/S2,dyz/S2,vec2(1.))*kb;
  vec2 sz=(sa.xy*wa.x+sa.zw*wa.y+sb.xy*wb.x+sb.zw*wb.y)*bw.z;
  vec3 home=vec3(sy.x+sz.x,sx.y+sz.y,sx.x+sy.y);
  bend=kpRise(vec2(kpHx.x,kpHy.x))*home.x+kpRise(vec2(kpHx.y,kpHy.y))*home.y+kpRise(vec2(kpHx.z,kpHy.z))*home.z;
  tilt.y=.5*cos(la)*1.1*.04*hard*(1.-smoothstep(.5,2.,layerW));
  rough=mix(.55+.25*(1.-fine.r)+.1*(mid.b-.5),mix(.55,.42,w),hard);
  gloss=mix(.35,.6+.4*w,hard);
  emit=vec3(1.,.42,.08)*glow*mood.x;
}else if(kind<2.5){
  // Shell rich in metal. q.y runs across the growth rings.
  vec4 mid=kpGrain(vec2(21.),vec2(0.));
  vec4 fine=kpGrain(vec2(6.),vec2(0.));
  vec2 fs=vec2(16.,40.);
  vec4 fib=kpGrain(fs,vec2(0.));
  vec4 sb=kpB(vec2(21.),vec2(0.)), sa=kpA(fs,vec2(0.));
  float r=q.y*.32+mid.b*.5;
  vec2 lay=kpLayer(r,.22,layerW*.32);
  float stp=lay.x;
  tilt=lay.y*.14*(vec2(0.,.32)+sb.xy*.5)+sa.zw*.02+sb.xy*.12;
  float patina=smoothstep(.3,.75,mid.b*.8+big.b*.4+(1.-stp)*.3-.2);
  albedo=mix(albedo*vec3(1.1,1.,.88),albedo*vec3(.6,.82,.78),patina*.85);
  albedo*=(.6+.6*stp)*(.92+.16*fib.g)*(.94+.12*fine.b);
  float w=smoothstep(.45,.9,wear+(mid.b-.5)*.5+(fine.b-.5)*.25);
  albedo=mix(albedo,vec3(.42,.27,.11),w*.85);
  metal=mix(.15,.3,w);
  rough=mix(mix(.5,.65,patina),.45,w);
  shine=w;
  emit=vec3(1.,.42,.07)*glow*mood.x;
}else if(kind<3.5){
  // Wet wood. q.y runs along the grain.
  vec2 s1=vec2(16.,70.), s2=vec2(40.,110.), s3=vec2(20.,40.);
  float fib=kpGrain(s1,vec2(0.)).g;
  float fib2=kpGrain(s2,vec2(.3)).g;
  vec4 mid=kpGrain(s3,vec2(0.));
  float split=smoothstep(.2,.1,fib2)*smoothstep(.4,.65,mid.b);
  tilt=kpA(s1,vec2(0.)).zw*.06+kpA(s2,vec2(.3)).zw*.16+kpB(s3,vec2(0.)).xy*.15;
  albedo*=(.8+.4*fib)*(.7+.6*fib2)*(.7+.6*mid.b)*(1.-.6*split)*.68;
  float tar=smoothstep(.45,.62,wear+(mid.b-.5)*.8+(fib2-.5)*.3);
  albedo=mix(albedo,vec3(.014,.012,.011)*(.7+.6*fib),tar*.85);
  rough=mix(.6,.4,tar);
  gloss=.25+.25*tar;
  emit=vec3(1.,.4,.06)*glow*mood.x;
}else if(kind<4.5){
  float r=length(q);
  float iris=smoothstep(1.,.75,r);
  float pupil=smoothstep(.2,.32,length(q*vec2(1.8,.7)));
  vec3 c=mix(vec3(.008,.008,.009),albedo*(.35+.65*smoothstep(.95,.3,r)),iris);
  c*=mix(.05,1.,pupil);
  c*=mix(1.,.2,smoothstep(-.4,.5,q.y));
  albedo=c*mix(.3,1.,mood.z);
  emit=c*.3*mood.z*iris;
  float glint=smoothstep(.24,.04,length(q-vec2(.32,.1)));
  emit+=vec3(.62,.68,.72)*glint*.45*mood.z;
  rough=.2;
}else if(kind<5.5){
  vec4 mid=textureGrad(grain,vHome.zy/14.+vHome.x*.05,kpHx.zy/14.,kpHy.zy/14.);
  albedo*=.2;
  emit=diffuseColor.rgb*glow*mood.x*(.7+.6*mid.b);
  rough=.6;
}else if(kind<6.5){
  vec2 s=vec2(6.,20.);
  vec4 fib=kpGrain(s,vec2(0.));
  albedo*=.6+.8*fib.g;
  tilt=kpA(s,vec2(0.)).zw*.1;
  rough=.5;
  gloss=.5;
}else if(kind<7.5){
  // Split layers like slate. q.y runs toward the free end.
  vec4 mid=kpGrain(vec2(17.),vec2(0.));
  vec4 fine=kpGrain(vec2(7.),vec2(0.));
  vec2 fs=vec2(14.,40.);
  float fib=kpGrain(fs,vec2(0.)).g;
  vec4 sb=kpB(vec2(17.),vec2(0.)), sa=kpA(fs,vec2(0.)), sc=kpB(vec2(7.),vec2(0.));
  vec2 lay=kpLayer(q.y*.3+mid.b*1.6,.2,layerW*.3);
  float ck=smoothstep(.6,.8,big.b+mid.b*.3-.15)*.8;
  float crack=mix(1.,smoothstep(0.,.14,mid.a+(fine.b-.5)*.1),ck);
  float near=1.-smoothstep(.05,.3,mid.a);
  tilt=lay.y*.08*(vec2(0.,.3)+sb.xy*1.6)+sa.zw*.03+sb.xy*.25+sc.xy*.03+sb.zw*.08*ck*near;
  albedo*=(.92+.14*lay.x)*(.9+.2*fib)*(.85+.3*big.b)*mix(.7,1.,crack);
  albedo*=mix(vec3(.94,1.,1.08),vec3(1.02,1.04,.96),mid.b);
  float w=smoothstep(.5,.9,wear+(mid.b-.5)*1.1+(fine.b-.5)*.5);
  albedo=mix(albedo,vec3(.4,.27,.12)*(.8+.4*fib),w*.65);
  rough=mix(.55,.42,w);
  gloss=.55+.6*w;
  gilt=w;
}else{
  // Wet flesh inside the mouth.
  vec2 s=vec2(10.,16.);
  vec4 mid=kpGrain(s,vec2(0.));
  vec4 sb=kpB(s,vec2(0.));
  float fa=q.y*1.6+mid.b*5.;
  float fold=.5+.5*sin(fa);
  tilt=.5*cos(fa)*.12*(vec2(0.,1.6)+sb.xy*5.)*(1.-smoothstep(.4,1.5,layerW))+sb.xy*.3;
  albedo*=(.8+.3*fold)*(.7+.6*mid.b);
  rough=.3;
  gloss=1.6;
  fleshK=1.;
}
// Close by, where the hunter cuts, the plate holds back its light.
float close=1.-smoothstep(14.,45.,far);
if(mood.y>.001){
  // Thin, hot cracks creep out from under the hold as the plate is torn.
  vec2 c=vHome.zy+vec2(1.5,-1.);
  float rad=length(c*vec2(.8,1.));
  float T=mood.y;
  vec4 n1=texture2D(grain,c/52.+vec2(.37,.11)+step(0.,vHome.x)*.3);
  vec4 n2=texture2D(grain,c/13.+.63);
  float reach=(4.+T*16.)*(.6+.8*n1.b);
  float inside=smoothstep(reach,reach*.55,rad);
  float e=n1.a+(n2.g-.5)*.05+(n2.b-.5)*.04;
  float wd=(.016+.03*T)*inside;
  float aa=max(fwidth(e),.002);
  float split=(1.-smoothstep(wd-aa,wd+aa,e))*step(.02,inside);
  float core=(1.-smoothstep(wd*.3-aa,wd*.4+aa,e))*step(.02,inside);
  float e2=texture2D(grain,c/27.+.8).a+(n2.g-.5)*.04;
  float aa2=max(fwidth(e2),.002);
  float more=(1.-smoothstep(wd*.7-aa2,wd*.7+aa2,e2))*smoothstep(.45,.9,T)*step(.02,inside);
  split=max(split,more);
  float halo=smoothstep(wd*2.5+.01,0.,e)*inside;
  float heat=smoothstep(.1,1.,T);
  vec3 hot=mix(vec3(1.,.3,.04),vec3(1.,.72,.3),core*heat);
  emit+=hot*(split*(1.1+2.*heat)+halo*.05*heat)*mix(1.,.7,close);
  albedo*=1.-max(split,halo*.5)*.9;
}
emit*=mix(1.,.55,close*step(1.5,kind)*max(step(kind,3.5),step(4.5,kind)*step(kind,5.5)));
diffuseColor.rgb=albedo;
`;

const relief = `
bend+=gU*tilt.x+gV*tilt.y;
bend-=normal*dot(bend,normal);
// Where the coordinates are pinched to a point their rise has no meaning.
float bl=length(bend);
if(bl>1.2) bend*=1.2/bl;
normal=normalize(normal-bend*(1.-smoothstep(120.,320.,far)*.6));
`;

const lighting = `
vec3 kpV=normalize(vViewPosition);
vec3 kpN=normalize((vec4(normal,0.)*viewMatrix).xyz);
vec3 upV=normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz);
float facing=clamp(dot(normal,kpV),0.,1.);
// The brightest light from afar is the sun. Everything else is placed by it.
vec3 sunC=kpSunC/4.65;
vec3 sideC=kpSideC/4.65;
float sunSeen=mix(.45,1.,kpSunSeen);
float sky=.5+.5*kpN.y;
// Light thrown back by the sea and the clouds on the side away from the sun.
vec3 flatS=kpSunD-upV*dot(kpSunD,upV);
vec3 backD=normalize(-flatS*1.1+upV*.85+cross(upV,flatS)*.4);
float kd=max(dot(normal,kpSunD)*.8+.2,0.);
float kb=max(dot(normal,backD)*.9+.1,0.);
// Broad planes of light, as if cut and painted.
float st=kd*4., sb2=kb*4.;
float key=mix(kd,(floor(st)+smoothstep(.3,.7,fract(st)))/4.,.6);
float keyb=mix(kb,(floor(sb2)+smoothstep(.3,.7,fract(sb2)))/4.,.6);
vec3 fillL=vec3(.66,.8,.92)*(.16+.65*sky*sky);
fillL+=sunC*key*key*3.6*sunSeen;
fillL+=sideC*max(dot(normal,kpSideD),0.)*2.;
fillL+=mix(sunC,vec3(.8,.92,1.)*dot(sunC,vec3(.33)),.45)*keyb*keyb*4.;
fillL+=vec3(.2,.34,.4)*max(-kpN.y,0.)*.4;
float occ=open*open;
vec3 lit=totalDiffuse;
float lum=max(lit.r,max(lit.g,lit.b));
lit/=1.+lum*.8;
totalDiffuse=lit*mix(.25,1.,occ)+diffuseColor.rgb*fillL*occ*(1.-metal*.5);
totalSpecular*=mix(.15,1.,occ);
totalSpecular/=1.+max(totalSpecular.r,max(totalSpecular.g,totalSpecular.b))*.8;
float rimL=pow(1.-facing,3.);
// A rim where the sun grazes the outline.
float graze=smoothstep(-.3,.6,dot(normal,kpSunD));
totalSpecular+=sunC*rimL*.22*occ*graze*sunSeen;
totalSpecular+=sideC*rimL*.3*occ*smoothstep(-.2,.6,dot(normal,kpSideD));
vec3 rf=reflect(-kpV,normal);
float rfUp=dot(rf,upV);
if(gloss>0.){
  float sh=gloss>1.5?50.:34.;
  float wet=smoothstep(.35,.7,big.b)*.8+.4;
  vec3 tint=mix(vec3(.85,.92,.95),vec3(1.,.75,.4),gilt);
  vec3 sp=sunC*pow(max(dot(rf,kpSunD),0.),sh)*sunSeen*1.4;
  sp+=sideC*pow(max(dot(rf,kpSideD),0.),sh)*1.5;
  sp+=vec3(.7,.85,.95)*dot(sunC,vec3(.33))*pow(max(dot(rf,backD),0.),sh)*.8;
  totalSpecular+=tint*sp*gloss*.3*wet*mix(.4,1.,occ);
  totalSpecular+=vec3(.3,.42,.5)*smoothstep(.2,.9,rfUp)*.05*gloss*occ;
}
if(kind>2.5&&kind<3.5){
  // Wet wood against the sun: the sky models its faces and catches its edges.
  float face=max(dot(normal,normalize(backD+upV*.3)),0.);
  totalDiffuse*=.95+.5*face;
  totalDiffuse+=diffuseColor.rgb*vec3(.9,.92,1.)*(1.3*face*face)*occ*dot(sunC,vec3(.33));
  totalDiffuse/=1.+max(totalDiffuse.r,max(totalDiffuse.g,totalDiffuse.b))*3.;
  totalSpecular+=vec3(.5,.6,.7)*pow(1.-facing,4.)*.03*occ*(.4+.6*sky);
}
if(fleshK>0.) totalDiffuse+=diffuseColor.rgb*vec3(.4,.33,.33)*occ;
if(kind>1.5&&kind<2.5){
  // Worn bronze gives back only the light that falls on it.
  vec3 env=mix(vec3(.03,.04,.045),vec3(.22,.28,.32),smoothstep(-.2,.8,rfUp));
  env+=sunC*pow(max(dot(rf,kpSunD),0.),12.)*sunSeen;
  env+=sideC*pow(max(dot(rf,kpSideD),0.),12.);
  env+=vec3(.5,.6,.65)*dot(sunC,vec3(.33))*pow(max(dot(rf,backD),0.),10.)*.6;
  totalSpecular+=env*diffuseColor.rgb*(.4+.8*shine)*occ*mix(.4,1.,mood.w)*mix(1.,.5,close);
  // From afar the bronze keeps its colour against the dark wood. Near the hunter it calms down.
  float carry=smoothstep(50.,160.,far)*mood.w;
  totalDiffuse+=diffuseColor.rgb*vec3(.6,.5,.38)*carry*occ;
  totalDiffuse*=mix(1.,.72,close);
  // Bronze in full sun stays bronze.
  totalDiffuse/=1.+max(totalDiffuse.r,max(totalDiffuse.g,totalDiffuse.b))*2.;
}
`;

const dirCall =
  "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
const begin = ShaderChunk.lights_fragment_begin;
const dirAt = begin.indexOf("getDirectionalLightInfo( directionalLight, directLight );");
const dirEnd = begin.indexOf(dirCall, dirAt);
const lights =
  "vec3 kpSunD=vec3(0.,1.,0.), kpSunC=vec3(0.), kpSideD=vec3(0.,1.,0.), kpSideC=vec3(0.);\nfloat kpSunSeen=1., kpBest=0., kpPow=0.;\n" +
  (
    begin.slice(0, dirEnd) +
    `kpPow=dot(directionalLight.color,vec3(.3,.6,.1));
    if(kpPow>kpBest){
      kpSideD=kpSunD; kpSideC=kpSunC; kpBest=kpPow;
      kpSunD=directionalLight.direction; kpSunC=directionalLight.color;
      kpSunSeen=dot(directLight.color,vec3(.3,.6,.1))/kpPow;
    }else{ kpSideD=directionalLight.direction; kpSideC=directionalLight.color; }
    ` +
    begin.slice(dirEnd)
  ).replace(
    "getPointLightInfo( pointLight, geometryPosition, directLight );",
    // The fire before the snout and at a torn plate would wash out horn, wood and bronze.
    `getPointLightInfo( pointLight, geometryPosition, directLight );
  if((kind<3.5||kind>6.5)&&directLight.color.r>directLight.color.b*2.){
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
    shader.uniforms.grain = { value: map.height };
    shader.uniforms.slopeA = { value: map.slopeA };
    shader.uniforms.slopeB = { value: map.slopeB };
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
        .replace("#include <normal_fragment_maps>", relief)
        .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance=emit;")
        .replace("#include <lights_fragment_begin>", lights)
        .replace(
          "vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;",
          `${lighting}\nvec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;`,
        );
  };
  return { material, mood };
}
