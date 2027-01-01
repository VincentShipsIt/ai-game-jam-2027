import { DoubleSide, ShaderMaterial, type Vector3 } from "three";
import { Sculpt } from "./sculpt";
import { noise } from "./tide";

/** Each flank has a broad spillway, a fork around the gate and a smaller outfall. */
export function falls(side: number, half: Vector3) {
  const s = new Sculpt();
  for (const [x, width, reach, cuts] of [
    [-64, 21, 8, 16],
    [-44, 12, 5, 11],
    [-19, 10, 7, 9],
  ]) {
    // Equal steps in flight time put more folds at the lip, before the water speeds up.
    s.grid(cuts, 15, (u, v) => {
      const along = x + (u - 0.5) * width * (1 + v * 0.42);
      const fold = Math.sin(along * 1.27) + 0.45 * Math.sin(along * 3);
      return [
        [
          side * along,
          half.y - 96 * v * v,
          half.z - 1.3 + Math.min(v * 18, 1) * 3.2 + v * reach + fold * (0.32 + v),
        ],
        "#ffffff",
      ];
    });
  }
  const material = new ShaderMaterial({
    uniforms: { time: { value: 0 }, lip: { value: half.y }, side: { value: side } },
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `varying vec2 st; varying float across,far; uniform float lip,side,time;
    void main(){
      st=uv;
      across=position.x;
      vec4 source=modelMatrix*vec4(position.x,lip,position.z,1.);
      source.y+=position.y-lip;
      float wave=sin(uv.y*17.-time*3.+position.x*.52);
      source.x+=uv.y*(side*4.+wave*1.35);
      source.z+=uv.y*(4.+wave);
      vec4 seen=viewMatrix*source;
      far=length(seen.xyz);
      gl_Position=projectionMatrix*seen;
    }`,
    fragmentShader: `uniform float time; varying vec2 st; varying float across,far;
      ${noise}
      void main(){
        float flight=st.y-time*.23;
        vec2 p=vec2(across,flight*42.);
        // Long, darker folds carry short streaks of foam. Small turbulent
        // eddies shear holes in the edges as the curtain falls.
        float fold=n(vec2(p.x*.39,p.y*.09));
        p.x+=1.2*fold+.32*n(p*.82);
        float stream=n(p*vec2(1.7,.32));
        float lace=n(p*vec2(5.,1.4));
        float spray=n(p*vec2(13.,6.));
        float crest=.42*fold+.3*stream+.18*lace+.1*spray;
        float edge=min(st.x,1.-st.x);
        float cover=edge+(crest-.57)*(.58+st.y*.82);
        float alpha=smoothstep(.02,.15,cover)*smoothstep(0.,.065,edge);
        float foam=smoothstep(.49,.74,crest+.04*lace);
        vec3 water=mix(vec3(.12,.22,.33),vec3(.54,.71,.93),crest);
        water=mix(water,vec3(.85,.96,1.16),foam);
        gl_FragColor=vec4(water,alpha*(.59+.33*foam)*smoothstep(3.,18.,far));
        // Thin right in front of the lens, or it hides the hunter.
        #include <colorspace_fragment>
      }`,
  });
  const mesh = s.mesh(material);
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  return { mesh, material };
}
