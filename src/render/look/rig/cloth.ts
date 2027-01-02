import { Float32BufferAttribute, type SkinnedMesh, Vector3 } from "three";
import { oilskin } from "../outfit";
import { skinnedOutline } from "./outline";

// Sample garment paint in bind space. Only vertices weighted to coat joints
// need the leg clearance pass, even during a spin or an inverted roll.
export function finish(mesh: SkinnedMesh) {
  const g = mesh.geometry;
  if (!g.hasAttribute("normal")) g.computeVertexNormals();
  const position = g.getAttribute("position");
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    uv[i * 2] = (position.getX(i) + 0.48 * position.getZ(i)) * 1.35;
    uv[i * 2 + 1] = (position.getY(i) - 0.61 * position.getZ(i)) * 1.35;
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  const skin = oilskin();
  mesh.material = skin;
  mesh.renderOrder = 4;
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  const id = (name: string) => mesh.skeleton.bones.findIndex((b) => b.name === name);
  const panels = ["coat_l", "coat_r", "hem_l", "hem_r"].map(id);
  const indices = g.getAttribute("skinIndex"),
    weights = g.getAttribute("skinWeight");
  const hem = new Float32Array(indices.count);
  for (let i = 0; i < hem.length; i++)
    for (let k = 0; k < 4; k++) {
      const index = indices.getComponent(i, k);
      if (panels.includes(index)) hem[i] += weights.getComponent(i, k);
    }
  g.setAttribute("hem", new Float32BufferAttribute(hem, 1));
  const jointAt = (name: string) => {
    const index = id(name);
    const rest = new Vector3().setFromMatrixPosition(
      mesh.skeleton.boneInverses[index].clone().invert(),
    );
    return `(bindMatrixInverse*getBoneMatrix(${index}.0)*vec4(${rest
      .toArray()
      .map((x) => x.toFixed(5))
      .join(",")},1.)).xyz`;
  };
  const helpers = `
 attribute float hem;
 vec3 clearLeg(vec3 p,vec3 a,vec3 b,float radius){
   vec3 link=b-a;
   vec3 diff=p-a-link*clamp(dot(p-a,link)/dot(link,link),0.,1.);
   return p+normalize(diff+vec3(.00001))*max(0.,radius-length(diff));
 }
 `;
  const cloth = `
 if(hem>0.){
   vec3 cloth=transformed;
   ${["l", "r"]
     .map(
       (side) => `
   cloth=clearLeg(cloth,${jointAt(`thigh_${side}`)},${jointAt(`calf_${side}`)},.124);
   cloth=clearLeg(cloth,${jointAt(`calf_${side}`)},${jointAt(`foot_${side}`)},.113);
   `,
     )
     .join("")}
   float below=min(0.,(modelMatrix*vec4(cloth,1.)).y-.018);
   cloth-=transpose(mat3(modelMatrix))*vec3(0.,below,0.);
   transformed=mix(transformed,cloth,hem);
 }`;
  const lamp = { value: new Vector3() };
  skin.userData.lamp = lamp;
  const wick = { value: 1 };
  skin.userData.wick = wick;
  const oil = skin.onBeforeCompile.bind(skin);
  skin.onBeforeCompile = (shader, renderer) => {
    oil(shader, renderer);
    shader.uniforms.lampAt = lamp;
    shader.uniforms.wickPower = wick;
    shader.fragmentShader =
      "uniform vec3 lampAt; uniform float wickPower;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
    vec3 wick=(viewMatrix*vec4(lampAt,1.)).xyz+vViewPosition;
    float glow=1.-smoothstep(.06,.81,length(wick));
    outgoingLight+=vec3(.70,.286,.058)*wickPower*glow*glow*(.48+.52*max(0.,dot(normalize(wick),fold)));
    outgoingLight+=vec3(.11,.19,.27)*(.24+.76*sky)*pow(rim,2.4);
    outgoingLight+=diffuseColor.rgb*vec3(.54,.77,.94);
    #include <opaque_fragment>`,
      );

    shader.vertexShader =
      helpers +
      shader.vertexShader.replace(
        "#include <skinning_vertex>",
        `#include <skinning_vertex>\n${cloth}`,
      );
  };
  skinnedOutline(mesh, helpers, cloth);
  return skin;
}
