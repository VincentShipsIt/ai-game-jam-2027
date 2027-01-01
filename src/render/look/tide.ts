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

export const waveHeight = `float waveHeight(vec2 xz){
  float y=.058*sin(dot(xz,vec2(.34,.95))-time*2.1)+.035*sin(dot(xz,vec2(-.88,1.64))-time*2.6);
  return y*(1.-smoothstep(25.,70.,distance(xz,cameraPosition.xz)));
}`;

// A fine grid around the viewer stretches out to the horizon. Keep the highest crest
// below the danger rings and sample in world space so the swell stays put as we run.
const swell = `varying vec3 p; varying vec4 reflected; uniform mat4 mirror; uniform float time;
${waveHeight}
void main(){
  vec2 grid=position.xz;
  vec2 xz=cameraPosition.xz+grid*(25.+1750.*pow(abs(grid),vec2(4.)));
  p=vec3(xz.x,waveHeight(xz),xz.y);
  reflected=mirror*vec4(p,1.);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;

const surf = `
varying vec3 p; varying vec4 reflected;
uniform sampler2D image,grain,rocks;
uniform vec3 fog,eyeAt,sun,lamp;
uniform vec4 feet[4],hunter;
uniform float time;
uniform bool liveReflection;
vec4 field(vec2 q){return texture2D(grain,q/256.);}
void main(){
  vec3 ray=p-eyeAt;
  float d=length(ray);
  vec2 dir=normalize(ray.xz+.0001);
  vec2 q=p.xz*vec2(1.47,5.3);
  vec2 drift=time*vec2(.31,1.2);
  vec3 broad=field(q*.44-drift*.45).rgb-.5;
  vec3 ripple=field(q*1.72+drift+broad.rg).rgb-.5;
  vec3 chop=field(q*5.2-drift*2.+ripple.xy).rgb-.5;
  float slope=dot(vec3(broad.x,ripple.y,chop.z),vec3(.48,.43,.32));
  float shine=pow(1.-clamp(-ray.y/d,0.,1.),2.);
  vec3 reflection=fog*.38;
  float foam=0.;
  if(liveReflection){
    vec2 uv=reflected.xy/reflected.w*.5+.5+vec2(.028*ripple.x,.23*slope)/(1.+d*.015);
    reflection=texture2D(image,clamp(uv,.002,.998)).rgb;
    // Pick up the lanterns in the mirror. Break up their trails at the ripple scale.
    vec3 streak=texture2D(image,clamp(uv+vec2(.005*broad.x,.095*ripple.y),.002,.998)).rgb;
    float amber=smoothstep(.09,.49,max(reflection.r-reflection.b,streak.r-streak.b));
    reflection+=vec3(4.1,1.65,.24)*amber*smoothstep(-.18,.24,chop.r+ripple.y);
    float ledge=texture2D(rocks,vec2(.5,.21484375)+p.xz/vec2(512.,-1024.)).a;
    foam=ledge*.54;
    for(int i=0;i<4;i++){
      vec4 foot=feet[i];
      float gap=length((p.xz-foot.xy)*vec2(1.,.79))-foot.z;
      foam+=foot.w*(1.-smoothstep(-2.,4.,gap+2.*broad.b));
    }
  }
  vec3 bed=vec3(.014,.028,.046)*(.9+broad.y);
  vec3 c=mix(bed,reflection,clamp(.13+.31*shine+slope*.56,.07,.72));
  c+=vec3(.09,.13,.19)*max(0.,slope+.03);
  // A wind-broken silver lane directly below the opening in the cloud deck.
  float crossWind=length(dir-normalize(sun.xz)+vec2(.21*ripple.r+.14*broad.z,0.));
  float glint=smoothstep(.025,.31,slope+chop.y*.46);
  c+=vec3(1.,.93,.84)*exp(-crossWind*9.5)*(.08+glint*5.7)*sqrt(shine);
  // A lantern this close can disappear between texels in the half-size mirror.
  // Scatter it around its true reflection point, only on the near side.
  vec2 light=lamp.xz-eyeAt.xz;
  float along=dot(dir,light);
  float across=abs(dot(vec2(-dir.y,dir.x),light)+ripple.x*.42+broad.z*.27);
  float focus=along*eyeAt.y/max(.1,eyeAt.y+lamp.y);
  float trail=exp(-across*6.-abs(length(ray.xz)-focus)*.9);
  c+=vec3(3.9,1.53,.21)*hunter.w*trail*glint*(1.-smoothstep(1.,3.,lamp.y));
  vec2 boot=p.xz-hunter.xy;
  float reach=length(boot);
  float contact=hunter.w*(1.-smoothstep(.1,1.,hunter.z));
  c*=1.-contact*.67*(1.-smoothstep(.08,.84,reach));
  foam+=contact*(1.-smoothstep(.18,.67,reach+ripple.y*.32));
  c=mix(c,vec3(.56,.68,.8),smoothstep(.43,1.2,foam+ripple.x*.59+chop.y*.45)*.83);
  c=mix(c,fog,1.-exp(-d*d*.000005));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`;
