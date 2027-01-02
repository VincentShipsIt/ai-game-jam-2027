import {
  DoubleSide,
  GreaterDepth,
  type Mesh,
  NotEqualStencilFunc,
  ReplaceStencilOp,
  type Scene,
  ShaderMaterial,
  SkinnedMesh,
} from "three";
import { ghost } from "../src/render/look/outfit";

// The game's ghost only shows through occluders. Add a narrow exterior rim
// for unoccluded silhouettes against equally dark stone, on both actors.
function edge(vertexShader: string) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    stencilWrite: true,
    stencilFunc: NotEqualStencilFunc,
    stencilRef: 1,
    stencilZPass: ReplaceStencilOp,
    side: DoubleSide,
    vertexShader: vertexShader.replace(
      "gl_Position=projectionMatrix*seen;",
      `
     gl_Position=projectionMatrix*seen;
     vec2 outward=face.xy/max(.001,length(face));
     gl_Position.xy+=outward*vec2(2./640.,2./720.)*1.35*gl_Position.w;`,
    ),
    fragmentShader: `void main(){
    gl_FragColor=vec4(.48,.68,.85,.66);
    #include <colorspace_fragment>
   }`,
  });
}
export function currentEdge(scene: Scene, parts: Mesh[]) {
  const pass = ghost(parts);
  const source = pass.mesh.material as ShaderMaterial;
  pass.mesh.material = edge(source.vertexShader);
  source.dispose();
  pass.mesh.renderOrder = 6;
  scene.add(pass.mesh);
  return pass;
}

export function skinnedOutline(skin: SkinnedMesh, helpers: string, cloth: string) {
  const vertexShader = `
 #include <skinning_pars_vertex>
 ${helpers}
 varying vec3 face,eye;
 void main(){
   #include <skinbase_vertex>
   #include <beginnormal_vertex>
   #include <skinnormal_vertex>
   #include <begin_vertex>
   #include <skinning_vertex>
   ${cloth}
   vec4 seen=modelViewMatrix*vec4(transformed,1.);
   face=normalMatrix*objectNormal;
   eye=-seen.xyz;
   gl_Position=projectionMatrix*seen;
 }`;
  const hidden = new ShaderMaterial({
    vertexShader,
    transparent: true,
    depthWrite: false,
    depthFunc: GreaterDepth,
    stencilWrite: true,
    stencilFunc: NotEqualStencilFunc,
    stencilRef: 1,
    fragmentShader: `varying vec3 face,eye;
   void main(){
     float rim=1.-abs(dot(normalize(face),normalize(eye)));
     gl_FragColor=vec4(mix(vec3(.25,.45,.7),vec3(1.,.82,.5),rim),.22+.6*rim*rim);
     #include <colorspace_fragment>
   }`,
  });
  const passes = [hidden, edge(vertexShader)].map((material, i) => {
    const mesh = new SkinnedMesh(skin.geometry, material);
    mesh.bind(skin.skeleton, skin.bindMatrix);
    mesh.frustumCulled = false;
    mesh.renderOrder = 5 + i;
    skin.add(mesh);
    return mesh;
  });
  return passes;
}
