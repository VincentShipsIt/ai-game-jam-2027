import { DoubleSide, Matrix4, ShaderMaterial, Vector4 } from "three";
import { SKY } from "../shapes";
import { breakLight, weather } from "../storm";
import type { Sculpt } from "./sculpt";
import { waveHeight } from "./tide";

/** A riven slab with clipped corners and a pale
 * fracture just below the cap. The same cut defines the foam footprint. */
export function shelf(
  stones: Sculpt,
  brush: CanvasRenderingContext2D | null,
  x: number,
  z: number,
  rand: () => number,
) {
  const turn = rand() * 2.4 - 1.2,
    w = 0.82 + rand() * 1.83,
    d = 0.66 + rand() * 0.92;
  const height = 0.058 + rand() * 0.111;
  const profile = [
    [-1, -0.38],
    [-0.43, -1],
    [0.63, -0.87],
    [1, 0.09],
    [0.35, 1],
    [-0.75, 0.61],
  ];
  const cuts = profile.map(([u, v]) => {
    const dx = (u + rand() * 0.37) * w,
      dz = (v + rand() * 0.32) * d;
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
    vertexShader: `varying vec3 p,tint; varying float level;
    void main(){p=position;tint=color;level=uv.y;
      p.y-=.53*smoothstep(38.,61.,distance(p.xz,cameraPosition.xz));
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `varying vec3 p,tint; varying float level;uniform sampler2D grain,image;uniform vec3 sun,fog,lamp;uniform vec4 hunter;uniform float time;
    uniform mat4 mirror; uniform bool live;
    ${waveHeight}
    void main(){
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      vec3 ray=p-cameraPosition;
      float d=length(ray);
      // The top breaks in broad planes. Expose thin layers only on the cut sides.
      vec2 q=p.xz+vec2(.31,1.3)*p.y;
      vec3 slab=texture2D(grain,q*.74/256.).rgb;
      vec3 chips=texture2D(grain,(q*3.1+slab.xy*1.6)/256.).rgb;
      vec3 grit=texture2D(grain,(q*16.+chips.xy)/256.).rgb;
      // Row two of the three grid intervals is the lip of the cap.
      float top=smoothstep(.57,.67,level);
      float bed=slab.g+.22*(chips.g-.5)+.043*(grit.y-.5);
      float plane=smoothstep(.44,.48,bed)+smoothstep(.66,.7,bed);
      float cleft=slab.x+.18*(chips.r-.5)+.018*(grit.r-.5);
      float crack=(1.-smoothstep(.002,.012+fwidth(cleft),abs(cleft-.48)))*smoothstep(.44,.73,slab.g);
      float layers=p.y*15.+.91*slab.b+.53*chips.y+.094*grit.b;
      float split=(1.-smoothstep(.045,.22,abs(fract(layers)-.5)))*(1.-top)*(1.-smoothstep(.24,.56,fwidth(layers)));
      float wet=1.-smoothstep(.079,.14,p.y+.18*(slab.b-.5)+.036*(chips.z-.5));
      float wash=1.-smoothstep(.0,.046,p.y-waveHeight(p.xz)+.01*(grit.r-.5));
      vec3 c=tint*(.43+.28*slab.r+.29*plane+.23*chips.r+.13*grit.g);
      c*=mix(.53,1.,top)*(.93-.52*split-.42*wet);
      vec3 sky=fog*.39;
      if(live){
        vec4 m=mirror*vec4(p.x,0.,p.z,1.);
        sky=texture2D(image,clamp(m.xy/m.w*.5+.5+(chips.xy-.5)*.009,.002,.998)).rgb;
      }
      float gloss=pow(max(0.,dot(n,normalize(sun-ray/d))),14.);
      float skim=1.-abs(ray.y)/d;
      c=mix(c,min(sky,vec3(.47))*.67,top*wet*(.29+.32*skim));
      c+=vec3(.01,.021,.033)*skim*wet*top;
      c+=vec3(.16,.22,.26)*gloss*(.13+.61*wet)+vec3(.039,.065,.076)*wash;
      float stepLight=1.-smoothstep(.003,.029,abs(bed-.47));
      c+=vec3(.025,.036,.044)*stepLight*top*chips.g;
      c+=vec3(.032,.047,.062)*smoothstep(.51,.68,level)*(1.-smoothstep(.67,.72,level))*chips.z;
      c*=1.-.65*crack;
      c+=vec3(.38,.13,.025)*exp(-1.3*distance(lamp,p))*(.5+chips.b);
      // A few shell colonies in the washed crevices, below the dry line.
      float detail=1.-smoothstep(8.,23.,d);
      float band=1.-smoothstep(.012,.05,abs(p.y-.074+.03*(chips.b-.5)));
      float colony=band*detail*smoothstep(.6,.81,bed)*smoothstep(.37,.69,slab.r);
      float shell=smoothstep(.69,.85,grit.x+.19*(chips.z-.5));
      c=mix(c,vec3(.24,.21,.16)*(.5+grit.g),colony*shell);
      float weed=smoothstep(.71,.91,bed)*detail*wet;
      c=mix(c,vec3(.032,.054,.019)*(.54+chips.g),weed*.64);
      float contact=hunter.w*(1.-smoothstep(.1,1.,hunter.z));
      c*=1.-.73*contact*(1.-smoothstep(.12,.91,distance(hunter.xy,p.xz)));
      gl_FragColor=vec4(mix(c,fog,1.-exp(-d*d*.000005)),1.);
      #include <colorspace_fragment>
    }`,
  });
}
