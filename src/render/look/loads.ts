import {
  BoxGeometry,
  Color,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  type Scene,
} from "three";
import type { Fighter } from "../../sim/fighter";
import { T } from "../../sim/tuning";

const o = new Object3D();
/** A long bundle of timber, and crates of stone and bronze. Larger than life, to be seen from afar. */
const GOODS = [
  { color: new Color("#8a5a34"), size: [0.5, 0.5, 3] },
  { color: new Color("#8d9aa0"), size: [0.95, 0.72, 0.85] },
  { color: new Color("#d89a3c"), size: [0.88, 0.66, 0.8] },
] as const;

/** What the company carries to the portal, on the shoulders. */
export class Loads {
  private readonly mesh = new InstancedMesh(
    new BoxGeometry(),
    new MeshStandardMaterial({
      flatShading: true,
      roughness: 0.8,
      emissive: "#ffb454",
      emissiveIntensity: 0.1,
    }),
    T.carry.people,
  );
  constructor(scene: Scene) {
    for (let i = 0; i < T.carry.people; i++) this.mesh.setColorAt(i, GOODS[i % 3].color);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  draw(fighters: readonly Fighter[]) {
    let count = 0;
    for (const f of fighters) {
      if (!f.isCarrying || count === T.carry.people) continue;
      const [x, y, z] = GOODS[count % 3].size;
      // On the shoulder. The other hand holds the lantern.
      o.position
        .set(-0.4, 1.5 + y / 2, 0)
        .applyAxisAngle(Object3D.DEFAULT_UP, f.facing)
        .add(f.pos);
      o.rotation.set(0, f.facing, 0);
      o.scale.set(x, y, z);
      o.updateMatrix();
      this.mesh.setMatrixAt(count++, o.matrix);
    }
    this.mesh.count = count;
    this.mesh.visible = count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
