import {
  DataTexture,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  ShaderChunk,
  Vector4,
} from "three";
import { random } from "../../sim/boxes";
import { breakLight } from "../storm";

/** Tileable value noise. */
function lattice(cells: number, rand: () => number) {
  const v = Float32Array.from({ length: cells * cells }, rand);
  return (x: number, y: number) => {
    const fx = x * cells,
      fy = y * cells;
    const i = Math.floor(fx),
      j = Math.floor(fy);
    let tx = fx - i,
      ty = fy - j;
    tx = tx * tx * (3 - 2 * tx);
    ty = ty * ty * (3 - 2 * ty);
    const i0 = ((i % cells) + cells) % cells,
      j0 = ((j % cells) + cells) % cells,
      i1 = (i0 + 1) % cells,
      j1 = (j0 + 1) % cells;
    const a = v[j0 * cells + i0],
      b = v[j0 * cells + i1],
      c = v[j1 * cells + i0],
      d = v[j1 * cells + i1];
    return a + (b - a) * tx + (c - a) * ty + (a - b - c + d) * tx * ty;
  };
}

/** Tileable cells: distance to the nearest and the second nearest seed. */
function cells(n: number, rand: () => number) {
  const px = Float32Array.from({ length: n * n }, () => 0.15 + rand() * 0.7),
    py = Float32Array.from({ length: n * n }, () => 0.15 + rand() * 0.7),
    id = Float32Array.from({ length: n * n }, rand);
  const out = [0, 0, 0];
  return (x: number, y: number) => {
    const fx = x * n,
      fy = y * n,
      i = Math.floor(fx),
      j = Math.floor(fy);
    let d1 = 9,
      d2 = 9,
      who = 0;
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const k = ((((j + b) % n) + n) % n) * n + ((((i + a) % n) + n) % n);
        const d = Math.hypot(i + a + px[k] - fx, j + b + py[k] - fy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          who = id[k];
        } else if (d < d2) d2 = d;
      }
    out[0] = d1;
    out[1] = d2;
    out[2] = who;
    return out;
  };
}

let tile: DataTexture | undefined;
/** Four patterns in one tile: clouds, scales, pits and creases. */
function patterns() {
  if (tile) return tile;
  const N = 512,
    rand = random(2027);
  const octaves = [4, 8, 16, 32, 64, 128].map((c) => lattice(c, rand));
  const other = [4, 8, 16, 32, 64].map((c) => lattice(c, rand));
  const big = cells(12, rand),
    small = cells(40, rand);
  const data = new Uint8Array(N * N * 4);
  const fbm = (o: typeof octaves, x: number, y: number) => {
    let s = 0,
      a = 0.5,
      t = 0;
    for (const f of o) {
      s += f(x, y) * a;
      t += a;
      a *= 0.55;
    }
    return s / t;
  };
  const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = i / N,
        y = j / N,
        k = (j * N + i) * 4;
      const cloud = (fbm(octaves, x, y) - 0.5) * 2.2 + 0.5;
      const wx = x + 0.05 * (other[1](x, y) - 0.5) + 0.015 * (other[3](x, y) - 0.5),
        wy = y + 0.05 * (other[1](y, x) - 0.5) + 0.015 * (other[3](y, x) - 0.5);
      const [d1, d2, who] = big(wx, wy);
      const edge = Math.min(1, (d2 - d1) * 3.2);
      const scale = Math.sqrt(edge) * (0.65 + 0.35 * who) * (1 - 0.3 * d1);
      const [e1, , pit] = small(x, y);
      const pits = pit > 0.55 ? Math.max(0, 1 - e1 / (0.18 + 0.3 * (pit - 0.55) * 2)) : 0;
      let crease = 0,
        amp = 0.6;
      for (let o = 1; o < 5; o++) {
        crease += amp * (1 - Math.abs(other[o](x + cloud * 0.05, y) * 2 - 1)) ** 3;
        amp *= 0.6;
      }
      data[k] = byte(cloud);
      data[k + 1] = byte(scale);
      data[k + 2] = byte(pits * 0.8 + 0.2 * octaves[5](x, y));
      data[k + 3] = byte(crease * 1.1);
    }
  tile = new DataTexture(data, N, N);
  tile.wrapS = tile.wrapT = RepeatWrapping;
  tile.magFilter = LinearFilter;
  tile.minFilter = LinearMipmapLinearFilter;
  tile.generateMipmaps = true;
  tile.anisotropy = 4;
  tile.needsUpdate = true;
  return tile;
}

let marked: DataTexture | undefined;
/** Scars and gouges: tapered strokes in loose groups. r long scars, g short nicks, b their shadow. */
function scars() {
  if (marked) return marked;
  const N = 512,
    rand = random(811);
  const f = new Float32Array(N * N * 3);
  const stroke = (ch: number, x: number, y: number, a: number, len: number, wide: number) => {
    const bend = (rand() - 0.5) * 0.02;
    for (let t = 0; t < len; t += 0.7) {
      const k = Math.sin((Math.PI * t) / len) ** 0.7;
      const r = wide * k + 0.3;
      a += bend + (rand() - 0.5) * 0.08;
      x += Math.cos(a) * 0.7;
      y += Math.sin(a) * 0.7;
      const R = Math.ceil(r * 2.2);
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          const d = Math.hypot(i, j);
          const o =
            ((((Math.round(y) + j) % N) + N) % N) * N * 3 +
            ((((Math.round(x) + i) % N) + N) % N) * 3;
          f[o + ch] = Math.max(f[o + ch], Math.min(1, Math.max(0, r - d + 0.5)) * (0.5 + 0.5 * k));
          f[o + 2] = Math.max(f[o + 2], Math.max(0, 1 - d / (r * 2.2)) * k);
        }
    }
  };
  for (let n = 0; n < 6; n++) {
    const x = rand() * N,
      y = rand() * N,
      a = rand() * Math.PI;
    const many = 1 + Math.floor(rand() * 3);
    for (let m = 0; m < many; m++)
      stroke(
        0,
        x - Math.sin(a) * m * 13,
        y + Math.cos(a) * m * 13,
        a,
        50 + rand() * 100,
        0.8 + rand() * 1.6,
      );
  }
  for (let n = 0; n < 40; n++)
    stroke(1, rand() * N, rand() * N, rand() * Math.PI, 8 + rand() * 30, 0.8 + rand());
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = f[i * 3] * 255;
    data[i * 4 + 1] = f[i * 3 + 1] * 255;
    data[i * 4 + 2] = f[i * 3 + 2] * 255;
    data[i * 4 + 3] = 255;
  }
  marked = new DataTexture(data, N, N);
  marked.wrapS = marked.wrapT = RepeatWrapping;
  marked.magFilter = LinearFilter;
  marked.minFilter = LinearMipmapLinearFilter;
  marked.generateMipmaps = true;
  marked.anisotropy = 4;
  marked.needsUpdate = true;
  return marked;
}

const moving = (n: number) => `
attribute vec4 hang; attribute vec4 look; attribute vec3 grow; attribute vec4 tint; attribute vec2 grain; attribute vec4 drape;
uniform vec4 bones[${n * 3}];
uniform vec4 state[8];
uniform vec4 breath;
uniform vec4 drift;
vec3 moved(){
  vec3 p=position;
  if(look.x>5.5&&look.x<6.5) return p;
  if(look.x>9.5) return p;
  if(look.x>6.5&&look.x<7.5){
    float t=state[int(hang.w+.5)].x;
    p+=grow*(1.-smoothstep(look.w,look.w+.12,t));
  } else p+=grow*(look.w<.5?breath.x:look.w<1.5?breath.y:look.w<2.5?breath.z:look.w<3.5?breath.w:state[int(hang.w+.5)].z);
  return p;
}
mat4 boneAt(float f){
  int i=int(f+.5)*3;
  vec4 a=bones[i],b=bones[i+1],c=bones[i+2];
  return mat4(a.x,b.x,c.x,0., a.y,b.y,c.y,0., a.z,b.z,c.z,0., a.w,b.w,c.w,1.);
}
mat4 carried(){
  mat4 a=boneAt(hang.x);
  if(hang.z<=0.) return a;
  return a*(1.-hang.z)+boneAt(hang.y)*hang.z;
}
// Kelp hangs from its anchor under its own weight. It leaves the body outward and then falls.
vec3 hung(mat4 by,vec3 p,inout vec3 nrm){
  if(look.x<5.5||look.x>6.5||drape.w<=0.) return p;
  vec3 a=(by*vec4(grow,1.)).xyz;
  vec3 o=normalize(mat3(by)*drape.xyz);
  float ph=dot(grow,vec3(.37,.21,.53));
  vec3 flat1=o*vec3(1.,0.,1.);
  flat1=dot(flat1,flat1)<1e-3?vec3(1.,0.,0.):normalize(flat1);
  vec3 fall=normalize(vec3(0.,-1.,0.)+flat1*.12+drift.xyz*.45);
  vec3 out1=normalize(flat1-fall*dot(flat1,fall));
  vec3 side=cross(fall,out1);
  float k=drape.w;
  vec3 sway=(side*sin(drift.w*1.3+ph+k*2.)+out1*sin(drift.w*.9+ph*1.7+k*3.))*k*k*1.;
  // The first stretch bows away from the body.
  float bow=1.6*(1.-exp(-k*5.));
  vec3 q=a+side*look.y+out1*(look.z+bow)+fall*look.w+sway;
  q.y=max(q.y,.3+abs(look.y)*.15);
  nrm=normalize(out1+side*.5*sin(ph+k*3.)+vec3(0.,.15,0.));
  return mix(p,q,smoothstep(0.,.12,k));
}
`;

const vary = `
varying vec4 vTint; varying vec4 vLook; varying vec2 vGrain; varying vec4 vState; varying vec3 vAt; flat varying float vKind; flat varying float vSlot; varying vec4 vMore;
`;

const surface = `
uniform sampler2D pattern; uniform sampler2D marks; uniform float clay; uniform float alive; uniform float clock;
uniform vec3 sunDir; uniform vec4 maw;
vec4 pat(vec2 p){return texture2D(pattern,p);}
`;

const colour = `
float kind=floor(vKind+.5);
float wear=vLook.y, shade=vTint.a;
vec2 g=vGrain;
float far=length(vViewPosition);
float near=1.-smoothstep(50.,220.,far);
vec4 broad=pat(g/67.);
vec4 mid=pat(g/19.+broad.r*.12);
vec4 fine=pat(g/5.3);
vec3 base=vTint.rgb;
float rough=.5, metal=0., wet=.5, relief=0., facet=0.;
// Which pattern gives the relief, at what size, and how its channels weigh.
vec4 rw=vec4(0.); vec2 rscale=vec2(10.);
vec2 slope=vec2(0.);
vec3 glow=vec3(0.);
float heat=vLook.z*vState.y;
float inner=0.;
vec3 gilt=vec3(.6,.36,.11);
vec4 mark=texture2D(marks,g/48.);
float tear=0.;
// Hide hardens into horn along an uneven line, drawn out in the direction of growth.
float hard=1.;
if(kind>10.5&&kind<11.5){
  float tongue=pat(vec2(g.x/20.,g.y/80.)+.13).r*.75+pat(vec2(g.x/6.,g.y/24.)).r*.25;
  hard=smoothstep(-.1,.12,vLook.w-.5+(tongue-.5)*1.);
  kind=hard>.5?2.:0.;
  base*=1.-.15*(1.-smoothstep(0.,.5,abs(hard-.5)));
}
if(kind<.5){
  // Bare wet hide in broad folds.
  vec2 wq=g+(broad.rg-.5)*6.;
  float crease=pat(vec2(wq.x/50.,wq.y/30.)).a;
  float mottle=smoothstep(.3,.72,broad.r*.7+mid.r*.3);
  base*=mix(.75,1.25,mottle);
  base=mix(base,base*vec3(1.12,.94,.9),smoothstep(.5,.8,pat(g/41.+.3).r)*.4);
  base*=(1.-.3*crease)*mix(.94,1.05,fine.r);
  float scar=max(mark.r*smoothstep(.5,.65,pat(g/120.+.7).r),wear*smoothstep(.3,.6,mid.r));
  if(vKind>10.5) scar*=.3;
  base=mix(base,base*1.9+vec3(.03,.028,.025),scar*.6);
  rscale=vec2(34.,22.); rw=vec4(1.,0.,0.,-.5); relief=.3;
  rough=mix(.5,.3,smoothstep(.3,.7,mid.r)); wet=.8;
  if(vKind<.5&&vMore.x>.5){ rough=.6; wet=.4; }
  if(vKind>10.5){ facet=.35*vMore.x; relief=.22; }
}else if(kind<1.5){
  // Coarse scales.
  vec2 warp=g+(mid.r-.5)*1.5;
  vec4 sc=pat(warp/14.);
  base*=mix(.6,1.15,sc.g)*mix(.75,1.2,broad.r*.6+mid.r*.4);
  base=mix(base,base*1.9,max(wear*.6,mark.r*.5)*smoothstep(.4,.8,sc.g));
  rscale=vec2(14.); rw=vec4(.4,.7,0.,0.); relief=.4;
  rough=mix(.5,.3,sc.g); wet=.85;
}else if(kind<2.5){
  // Horn, grained along its length and scored.
  float streak=pat(vec2(g.x/14.,g.y/50.)).r;
  float streak2=pat(vec2(g.x/5.,g.y/30.)).r;
  float blotch=smoothstep(.5,.75,pat(g/vec2(22.,40.)+.2).r*.7+streak2*.3);
  float grow=smoothstep(.6,1.,fract(g.y*.3+broad.r*1.5+g.x*.03));
  float flake=smoothstep(.55,.6,pat(g/vec2(16.,26.)+.8).r*.8+fine.r*.2);
  base*=mix(.75,1.2,streak)*mix(.9,1.08,streak2)*(1.-.12*grow);
  base=mix(base,base*vec3(.5,.52,.58),blotch*.7);
  base*=1.+.15*flake;
  vec4 m2=texture2D(marks,g/60.+.37);
  float score=max(m2.g*.8,m2.r);
  base*=1.-.6*m2.b;
  base=mix(base,base*2.+vec3(.04,.038,.034),clamp(score*.5*shade,0.,1.));
  base=mix(base,gilt,clamp(wear*wear*smoothstep(.35,.7,mid.r*.6+streak*.6)*.85,0.,1.)*hard);
  rscale=vec2(14.,40.); rw=vec4(.8,0.,-.15,-.2); relief=.25;
  rough=mix(.45,.3,wear); wet=.6; facet=.9;
}else if(kind<3.5){
  // Shell rich in metal: growth rings, pits, verdigris in the hollows, bright worn edges.
  float wob=broad.r*3.+mid.r*1.2;
  float ph=g.x*.4+wob*.8+1.5*pat(vec2(g.x/30.,.3)).r;
  float ring=fract(ph);
  float band=smoothstep(0.,.8,ring)*(1.-smoothstep(.8,1.,ring));
  float pits=smoothstep(.45,.85,pat(g/14.).b);
  float oxide=smoothstep(.3,.72,broad.r*.5+mid.r*.5+(1.-band)*.2);
  vec3 bronze=vec3(.14,.095,.05), green=vec3(.07,.085,.06);
  base=mix(bronze,green,oxide)*clamp(vTint.g/.068,.6,2.2);
  base*=mix(.68,1.18,band)*(1.-.5*pits)*mix(.85,1.12,fine.r);
  float edge=wear*1.15+(mid.r-.5)*.9+(fine.r-.5)*.4;
  float bare=smoothstep(.72,.9,edge);
  bare=max(bare,mark.g*.4*smoothstep(.45,.6,broad.r));
  base=mix(base,vec3(.55,.37,.14),bare);
  metal=mix(.25,.45,bare); rough=mix(.48,.32,bare)+pits*.2;
  slope.x=(ring<.8?.4:-1.6)*.18;
  rscale=vec2(16.); rw=vec4(.6,0.,-.35,0.); relief=.3;
  wet=.6; facet=.4;
}else if(kind<4.5){
  // Wet flesh.
  float fib=pat(vec2(g.x/9.,g.y/18.)).a;
  base*=mix(.75,1.25,mid.r)*(1.-.3*fib);
  rscale=vec2(9.,18.); rw=vec4(.6,0.,0.,-.5); relief=.4;
  rough=.3; wet=.8;
  float veins=.55+.8*pat(g/10.).r-.45*fib;
  if(vSlot>.5) glow+=base*vec3(.4,.25,.22)*alive*shade;
  glow+=mix(vec3(1.,.3,.04),vec3(1.,.64,.22),clamp(heat*veins-.3,0.,1.))*heat*max(veins,.15)*1.7;
}else if(kind<5.5){
  // A pale, clouded eye with a slit pupil.
  float r=length(g);
  float iris=smoothstep(1.25,.95,r);
  float pupil=smoothstep(1.,.8,length(g*vec2(6.,1.5)));
  float fib=pat(vec2(atan(g.y,g.x)*1.5,r*.3)).r;
  vec3 c=mix(vec3(.07,.06,.05),vec3(.58,.54,.45)*(.75+.45*fib)*mix(1.15,.4,smoothstep(.3,1.,r)),iris);
  c*=mix(1.,.5,smoothstep(0.,.5,g.y));
  c=mix(c,vec3(.005),pupil);
  base=c*mix(.15,.8,alive);
  glow=c*(.3+1.3*smoothstep(60.,200.,far))*alive;
  rough=.15; wet=1.;
}else if(kind<6.5){
  // Kelp, slick and a little translucent.
  float fib=pat(vec2(g.x/4.,g.y/30.)).r;
  base*=mix(.6,1.15,fib);
  glow+=base*.08;
  rough=.6; wet=.15; facet=.3;
}else if(kind<7.5){
  base=vec3(.05,.02,.01);
  glow=vec3(1.,.5,.12)*(1.+3.*vLook.z)*(1.+.2*sin(clock*20.));
  wet=0.;
}else if(kind>11.5){
  // A hold of old horn: dull, grained along its length, pitted, pale only where it is rubbed.
  float fibre=pat(vec2(g.x/4.,g.y/20.)).r*.6+pat(vec2(g.x/9.,g.y/30.)).r*.4;
  float pits=smoothstep(.6,.9,pat(g/8.).b);
  base*=mix(.75,1.25,fibre)*(1.-.35*pits);
  base=mix(base,vec3(.09,.09,.05),smoothstep(.5,.75,mid.r)*(1.-wear)*.5);
  float rub=smoothstep(.4,.9,wear+(mid.r-.5)*.6+(fibre-.5)*.5);
  base=mix(base,vec3(.55,.4,.21),rub*.75);
  rscale=vec2(5.,16.); rw=vec4(.8,0.,-.3,0.); relief=.3;
  rough=mix(.58,.4,rub); wet=.4; facet=.55;
}else if(kind>9.5){
  // Inside the mouth. Light from deep in the throat falls off along the wet walls.
  float fib=pat(vec2(g.x/9.,g.y/18.)).a;
  base*=mix(.8,1.2,mid.r)*(1.-.25*fib);
  rscale=vec2(9.,18.); rw=vec4(.7,0.,0.,-.4); relief=.35*(1.-.7*vLook.z);
  base=mix(base,vTint.rgb,vLook.z*.7);
  rough=.28; wet=.9;
  inner=1.;
  // Torn skin at the corners of the mouth: the edge frays and holes open behind it.
  if(vMore.w>0.){
    vec2 tq=vMore.xy;
    float fray=pat(vec2(tq.x/40.,tq.y/30.)+vMore.w).r*.8+pat(tq/10.+vMore.w).r*.2;
    tear=vMore.z+(fray-.5)*.3*smoothstep(.4,.8,vMore.z);
    if(tear>1.) discard;
    float rim=smoothstep(.8,1.,tear);
    base=mix(base,vec3(.22,.07,.06),rim*.5);
    shade=mix(shade,1.,rim);
  }
}else if(kind>8.5){
  // Teeth: smooth, stained, wet.
  float streak=pat(vec2(g.x/3.,g.y/12.)).r;
  base*=mix(.8,1.15,streak)*mix(.9,1.08,mid.r);
  base=mix(base,vec3(.5,.42,.3),wear*.4);
  rscale=vec2(4.,14.); rw=vec4(1.,0.,0.,0.); relief=.15;
  rough=.4; wet=.45; facet=.4;
  inner=.5;
}else{
  // Hide hardened into split layers like slate, grained along the way it grew.
  float layer=pat(vec2(g.x/40.,g.y/9.)).r;
  float grainL=pat(vec2(g.x/5.,g.y/45.)).r;
  float strata=smoothstep(.35,.65,fract(g.y*.3+broad.r*2.5+mid.r*.6));
  float mottle=smoothstep(.3,.7,broad.r*.5+mid.r*.5);
  base*=mix(.72,1.22,mottle)*mix(.9,1.08,layer)*mix(.94,1.04,strata)*mix(.85,1.15,grainL);
  base=mix(base,base*vec3(1.08,1.,.92),smoothstep(.45,.75,pat(g/37.+.5).r)*.6);
  // Bronze and green run down from the covers in soft streaks.
  float run=pat(vec2(g.x/12.,g.y/50.)+.4).r*.6+mid.r*.4;
  float stain=smoothstep(.15,.95,vMore.w+(run-.5)*.9);
  vec3 ore=mix(vec3(.16,.105,.045),vec3(.07,.105,.06),smoothstep(.35,.65,pat(g/31.+.9).r));
  base=mix(base,ore*mix(.65,1.3,mottle),stain*.8);
  metal=stain*.15;
  // Pale salt dries in broad crusts along the keels.
  float crust=smoothstep(.45,.95,vMore.z+(broad.r-.5)*.7+(mid.r-.5)*.6+(grainL-.5)*.5);
  base=mix(base,vec3(.3,.29,.27)*mix(.85,1.1,fine.r),crust*.6);
  float rough2=(mid.r-.5)*.7+(fine.r-.5)*.3+(grainL-.5)*.3;
  float chip=smoothstep(.45,.85,wear+rough2);
  base=mix(base,base*2.+vec3(.04,.038,.034),chip*.7);
  // Only the most worn tips show warm gold, in narrow broken lines.
  float gold=smoothstep(.9,1.02,wear+rough2*.8);
  base=mix(base,gilt,gold*.85);
  metal=max(metal,gold*.3);
  base=mix(base,base*1.7,mark.r*.5*smoothstep(.45,.6,broad.r));
  // A few old wounds: ragged gouges raked across the plate.
  float scar=vLook.z;
  if(scar>.1){
    float ang=.55+scar*.7;
    vec2 sq2=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*((vMore.xy-vec2(0.,.72))*vec2(8.,30.));
    sq2.x+=(mid.r-.5)*1.6+(fine.r-.5)*.5+.6*sin(sq2.y*.5);
    float lane=floor(sq2.x/3.+.5);
    float lx=sq2.x-lane*3.;
    float h1=fract(sin(lane*12.9+scar*78.2)*437.5);
    float reachL=6.+h1*5.-abs(lane)*2.;
    float along2=1.-smoothstep(reachL*.2,reachL,abs(sq2.y+(h1-.5)*6.));
    float on=step(abs(lane),1.5)*along2;
    float gouge=(1.-smoothstep(.1,.2+.45*along2,abs(lx)))*on;
    float bruise=(1.-smoothstep(.3,1.5,abs(lx)))*on;
    base*=1.-.6*bruise;
    base=mix(base,vec3(.3,.25,.21),gouge*.8);
    slope.x+=gouge*.5*sign(lx);
  }
  rscale=vec2(12.,40.); rw=vec4(.8,0.,-.3,-.3); relief=.25;
  // Gaps stay dark and wet.
  float damp=1.-smoothstep(.2,.7,shade);
  rough=mix(mix(.55,.36,chip),.35,damp); rough=mix(rough,.75,crust); wet=mix(mix(.6,.85,damp),.2,crust); facet=.9;
}
// The sea darkens and slicks whatever wades in it.
float soaked=1.-smoothstep(4.,26.,vAt.y+broad.r*8.);
if(kind<3.5||(kind>7.5&&kind<8.5)){ base*=1.-.4*soaked; wet=max(wet,soaked); rough=mix(rough,.3,soaked); }
base=mix(vec3(dot(base,vec3(.33)))*.85,base,.5+.5*alive);
diffuseColor.rgb=base*shade;
totalEmissiveRadiance+=glow;
if(clay>.5){diffuseColor.rgb=vec3(.32)*mix(.6,1.,shade); totalEmissiveRadiance=glow*.5; relief=0.; slope=vec2(0.); metal=0.; rough=.6;}
`;

const bumpCode = `
#include <normal_fragment_maps>
{
  vec3 dp1=dFdx(-vViewPosition), dp2=dFdy(-vViewPosition);
  // Hard faces, as if cut.
  vec3 cutN=normalize(cross(dp1,dp2));
  if(dot(cutN,normal)<0.) cutN=-cutN;
  normal=normalize(mix(normal,cutN,facet));
  vec2 du1=dFdx(g), du2=dFdy(g);
  vec3 p2=cross(dp2,normal), p1=cross(normal,dp1);
  vec3 T=p2*du1.x+p1*du2.x, B=p2*du1.y+p1*du2.y;
  float inv=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));
  vec2 q=g/rscale; float e=.004;
  float h0=dot(pat(q),rw), h1=dot(pat(q+vec2(e,0.)),rw), h2=dot(pat(q+vec2(0.,e)),rw);
  vec2 d=vec2(h1-h0,h2-h0)/e*relief*.06*(min(rscale.x,rscale.y)/rscale)+slope;
  d*=.4+.6*near;
  normal=normalize(normal-(T*d.x+B*d.y)*inv);
}
`;

const finish = `
{
  vec3 V=normalize(vViewPosition);
  vec3 Nw=(vec4(normal,0.)*viewMatrix).xyz;
  vec3 Vw=(vec4(V,0.)*viewMatrix).xyz;
  float fres=pow(1.-clamp(dot(normal,V),0.,1.),4.);
  vec3 R=reflect(-Vw,Nw);
  // The storm sky mirrored in wet skin.
  float up=smoothstep(-.1,.5,R.y);
  vec3 sky=mix(vec3(.03,.04,.06),vec3(.38,.46,.58),up);
  float sun=max(dot(R,sunDir),0.);
  sky+=vec3(1.,.8,.55)*(pow(sun,24.)*2.5+pow(sun,4.)*.35);
  float gloss=wet*(1.-rough*.8);
  vec3 spec=sky*(.04+.96*fres)*gloss*shade;
  spec+=sky*base*metal*2.2*shade;
  if(clay<.5){
    if(inner>.75){
      // Deep inside, little of the sky reaches the walls.
      outgoingLight*=.7;
      spec*=.5;
    }
    outgoingLight+=spec;
    // Storm light from above and to the right of whoever looks, so that every cut plane has its
    // own value from any side.
    vec3 ahead=normalize((vec4(0.,0.,-1.,0.)*viewMatrix).xyz*vec3(1.,0.,1.)+vec3(0.,0.,1e-4));
    vec3 right=vec3(-ahead.z,0.,ahead.x);
    vec3 key=normalize(right*.5+vec3(0.,.7,0.)-ahead*.55);
    float lit=smoothstep(0.,.9,dot(Nw,key));
    float top=Nw.y*.5+.5;
    vec3 fill=mix(vec3(.1,.11,.14),vec3(.23,.26,.32),top)+vec3(.56,.59,.66)*lit;
    // The last warm light of the evening grazes it low from behind on the other side.
    vec3 dusk=normalize(-right*.75+vec3(0.,.15,0.)+ahead*.7);
    fill+=vec3(.42,.24,.11)*smoothstep(.3,1.,dot(Nw,dusk));
    // Light off the sea grazes the underside, so ribs and muscle read from below.
    fill+=vec3(.15,.17,.21)*max(dot(Nw,normalize(-ahead*.5+vec3(0.,-.8,0.)+right*.35)),0.);
    float open=inner>.75?.55:kind>5.5&&kind<6.5?.6:1.;
    outgoingLight+=diffuseColor.rgb*fill*(.85+.25*near)*open;
    // Wet glints.
    float shine=mix(70.,16.,rough);
    outgoingLight+=vec3(.65,.72,.85)*pow(max(dot(Nw,normalize(key+Vw)),0.),shine)*gloss*.6*shade*open;
    outgoingLight+=vec3(.95,.62,.3)*pow(max(dot(Nw,normalize(dusk+Vw)),0.),shine)*gloss*.5*shade*open;
    if(inner>0.&&maw.w>0.){
      // A soft light far down the throat.
      vec3 L=maw.xyz-vAt;
      float d=length(L);
      L/=max(d,1e-3);
      float reach=1./(1.+d*d/60.);
      reach*=1.-smoothstep(10.,32.,d);
      float face=clamp(dot(Nw,L)*.6+.4,0.,1.);
      vec3 warm=mix(vec3(1.,.28,.05),vec3(1.,.52,.18),reach);
      vec3 wall=diffuseColor.rgb*2.4+vec3(.03,.01,.006);
      outgoingLight+=warm*wall*reach*face*maw.w*2.*inner;
      outgoingLight+=warm*pow(max(dot(Nw,normalize(L+Vw)),0.),20.)*reach*maw.w*.6*inner;
      if(inner>.75){
        // The glow itself hangs in the air of the throat: round and soft from every side.
        vec3 ray=-Vw;
        vec3 to=maw.xyz-cameraPosition;
        float off=length(cross(ray,to));
        float halo=exp(-off*off/36.)*(.3+.7*vLook.z);
        float core=exp(-off*off/12.)*vLook.z;
        outgoingLight+=(vec3(1.,.3,.06)*halo*.35+vec3(1.,.55,.2)*core*.3)*maw.w*(.8+.4*broad.r);
      }
    }
  }
  if(clay>1.5) outgoingLight=vec3(0.);
}
#include <opaque_fragment>
`;

/** One skin for the whole animal: hide, scale, horn, shell, flesh and eye. */
export function skin(count: number) {
  const packed = new Float32Array(count * 12);
  const uniforms = {
    bones: { value: packed },
    state: { value: Array.from({ length: 8 }, () => new Vector4()) },
    breath: { value: new Vector4() },
    clay: { value: 0 },
    alive: { value: 1 },
    clock: { value: 0 },
    pattern: { value: patterns() },
    marks: { value: scars() },
    sunDir: { value: breakLight },
    /** Where the light deep in the throat is, and how strong. */
    maw: { value: new Vector4() },
    /** How kelp trails behind a moving body, and the time for its sway. */
    drift: { value: new Vector4() },
  };
  const material = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.6 });
  material.customProgramCacheKey = () => `hushbill-${count}`;
  // The lamp that follows the head would paint the bill orange. It only warms it a little; flesh
  // and wounds take it in full.
  const lights = ShaderChunk.lights_fragment_begin.replace(
    "getPointLightInfo( pointLight, geometryPosition, directLight );",
    `getPointLightInfo( pointLight, geometryPosition, directLight );
    if(directLight.color.r>directLight.color.b*2.) directLight.color*=vSlot>.5?1.:.08*smoothstep(4.,18.,length(pointLight.position-geometryPosition));`,
  );
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      moving(count) +
      vary +
      shader.vertexShader
        .replace(
          "#include <beginnormal_vertex>",
          "mat4 carriedBy=carried(); vec3 objectNormal=mat3(carriedBy)*normal;",
        )
        .replace(
          "#include <begin_vertex>",
          `vec3 transformed=(carriedBy*vec4(moved(),1.)).xyz;
          if(look.x>5.5&&look.x<6.5&&drape.w>0.){
            vec3 hn=vec3(0.);
            transformed=hung(carriedBy,transformed,hn);
            vNormal=normalize(normalMatrix*hn);
          }
          vTint=tint; vLook=look; vMore=drape; vKind=look.x; vSlot=hang.w; vGrain=grain; vState=state[int(hang.w+.5)];
          vAt=(modelMatrix*vec4(transformed,1.)).xyz;`,
        );
    shader.fragmentShader =
      vary +
      surface +
      shader.fragmentShader
        .replace("#include <color_fragment>", colour)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(rough,.08,1.);")
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor=metal;")
        .replace("#include <normal_fragment_maps>", bumpCode)
        .replace("#include <lights_fragment_begin>", lights)
        .replace("#include <opaque_fragment>", finish);
  };
  const depth = new MeshDepthMaterial({ side: DoubleSide });
  depth.customProgramCacheKey = () => `hushbill-depth-${count}`;
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      moving(count) +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "mat4 carriedBy=carried(); vec3 hn=vec3(0.); vec3 transformed=hung(carriedBy,(carriedBy*vec4(moved(),1.)).xyz,hn);",
      );
  };
  return {
    material,
    depth,
    uniforms,
    send(bones: Matrix4[]) {
      bones.forEach((m, i) => {
        const e = m.elements;
        for (let r = 0; r < 3; r++) {
          const o = i * 12 + r * 4;
          packed[o] = e[r];
          packed[o + 1] = e[r + 4];
          packed[o + 2] = e[r + 8];
          packed[o + 3] = e[r + 12];
        }
      });
    },
  };
}
