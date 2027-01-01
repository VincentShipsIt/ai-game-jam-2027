import { InstancedBufferAttribute, MeshStandardMaterial, Vector4 } from "three";
import { TILE } from "../../sim/salt";
import { Sculpt } from "./sculpt";
import { noise } from "./tide";

/** A cleaved crystal with a clipped corner, a lip and an inset foot. Local y=0 is the tread. */
export function halite(detail: boolean, count: number) {
  const shape = new Sculpt();
  const along = detail ? [0.036, 0.31, 0.69, 0.964] : [0.05, 0.95];
  const sides = along.length * 4;
  shape.grid(sides, 5, (_, _v, i, j) => {
    const d = along[i % along.length] - 0.5;
    const face = Math.floor((i % sides) / along.length);
    const x = [d, 0.5, -d, -0.5][face],
      z = [0.5, -d, -0.5, d][face];
    const radius = [0, 0.91, 1, 1, 0.92, 0][j];
    const y = [-1, -1, -0.86, -0.078, -0.009, 0][j];
    return [
      [x * radius, y, z * radius],
      "#fff",
      1,
      [j === 3 ? 1 : j === 4 ? 0.36 : 0, j >= 4 ? 1 : 0],
    ];
  });
  const geometry = shape.geometry();
  // The two cap rings collapse to a point. Keep one triangle of each pair there.
  const indices = geometry.getIndex()!;
  const faces = [];
  for (let i = 0; i < indices.count; i += 3) {
    const row = Math.floor(i / (6 * sides));
    if ((row === 0 && i % 6 === 0) || (row === 4 && i % 6 === 3)) continue;
    faces.push(indices.getX(i), indices.getX(i + 1), indices.getX(i + 2));
  }
  geometry.setIndex(faces);
  const bed = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
  geometry.setAttribute("bed", bed);
  const material = new MeshStandardMaterial({ flatShading: true });
  const falling = new Vector4();
  material.customProgramCacheKey = () => (detail ? "salt" : "salt-light");
  material.onBeforeCompile = (shader) => {
    shader.uniforms.falling = { value: falling };
    const vary =
      "centroid varying vec3 cut; centroid varying vec3 place; varying vec2 damage; varying vec2 bedAt;\n";
    shader.vertexShader =
      vary +
      "attribute vec4 bed;\n" +
      noise +
      "\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      // Warp both sides of a seam by the same amount in the original salt bed.
      // Keep boundaries of the playable tile straight, including when its neighbour falls.
      vec2 p=bed.xy+position.xz;
      vec2 seam=abs(fract(p/3.)-.5);
      vec2 shift=vec2(n(p*1.72),n(p*1.72+31.))-.5;
      transformed.xz+=shift*.34*(1.-smoothstep(.38,.5,seam));
      float chip=h(floor(p*9.));
      transformed.xz*=1.-.094*chip*chip*uv.x*uv.y;
      transformed.y-=uv.x*chip*chip*.084;
      // Tall facets on the growing front catch the cold light under the ledge.
      transformed.y+=max(0.,-bed.w)*chip*uv.x*.62;
      cut=vec3((bed.xy+transformed.xz)*vec2(${(TILE.hx * 2) / 3},${(TILE.hz * 2) / 3}),position.y);
      place=(instanceMatrix*vec4(transformed,1.)).xyz;
      damage=bed.zw; bedAt=bed.xy;
    `,
      );
    shader.fragmentShader =
      vary +
      "uniform vec4 falling;\n" +
      noise +
      "\n" +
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
        float cloudy=n(p*.52)+.42*n(p*1.7);
        float grit=${detail ? "n(p*17.)*.6+.4*n(p*49.)" : "n(p*12.)"};
        float light=smoothstep(.32,.77,n(p*.136+cloudy*.09));
        float block=h(floor(bedAt));
        float vein=p.x*.47+p.y*.26+.58*cloudy+.12*grit;
        float band=smoothstep(.87,.98,cos(vein*8.));
        vec3 crystal=mix(vec3(.26,.32,.41),vec3(.86,.76,.66),smoothstep(.21,1.29,cloudy));
        crystal*=mix(vec3(.18,.28,.49),vec3(1.07,.92,.82),light)*(.47+.86*grit)*(.72+.38*block);
        crystal+=vec3(.108,.076,.065)*band;
        float basin=cloudy+.16*grit+.18*edge;
        float wet=(1.-smoothstep(.532,.574,basin))*vUv.y;
        float crust=(1.-smoothstep(.01,.05,abs(basin-.561)));
        crystal+=crust*vec3(.139,.134,.119);
        ${
          detail
            ? `vec2 fleck=p*33.+cloudy*1.9;
        float grain=h(floor(fleck));
        float salt=smoothstep(.75,.99,grain)*(1.-smoothstep(.01,.06,length(fwidth(p))));
        crystal+=vec3(.29,.26,.23)*salt*smoothstep(.57,.82,grit+edge*.65);
        // Hairline splits reach across the broad faces as the bed loosens.
        float split=abs(fract(p.x*.68+p.y*.41+cloudy*.68+grit*.054)-.5);
        crystal*=1.-wear*.87*(1.-smoothstep(.0,.026,split));`
            : ""
        }
        vec3 sight=normalize(place-cameraPosition);
        float glint=pow(max(0.,dot(sight,normalize(vec3(-.25,-.44,-.87)))),9.);
        crystal=mix(crystal,vec3(.031,.062,.105)+vec3(1.74,.81,.45)*glint*(.18+grit)*(.45+.55*light),wet);
        float layer=cos(cut.z*37.+cloudy*4.+grit);
        vec3 wall=mix(vec3(.046,.036,.076),vec3(.41,.19,.16),smoothstep(-.86,-.05,cut.z));
        wall*=.64+.35*layer+.36*smoothstep(.78,.97,layer);
        diffuseColor.rgb=mix(wall,crystal*(1.-.82*wear),vUv.y);
        float flare=edge*edge*(.038+wear*wear*.53+max(0.,damage.y)*4.3);
        flare+=.08*wear*(1.-vUv.y)*smoothstep(-.8,-.4,cut.z);
        totalEmissiveRadiance+=vec3(1.,.255,.095)*flare+vec3(.32,1.31,1.72)*max(0.,-damage.y)*(.18+edge);
      `,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `
        #include <roughnessmap_fragment>
        roughnessFactor=mix(.76,.25,wet);
      `,
        );
  };
  material.defines = { USE_UV: "" };
  return { geometry, material, bed, falling };
}
