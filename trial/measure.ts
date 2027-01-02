import { Scene, type WebGLRenderer } from "three";
import { type GLTF, GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Current, motion, Rigged } from "./motion";
import { camera, shore } from "./shore";

export async function measure(renderer: WebGLRenderer, asset: GLTF) {
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const sync = () => gl.readPixels(640, 360, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, 1280, 720);
  const lens = camera(16 / 9);
  lens.fov = 62;
  lens.updateProjectionMatrix();
  lens.position.set(0, 2.4, -7);
  lens.lookAt(0, 1.3, 1);
  const cases = [];
  for (const count of [1, 24]) {
    for (const rigged of [false, true]) {
      const scene = new Scene();
      shore(scene);
      // Exclude the painted stage, retain the same three lights.
      scene.remove(scene.children.at(-1)!);
      const current = rigged ? null : new Current(scene, count, false);
      const rigs = rigged
        ? Array.from({ length: count }, (_, i) => new Rigged(scene, asset, i))
        : [];
      if (current) for (const f of current.fighters) f.vel.z = 9;
      const frame = (tick: number) => {
        const t = 2.2 + (tick % 120) / 60;
        current?.draw(motion(t), 1 / 60, lens.position);
        for (const [i, rig] of rigs.entries()) rig.draw(motion(t + i * 0.023));
        renderer.render(scene, lens);
      };
      for (let i = 0; i < 60; i++) frame(i);
      sync();
      cases.push({
        count,
        rigged,
        frame,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        times: [] as number[],
      });
    }
  }
  for (let block = 0; block < 15; block++) {
    for (const sample of block % 2 ? cases.slice().reverse() : cases) {
      await new Promise(requestAnimationFrame);
      const start = performance.now();
      for (let i = 0; i < 40; i++) sample.frame(block * 40 + i);
      sync();
      sample.times.push((performance.now() - start) / 40);
    }
  }
  const loads = [];
  for (let i = 0; i < 11; i++) {
    const start = performance.now();
    const response = await fetch("./hunter.glb", { cache: "no-store" });
    const file = await response.arrayBuffer();
    const fetched = performance.now();
    const gltf = await new GLTFLoader().parseAsync(file, "");
    const parsed = performance.now();
    new Rigged(new Scene(), gltf);
    const built = performance.now();
    new Current(new Scene(), 1, false);
    loads.push({
      fetch: fetched - start,
      parse: parsed - fetched,
      setup: built - parsed,
      current: performance.now() - built,
    });
  }
  renderer.setScissorTest(true);
  return {
    cases: cases.map(({ count, rigged, calls, triangles, times }) => ({
      count,
      rigged,
      calls,
      triangles,
      times,
    })),
    loads,
  };
}
