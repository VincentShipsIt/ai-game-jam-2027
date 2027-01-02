import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from "three";
import { random } from "../../sim/boxes";

/** Where water leaves the shoulders, in the frame of the chest: x, y, z, width, length of fall. */
const LIPS = [
  [26, 11, 11, 4.5, 44],
  [27.5, 11, 1, 3.5, 48],
  [21, 10, 15, 2.4, 32],
];

/** Thin falls of sea water that run off the heavy plates of the shoulders. */
export function rills() {
  const rand = random(808);
  const pos: number[] = [],
    uv: number[] = [],
    fall: number[] = [],
    idx: number[] = [];
  for (const s of [-1, 1])
    for (const [x, y, z, w, len] of LIPS) {
      const first = pos.length / 3;
      const seed = rand() * 10;
      const rows = 10;
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= 1; i++) {
          const v = j / rows;
          pos.push(s * x, y, z);
          uv.push(i, v);
          fall.push((i - 0.5) * w * (1 + v * 0.8), len * v ** 1.5, s * (1.5 + v * 3), seed);
        }
      for (let j = 0; j < rows; j++) {
        const a = first + j * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute("uv", new BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute("fall", new BufferAttribute(new Float32Array(fall), 4));
  geo.setIndex(idx);
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 }, strength: { value: 1 } },
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `attribute vec4 fall; uniform float time; varying vec3 st; varying float far; varying float drop;
    void main(){
      st=vec3(uv,fall.w); drop=fall.y;
      vec3 p=(modelMatrix*vec4(position,1.)).xyz;
      vec3 side=normalize(cross(vec3(0.,1.,0.),cameraPosition-p)+1e-4);
      p+=side*fall.x;
      p.x+=fall.z*sqrt(uv.y)+sin(uv.y*9.-time*3.+fall.w)*.3*uv.y;
      p.z+=uv.y*3.;
      p.y-=fall.y;
      far=distance(p,cameraPosition);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `uniform float time, strength; varying vec3 st; varying float far; varying float drop;
    float h(float n){return fract(sin(n)*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float k=i.x+i.y*57.;
      return mix(mix(h(k),h(k+1.),f.x),mix(h(k+57.),h(k+58.),f.x),f.y);}
    void main(){
      vec2 p=vec2(st.x*7.+st.z*13.,drop*.12-time*4.);
      float c=n(p)*.6+n(p*vec2(2.3,2.1))*.4;
      float edge=1.-abs(st.x*2.-1.);
      float a=smoothstep(.35,.6,c*edge*1.5-st.y*.45)*smoothstep(0.,.08,st.y)*(1.-smoothstep(.6,1.,st.y));
      vec3 col=mix(vec3(.3,.42,.6),vec3(.75,.85,1.),smoothstep(.4,.8,c));
      gl_FragColor=vec4(col,a*.55*strength*smoothstep(4.,20.,far));
      #include <colorspace_fragment>
    }`,
  });
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = "rills";
  mesh.userData.soft = true;
  return { mesh, material };
}
