import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
  type ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
} from "three";
import { random } from "../sim/boxes";
import { T } from "../sim/tuning";
import type { World } from "../sim/world";
import { mist } from "./look/banks";
import { headlands } from "./look/headlands";
import { shelf, wetSlate } from "./look/reef";
import { Sculpt } from "./look/sculpt";
import { spindrift } from "./look/spindrift";
import { tide } from "./look/tide";
import { SKY } from "./shapes";
import { breakLight, weather } from "./storm";

export { sky } from "./storm";
/** Shallow water over dark rock, with ripples that catch the sky. */
export function water(scene: Scene, detail = true, hunt = false) {
  const { material, pool } = tide(SKY);
  Object.assign(material.uniforms, {
    grain: { value: weather },
    sun: { value: breakLight },
    rocks: { value: null },
    falls: { value: [new Vector3(0, -100, 0), new Vector3(0, -100, 0)] },
    wakes: { value: Array.from({ length: 5 }, () => new Vector4(0, 0, 0, 0)) },
    shallows: { value: new Vector2(114, 725) },
    feet: { value: Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0)) },
    lamp: { value: new Vector3() },
    hunter: { value: new Vector4(0, 0, 0, 0) },
  });
  const steps = detail ? 148 : 48;
  const mesh = new Mesh(new PlaneGeometry(2, 2, steps, steps).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  pool(mesh);
  scene.add(mesh);
  if (!hunt) {
    // The town and wardrobe show the shore without a battle or spillways.
    const haze = mist(random(11), false, material.uniforms.time);
    haze.scale.y = 0.59;
    scene.add(haze);
  }
  return material;
}

/** The company spreads out after a hunt. Keep the larger offshore
 * displacement outside the fighters and the full reach of every warning. */
export function shelter(sea: ShaderMaterial, world: World, dt: number) {
  const edge: Vector2 = sea.uniforms.shallows.value;
  let x = 114,
    z = 725;
  for (const f of world.fighters) {
    x = Math.max(x, Math.abs(f.pos.x) + 12);
    z = Math.max(z, 12 - f.pos.z);
  }
  for (const ring of world.rings) {
    x = Math.max(x, Math.abs(ring.at.x) + ring.max + 12);
    z = Math.max(z, ring.max + 12 - ring.at.z);
  }
  // Release the shoals gradually when a ring fades or a fighter respawns.
  edge.set(Math.max(x, edge.x - dt * 9), Math.max(z, edge.y - dt * 9));
}

export function shore(scene: Scene, sea?: ShaderMaterial, detail = !!sea) {
  const rand = random(11);
  const slate = new MeshStandardMaterial({ color: "#3a464c", flatShading: true, roughness: 0.9 });
  const outlets = headlands(scene, detail ? sea?.uniforms.time : undefined);
  if (sea) scene.add(spindrift(sea, detail, outlets));
  // Paint the same footprints into a top-down foam mask. No extra scene render.
  const brush = detail ? foamMask() : null;
  if (brush && sea) sea.uniforms.rocks.value = new CanvasTexture(brush.canvas);
  const wet = wetSlate(sea);
  for (let row = 0; row < 10; row++) {
    const stones = new Sculpt();
    // Low reefs in the central channel break up the long run between the cliffs.
    const extra = detail && row >= 2 && row <= 4 ? 52 : 0;
    for (let i = 0; i < 31 + extra; i++) {
      const x = (rand() - 0.5) * (i < 31 ? 380 : 69),
        z = -730 + row * 90 + rand() * 90;
      for (let j = 0; j < (detail ? 3 : 2); j++)
        shelf(stones, brush, x + rand() * 5, z + rand() * 3, rand);
    }
    const rocks = stones.mesh(wet);
    rocks.receiveShadow = false;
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

function foamMask() {
  const mask = document.createElement("canvas");
  mask.width = 1024;
  mask.height = 2048;
  const brush = mask.getContext("2d")!;
  brush.setTransform(2, 0, 0, 2, 512, 1608);
  brush.fillStyle = "#fff";
  brush.shadowColor = "white";
  brush.shadowBlur = 4;
  return brush;
}
