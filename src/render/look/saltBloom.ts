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
        p.y-=.085+.26*(1.-age);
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
        // Slender, forked needles advance ahead of the film. Leave the dark
        // centre and the walls readable even after the last points touch.
        vec2 st=abs(q.x)>abs(q.y)?p.zx:p.xz;
        float d=1.-max(abs(q.x),abs(q.y));
        float r=n(st*2.7);
        float fan=n(vec2(st.x*1.83,floor(st.y*.05)));
        float u=st.x*7.7+st.y*1.8+r*.72+fan*1.47;
        float v=u*2.16-st.y*11.;
        float needle=1.-abs(fract(u)*2.-1.);
        float fork=1.-abs(fract(v)*2.-1.);
        float tip=pow(needle,2.)*(.065+.32*h(vec2(floor(u),0.)))+.078*fork;
        float front=age*age*1.16-d+.28*(r-.5)+.19*(fan-.54);
        if(front+tip<.0)discard;
        float edge=1.-smoothstep(.0,.11,front);
        float frost=(.26+.43*needle+.2*fork)*edge;
        // Keep sparse white spines attached to the lips after the growing fronts meet.
        float spines=smoothstep(.57,.93,needle+.19*fork)*(1.-smoothstep(.08,.27+.32*fan,d));
        frost=max(frost,spines*smoothstep(.55,.8,age)*.86);
        float rim=(1.-smoothstep(.0,.16,d))*smoothstep(.29,.76,r+.31*needle);
        float veil=.1+.048*n(p.xz*4.);
        vec3 c=mix(vec3(.71,.21,.23),vec3(2.1,1.43,1.19),frost+rim*.24);
        gl_FragColor=vec4(c,min(.97,veil+frost+.54*rim)*smoothstep(.0,.16,age));
        #include <colorspace_fragment>
      }`,
  });
  return { geometry, material };
}
