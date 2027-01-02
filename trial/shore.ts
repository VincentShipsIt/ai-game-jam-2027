import {
  Color,
  DirectionalLight,
  FogExp2,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";
import { type Motion, smooth } from "./motion";

const sky = `
float hash(vec2 p){return fract(sin(dot(mod(p,1024.),vec2(12.33,31.77)))*4375.5453);}
float n(vec2 p){
 vec2 a=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
}
float clouds(vec2 p){return .57*n(p)+.25*n(p*2.7)+.13*n(p*6.)+.05*n(p*17.);}
vec3 mist(vec3 ray){
 float h=ray.y;
 vec2 p=vec2(atan(ray.x,ray.z),h);
 float a=clouds(p*vec2(6.,12.));
 vec3 c=mix(vec3(.64,.74,.82),vec3(.125,.22,.35),smoothstep(.0,.63,h+.46*a-.17));
 float sun=1.-smoothstep(.0,.43,length(p-vec2(.01,.17)));
 c+=vec3(.48,.33,.15)*sun*(1.15-a);
 for(int i=1;i<=3;i++){
  float f=float(i);
  float ridge=clouds(vec2(5.*p.x+18.*f,1.6*f))+.026*n(p*200.);
  float y=(ridge-.33)*(.44-f*.085)+.045-f*.026;
  float fog=smoothstep(0.,.13,h);
  fog*=.44+.68*clouds(p*vec2(54.,14.));
  c=mix(c,mix(vec3(.31,.43,.55),vec3(.095,.165,.22),fog)*(.98-.15*f),1.-smoothstep(y,y+.003,h));
 }
 return mix(vec3(.36,.48,.56),c,smoothstep(-.012,.052,h));
}
`;
export function shore(scene: Scene) {
  scene.fog = new FogExp2("#9ab7c8", 0.012);
  scene.background = new Color("#9eafbf");
  const hemi = new HemisphereLight("#d9edff", "#b3acac", 1.45);
  const sun = new DirectionalLight("#fff0ce", 2.24);
  sun.position.set(-4, 6, -3);
  const rim = new DirectionalLight("#d2ecff", 3.3);
  rim.position.set(1, 2, 4);
  scene.add(hemi, sun, rim);
  const uniforms = { travel: { value: 0 }, lift: { value: 0 } };
  const landscape = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `varying vec3 ray;
    void main(){gl_Position=vec4(position.xy,.99,1.);
    ray=transpose(mat3(viewMatrix))*vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);}`,
      fragmentShader: `varying vec3 ray;
    uniform float travel,lift;
    ${sky}
    void main(){
      vec3 d=normalize(ray);
      vec3 c=mist(d);
      if(d.y<0.){
        vec3 p=cameraPosition-d*cameraPosition.y/d.y;
        vec2 st=p.xz+vec2(0,travel);
        float dist=length(p-cameraPosition);
        float w=clouds(st*vec2(.86,2.4)+clouds(st*.84)*.8);
        float r=clouds(st*vec2(2.7,10.)+1.6*w);
        vec3 sea=mix(vec3(.018,.048,.095),vec3(.19,.28,.37),w);
        sea+=vec3(.26,.31,.33)*smoothstep(.68,.81,r)*smoothstep(.41,.6,w);
        sea+=vec3(.04,.04,.055)*step(.51,w);
        sea+=vec3(.15,.128,.09)*(1.-smoothstep(.0,.53,abs(d.x)))*r*r;
        float contact=exp(-dot(p.xz,p.xz)*3.)*.52+exp(-dot(p.xz,p.xz)*13.)*.38;
        vec2 under=p.xz+vec2(.16,.18)*r;
        float reflection=exp(-dot(under*vec2(2.7,.86),under*vec2(2.7,.86)));
        sea*=1.-min(.88,contact+.42*reflection)*exp(-lift*1.6);
        float glint=exp(-abs(under.x-.29+w*.13)*15.-abs(under.y+.72)*1.8);
        sea+=vec3(.86,.43,.09)*glint*smoothstep(.42,.73,r)*exp(-lift);
        sea+=vec3(.03,.055,.07)*smoothstep(3.,16.,dist);
        c=mix(sea,c,smoothstep(4.,38.,dist));
      }
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
    }),
  );
  landscape.frustumCulled = false;
  landscape.renderOrder = -5;
  scene.add(landscape);
  return uniforms;
}
export function frame(camera: PerspectiveCamera, m: Motion, far: boolean) {
  const { t, height, arc } = m;
  const retreat = far ? 1 : smooth((t - 21.42) / 1.8);
  camera.fov = 38 + 24 * retreat;
  camera.updateProjectionMatrix();
  const ramp = (a: number, b: number, r: number) => smooth((t - a) / r) * smooth((b - t) / r);
  const airborne = ramp(4.7, 13.7, 1.24),
    tether = ramp(6.6, 13.37, 1.3);
  const combat = ramp(13.13, 18.16, 1.1),
    heavy = ramp(16.74, 20.56, 1.08);
  const close =
    4.59 +
    0.68 * (ramp(1.5, 5.6, 1) + ramp(20.3, 24, 0.93)) +
    2.24 * airborne +
    1.93 * combat +
    1.83 * heavy -
    0.46 * ramp(19.77, 21.5, 0.58);
  const away = close + (7 - close) * retreat;
  const yaw = 0.18 * Math.cos(t * 0.43) + 0.29 * combat + 0.63 * heavy + 1.13 * tether + 0.22 * arc;
  const y = 0.955 + 0.72 * height + 0.14 * tether + 0.22 * heavy - 0.093 * ramp(19.71, 21.3, 0.52);
  camera.position.set(
    -away * Math.sin(yaw),
    y + 0.37 + 0.41 * smooth((t - 13) / 2) + 0.6 * retreat,
    -away * Math.cos(yaw),
  );
  camera.lookAt(new Vector3(0, y, 0));
}
export function camera(aspect = 640 / 720) {
  return new PerspectiveCamera(38, aspect, 0.04, 80);
}
