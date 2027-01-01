import {
  BoxGeometry,
  ConeGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Quaternion,
  type Scene,
  Vector3,
} from "three";
import { type Box, random } from "../sim/boxes";
import type { Giant, Plate } from "../sim/giant";
import { BRONZE, GOLD, rock, STONE } from "./shapes";

const rand = random(23);
const o = new Object3D();
const w = new Vector3();
const X = new Vector3(1, 0, 0);
const tilt = new Quaternion();

/** How the giant looks. The rules own its shape and movement: every mesh follows a box. */
export class GiantLook {
  private readonly parts: [Box, Object3D][] = [];
  private readonly plates = new Map<Plate, Group>();
  private readonly loose: { mesh: Object3D; vel: Vector3; spin: Vector3; life: number }[] = [];
  private readonly wound: Mesh;
  private readonly light: PointLight;

  constructor(
    private readonly scene: Scene,
    private readonly g: Giant,
    /** Called when a torn plate hits the ground. */
    private readonly onLand: (at: Vector3, size: number) => void,
  ) {
    const stone = new MeshStandardMaterial({ color: STONE, flatShading: true, roughness: 0.95 });
    for (const part of g.parts) {
      const mesh = new Mesh(rock(part.half, part === g.torso || part === g.ridge ? 3 : 1.5), stone);
      mesh.castShadow = mesh.receiveShadow = true;
      const body = new Group();
      body.add(mesh);
      if (part === g.ridge || part === g.torso) this.pines(body, part);
      if (part === g.head) {
        const slit = new Mesh(
          new BoxGeometry(1.5, 13, 1),
          new MeshBasicMaterial({ color: "#ffd56b", fog: false }),
        );
        slit.position.z = part.half.z + 0.25;
        body.add(slit);
      }
      scene.add(body);
      this.parts.push([part, body]);
    }
    this.light = new PointLight("#ffc14d", 9000, 130, 1.9);
    scene.add(this.light);
    const bronze = new MeshStandardMaterial({
      color: BRONZE,
      flatShading: true,
      roughness: 0.5,
      metalness: 0.45,
    });
    const gold = new MeshStandardMaterial({
      color: GOLD,
      flatShading: true,
      roughness: 0.4,
      metalness: 0.55,
      emissive: GOLD,
      emissiveIntensity: 0.16,
    });
    for (const p of g.plates) {
      const h = p.box.half;
      const group = new Group();
      const plate = new Mesh(rock(h, 0.5), bronze);
      plate.castShadow = true;
      group.add(plate);
      for (const y of [-1, 0.05, 1]) {
        const band = new Mesh(new BoxGeometry(h.x * 2 + 0.9, 1.1, h.z * 2 + 0.9), gold);
        band.position.y = y * (h.y - 0.4);
        group.add(band);
      }
      scene.add(group);
      this.plates.set(p, group);
    }
    this.wound = new Mesh(
      new BoxGeometry(g.chest.box.half.x * 1.8, g.chest.box.half.y * 1.8, 1.6),
      new MeshBasicMaterial({ color: "#ffc845", fog: false }),
    );
    this.wound.visible = false;
    scene.add(this.wound);
  }

  private pines(body: Group, part: Box) {
    const trees = new InstancedMesh(
      new ConeGeometry(1.7, 4.6, 6),
      new MeshStandardMaterial({ color: "#2c4a3e", flatShading: true }),
      46,
    );
    for (let i = 0; i < 46; i++) {
      o.position.set(
        (rand() * 2 - 1) * part.half.x * 0.88,
        part.half.y + 2,
        (rand() * 2 - 1) * part.half.z * 0.88,
      );
      o.rotation.set(rand() * 0.2, rand() * 6, 0.18);
      o.scale.setScalar(0.6 + rand() * 0.9);
      o.updateMatrix();
      trees.setMatrixAt(i, o.matrix);
    }
    trees.castShadow = true;
    const grass = new Mesh(
      new BoxGeometry(part.half.x * 1.92, 1.1, part.half.z * 1.92),
      new MeshStandardMaterial({ color: "#53684f", flatShading: true }),
    );
    grass.position.y = part.half.y;
    body.add(trees, grass);
  }

  rip(plate: Plate) {
    const mesh = this.plates.get(plate);
    if (!mesh) return;
    this.plates.delete(plate);
    this.loose.push({
      mesh,
      vel: new Vector3((Math.random() - 0.5) * 9, 7, 15),
      spin: new Vector3(1.1, 0.4, 0.7),
      life: 9,
    });
  }

  draw(dt: number, time: number) {
    const g = this.g;
    for (const [part, mesh] of this.parts) {
      mesh.position.copy(part.pos);
      mesh.quaternion.copy(part.quat);
    }
    for (const [plate, mesh] of this.plates) {
      const loose = plate.tear / plate.toughness;
      mesh.position.copy(plate.box.pos);
      mesh.quaternion.copy(plate.box.quat);
      if (plate.kind === "chest") {
        // It peels open from the top, and the light inside shows through.
        w.set(0, -plate.box.half.y, 0).applyQuaternion(plate.box.quat);
        mesh.position.add(w);
        mesh.quaternion.multiply(tilt.setFromAxisAngle(X, loose * 0.26));
        mesh.position.add(w.set(0, plate.box.half.y, 0).applyQuaternion(mesh.quaternion));
      } else if (loose > 0) {
        const k = loose * loose * 0.055;
        mesh.quaternion.multiply(tilt.setFromAxisAngle(X, k * (1 + Math.sin(time * 9) * 0.2)));
        mesh.scale.setScalar(1 + k);
      }
    }
    const chest = g.chest;
    this.wound.visible = chest.tear > 1;
    this.wound.position.copy(chest.box.pos).add(w.set(0, 0, -0.9).applyQuaternion(g.torso.quat));
    this.wound.quaternion.copy(g.torso.quat);
    if (chest.broken) this.light.position.copy(chest.box.pos).add(w.set(0, 0, 9));
    else g.head.toWorld(w.set(0, 0, 14), this.light.position);
    this.light.intensity =
      (chest.broken ? 9000 : g.mood === "blind" ? 400 : g.low ? 700 : 2600) *
      (1 + Math.sin(time * 3) * 0.12);
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      l.life -= dt;
      l.vel.y -= 26 * dt;
      l.mesh.position.addScaledVector(l.vel, dt);
      if (l.mesh.position.y < 1.5 && l.vel.y < 0) {
        if (l.vel.y < -12) this.onLand(l.mesh.position.clone().setY(0), 18);
        l.mesh.position.y = 1.5;
        l.vel.set(0, 0, 0);
        l.spin.set(0, 0, 0);
      }
      l.mesh.rotation.x += l.spin.x * dt;
      l.mesh.rotation.z += l.spin.z * dt;
      if (l.life <= 0) {
        this.scene.remove(l.mesh);
        this.loose.splice(i, 1);
      }
    }
  }
}
