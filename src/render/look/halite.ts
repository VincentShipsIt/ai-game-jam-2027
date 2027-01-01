import { DoubleSide, MeshStandardMaterial, type ShaderMaterial, Vector4 } from "three";
import { type Floor, HEART } from "../../sim/inside";
import { TILE } from "../../sim/salt";
import { saltBed } from "./saltBed";
import { noise } from "./tide";

/** The fracture network is independent of the broad salt relief and its brine pools. */
export function halite(detail: boolean, floors: Floor[], water: ShaderMaterial) {
  const bed = saltBed(floors, detail);
  const material = new MeshStandardMaterial({ side: DoubleSide, flatShading: true });
  material.addEventListener("dispose", () => bed.dispose());
  const falling = new Vector4();
  material.customProgramCacheKey = () => (detail ? "salt-pan" : "salt-pan-light");
  material.defines = { USE_UV: "" };
  material.onBeforeCompile = (shader) => {
    const uniforms = water.uniforms;
    Object.assign(shader.uniforms, {
      bed: { value: bed },
      falling: { value: falling },
      clock: uniforms.time,
      mirror: uniforms.mirror,
      image: uniforms.image,
      live: uniforms.liveReflection,
      heart: { value: HEART },
      pulse: uniforms.pulse,
    });
    const vary = `
      centroid varying vec3 place;
      centroid varying vec3 cut;
      varying vec2 damage;
      uniform sampler2D bed;
      uniform float clock;
      vec2 uvBed(vec2 p){return (p+vec2(0.,116.))/48.+.5;}
    `;
    shader.vertexShader =
      vary +
      `
      attribute vec3 pivot;
      attribute vec4 state;
      vec2 orient(vec2 p) {
        if(state.w>=4.)p.x=-p.x;
        if(mod(state.w,4.)>=2.)p=-p;
        if(mod(state.w,2.)>=1.)p=vec2(-p.y,p.x);
        return p*vec2(${TILE.hx},${TILE.hz});
      }
    ` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      vec2 home=orient(position.xz);
      vec2 p=instanceMatrix[3].xz+home;
      vec2 relief=texture2D(bed,uvBed(p)).rg;
      float wear=state.x,fall=state.z;
      float phase=pivot.z;
      vec2 local=home-orient(pivot.xy);
      float shake=state.y>0.?sin(clock*53.+phase*40.):0.;
      float tilt=wear*.096+shake*.11+fall*1.67;
      vec2 axis=vec2(sin(phase*41.),cos(phase*41.));
      float side=dot(axis,local);
      float scale=1.-wear*(.048+wear*.15);
      float y=position.y;
      // The bevel emerges with the crack. Leave the sides closed on a whole tile.
      if(y>-.15)y*=smoothstep(0.,.26,wear);
      y+=relief.x*.064+relief.y*.102;
      transformed.xz=home+local*(scale-1.)+axis*(side*(cos(tilt)-1.)-y*sin(tilt)+shake*.054);
      transformed.y=y*cos(tilt)+side*sin(tilt)-wear*.13*phase+shake*.096-(9.+phase*8.)*fall*fall;
      cut=vec3(p,position.y);
      place=(instanceMatrix*vec4(transformed,1.)).xyz;
      damage=state.xy;
    `,
      );
    shader.fragmentShader =
      vary +
      noise +
      `
      uniform vec4 falling;
      uniform mat4 mirror;
      uniform sampler2D image;
      uniform vec3 heart;
      uniform bool live;
      uniform float pulse;
    ` +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
        if(falling.w>0.){
          vec3 axis=falling.xyz-cameraPosition, delta=place-cameraPosition;
          float t=clamp(dot(axis,delta)/max(.01,dot(axis,axis)),0.,1.);
          if(t<1. && length(delta-axis*t)<1.86)discard;
        }
        vec2 p=cut.xy;
        float wear=damage.x;
        float edge=clamp(vUv.x,0.,1.);
        float top=clamp(vUv.y,0.,1.);
        vec3 field=texture2D(bed,uvBed(p)).rgb;
        float detail=1.-smoothstep(.028,.16,length(fwidth(p)));
        float haze=n(p*.37)+.33*n(p*1.4);
        float fine=(field.b-.5)*detail;
        float ridge=field.r*(.64+.42*haze+.27*fine);
        float drift=field.g*(.6+haze*.62);
        float flood=n(p*vec2(.109,.21)+.16*haze)+.18*haze+.12*ridge+.35*drift+.04*fine;
        float wet=(1.-smoothstep(.457,.48,flood))*top;
        float shore=1.-smoothstep(.01,.075,abs(flood-.484));
        float light=smoothstep(.22,.82,n(p*.136+haze*.063));
        float vein=p.x*.51+p.y*.23+haze*.45;
        float band=smoothstep(.63,.97,sin(vein*1.84));
        vec3 salt=mix(vec3(.48,.57,.72),vec3(.94,.82,.71),haze*.7);
        salt*=mix(vec3(.20,.33,.50),vec3(1.13,.97,.87),light);
        salt+=vec3(.18,.034,.027)*band+vec3(.14,.08,.019)*smoothstep(.72,.97,sin(vein*3.18));
        salt+=vec3(.47,.39,.33)*(ridge*.6+drift+shore*.68);
        salt*=.91+.14*haze+.27*fine;
        vec3 sight=normalize(place-cameraPosition);
        vec2 dir=normalize(sight.xz+.0001);
        vec2 glow=normalize(heart.xz-p);
        float path=pow(max(0.,dot(glow,dir)),48.);
        float ripple=n(p*vec2(2.4,14.)+vec2(.0,clock*.67))-.5;
        vec3 brine=vec3(.088,.098,.17);
        ${
          detail
            ? `
        if(live && wet>0.){
          // Intersect the ray reflected off the salt with the vault, then project
          // into the existing deep pool reflection. No second scene render.
          vec3 ray=reflect(sight,vec3(0.,1.,0.));
          vec4 q=mirror*vec4(place+ray*(29./max(.28,ray.y)),1.);
          vec2 uv=q.xy/q.w*.5+.5+vec2(.007*fine,.034*ripple);
          float fade=smoothstep(.0,.06,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
          brine=mix(brine,texture2D(image,clamp(uv,.002,.998)).rgb,fade*.91);
        }`
            : ""
        }
        float shine=path*(.18+smoothstep(-.05,.41,ripple)*1.37);
        vec3 gold=vec3(1.,.44,.14);
        float glints=smoothstep(.37,.47,fine)*path*light;
        float hair=smoothstep(.01,.19,wear)*smoothstep(.24,.43,edge);
        float layer=cos(cut.z*37.+haze*4.+fine);
        vec3 wall=mix(vec3(.046,.036,.076),vec3(.41,.19,.16),smoothstep(-.86,-.05,cut.z));
        wall*=.64+.35*layer+.36*smoothstep(.78,.97,layer);
        diffuseColor.rgb=mix(wall,mix(salt,vec3(.025,.034,.059),wet)*(1.-.77*wear)*(1.-hair*.78),top);
        float flare=edge*edge*(wear*wear*.65+damage.y*4.3);
        flare+=.08*wear*(1.-top)*smoothstep(-.8,-.4,cut.z);
        totalEmissiveRadiance+=vec3(1.,.255,.095)*flare;
        totalEmissiveRadiance+=(1.-wear)*(wet*(brine*.86+gold*shine*pulse)+gold*pulse*(ridge*.25*path+glints)*top);
    `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.76,.27,wet);
    `,
        );
  };
  return { material, falling };
}
