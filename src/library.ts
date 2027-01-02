import { BatchedMesh, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { View } from "./render/scene";
import { World } from "./sim/world";

// The folder build cannot fetch. Keep these URLs in the study script itself.
const urls = import.meta.glob<string>("../assets/library/*.bin", {
  query: "?url&inline",
  eager: true,
  import: "default",
});

async function piece(loader: GLTFLoader, name: string) {
  const url = urls[`../assets/library/${name}.bin`];
  if (!url?.startsWith("data:")) throw new Error(`Missing inline model: ${name}`);
  const packed = Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"));
  const model = await loader.parseAsync(await new Response(stream).arrayBuffer(), "");
  const mesh = model.scene.children[0];
  if (!(mesh instanceof Mesh)) throw new Error(name);
  return mesh.geometry;
}

// Relative to the hunter. Leave the centre clear all the way to Breakpalm.
const layout: Record<string, number[][]> = {
  "floor-wood-large": [
    [-4, 0.02, 0],
    [-4, 0.02, -4],
    [7, -0.08, -3.3, -0.42],
  ],
  "box-large": [
    [-3.1, 0.26, 0, 0.2],
    [5.94, 0.16, -3, -0.5],
  ],
  "barrel-large": [
    [-4.45, 0.26, 0.35],
    [7, 0.16, -2.36],
    [8.1, 0.16, -2.2],
  ],
  "barrel-small-stack": [[-4.5, 0.26, -2.5, 0.24]],
  "crates-stacked": [[7.64, 0.16, -4, -0.42]],
  "trunk-large-a": [[-3.5, 0.26, -4.75, -0.25]],
  "torch-lit": [
    [-3.1, 1.28, 0],
    [5.94, 1.18, -3],
  ],
  "table-long-broken": [[6.22, -0.42, 1.22, 0.85]],
  "wall-broken-far": [
    [-14, -1.7, -17, 0.92],
    [18, -1.23, -25, -0.82],
  ],
  "wall-archedwindow-open-far": [[-17, -1.76, -13.2, 0.92]],
  "rubble-large-far": [
    [-12, -0.72, -14, 0.64],
    [15, -0.53, -20, -0.4],
  ],
  "stairs-wood": [[17, -1.28, -22, -0.82]],
};
async function assemble() {
  const loader = new GLTFLoader();
  const wet = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.41,
    metalness: 0.22,
  });
  // Only the fire tile reaches full red. Keep its glow in the same draw.
  wet.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      "totalEmissiveRadiance += smoothstep(0.85, 0.99, vColor.r) * vec3(5., 1.25, 0.08);",
    );
  };
  const shapes = await Promise.all(
    Object.entries(layout).map(async ([name, places]) => ({
      geometry: await piece(loader, name),
      places,
    })),
  );
  const camp = new BatchedMesh(
    shapes.reduce((n, s) => n + s.places.length, 0),
    shapes.reduce((n, s) => n + s.geometry.attributes.position.count, 0),
    shapes.reduce((n, s) => n + s.geometry.index!.count, 0),
    wet,
  );
  camp.sortObjects = false;
  for (const { geometry, places } of shapes) {
    const id = camp.addGeometry(geometry);
    for (const [x, y, z, angle = 0] of places) {
      camp.setMatrixAt(
        camp.addInstance(id),
        new Matrix4().makeRotationY(angle).setPosition(x, y, z),
      );
    }
    geometry.dispose();
  }
  return camp;
}
async function study() {
  const world = new World(1);
  const hunter = world.join()!;
  hunter.pos.x = 0;
  const view = new View(document.querySelector("canvas")!, world);
  const camp = import.meta.env.VITE_LIBRARY_BASELINE ? new Group() : await assemble();
  camp.position.copy(hunter.pos);
  view.scene.add(camp);
  const look = new Vector3(0, 0.025, -1).normalize();
  const draw = (on: boolean) => {
    camp.visible = on;
    view.draw(world, hunter, look, 0, 1);
    const { calls, triangles } = view.renderer.info.render;
    return { calls, triangles };
  };
  view.draw(world, hunter, look, 1 / 60, 1);
  draw(true);
  Object.assign(window, { draw });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") draw(!camp.visible);
  });
  window.addEventListener("resize", () => draw(camp.visible));
}
study().catch((error) => {
  document.body.textContent = String(error);
  throw error;
});
