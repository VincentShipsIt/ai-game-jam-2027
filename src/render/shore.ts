import {
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  DataTexture,
  InstancedMesh,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RedFormat,
  type Scene,
  type ShaderMaterial,
  Vector3,
  Vector4,
} from "three";
import { random } from "../sim/boxes";
import { T } from "../sim/tuning";
import type { World } from "../sim/world";
import { mist } from "./look/banks";
import { headlands } from "./look/headlands";
import { quay } from "./look/quay";
import { shelf, wetSlate } from "./look/reef";
import { Sculpt } from "./look/sculpt";
import { spindrift } from "./look/spindrift";
import { tide } from "./look/tide";
import { whitecaps } from "./look/whitecaps";
import { SKY } from "./shapes";
import { breakLight, weather } from "./storm";

export { sky } from "./storm";
/** Shallow water over dark rock, with ripples that catch the sky. */
export function water(scene: Scene, detail = true, hunt = false) {
  const { material, pool } = tide(SKY);
  const company = hunt
    ? new DataTexture(new Uint8Array(256 * 512), 256, 512, RedFormat)
    : new DataTexture(new Uint8Array([255]), 1, 1, RedFormat);
  company.magFilter = company.minFilter = LinearFilter;
  company.needsUpdate = true;
  Object.assign(material.uniforms, {
    grain: { value: weather },
    sun: { value: breakLight },
    rocks: { value: null },
    falls: { value: [new Vector3(0, -100, 0), new Vector3(0, -100, 0)] },
    wakes: { value: Array.from({ length: 5 }, () => new Vector4(0, 0, 0, 0)) },
    company: { value: company },
    warnings: { value: Array.from({ length: 8 }, () => new Vector4(0, 0, -1, 0)) },
    feet: { value: Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0)) },
    fire: { value: new Vector4(0, 0, 0, 0) },
    lamp: { value: new Vector3() },
    hunter: { value: new Vector4(0, 0, 0, 0) },
  });
  const steps = detail ? (hunt ? 132 : 148) : 64;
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

/** Two metres per texel over the shore. Only damp crests at the boots of
 * grounded fighters, leaving the full swell in the gaps between them. */
export function shelter(sea: ShaderMaterial, world: World, dt: number) {
  const company: DataTexture = sea.uniforms.company.value;
  const pixels = company.image.data!;
  pixels.fill(0);
  for (const f of world.fighters) {
    if (!f.alive || f.pos.y > 4) continue;
    const x = f.pos.x * 0.5 + 127.5,
      y = f.pos.z * 0.5 + 399.5;
    const grounded = Math.min(1, (4 - f.pos.y) * 0.4);
    for (let j = Math.ceil(y - 5); j <= y + 5; j++) {
      for (let i = Math.ceil(x - 5); i <= x + 5; i++) {
        if (i < 0 || i >= 256 || j < 0 || j >= 512) continue;
        const r2 = (i - x) ** 2 + (j - y) ** 2;
        const mask = 255 * grounded * Math.min(1, (25 - r2) / 20);
        const k = j * 256 + i;
        if (mask > pixels[k]) pixels[k] = mask;
      }
    }
  }
  // The swell must not hide the small monsters either.
  for (const m of world.pack.members) {
    if (m.mood === "gone") continue;
    const x = Math.round(m.pos.x * 0.5 + 127.5),
      y = Math.round(m.pos.z * 0.5 + 399.5);
    for (let j = Math.max(0, y - 9); j <= Math.min(511, y + 9); j++)
      for (let i = Math.max(0, x - 9); i <= Math.min(255, x + 9); i++) {
        const mask = 255 * Math.min(1, (81 - (i - x) ** 2 - (j - y) ** 2) / 60);
        const k = j * 256 + i;
        if (mask > pixels[k]) pixels[k] = mask;
      }
  }
  company.needsUpdate = true;
  const warnings: Vector4[] = sea.uniforms.warnings.value;
  // Keep the entire warning clear, then ease the swell back after it
  // disappears. Stable slots survive other rings ending in the same frame.
  for (const slot of warnings) {
    slot.w += dt * 3;
    if (slot.w >= 1) slot.z = -1;
  }
  for (const ring of world.rings)
    warnings[ring.id % warnings.length].set(ring.at.x, ring.at.z, ring.radius, 0);
}

export function shore(scene: Scene, sea?: ShaderMaterial, detail = !!sea) {
  const reef = random(11);
  const slate = new MeshStandardMaterial({ color: "#3a464c", flatShading: true, roughness: 0.9 });
  const outlets = headlands(scene, detail ? sea?.uniforms.time : undefined);
  if (sea) quay(scene, detail);
  if (sea) scene.add(spindrift(sea, detail, outlets), whitecaps(sea, detail));
  // Paint the same footprints into a top-down foam mask. No extra scene render.
  const brush = detail ? foamMask() : null;
  if (brush && sea) sea.uniforms.rocks.value = new CanvasTexture(brush.canvas);
  const wet = wetSlate(sea);
  for (let row = 0; row < 10; row++) {
    const stones = new Sculpt();
    const slabs: { x: number; z: number; cut?: () => number }[] = [];
    const base = -730 + row * 90;
    // Low reefs in the central channel break up the long run between the cliffs.
    const extra = detail && row >= 2 && row <= 4 ? 52 : 0;
    for (let i = 0; i < 31 + extra; i++) {
      const x = (reef() - 0.5) * (i < 31 ? 380 : 69),
        z = base + reef() * 90;
      for (let j = 0; j < (detail ? 3 : 2); j++)
        slabs.push({ x: x + reef() * 5, z: z + reef() * 3 });
    }
    // Low tide exposes longer runs of cracked paving at the old wharf.
    if (sea && row === 3) {
      // Two broken courses cross the shallows where the company sets out.
      // Keep their cuts independent of the naturally scattered rock.
      const course = random(419);
      for (let x = -66; x <= 66; x += 4.5) {
        const z = T.field.playerStart + 3 - 0.1 * x;
        if (course() > 0.22) slabs.push({ x, z: z + course(), cut: course });
        if (detail && course() > 0.42) slabs.push({ x: x + course() * 2, z: z - 1.6, cut: course });
      }
      const layers = random(71);
      for (let z = -444; z < -366; z += detail ? 1.24 : 2.4)
        for (let x = T.field.halfWidth - 10; x < T.field.halfWidth + 11; x += 3.8)
          slabs.push({ x: x + layers() * 2, z: z + layers() });
    }
    // Sorted strips let the camera select only the nearby slate without
    // changing any vertex buffers or drawing each slab separately.
    slabs.sort((a, b) => a.x - b.x);
    for (const slab of slabs) shelf(stones, brush, slab.x, slab.z, slab.cut ?? reef);
    const rocks = stones.mesh(wet);
    const stride = rocks.geometry.index!.count / slabs.length;
    rocks.onBeforeRender = (_renderer, _scene, camera) => {
      const { x, z } = camera.position;
      let first = 0,
        last = slabs.length;
      if (z < base - 66 || z > base + 159) last = 0;
      else {
        while (first < last && slabs[first].x < x - 66) first++;
        while (last > first && slabs[last - 1].x > x + 66) last--;
      }
      rocks.geometry.setDrawRange(first * stride, (last - first) * stride);
    };
    rocks.receiveShadow = false;
    rocks.castShadow = false;
    scene.add(rocks);
  }
  // Freeze the town at its original seeds so reef density no longer moves houses.
  const rand = random(detail ? 0x0b33fdad : 0x143e361b);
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
