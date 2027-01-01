import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  type Scene,
} from "three";
import { random } from "../sim/boxes";
import { type Street, TUBE } from "../sim/street";

const COLUMNS = 5;
const ROWS = 6;
const WIDE = (TUBE.half * 2) / COLUMNS;
const LONG = (TUBE.front - TUBE.back) / ROWS;
const BRICK = ["#a8705c", "#b98a63", "#8f6a70", "#9a8f86", "#7d7f8f"];
const AMBER = new Color("#ffb45c");

/** Four rows of house fronts around an axle. The windows of the wall that comes down light up. */
export class StreetLook {
  private readonly houses = new Group();
  private readonly windows: MeshStandardMaterial[] = [];
  private readonly lit = [0, 0, 0, 0];

  constructor(
    scene: Scene,
    private readonly street: Street,
  ) {
    const rand = random(77);
    const box = new BoxGeometry(1, 1, 1);
    const o = new Object3D();
    const tint = new Color();
    const stone = new MeshStandardMaterial({ roughness: 0.9 });
    const count = COLUMNS * ROWS;
    for (let i = 0; i < 4; i++) {
      const wall = new Group();
      wall.rotation.z = (-i * Math.PI) / 2;
      const fronts = new InstancedMesh(box, stone, count * 2);
      const glass = new MeshStandardMaterial({
        color: "#2c2a33",
        emissive: AMBER,
        emissiveIntensity: 0.3,
        roughness: 0.3,
      });
      this.windows.push(glass);
      const panes = new InstancedMesh(box, glass, count * 4);
      for (let n = 0; n < count; n++) {
        const x = ((n % COLUMNS) + 0.5) * WIDE - TUBE.half;
        const z = TUBE.front - (Math.floor(n / COLUMNS) + 0.5) * LONG;
        tint.set(BRICK[Math.floor(rand() * BRICK.length)]).multiplyScalar(0.8 + rand() * 0.3);
        o.position.set(x, -TUBE.half - 0.5, z);
        o.scale.set(WIDE - 0.12, 1, LONG - 0.12);
        o.updateMatrix();
        fronts.setMatrixAt(n * 2, o.matrix);
        fronts.setColorAt(n * 2, tint);
        // A sill along each house, flat enough to run over.
        o.position.set(x, -TUBE.half + 0.03, z - LONG * 0.42);
        o.scale.set(WIDE - 0.5, 0.14, 0.4);
        o.updateMatrix();
        fronts.setMatrixAt(n * 2 + 1, o.matrix);
        fronts.setColorAt(n * 2 + 1, tint.multiplyScalar(1.35));
        for (let k = 0; k < 4; k++) {
          o.position.set(
            x + (k % 2 ? 1 : -1) * WIDE * 0.22,
            -TUBE.half + 0.01,
            z + (k < 2 ? 1 : -1) * LONG * 0.2,
          );
          o.scale.set(1.5, 0.06, 1.9);
          o.updateMatrix();
          panes.setMatrixAt(n * 4 + k, o.matrix);
        }
      }
      fronts.receiveShadow = panes.receiveShadow = true;
      fronts.frustumCulled = panes.frustumCulled = false;
      wall.add(fronts, panes);
      this.houses.add(wall);
    }
    this.houses.position.y = TUBE.y;
    const iron = new MeshStandardMaterial({ color: "#3b3f48", metalness: 0.5, roughness: 0.5 });
    const axle = new Mesh(box, iron);
    axle.scale.set(0.5, 0.5, TUBE.front - TUBE.back + 8);
    axle.position.set(0, TUBE.y + 1.4, (TUBE.front + TUBE.back) / 2);
    scene.add(this.houses, axle);
    const flame = new MeshStandardMaterial({
      color: "#40301c",
      emissive: AMBER,
      emissiveIntensity: 2.6,
    });
    for (const lamp of street.lamps) {
      const mesh = new Mesh(box, flame);
      mesh.scale.copy(lamp.half).multiplyScalar(2);
      mesh.position.copy(lamp.pos);
      const light = new PointLight("#ffd9a8", 170, 46, 1.7);
      light.position.copy(lamp.pos).setY(lamp.pos.y - 2);
      scene.add(mesh, light);
    }
  }

  draw(time: number, dt: number) {
    const { street } = this;
    this.houses.rotation.z = street.angle;
    const isNear = street.isWarning || street.isTurning;
    for (const [i, glass] of this.windows.entries()) {
      const goal = isNear && i === street.coming ? 1 : 0;
      this.lit[i] += (goal - this.lit[i]) * (1 - Math.exp(-5 * dt));
      glass.emissiveIntensity = 0.25 + this.lit[i] * (2.2 + 0.5 * Math.sin(time * 7));
    }
  }
}
