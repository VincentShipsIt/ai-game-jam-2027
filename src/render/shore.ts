import {
  BackSide,
  BoxGeometry,
  ConeGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
} from "three";
import { random } from "../sim/boxes";
import { T } from "../sim/tuning";
import { mist, slab } from "./look/banks";
import { paint, Sculpt, tau } from "./look/sculpt";
import { reflect, tide } from "./look/tide";
import { SKY } from "./shapes";

const rand = random(11);

export function sky() {
  const mesh = new Mesh(
    new SphereGeometry(1420, 44, 24),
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
          p+=.13*n(p*4.)+.06*n(p*12.);
          float c=n(p)*.42+n(p*2.3+4.)*.26+n(p*5.1)*.17+n(p*16.)*.1+n(p*32.)*.05;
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
  reflect(mesh);
  return mesh;
}

/** Shallow water over dark rock, with ripples that catch the sky. */
export function water(scene: Scene) {
  const { material, pool } = tide(SKY);
  const mesh = new Mesh(new PlaneGeometry(3600, 3600).rotateX(-Math.PI / 2), material);
  pool(mesh);
  scene.add(mesh, mist(rand, false, material.uniforms.time));
  return material;
}

export function shore(scene: Scene) {
  const slate = new MeshStandardMaterial({ color: "#3a464c", flatShading: true, roughness: 0.9 });
  const coast = new Sculpt();
  for (let i = 0; i < 40; i++) {
    const side = i % 2 ? 1 : -1,
      z = -840 + (i >> 1) * 54,
      x = side * (289 + rand() * 49);
    const top = 30 + rand() * 81;
    const offsets = Array.from({ length: 34 }, () => rand());
    coast.grid(
      34,
      7,
      (u, v, i, j) => {
        const a = u * tau,
          column = offsets[i % 34],
          k = (1.03 + column * 0.17 - v * 0.17) * (j === 7 ? 0 : 1);
        return [
          [
            x + Math.sin(a) * k * 65,
            -8 +
              top *
                ([0, 0.31, 0.52, 0.86, 0.96, 1, 1.02, 1.06][j] +
                  0.1 * Math.sin(a * 3) +
                  column * 0.056),
            z + Math.cos(a) * k * 48,
          ],
          j >= 5 ? "#839361" : j < 2 ? "#46566a" : column < 0.35 ? "#728597" : "#a6aeb2",
          0.7 + rand() * 0.43,
        ];
      },
      5,
    );
  }
  const banks = coast.mesh(paint());
  const pos = banks.geometry.attributes.position,
    uv = banks.geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, (pos.getX(i) + pos.getY(i) * 0.45) / 28, (pos.getZ(i) + pos.getY(i) * 0.76) / 28);
  banks.castShadow = false;
  reflect(banks);
  scene.add(banks);
  for (let row = 0; row < 10; row++) {
    const stones = new Sculpt();
    for (let i = 0; i < 31; i++) {
      const x = (rand() - 0.5) * 380,
        z = -730 + row * 90 + rand() * 90;
      for (let j = 0; j < 3; j++)
        slab(
          stones,
          x + rand() * 6,
          rand() * 0.22,
          z + rand() * 6,
          0.6 + rand() * 2.2,
          0.6 + rand() * 1.7,
          0.52,
          rand,
        );
    }
    const rocks = stones.mesh(paint());
    rocks.castShadow = false;
    scene.add(rocks);
  }
  // The town everyone is trying to save.
  const house = new MeshStandardMaterial({ color: "#48504f", flatShading: true });
  const window = new MeshBasicMaterial({ color: "#ffc861", fog: false });
  const houses = new InstancedMesh(new BoxGeometry(), house, 46);
  const roofs = new InstancedMesh(new ConeGeometry(9, 7, 4).rotateY(Math.PI / 4), slate, 46);
  const windows = new InstancedMesh(new BoxGeometry(1.5, 2.2, 0.3), window, 46);
  const o = new Object3D();
  for (let i = 0; i < 46; i++) {
    const h = 7 + rand() * 15;
    const x = (rand() - 0.5) * 300;
    const z = T.field.town + 48 + rand() * 90;
    o.position.set(x, h / 2, z);
    o.scale.set(9 + rand() * 6, h, 9);
    o.updateMatrix();
    houses.setMatrixAt(i, o.matrix);
    o.scale.setScalar(1);
    o.position.set(x, h + 3.5, z);
    o.updateMatrix();
    roofs.setMatrixAt(i, o.matrix);
    o.position.set(x + (rand() - 0.5) * 5, h * 0.55, z - 4.7);
    o.updateMatrix();
    windows.setMatrixAt(i, o.matrix);
  }
  scene.add(houses, roofs, windows);
}
