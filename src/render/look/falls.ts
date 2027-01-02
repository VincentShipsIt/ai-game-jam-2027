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
        float wave=sin(uv.y*17.-time*3.+position.x*.52);
        p.xz+=uv.y*vec2(side*4.+wave*1.35,4.+wave);
        flow=vec2(position.x*1.7,(st.y-time*.23)*13.);
        impact=1.-smoothstep(.0,8.,p.y);
      `
          : `
        p=position;
        st.y=sqrt(uv.y);
        float drift=sin(position.x*2.7+position.z*2.9+st.y*7.-time*2.4);
        p.xz+=vec2(.34,.26)*drift*(.15+st.y);
        flow=vec2(uv.x*9.,st.y*9.-time*3.7);
        impact=smoothstep(.86,1.,st.y);
      `
      }
      vec4 seen=viewMatrix*vec4(p,1.);
      float d=length(seen.xyz);
      glint=1.-abs(dot(normalize(normalMatrix*normal),normalize(seen.xyz)));
      fade=smoothstep(5.,19.,d)${distant ? "*(1.-smoothstep(250.,650.,d))" : ""};
      gl_Position=projectionMatrix*seen;
    }`,
    fragmentShader: `
    varying vec2 st,flow;
    varying float fade,glint,impact;
    uniform sampler2D grain;
    void main(){
      vec3 folds=texture2D(grain,flow*vec2(.46,.19)/256.).rgb;
      vec3 ribbons=texture2D(grain,(flow+folds.gb*.72)*vec2(2.4,.74)/256.).rgb;
      float air=${distant ? "ribbons.g" : "texture2D(grain,(flow+folds.rg*.56+ribbons.bg*.11)*vec2(8.,3.7)/256.).b"};
      float stream=folds.r*.48+ribbons.r*.35+air*.17;
      float edge=min(st.x,1.-st.x);
      float holes=stream+min(.19,edge*.94)-.16*st.y;
      float cover=smoothstep(.29,.55,holes)*smoothstep(.0,.11,edge);
      float foam=smoothstep(.49,.8,stream+.21*st.y-.19*folds.g+.12*impact);
      float flash=ribbons.b*ribbons.b*glint;
      vec3 water=vec3(.034,.091,.13)+vec3(.23,.36,.48)*(folds.b*.47+flash);
      water+=vec3(.82,.93,1.)*foam+vec3(.21,.31,.39)*air*impact;
      float opacity=cover*(.45+.48*foam+.14*flash);
      gl_FragColor=vec4(water,fade*mix(opacity,.34*air,impact));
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
      const taper = (u - 0.5) * width * v * (0.25 + 0.16 * Math.sin(x));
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
