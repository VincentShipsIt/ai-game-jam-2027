import { DoubleSide, ShaderMaterial } from "three";
import { Sculpt } from "./sculpt";

/** Water spills over the front lip, then falls vertically even as the shoulders roll. */
export function falls(side: number) {
  const s = new Sculpt();
  for (const [x, width, length] of [
    [-8, 8, 78],
    [0, 3, 70],
    [25, 4, 59],
  ]) {
    s.grid(12, 18, (u, v) => [
      [side * (x + (u - 0.5) * width), 6 - length * v, 18 + Math.min(1, v * 16) * 3],
      "#ffffff",
    ]);
  }
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 } },
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `varying vec2 st;
    void main(){
      st=uv;
      vec4 source=modelMatrix*vec4(position.x,6.,position.z,1.);
      source.y+=position.y-6.;
      source.x+=sign(source.x)*sqrt(uv.y)*6.;
      source.z+=sqrt(uv.y)*6.;
      gl_Position=projectionMatrix*viewMatrix*source;
    }`,
    fragmentShader: `uniform float time; varying vec2 st;
      float hash(vec2 p){return fract(sin(dot(p,vec2(23.12,45.21)))*2971.43);}
      void main(){
        float x=st.x+.023*sin(st.y*13.+time*2.);
        float d=sqrt(st.y)-time*.39;
        float foam=hash(floor(vec2(x*31.,d*9.)))+.5*hash(floor(vec2(x*83.,d*21.)));
        float fade=(1.-smoothstep(.48,1.,st.y))*smoothstep(0.,.16,min(x,1.-x));
        gl_FragColor=vec4(mix(vec3(.21,.33,.46),vec3(.75,.87,1.),foam*.67),fade*(.56+.36*foam));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = s.mesh(material);
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  return { mesh, material };
}
