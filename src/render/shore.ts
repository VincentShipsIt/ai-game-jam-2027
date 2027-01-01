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
import { paint, Sculpt, tau } from "./look/sculpt";
import { reflect, tide } from "./look/tide";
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
  // Stagger the far headlands so their overlapping rims dissolve into the sea mist.
  if (sea)
    for (let i = 0; i < 26; i++) {
      const x = (i % 2 ? -1 : 1) * (360 - (i % 13) * 26);
      const z = -800 - rand() * 110 - (i % 13) * 11;
      const h = 35 + rand() * 74;
      coast.loft(
        "#4c6076",
        [
          [-10, 92, 55, x, z],
          [h * 0.68, 77, 49, x + 7, z],
          [h * 0.91, 68, 43, x + 18, z],
          [h, 49, 32, x + 24, z],
          [h + 2, 0, 0, x + 22, z],
        ],
        11,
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
