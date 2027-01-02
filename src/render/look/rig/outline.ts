import { GreaterDepth, NotEqualStencilFunc, ShaderMaterial, SkinnedMesh } from "three";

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
  const ghost = new SkinnedMesh(skin.geometry, hidden);
  ghost.bind(skin.skeleton, skin.bindMatrix);
  ghost.frustumCulled = false;
  ghost.renderOrder = 5;
  skin.add(ghost);
}
