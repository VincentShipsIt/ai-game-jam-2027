import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  type Scene,
  type Vector3,
} from "three";

const LENGTH = 12;

/** The bright arc a blade leaves in the air: a band between its tip and the middle of its edge. */
export class Slash {
  private readonly at = new Float32Array(LENGTH * 6);
  private readonly shade = new Float32Array(LENGTH * 6);
  private readonly heat = new Float32Array(LENGTH);
  private readonly mesh: Mesh<BufferGeometry, MeshBasicMaterial>;
  private isFresh = true;

  constructor(scene: Scene) {
    const geometry = new BufferGeometry();
    for (const [name, data] of [
      ["position", this.at],
      ["color", this.shade],
    ] as const)
      geometry.setAttribute(name, new BufferAttribute(data, 3).setUsage(DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < LENGTH - 1; i++) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    geometry.setIndex(index);
    this.mesh = new Mesh(
      geometry,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      }),
    );
    this.mesh.frustumCulled = this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** `bright` is 0 while the blade only moves along with the body. */
  draw(tip: Vector3, root: Vector3, bright: number, dt: number) {
    this.at.copyWithin(6, 0, (LENGTH - 1) * 6);
    this.heat.copyWithin(1, 0, LENGTH - 1);
    tip.toArray(this.at, 0);
    root.toArray(this.at, 3);
    if (this.isFresh) for (let i = 1; i < LENGTH; i++) this.at.copyWithin(i * 6, 0, 6);
    this.isFresh = false;
    this.heat[0] = bright;
    let sum = 0;
    for (let i = 0; i < LENGTH; i++) {
      if (i) this.heat[i] *= Math.exp(-9 * dt);
      const h = this.heat[i] * (1 - i / (LENGTH - 1));
      sum += h;
      this.shade.set([1.5 * h, 1.25 * h, 0.8 * h, 0.1 * h, 0.16 * h, 0.22 * h], i * 6);
    }
    this.mesh.visible = sum > 0.02;
    if (!this.mesh.visible) return;
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.color.needsUpdate = true;
  }
}
