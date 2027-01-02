import { DoubleSide, ShaderMaterial, type Vector3 } from "three";
import { weather } from "../storm";
import { Sculpt } from "./sculpt";

/** Both the fixed ledges and the moving flanks use flight time down the stream.
 * The lips on the giant tilt with its body, but the water falls straight down. */
export function cascade(
  time: { value: number },
  flank?: { lip: number; side: number },
  distant = false,
) {
  return new ShaderMaterial({
    uniforms: {
      time,
      grain: { value: weather },
      lip: { value: flank?.lip ?? 0 },
      side: { value: flank?.side ?? 0 },
    },
    side: DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `
    varying vec2 st,flow;
    varying float fade,glint,impact;
    uniform float time,lip,side;
    void main(){
      st=uv;
      vec3 p;
      ${
        flank
          ? `
        p=(modelMatrix*vec4(position.x,lip,position.z,1.)).xyz;
        p.y+=position.y-lip;
        float wave=sin(uv.y*17.-time*3.91+position.x*.52);
        float fringe=(uv.x-.5)*uv.y;
        p.x+=side*fringe*(2.4+sin(position.x*3.6+uv.y*42.-time*9.66)*2.1);
        p.xz+=uv.y*vec2(side*4.+wave*1.35,4.+wave);
        flow=vec2(position.x,(st.y-time*.23)*42.);
        impact=1.-smoothstep(.0,9.,p.y);
        p.xz+=impact*vec2(8.*side*(uv.x-.5),2.6*wave);
      `
          : `
        p=position;
        st.y=sqrt(uv.y);
        float drift=sin(position.x*2.7+position.z*2.9+st.y*7.-time*2.4);
        p.xz+=vec2(.34,.26)*drift*(.15+st.y);
        flow=vec2(uv.x*8.,st.y*20.-time*8.2);
        impact=smoothstep(.83,1.,st.y);
      `
      }
      vec4 seen=viewMatrix*vec4(p,1.);
      float d=length(seen.xyz);
      glint=1.-abs(dot(normalize(normalMatrix*normal),normalize(seen.xyz)));
      // Fade between the chase lens and the hunter, even on a steep climb.
      fade=smoothstep(13.,22.,-seen.z)${distant ? "*(1.-smoothstep(250.,650.,d))" : ""};
      gl_Position=projectionMatrix*seen;
    }`,
    fragmentShader: `
    varying vec2 st,flow;
    varying float fade,glint,impact;
    uniform sampler2D grain;
    uniform float time;
    void main(){
      float edge=min(st.x,1.-st.x);
      ${
        flank
          ? `
      // The leading foam travels faster than the heavier trailing folds. Flow
      // is linear in flight time while world-space drop grows as its square.
      float broken=smoothstep(.04,.39,st.y);
      vec3 roll=texture2D(grain,flow*vec2(.48,.29)/256.).rgb;
      vec2 fast=vec2(flow.x,flow.y-1.6*time);
      vec3 eddy=texture2D(grain,fast*vec2(.97,.92)/256.).rgb;
      vec2 q=flow+(roll.rg-.5)*1.62+(eddy.gb-.5)*.81;
      vec3 rope=texture2D(grain,q*vec2(1.73,.63)/256.).rgb;
      vec3 lace=texture2D(grain,(q+rope.rb*.32)*vec2(4.7,2.38)/256.).rgb;
      float fleck=texture2D(grain,(fast+lace.br*.14)*vec2(12.,9.)/256.).b;
      float sheet=.32*roll.b+.31*rope.r+.23*eddy.r+.14*lace.r;
      float spray=.37*eddy.g+.35*lace.g+.28*fleck;
      float crest=mix(sheet,spray,.45*st.y);
      // Give each bank its own moving margin well inside the geometry.
      vec2 margin=(vec2(.09,.06)+vec2(.24,.32)*eddy.bg)*(.34+.68*broken);
      float torn=min(st.x-margin.x,1.-st.x-margin.y);
      torn+=(crest-.5)*(.34+st.y*.59)+.41*(spray-.5);
      float cover=smoothstep(.0,.18,edge)*smoothstep(-.095,.10,torn);
      float foam=smoothstep(.39,.73,crest+.21*(spray-.5)+.13*st.y)*broken;
      float shine=rope.b*rope.b*glint;
      vec3 water=vec3(.023,.078,.115)+vec3(.24,.37,.52)*(.48*roll.r+shine);
      water=mix(water,vec3(.88,.96,1.08)*(.73+.65*spray),foam);
      float opacity=cover*(.5+.47*foam+.12*shine)*(1.-.19*st.y);
      // The sea already carries wind-blown mist at the foot of the falls.
      // Let the jets dissolve into it as they reach the surface.
      water+=vec3(.32,.44,.53)*spray*impact;
      opacity=mix(opacity,.58*spray*smoothstep(0.,.39,edge),impact);
      `
          : `
      vec3 folds=texture2D(grain,flow*vec2(.46,.52)/256.).rgb;
      vec3 ribbons=texture2D(grain,(flow+folds.gb*.72)*vec2(2.4,1.17)/256.).rgb;
      float air=${distant ? "ribbons.g" : "texture2D(grain,(flow+folds.rg*.56+ribbons.bg*.11)*vec2(6.,4.7)/256.).b"};
      float stream=folds.r*.4+ribbons.r*.35+air*.25;
      float holes=stream+min(.18,edge*.85)-.16*st.y;
      float tear=edge-.26*st.y*folds.g+.48*(air-.5);
      float cover=smoothstep(.3,.53,holes)*smoothstep(-.04,.17,tear)*smoothstep(.0,.12,edge);
      float foam=smoothstep(.12,.43,st.y)*smoothstep(.45,.83,stream+.18*st.y-.16*folds.g);
      float flash=ribbons.b*ribbons.b*glint;
      vec3 water=vec3(.071,.088,.115)+vec3(.24,.26,.29)*(folds.b*.47+flash);
      water+=vec3(.54,.51,.49)*foam+vec3(.4,.36,.33)*air*impact;
      float opacity=mix(cover*(.48+.31*foam+.11*flash),.41*air*smoothstep(.0,.38,edge),impact);
      `
      }
      gl_FragColor=vec4(water,fade*opacity);
      #include <colorspace_fragment>
    }`,
  });
}

/** Uneven tongues share the lip, then separate as each clears the rock at its own speed. */
export function falls(side: number, half: Vector3) {
  const s = new Sculpt();
  for (const [x, width, reach, cuts] of [
    [-74.5, 4.2, 6, 3],
    [-70.7, 10.3, 9.7, 7],
    [-60.8, 5.1, 7.4, 4],
    [-55.7, 2.2, 11, 2],
    [-50, 8.5, 5, 7],
    [-42, 4, 8.1, 4],
    [-24, 2.9, 5, 3],
    [-21.4, 7.4, 8.3, 6],
  ]) {
    s.grid(cuts, 15, (u, v) => {
      const along = x + width * u;
      const fold = Math.sin(along * 1.27) + 0.45 * Math.sin(along * 3);
      const taper = (u - 0.5) * width * v * (0.52 + 0.32 * Math.sin(x));
      return [
        [
          side * (along + taper + v * 1.2 * Math.sin(x)),
          half.y - 96 * v * v,
          half.z -
            1.3 +
            Math.min(v * 18, 1) * 3.2 +
            v * reach +
            fold * (0.4 + v) +
            Math.sin(u * Math.PI) * (0.5 + v),
        ],
        "#fff",
      ];
    });
  }
  const material = cascade({ value: 0 }, { lip: half.y, side });
  const mesh = s.mesh(material);
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  return { mesh, material };
}
