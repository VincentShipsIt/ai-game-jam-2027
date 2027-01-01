import { DoubleSide, ShaderMaterial, Vector2, Vector4 } from "three";
import { SKY } from "../shapes";
import { breakLight, weather } from "../storm";
import { type Sculpt, tau } from "./sculpt";
import { waveHeight } from "./tide";

/** A tilted, fractured shelf. The same cut defines the lip and its foam footprint. */
export function shelf(
  stones: Sculpt,
  brush: CanvasRenderingContext2D | null,
  x: number,
  z: number,
  rand: () => number,
) {
  const turn = rand() * 1.25 - 0.625,
    w = 0.57 + rand() * 2.58,
    d = 0.35 + rand() * 0.94;
  const height = 0.038 + rand() * 0.116;
  const count = brush ? 9 : 7;
  const cuts = Array.from({ length: count }, (_, i) => {
    const a = (tau * i) / count,
      r = 0.59 + 0.53 * rand();
    const dx = Math.cos(a) * w * r,
      dz = Math.sin(a) * d * r;
    return {
      dx: dx * Math.cos(turn) - dz * Math.sin(turn),
      dz: dz * Math.cos(turn) + dx * Math.sin(turn),
      y: height + 0.063 * Math.cos(a) - rand() * 0.115,
      light: 0.48 + rand() * 0.77,
    };
  });
  brush?.beginPath();
  for (const cut of cuts) brush?.lineTo(x + cut.dx, z + cut.dz);
  brush?.fill();
  stones.grid(count, 3, (_u, _v, i, j) => {
    const cut = cuts[i % count],
      r = [1.11, 1, 0.87, 0][j];
    const y = j === 3 ? height + 0.026 : cut.y - [0.23, 0.058, 0][j];
    return [[x + cut.dx * r, y, z + cut.dz * r], j < 2 ? "#172332" : "#334152", cut.light];
  });
}

/** The sun's shadow map spans the whole battlefield. At boot scale use the
 * same soft contact as the sea to avoid projecting its texel grid on the rock. */
export function wetSlate(sea?: ShaderMaterial) {
  return new ShaderMaterial({
    vertexColors: true,
    side: DoubleSide,
    uniforms: {
      grain: { value: weather },
      sun: { value: breakLight },
      fog: { value: SKY },
      shallows: sea?.uniforms.shallows ?? { value: new Vector2(114, 725) },
      hunter: sea?.uniforms.hunter ?? { value: new Vector4(0, 0, 0, 0) },
      time: sea?.uniforms.time ?? { value: 0 },
    },
    vertexShader: `varying vec3 p,tint;
    void main(){p=position;tint=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 p,tint;uniform sampler2D grain;uniform vec3 sun,fog;uniform vec4 hunter;uniform float time;
    ${waveHeight}
    void main(){
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      vec3 ray=p-cameraPosition;
      float d=length(ray);
      vec2 q=p.xz*vec2(4.,12.);
      vec3 fissure=texture2D(grain,q/256.).rgb;
      vec3 film=texture2D(grain,(q*1.7+fissure.xy-vec2(1.,3.)*time)/256.).rgb;
      float gloss=pow(max(0.,dot(n,normalize(sun-ray/d))),32.);
      float wash=1.-smoothstep(.0,.075,p.y-waveHeight(p.xz)+.043*(film.r-.5));
      vec3 c=tint*(.27+.76*fissure.x)*(.42+.64*n.y);
      c+=vec3(.69,.76,.88)*gloss*(.05+.67*smoothstep(.47,.87,fissure.y));
      c+=wash*vec3(.19,.28,.35)*(.06+.93*smoothstep(.51,.89,film.y));
      float contact=hunter.w*(1.-smoothstep(.1,1.,hunter.z));
      c*=1.-.73*contact*(1.-smoothstep(.12,.91,distance(hunter.xy,p.xz)));
      gl_FragColor=vec4(mix(c,fog,1.-exp(-d*d*.000005)),1.);
      #include <colorspace_fragment>
    }`,
  });
}
