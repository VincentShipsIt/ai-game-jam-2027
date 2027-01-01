import {
  BoxGeometry,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  type Scene,
} from "three";
import { random } from "../sim/boxes";
import { BED, type Lung } from "../sim/lung";

const STREAKS = 90;
const o = new Object3D();

/** Folds that rise out of the floor, fish on the wind, and streaks that show where it blows. */
export class LungLook {
  private readonly folds: Mesh[] = [];
  private readonly skin = new MeshStandardMaterial({
    color: "#b9828c",
    emissive: new Color("#ff8f6a"),
    emissiveIntensity: 0,
    roughness: 0.6,
  });
  private readonly fish: Group[] = [];
  private readonly streaks: InstancedMesh;
  private readonly air: MeshBasicMaterial;
  private readonly seeds: number[];
  private blown = 0;

  constructor(
    scene: Scene,
    private readonly lung: Lung,
  ) {
    const box = new BoxGeometry(1, 1, 1);
    for (const wall of lung.walls) {
      const mesh = new Mesh(box, this.skin);
      mesh.scale.copy(wall.half).multiplyScalar(2);
      mesh.castShadow = mesh.receiveShadow = true;
      this.folds.push(mesh);
      scene.add(mesh);
    }
    const scales = new MeshStandardMaterial({ color: "#d9e6ea", metalness: 0.3, roughness: 0.35 });
    const fin = new ConeGeometry(0.7, 2.4, 3).rotateX(Math.PI / 2);
    for (const { box: hook } of lung.fish) {
      const fish = new Group();
      const body = new Mesh(box, scales);
      body.scale.copy(hook.half).multiplyScalar(2);
      fish.add(body);
      for (const side of [-1, 1]) {
        const wing = new Mesh(fin, scales);
        wing.scale.set(2.6, 0.12, 1);
        wing.position.set(side * 1.9, 0.2, 0);
        fish.add(wing);
      }
      this.fish.push(fish);
      scene.add(fish);
    }
    const rand = random(41);
    this.seeds = Array.from({ length: STREAKS * 3 }, rand);
    this.air = new MeshBasicMaterial({ color: "#eaf4ff", transparent: true, depthWrite: false });
    this.streaks = new InstancedMesh(box, this.air, STREAKS);
    this.streaks.frustumCulled = false;
    scene.add(this.streaks);
  }

  draw(time: number, dt: number) {
    const { lung } = this;
    const glow = lung.isWarning ? 0.7 + 0.3 * Math.sin(time * 16) : 0;
    this.skin.emissiveIntensity += (glow - this.skin.emissiveIntensity) * (1 - Math.exp(-12 * dt));
    for (const [i, mesh] of this.folds.entries()) {
      mesh.position.copy(lung.walls[i].pos);
      // A hair above the floor while it is flat, so the lines where it will fold can be seen.
      mesh.position.y += 0.06;
    }
    for (const [i, group] of this.fish.entries()) {
      const { box, flies } = lung.fish[i];
      group.visible = flies;
      group.position.copy(box.pos);
      for (const [k, wing] of group.children.slice(1).entries())
        wing.rotation.z = (k ? 1 : -1) * Math.sin(time * 9 + i) * 0.5;
    }
    this.blown += lung.wind * 26 * dt;
    this.air.opacity = lung.wind * 0.4;
    this.streaks.visible = lung.wind > 0.02;
    if (!this.streaks.visible) return;
    const long = BED.hz * 2 + 20;
    for (let i = 0; i < STREAKS; i++) {
      const [x, y, z] = this.seeds.slice(i * 3, i * 3 + 3);
      o.position.set(
        (x - 0.5) * BED.hx * 2.4,
        BED.top + 0.5 + y * 13,
        BED.z + long / 2 - ((z * long + this.blown * (0.8 + y * 0.5)) % long),
      );
      o.scale.set(0.035, 0.035, 2.5 + z * 3);
      o.updateMatrix();
      this.streaks.setMatrixAt(i, o.matrix);
    }
    this.streaks.instanceMatrix.needsUpdate = true;
  }
}
