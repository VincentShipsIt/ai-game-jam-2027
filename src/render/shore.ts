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
  Vector4,
} from "three";
import { random } from "../sim/boxes";
import { T } from "../sim/tuning";
import { mist, slab } from "./look/banks";
import { headlands } from "./look/headlands";
import { paint, Sculpt, tau } from "./look/sculpt";
import { tide } from "./look/tide";
import { SKY } from "./shapes";
import { breakLight, weather } from "./storm";

export { sky } from "./storm";
/** Shallow water over dark rock, with ripples that catch the sky. */
export function water(scene: Scene, detail = true) {
  const { material, pool } = tide(SKY);
  Object.assign(material.uniforms, {
    grain: { value: weather },
    sun: { value: breakLight },
    rocks: { value: null },
    feet: { value: Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0)) },
    hunter: { value: new Vector4(0, 0, 0, 0) },
  });
  const steps = detail ? 96 : 1;
  const mesh = new Mesh(new PlaneGeometry(2, 2, steps, steps).rotateX(-Math.PI / 2), material);
  mesh.frustumCulled = false;
  pool(mesh);
  scene.add(mesh, mist(random(11), false, material.uniforms.time));
  return material;
}

export function shore(scene: Scene, sea?: ShaderMaterial) {
  const rand = random(11);
  const slate = new MeshStandardMaterial({ color: "#3a464c", flatShading: true, roughness: 0.9 });
  headlands(scene, sea?.uniforms.time);
  // Paint the same footprints into a top-down foam mask. No extra scene render.
  const brush = sea ? foamMask() : null;
  if (brush && sea) sea.uniforms.rocks.value = new CanvasTexture(brush.canvas);
  const wet = paint().clone();

  wet.color.set("#667682");
  wet.roughness = 0.66;
  wet.roughnessMap = wet.map;
  for (let row = 0; row < 10; row++) {
    const stones = new Sculpt();
    // Low reefs in the central channel break up the long run between the cliffs.
    const extra = sea && row >= 2 && row <= 4 ? 47 : 0;
    for (let i = 0; i < 31 + extra; i++) {
      const x = (rand() - 0.5) * (i < 31 ? 380 : 100),
        z = -730 + row * 90 + rand() * 90;
      for (let j = 0; j < (sea ? 3 : 2); j++) {
        const sx = x + rand() * 6,
          sz = z + rand() * 4,
          w = 0.9 + rand() * 3.8,
          d = 0.45 + rand() * 1.25;
        slab(stones, sx, rand() * 0.13, sz, w, d, 0.38, rand);
        if (!brush) continue;
        brush.beginPath();
        brush.ellipse(sx, sz, w, d, 0, 0, tau);
        brush.fill();
      }
    }
    const rocks = stones.mesh(wet);
    // Fracture the broad flat tops. The variation is below a boot sole, but keeps
    // a whole shelf from flashing white when a glancing reflection crosses it.
    const { position, uv } = rocks.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i);
      position.setY(i, position.getY(i) + 0.056 * Math.sin(2.4 * x + z) * Math.cos(1.7 * z));
      uv.setXY(i, x * 0.37 + z * 0.13, z * 0.62);
    }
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
  brush.setTransform(2, 0, 0, 2, 512, 1610);
  brush.fillStyle = "#fff";
  brush.shadowColor = "white";
  brush.shadowBlur = 4;
  return brush;
}
