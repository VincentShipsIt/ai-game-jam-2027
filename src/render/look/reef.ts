import { DoubleSide, Matrix4, ShaderMaterial, Vector4 } from "three";
import { SKY } from "../shapes";
import { breakLight, weather } from "../storm";
import type { Sculpt } from "./sculpt";
import { waveHeight } from "./tide";

/** A riven slab with two long cleaved sides, clipped corners and a pale
 * fracture just below the cap. The same cut defines the foam footprint. */
export function shelf(
  stones: Sculpt,
  brush: CanvasRenderingContext2D | null,
  x: number,
  z: number,
  rand: () => number,
) {
  const turn = rand() * 1.25 - 0.625,
    w = 0.7 + rand() * 2.38,
    d = 0.37 + rand() * 0.84;
  const height = 0.058 + rand() * 0.111;
  const profile = [
    [-1, -0.38],
    [-0.61, -1],
    [0.63, -0.87],
    [1, 0.09],
    [0.56, 1],
    [-0.88, 0.75],
  ];
  const cuts = profile.map(([u, v]) => {
    const dx = (u + rand() * 0.22) * w,
      dz = (v + rand() * 0.23) * d;
    return {
      dx: dx * Math.cos(turn) - dz * Math.sin(turn),
      dz: dz * Math.cos(turn) + dx * Math.sin(turn),
      y: height + 0.042 * v - 0.035 * u,
      light: 0.71 + rand() * 0.53,
    };
  });
  brush?.beginPath();
  for (const cut of cuts) brush?.lineTo(x + cut.dx, z + cut.dz);
  brush?.fill();
  stones.grid(cuts.length, 3, (_u, _v, i, j) => {
    const cut = cuts[i % cuts.length],
      r = [1.06, 1, 0.97, 0][j];
    const y = j === 3 ? height : cut.y - [0.26, 0.035, 0][j];
    return [
      [x + cut.dx * r, y, z + cut.dz * r],
      j === 0 ? "#101923" : j === 1 ? "#576568" : "#3f505b",
      cut.light,
    ];
  });
}

/** Keep all strata in world space so the grain continues across a split.
 * At boot scale use the same local contact shadow as the sea. */
export function wetSlate(sea?: ShaderMaterial) {
  return new ShaderMaterial({
    vertexColors: true,
    side: DoubleSide,
    uniforms: {
      grain: { value: weather },
      sun: { value: breakLight },
      fog: { value: SKY },
      hunter: sea?.uniforms.hunter ?? { value: new Vector4(0, 0, 0, 0) },
      time: sea?.uniforms.time ?? { value: 0 },
      lamp: sea?.uniforms.lamp ?? { value: breakLight },
      mirror: sea?.uniforms.mirror ?? { value: new Matrix4() },
      image: sea?.uniforms.image ?? { value: null },
      live: sea?.uniforms.liveReflection ?? { value: false },
    },
    vertexShader: `varying vec3 p,tint;
    void main(){p=position;tint=color;
      p.y-=.53*smoothstep(38.,61.,distance(p.xz,cameraPosition.xz));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 p,tint;uniform sampler2D grain,image;uniform vec3 sun,fog,lamp;uniform vec4 hunter;uniform float time;
    uniform mat4 mirror; uniform bool live;
    ${waveHeight}
    void main(){
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      vec3 ray=p-cameraPosition;
      float d=length(ray);
      vec2 q=vec2(p.x+.36*p.z,p.z-.36*p.x)+vec2(.31,1.3)*p.y;
      vec3 slab=texture2D(grain,q*vec2(.96,2.4)/256.).rgb;
      vec3 fleck=texture2D(grain,(q*vec2(9.,31.)+slab.xy*2.)/256.).rgb;
      float strata=q.y*8.+p.y*25.+slab.g*1.6+fleck.g*.31;
      float seam=abs(fract(strata)-.5);
      float fillet=(1.-smoothstep(.02,.14,seam))*(1.-smoothstep(.14,.46,fwidth(strata)));
      float joints=abs(slab.r-.48+.042*(fleck.g-.5));
      float split=1.-smoothstep(.003,.023+fwidth(slab.r),joints);
      float dry=smoothstep(.083,.175,p.y+.066*(slab.b-.5));
      float salt=1.-smoothstep(.0,.021,abs(p.y-.127+.053*(slab.b-.5)+.011*fleck.y));
      float wash=1.-smoothstep(.0,.065,p.y-waveHeight(p.xz)+.025*(fleck.r-.5));
      float gloss=pow(max(0.,dot(n,normalize(sun-ray/d))),32.);
      vec3 c=tint*(.38+.58*slab.x+.51*fleck.z)*(.53+.58*n.y);
      c*=.81+.41*dry-.48*fillet-.68*split;
      c+=vec3(.21,.26,.25)*salt*fleck.y*(1.-wash);
      c+=vec3(.69,.76,.88)*gloss*(.05+.73*smoothstep(.47,.87,fleck.y));
      c+=wash*vec3(.19,.28,.35)*(.06+.93*smoothstep(.51,.89,fleck.y));
      float pool=(1.-smoothstep(.28,.42,slab.b+.08*(fleck.x-.5)))*smoothstep(.71,.99,n.y);
      vec3 sky=fog*.66;
      if(live){
        vec4 m=mirror*vec4(p.x,0.,p.z,1.);
        sky=texture2D(image,clamp(m.xy/m.w*.5+.5+(fleck.xy-.5)*.004,.002,.998)).rgb;
      }
      c=mix(c,sky*.78,pool*(1.-.6*split));
      c+=vec3(.44,.16,.03)*exp(-1.3*distance(lamp,p))*(.5+fleck.b);
      // Clusters follow the cracks. Fade the tiny shell rims before
      // their frequency approaches a pixel.
      float detail=1.-smoothstep(8.,26.,d);
      vec2 chip=q*vec2(10.,15.)+slab.rg*3.1;
      vec3 seed=texture2D(grain,(floor(chip)+.5)/256.,-4.).rgb;
      vec2 local=fract(chip)-.5+.49*(seed.rg-.5);
      float r=length(local)*(.96+.52*seed.g);
      float cluster=detail*smoothstep(.43,.71,slab.g)*smoothstep(.48,.86,seed.z);
      float rim=1.-smoothstep(.22,.38,r);
      vec3 shell=mix(vec3(.084,.077,.049),vec3(.59,.51,.36),smoothstep(.08,.2,r));
      c=mix(c,shell,cluster*rim);
      float weed=smoothstep(.56,.85,slab.y+.33*(fleck.y-.5))*detail;
      c=mix(c,vec3(.071,.104,.032)*(.49+fleck.g),weed*.83);
      float pebble=detail*(1.-smoothstep(.022,.11,joints))*rim;
      c=mix(c,vec3(.095,.115,.119)*(.52+local.x+seed.g),pebble);
      float contact=hunter.w*(1.-smoothstep(.1,1.,hunter.z));
      c*=1.-.73*contact*(1.-smoothstep(.12,.91,distance(hunter.xy,p.xz)));
      gl_FragColor=vec4(mix(c,fog,1.-exp(-d*d*.000005)),1.);
      #include <colorspace_fragment>
    }`,
  });
}
