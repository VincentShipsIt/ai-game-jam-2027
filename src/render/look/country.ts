import {
  CircleGeometry,
  Color,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
} from "three";
import { random } from "../../sim/boxes";
import type { Inside } from "../../sim/inside";
import { mist } from "./banks";
import { Sculpt } from "./sculpt";
import { island, terraces } from "./terraces";
import { noise, reflect, tide } from "./tide";
import { undergrowth } from "./undergrowth";
import { vault } from "./vault";

export const dusk = new Color("#af8d96");
/** The air in a dead body: cold, and green from the sea. */
export const drowned = new Color("#587079");

/** `tideAt` gives the height of the rising sea in a small dungeon. */
export function country(scene: Scene, hall: Inside, living: boolean, tideAt?: () => number) {
  const air = living ? dusk : drowned;
  const rand = random(57);
  const { material: water, pool } = tide(air, true);
  const time = water.uniforms.time;
  const garden = undergrowth(scene, time);
  const falls = new Sculpt();
  const rays = vault(scene, air, living, time, rand, falls);
  scene.add(mist(rand, true, time));
  const deep = new Mesh(new PlaneGeometry(160, 400).rotateX(-Math.PI / 2), water);
  deep.position.set(0, -10, -110);
  deep.frustumCulled = false;
  pool(
    deep,
    (eye) =>
      tideAt?.() ?? hall.floors.find((f) => f.wet && Math.abs(eye.z - f.z) < f.hz + 16)?.top ?? -10,
  );
  scene.add(deep);
  for (const f of hall.floors) {
    scene.add(island(f, rand, garden));
    if (!f.wet) continue;
    const wet = new Mesh(
      (f.round ? new CircleGeometry(f.hx, 96) : new PlaneGeometry(f.hx * 2, f.hz * 2)).rotateX(
        -Math.PI / 2,
      ),
      water,
    );
    wet.position.set(f.x, f.top + 0.014, f.z);
    scene.add(wet);
  }
  const banks = terraces(rand, garden, falls, !!tideAt);
  scene.add(banks);
  reflect(banks);
  const sway = garden.finish();
  const stream = falls.mesh(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      forceSinglePass: true,
      uniforms: { time },
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q; uniform float time;${noise}
    void main(){float a=n(vec2(q.x*24.,sqrt(q.y)*10.-time*2.3));
      float edge=smoothstep(.0,.19,min(q.x,1.-q.x))*(1.-smoothstep(.61,1.,q.y));
      gl_FragColor=vec4(vec3(.67,.74,.85),edge*(.17+.59*a));
      #include <colorspace_fragment>
    }`,
    }),
  );
  stream.castShadow = false;
  scene.add(stream);
  return {
    water,
    deep,
    breathe(lean: number, detail: boolean) {
      sway(lean, detail);
      rays.visible = detail;
    },
  };
}
