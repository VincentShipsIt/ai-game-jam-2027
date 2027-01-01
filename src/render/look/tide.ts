import {
  type Color,
  Matrix4,
  type Mesh,
  type Object3D,
  PerspectiveCamera,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from "three";

export const noise = `
  float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }`;

/** Layer one contains only silhouettes that read at the scale of a ripple. */
export function reflect(object: Object3D) {
  object.traverse((m) => m.layers.enable(1));
}

export function tide(fog: Color, inside = false) {
  const target = new WebGLRenderTarget(576, 324);
  const mirror = new PerspectiveCamera();
  mirror.layers.set(1);
  const projection = new Matrix4();
  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      eyeAt: { value: new Vector3() },
      fog: { value: fog },
      image: { value: target.texture },
      liveReflection: { value: true },
      mirror: { value: projection },
    },
    vertexShader: inside
      ? `varying vec3 p; varying vec4 reflected; uniform mat4 mirror;
    void main(){ vec4 w=modelMatrix*vec4(position,1.);p=w.xyz; reflected=mirror*w;gl_Position=projectionMatrix*viewMatrix*w; }`
      : swell,
    fragmentShader: inside
      ? `varying vec3 p; varying vec4 reflected; uniform sampler2D image;uniform vec3 fog,eyeAt;uniform float time;uniform bool liveReflection;
    ${noise}
    void main(){
      vec3 ray=p-eyeAt;
      float d=length(ray);
      vec2 dir=normalize(ray.xz+.0001);
      vec2 q=p.xz*vec2(1.,2.3);
      float wave=n(q*.6+time*vec2(.36,.8))-.5;
      float r=n(q*2.+time*vec2(-.28,.6))-.5;
      float chop=h(floor(vec2(q.x*2.,q.y*4.)+wave*1.5))-.5;
      float slope=(wave*.5+r*.34+chop*.24)/(1.+d*.012);
      vec3 reflection=fog*(.54+.34*n(q*.09+wave*.18));
      if(liveReflection){
        vec2 uv=reflected.xy/reflected.w*.5+.5+vec2(r*.025,slope*.19);
        reflection=texture2D(image,clamp(uv,.002,.998)).rgb;
      }
      float shine=pow(1.-clamp(-ray.y/d,0.,1.),2.);
      vec3 bed=vec3(.029,.049,.063)*(.5+n(q*.19));
      vec3 c=mix(bed,reflection,clamp(.24+.54*shine+slope*.5,.1,.9));
      c+=vec3(.38,.47,.56)*max(.0,slope+.02)*(.4+shine);
      float gold=abs(dir.x+(.3*slope)+(eyeAt.x/max(1.,eyeAt.z+224.)));
      float path=exp(-gold*32.)*max(0.,-dir.y)*shine;
      c+=vec3(1.,.51,.14)*path*(.06+smoothstep(.05,.25,slope)*1.5);
      c=mix(c,fog,1.-exp(-d*d*.000085));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
      : surf,
  });
  // Render once before the nearest pool. Keep the main frame's counters and shadow map.
  function pool(mesh: Mesh, height: (eye: Vector3) => number = () => mesh.position.y) {
    mesh.renderOrder = -100;
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (camera === mirror) return;
      // Both views set the sun's shadow flag from Quality immediately before drawing.
      // In light mode keep the ripples and glints without drawing a second scene.
      const live = scene.children.some((light) => "isLight" in light && light.castShadow);
      material.uniforms.liveReflection.value = live;
      if (!live) return;
      for (const light of scene.children) if ("isLight" in light) light.layers.enable(1);
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.matrixAutoUpdate = false;
      mirror.matrix.copy(camera.matrixWorld);
      // Reflect world Y, then reverse camera X to keep a right-handed view.
      const e = mirror.matrix.elements;
      e[0] *= -1;
      e[2] *= -1;
      e[5] *= -1;
      e[9] *= -1;
      e[13] = 2 * height(camera.position) - e[13];
      mirror.updateMatrixWorld(true);
      projection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      const previous = renderer.getRenderTarget(),
        shadows = renderer.shadowMap.autoUpdate,
        reset = renderer.info.autoReset;
      renderer.shadowMap.autoUpdate = false;
      renderer.info.autoReset = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.info.autoReset = reset;
        renderer.shadowMap.autoUpdate = shadows;
      }
    };
  }
  return { material, pool };
}

// Three crossing wave trains. Sharpen the tops and stretch the troughs.
// The flooded path stays below the rings (0.35 m), even at a spring crest.
export const waveHeight = `
uniform vec2 shallows;
vec3 phases(vec2 p){
  float warp=sin(dot(p,vec2(.127,.081))-time*.71);
  return vec3(dot(p,vec2(-.106,.215)),dot(p,vec2(.083,.358)),dot(p,vec2(-.41,.56)))
    +vec3(.62,-.54,.48)*warp-time*vec3(1.34,1.77,2.2);
}
float waveHeight(vec2 p){
  vec3 waves=sin(phases(p));
  float surge=dot(waves,vec3(.56,.29,.15));
  float shoal=smoothstep(42.,135.,abs(p.x));
  vec2 outer=smoothstep(shallows,shallows+vec2(50.,73.),vec2(abs(p.x),-p.y));
  float chop=.046*sin(dot(p,vec2(.34,.95))-time*2.1)+.027*sin(dot(p,vec2(-.88,1.64))-time*2.6);
  float range=distance(p,cameraPosition.xz);
  float scale=.126+.048*shoal+2.42*max(outer.x,outer.y)*smoothstep(42.,95.,range);
  return scale*(surge+.36*surge*surge-.09)+chop*(1.-smoothstep(18.,44.,range));
}`;

// Spend most vertices in the first few metres. The mirror stays on the
// mean waterline so a crest can't fold the reflected image over itself.
const swell = `varying vec3 p; varying vec4 reflected; uniform mat4 mirror; uniform float time;
${waveHeight}
void main(){
  vec2 grid=position.xz;
  vec2 xz=cameraPosition.xz+grid*(26.+145.*grid*grid+1650.*pow(abs(grid),vec2(12.)));
  p=vec3(xz.x,waveHeight(xz),xz.y);
  reflected=mirror*vec4(p.x,0.,p.z,1.);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const surf = `
varying vec3 p; varying vec4 reflected;
uniform sampler2D image,grain,rocks;
uniform vec3 fog,eyeAt,sun,lamp;
uniform vec4 feet[4],hunter,wakes[5];
uniform float time;
uniform bool liveReflection;
vec4 field(vec2 q){return texture2D(grain,q/256.);}
${waveHeight}
void main(){
  vec3 ray=p-eyeAt;
  float d=length(ray);
  vec2 dir=normalize(ray.xz+.0001);
  vec2 q=vec2(p.x,p.z+.17*p.x);
  vec2 wind=vec2(-1.35,.76)*time;
  vec3 wash=field(q*vec2(.23,.58)-wind*.43).rgb-.5;
  vec3 broad=field(q*vec2(.96,2.8)-wind+wash.xy*1.78).rgb-.5;
  vec3 ripple=field(q*vec2(3.1,10.4)+wind+broad.rg*1.63).rgb-.5;
  // Bias the short ripples toward the sharper mip at grazing angles.
  vec3 chop=texture2D(grain,(q*vec2(14.,42.)-wind*3.+ripple.xy*2.)/256.,-1.).rgb-.5;
  vec3 phase=phases(p.xz);
  vec3 waves=sin(phase);
  float face=dot(cos(phase),vec3(.39,.28,.33));
  float ridge=dot(waves,vec3(.56,.29,.15));
  float slope=dot(vec4(wash.y,broad.x,ripple.y,chop.z),vec4(.24,.44,.38,.31))+.13*waves.z+.19*face;
  float shine=pow(1.-clamp(-ray.y/d,0.,1.),2.);
  float coast=smoothstep(68.,148.,abs(p.x));
  vec3 reflection=fog*(.22+.24*shine);
  float foam=0.;
  if(liveReflection){
    vec2 uv=reflected.xy/reflected.w*.5+.5+vec2(.035*ripple.x,.21*slope)/(1.+d*.015);
    reflection=texture2D(image,clamp(uv,.002,.998)).rgb;
    vec3 streak=texture2D(image,clamp(uv+vec2(.005*broad.x,.095*ripple.y),.002,.998)).rgb;
    float amber=smoothstep(.12,.56,max(reflection.r-reflection.b,streak.r-streak.b));
    reflection+=vec3(3.6,1.45,.24)*amber*smoothstep(-.06,.28,chop.r+ripple.y);
    float ledge=texture2D(rocks,vec2(.5,.21484375)+p.xz/vec2(512.,-1024.)).a;
    foam=ledge*.79;
  }
  for(int i=0;i<4;i++){
    vec4 foot=feet[i];
    float gap=length((p.xz-foot.xy)*vec2(1.,.79))-foot.z;
    foam+=foot.w*(1.-smoothstep(-2.,6.,gap+3.*wash.b));
  }
  // Backwash expands behind a strike. Its broken edge is slower and
  // wider than the sharp, solid warning ring.
  for(int i=0;i<5;i++){
    vec4 wake=wakes[i];
    float gap=distance(p.xz,wake.xy)-wake.z+wash.x*6.+broad.z;
    foam+=wake.w*(1.-smoothstep(.2,5.6,abs(gap)));
  }
  vec3 bed=vec3(.009,.021,.036)*(.85+broad.y);
  vec3 c=mix(bed,reflection,clamp(.12+.26*shine+slope*.58,.045,.68));
  c*=.83+.41*ridge+.25*wash.r+.34*face;
  c+=vec3(.065,.14,.18)*smoothstep(.19,.81,ridge)*max(0.,face+.31*wash.y);
  c+=vec3(.09,.17,.22)*max(0.,slope+.31*ridge+.08);
  // Only steep, sunward facets catch the break in the clouds.
  float crossWind=length(dir-normalize(sun.xz)+vec2(.145*ripple.r+.072*broad.z,0.));
  float glint=smoothstep(.128,.38,slope+chop.y*.46);
  float lane=exp(-crossWind*14.);
  c+=vec3(1.,.93,.84)*lane*(.075+glint*5.4)*sqrt(shine);
  vec2 light=lamp.xz-eyeAt.xz;
  float along=dot(dir,light);
  float across=abs(dot(vec2(-dir.y,dir.x),light)+ripple.x*.42+broad.z*.27);
  float focus=along*eyeAt.y/max(.1,eyeAt.y+lamp.y);
  float trail=exp(-across*6.-abs(length(ray.xz)-focus)*.9);
  c+=vec3(4.6,1.84,.29)*hunter.w*trail*glint*(1.-smoothstep(1.,3.,lamp.y));
  float reach=distance(p.xz,hunter.xy);
  float contact=hunter.w*(1.-smoothstep(.1,1.,hunter.z));
  c*=1.-contact*.67*(1.-smoothstep(.08,.84,reach));
  foam+=contact*(1.-smoothstep(.18,.87,reach+ripple.y*.32));
  // Streaks shear off the leeward side and dissolve between crests.
  float froth=smoothstep(.21,.89,ridge+.49*wash.x+.29*broad.y);
  foam+=froth*(.92+.36*coast)+.27*coast;
  vec2 comb=field(q*vec2(1.7,14.)-wind*1.6+wash.xy*4.).xy;
  foam+=.32*comb.x*froth;
  // Cellular gaps and small glints break the foam into windrows.
  vec2 cell=texture2D(grain,(q*vec2(18.,26.)-wind*5.+comb*2.+broad.rg*3.)/256.,-1.3).rg;
  float bubbles=smoothstep(.15,.43,abs(cell.x-.5)+.46*abs(cell.y-.5));
  float lace=dot(vec4(wash.z,broad.z,ripple.x,chop.y),vec4(.45,.49,.42,.38));
  float white=smoothstep(.53,1.19,foam+lace+.38*bubbles);
  c=mix(c,vec3(.48,.62,.73)*(.8+.55*lace+.64*lane),white*(.44+.51*bubbles));
  c+=vec3(.8,.87,.96)*white*lane*smoothstep(.39,.87,cell.x+chop.y);
  c=mix(c,fog,1.-exp(-d*d*.000005));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
