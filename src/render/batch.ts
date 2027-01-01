import {
  BatchedMesh,
  type BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
} from "three";

const corners = (part: Mesh) => part.geometry.getAttribute("position") as BufferAttribute;

/** Draws the moving stone and metal of one figure in a few calls: one for each material. The parts
 * keep their place and shape as before, and only lend them. Glowing and clear parts, and crowds of
 * the same part, still draw themselves. Call it once the figure is complete. */
export function batch(figure: Object3D) {
  const groups = new Map<string, Mesh<Mesh["geometry"], MeshStandardMaterial>[]>();
  figure.traverse((part) => {
    if (!(part instanceof Mesh) || "isInstancedMesh" in part) return;
    const { material, geometry } = part;
    if (!(material instanceof MeshStandardMaterial) || material.transparent) return;
    // Paint with its own shader code may need to know where the part stands.
    if (Object.hasOwn(material, "onBeforeCompile")) return;
    const shape = [...Object.keys(geometry.attributes).sort(), !!geometry.index];
    const key = [material.userData.like ?? material.uuid, part.layers.mask, ...shape].join();
    const group = groups.get(key);
    if (group) group.push(part);
    else groups.set(key, [part]);
  });

  const batches = [...groups.values()]
    .filter((parts) => parts.length > 1)
    .map((parts) => {
      const [first] = parts;
      const sum = (size: (g: Mesh["geometry"]) => number) =>
        parts.reduce((total, part) => total + size(part.geometry), 0);
      const mesh = new BatchedMesh(
        parts.length,
        sum((g) => g.attributes.position.count),
        sum((g) => g.index?.count ?? 0),
        first.material,
      );
      mesh.sortObjects = mesh.frustumCulled = false;
      mesh.receiveShadow = first.receiveShadow;
      mesh.layers.mask = first.layers.mask;
      const all = parts.map((part) => {
        const shape = mesh.addGeometry(part.geometry);
        // It still moves with its parent, but no camera sees it.
        part.layers.mask = 0;
        const { version } = corners(part);
        return { part, shape, id: mesh.addInstance(shape), version };
      });
      return { mesh, all };
    });

  return {
    meshes: batches.map(({ mesh }) => mesh),
    /** After the figure has moved. */
    follow() {
      for (const { mesh } of batches) mesh.visible = figure.visible;
      if (!figure.visible) return;
      figure.updateMatrixWorld();
      for (const { mesh, all } of batches)
        for (const one of all) {
          const { part, id } = one;
          let visible = true;
          for (let o: Object3D | null = part; o && o !== figure; o = o.parent)
            visible &&= o.visible;
          mesh.setVisibleAt(id, visible);
          if (!visible) continue;
          mesh.setMatrixAt(id, part.matrixWorld);
          // Some parts bend, such as a wrist.
          const { version } = corners(part);
          if (version === one.version) continue;
          one.version = version;
          mesh.setGeometryAt(one.shape, part.geometry);
        }
    },
  };
}
