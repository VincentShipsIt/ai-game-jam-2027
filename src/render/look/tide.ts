import {
  type Color,
  Matrix4,
  type Mesh,
  type Object3D,
  PerspectiveCamera,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
} from "three";

export const noise = `
  float h(vec2 p){vec3 q=fract(p.xyx*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }`;

/** Layer one contains only silhouettes that read at the scale of a ripple. */
export function reflect(object: Object3D) {
  object.traverse((m) => m.layers.enable(1));
}

export function tide(fog: Color, inside = false) {
  const target = new WebGLRenderTarget(576, 324);
  const mirror = new PerspectiveCamera();
  mirror.layers.set(1);
  const projection = new Matrix4();
  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      eyeAt: { value: new Vector3() },
      fog: { value: fog },
      image: { value: target.texture },
      liveReflection: { value: true },
      mirror: { value: projection },
    },
    vertexShader: `varying vec3 p; varying vec4 reflected; uniform mat4 mirror;
    void main(){ vec4 w=modelMatrix*vec4(position,1.);p=w.xyz; reflected=mirror*w;gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 p; varying vec4 reflected; uniform sampler2D image;uniform vec3 fog,eyeAt;uniform float time;uniform bool liveReflection;
    ${noise}
    void main(){
      vec3 ray=p-eyeAt;
      float d=length(ray);
      vec2 dir=normalize(ray.xz+.0001);
      vec2 q=p.xz*vec2(1.,2.3);
      float wave=n(q*.6+time*vec2(.36,.8))-.5;
      float r=n(q*2.+time*vec2(-.28,.6))-.5;
      float chop=h(floor(vec2(q.x*2.,q.y*4.)+wave*1.5))-.5;
      float slope=(wave*.5+r*.34+chop*.24)/(1.+d*.012);
      vec3 reflection=fog*(.54+.34*n(q*.09+wave*.18));
      if(liveReflection){
        vec2 uv=reflected.xy/reflected.w*.5+.5+vec2(r*.025,slope*.19);
        reflection=texture2D(image,clamp(uv,.002,.998)).rgb;
      }
      float shine=pow(1.-clamp(-ray.y/d,0.,1.),2.);
      vec3 bed=vec3(.029,.049,.063)*(.5+n(q*.19));
      vec3 c=mix(bed,reflection,clamp(.24+.54*shine+slope*.5,.1,.9));
      c+=vec3(.38,.47,.56)*max(.0,slope+.02)*(.4+shine);
      float gold=abs(dir.x+(.3*slope)+${inside ? "(eyeAt.x/max(1.,eyeAt.z+224.))" : "0."});
      float path=exp(-gold*32.)*max(0.,-dir.y)*shine;
      c+=vec3(1.,.51,.14)*path*(.06+smoothstep(.05,.25,slope)*1.5);
      c=mix(c,fog,1.-exp(-d*d*${inside ? ".000085" : ".000005"}));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
  // Render once before the nearest pool. Keep the main frame's counters and shadow map.
  function pool(mesh: Mesh, height: (eye: Vector3) => number = () => mesh.position.y) {
    mesh.renderOrder = -100;
    mesh.onBeforeRender = (renderer, scene, camera) => {
      if (camera === mirror) return;
      // Both views set the sun's shadow flag from Quality immediately before drawing.
      // In light mode keep the ripples and glints without drawing a second scene.
      const live = scene.children.some((light) => "isLight" in light && light.castShadow);
      material.uniforms.liveReflection.value = live;
      if (!live) return;
      for (const light of scene.children) if ("isLight" in light) light.layers.enable(1);
      mirror.projectionMatrix.copy(camera.projectionMatrix);
      mirror.matrixAutoUpdate = false;
      mirror.matrix.copy(camera.matrixWorld);
      // Reflect world Y, then reverse camera X to keep a right-handed view.
      const e = mirror.matrix.elements;
      e[0] *= -1;
      e[2] *= -1;
      e[5] *= -1;
      e[9] *= -1;
      e[13] = 2 * height(camera.position) - e[13];
      mirror.updateMatrixWorld(true);
      projection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      const previous = renderer.getRenderTarget(),
        shadows = renderer.shadowMap.autoUpdate,
        reset = renderer.info.autoReset;
      renderer.shadowMap.autoUpdate = false;
      renderer.info.autoReset = false;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.info.autoReset = reset;
        renderer.shadowMap.autoUpdate = shadows;
      }
    };
  }
  return { material, pool };
}
