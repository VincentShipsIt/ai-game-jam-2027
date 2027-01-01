import {
  BoxGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Scene,
  Vector3,
} from "three";
import type { Box } from "../sim/boxes";
import type { Colossus } from "../sim/colossus";
import type { Plate } from "../sim/giant";

const LOOSE = new Color("#e8b54a");

/** A giant in plain shapes: exactly the boxes of the rules, until its look is chosen. */
export class PlainLook {
  private readonly parts: [Box, Mesh][] = [];
  private readonly plates = new Map<
    Plate,
    { mesh: Mesh<BoxGeometry, MeshStandardMaterial>; base: Color }
  >();
  private readonly loose: { mesh: Mesh; vel: Vector3; life: number }[] = [];
  private readonly eyes: Mesh[] = [];
  private readonly wound: Mesh;
  private readonly cover: (plate: Plate, color: string) => void;

  constructor(
    private readonly scene: Scene,
    private readonly g: Colossus,
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {
    const box = (b: Box, color: string, shrink = 0) => {
      const h = b.half;
      const mesh = new Mesh(
        new BoxGeometry((h.x - shrink) * 2, (h.y - shrink) * 2, (h.z - shrink) * 2, 2, 2, 2),
        new MeshStandardMaterial({ color, roughness: 0.9 }),
      );
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };
    for (const [i, p] of g.parts.entries())
      this.parts.push([p, box(p, i % 2 ? "#8d8877" : "#7b7a70")]);
    this.cover = (p, color) =>
      void this.plates.set(p, { mesh: box(p.box, color), base: new Color(color) });
    for (const p of g.plates) this.cover(p, p === g.chest ? "#b57a2e" : "#2f8f78");
    const light = new MeshBasicMaterial({ color: "#ffc34d" });
    const h = g.head.half;
    for (const side of [-1, 1]) {
      const eye = new Mesh(new BoxGeometry(1, 2.2, 5), light);
      eye.position.set(side * h.x, h.y * 0.3, h.z * 0.4);
      this.parts.find(([p]) => p === g.head)![1].add(eye);
      this.eyes.push(eye);
    }
    const w = g.chest.box.half;
    this.wound = new Mesh(new BoxGeometry(w.x * 1.86, w.y * 1.7, w.z * 1.86), light);
    this.wound.visible = false;
    scene.add(this.wound);
  }

  /** Torn armour is replaced with what it ate. */
  mend(plate: Plate) {
    if (!this.plates.has(plate)) this.cover(plate, "#8a6a45");
  }

  rip(plate: Plate) {
    const piece = this.plates.get(plate);
    if (!piece) return;
    this.plates.delete(plate);
    const vel = new Vector3((Math.random() - 0.5) * 16, 12, 9);
    this.loose.push({ mesh: piece.mesh, vel, life: 9 });
  }

  draw(dt: number, time: number) {
    for (const [box, mesh] of this.parts) {
      mesh.position.copy(box.pos);
      mesh.quaternion.copy(box.quat);
    }
    for (const [plate, { mesh, base }] of this.plates) {
      const torn = plate.tear / plate.toughness;
      mesh.position.copy(plate.box.pos);
      mesh.quaternion.copy(plate.box.quat);
      mesh.scale.setScalar(1 + torn * 0.1 * (1 + 0.2 * Math.sin(time * 10)));
      mesh.material.color.copy(base).lerp(LOOSE, torn * 0.7);
    }
    const chest = this.g.chest;
    this.wound.visible = chest.broken;
    this.wound.position.copy(chest.box.pos);
    this.wound.quaternion.copy(chest.box.quat);
    for (const eye of this.eyes) eye.visible = this.g.mood !== "dead";
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      l.life -= dt;
      l.vel.y -= 26 * dt;
      l.mesh.position.addScaledVector(l.vel, dt);
      if (l.mesh.position.y < 1.5 && l.vel.y < 0) {
        if (l.vel.y < -12) this.onLand(l.mesh.position.clone().setY(0), 18);
        l.mesh.position.y = 1.5;
        l.vel.set(0, 0, 0);
      }
      if (l.life > 0) continue;
      this.scene.remove(l.mesh);
      this.loose.splice(i, 1);
    }
  }
}
