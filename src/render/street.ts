import { Color, Group, type MeshBasicMaterial, type Scene, type Vector3 } from "three";
import { type Street, TUBE } from "../sim/street";
import { lanterns } from "./look/axle";
import { harbour } from "./look/fronts";

const evening = new Color("#435c70");
const gold = new Color("#ffb856");

export class StreetLook {
  private readonly houses = new Group();
  private readonly windows: MeshBasicMaterial[] = [];
  private readonly lit = [0, 0, 0, 0];
  private readonly fixtures;

  constructor(
    scene: Scene,
    private readonly street: Street,
  ) {
    const build = harbour();
    for (let i = 0; i < street.walls.length; i++) {
      const { homes, trim, glass } = build(i);
      const wall = new Group();
      wall.rotation.z = (-i * Math.PI) / 2;
      wall.add(homes, trim, glass);
      this.windows.push(glass.material);
      this.houses.add(wall);
    }
    this.houses.position.y = TUBE.y;
    scene.add(this.houses);
    this.fixtures = lanterns(scene, street);
  }

  draw(time: number, dt: number, me: Vector3, detail: boolean) {
    const { street } = this;
    this.houses.rotation.z = street.angle;
    const { hunter, haloes } = this.fixtures;
    hunter.set(me.x, me.y + 1.4, me.z);
    for (let i = 0; i < haloes.length; i++) haloes[i].visible = detail;
    const warning = street.isWarning || street.isTurning;
    for (let i = 0; i < this.windows.length; i++) {
      const goal = warning && i === street.coming ? 1 : 0;
      this.lit[i] += (goal - this.lit[i]) * (1 - Math.exp(-9 * dt));
      this.windows[i].color
        .copy(evening)
        .lerp(gold, this.lit[i])
        .multiplyScalar(1 + this.lit[i] * (2.2 + 0.34 * Math.sin(time * 5)));
    }
  }
}
