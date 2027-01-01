import {
  BackSide,
  BoxGeometry,
  ConeGeometry,
  DodecahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import { T } from "../sim/tuning";
import { rock, SKY } from "./shapes";

const rand = random(11);
const o = new Object3D();

export function sky() {
  const mesh = new Mesh(
    new SphereGeometry(2200, 24, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      vertexShader:
        "varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `varying vec3 d;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
        void main(){
          vec2 p=d.xz/(max(d.y,.0)+.28)*2.2;
          float c=n(p)*.55+n(p*2.3+4.)*.3+n(p*5.1)*.15;
          vec3 base=mix(vec3(.27,.34,.42),vec3(.62,.68,.72),smoothstep(.35,.72,c));
          float sun=pow(max(0.,dot(d,normalize(vec3(-.55,.42,-.72)))),7.);
          base+=vec3(.95,.76,.44)*sun*.55*smoothstep(.3,.7,c);
          vec3 fog=vec3(${SKY.r.toFixed(4)},${SKY.g.toFixed(4)},${SKY.b.toFixed(4)});
          gl_FragColor=vec4(mix(fog,base*base,smoothstep(.0,.3,d.y)),1.);
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

/** Shallow water over dark rock, with ripples that catch the sky. */
export function water(scene: Scene) {
  const m = new ShaderMaterial({
    uniforms: { time: { value: 0 }, eyeAt: { value: new Vector3() }, sky: { value: SKY } },
    vertexShader:
      "varying vec3 p; void main(){ vec4 q=modelMatrix*vec4(position,1.); p=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }",
    fragmentShader: `uniform float time; uniform vec3 eyeAt, sky; varying vec3 p;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
      void main(){
        float rock=smoothstep(.52,.6,n(p.xz*.045)*.65+n(p.xz*.17)*.35);
        float far=length(eyeAt-p);
        float r=n(p.xz*.55+time*vec2(.5,.8))-n(p.xz*.8-time*vec2(.6,.3));
        vec3 look=normalize(eyeAt-p);
        float shine=pow(1.-max(look.y,0.),3.);
        vec3 wet=mix(vec3(.055,.095,.12),sky*1.05,clamp(shine*.9+r*.16,0.,1.));
        vec3 dry=vec3(.07,.085,.095)*(.7+.6*n(p.xz*.9));
        vec3 c=mix(wet,dry,rock*.85);
        c=mix(c,sky,1.-exp(-pow(far*.0023,2.)));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(3600, 3600).rotateX(-Math.PI / 2), m);
  scene.add(mesh);
  // Shadows need their own surface because the water has a custom material.
  const dark = new Mesh(
    new PlaneGeometry(900, 1300).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({
      color: "#1c2a33",
      transparent: true,
      opacity: 0.34,
      roughness: 1,
    }),
  );
  dark.position.set(0, 0.03, -250);
  dark.receiveShadow = true;
  scene.add(dark);
  return m;
}

export function shore(scene: Scene) {
  const slate = new MeshStandardMaterial({ color: "#3a464c", flatShading: true, roughness: 0.9 });
  const cliff = new MeshStandardMaterial({ color: "#77807e", flatShading: true, roughness: 1 });
  const rocks = new InstancedMesh(new DodecahedronGeometry(1, 0), slate, 190);
  for (let i = 0; i < 190; i++) {
    o.position.set((rand() - 0.5) * 460, -0.2, -720 + rand() * 850);
    o.rotation.set(rand() * 0.3, rand() * 6, rand() * 0.3);
    o.scale.set(1 + rand() * 4.5, 0.25 + rand() * 0.7, 1 + rand() * 3.5);
    o.updateMatrix();
    rocks.setMatrixAt(i, o.matrix);
  }
  rocks.castShadow = rocks.receiveShadow = true;
  rocks.frustumCulled = false;
  scene.add(rocks);
  for (let i = 0; i < 34; i++) {
    const side = i % 2 ? 1 : -1;
    const high = 24 + rand() * 72;
    const m = new Mesh(rock(new Vector3(32 + rand() * 34, high, 38 + rand() * 20), 11), cliff);
    m.position.set(side * (265 + rand() * 110), high * 0.45, -850 + (i >> 1) * 62);
    m.rotation.y = rand() - 0.5;
    scene.add(m);
  }
  // The town everyone is trying to save.
  const house = new MeshStandardMaterial({ color: "#48504f", flatShading: true });
  const window = new MeshBasicMaterial({ color: "#ffc861", fog: false });
  for (let i = 0; i < 46; i++) {
    const h = 7 + rand() * 15;
    const x = (rand() - 0.5) * 300;
    const z = T.field.town + 48 + rand() * 90;
    const m = new Mesh(new BoxGeometry(9 + rand() * 6, h, 9), house);
    m.position.set(x, h / 2, z);
    const roof = new Mesh(new ConeGeometry(9, 7, 4), slate);
    roof.position.set(x, h + 3.5, z);
    roof.rotation.y = Math.PI / 4;
    const lit = new Mesh(new BoxGeometry(1.5, 2.2, 0.3), window);
    lit.position.set(x + (rand() - 0.5) * 5, h * 0.55, z - 4.7);
    scene.add(m, roof, lit);
  }
}
