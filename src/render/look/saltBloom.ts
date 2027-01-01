import { PlaneGeometry, ShaderMaterial, type Vector4 } from "three";
import { TILE } from "../../sim/salt";
import { noise } from "./tide";

/** A fragile film advances from all four lips. It never writes depth into the open hole. */
export function saltBloom(falling: Vector4) {
  const geometry = new PlaneGeometry(2 * TILE.hx, 2 * TILE.hz).rotateX(-Math.PI / 2);
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { falling: { value: falling } },
    vertexShader: `
      attribute vec4 state;
      varying vec2 q;
      varying float age;
      varying vec3 p;
      void main(){
        q=uv*2.-1.;
        age=state.x;
        p=(instanceMatrix*vec4(position,1.)).xyz;
        p.y-=.036+.29*(1.-age);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 q;
      varying vec3 p;
      varying float age;
      uniform vec4 falling;
      ${noise}
      void main(){
        if(falling.w>0. && distance(p,falling.xyz)<2.2)discard;
        float d=1.-max(abs(q.x),abs(q.y));
        vec2 st=abs(q.x)>abs(q.y)?p.zx:p.xz;
        float r=n(st*3.);
        float u=st.x*16.+st.y*3.+r*.85;
        float needle=1.-abs(fract(u)*2.-1.);
        float tip=needle*(.11+.17*h(vec2(floor(u),0.)));
        float front=age*1.21-d+.19*(r-.5);
        if(front+tip<.0)discard;
        float flower=1.-smoothstep(.0,.21,front);
        float blade=.42+.58*needle;
        vec3 c=mix(vec3(.77,.32,.26),vec3(1.7,1.37,1.07),blade*flower);
        gl_FragColor=vec4(c,(.26+flower*.68)*smoothstep(.0,.1,age));
        #include <colorspace_fragment>
      }`,
  });
  return { geometry, material };
}
