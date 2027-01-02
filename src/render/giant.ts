import { type Object3D, Quaternion, type Scene, Vector3 } from "three";
import type { Giant, Plate } from "../sim/giant";
import { stageOf, within } from "../sim/stages";
import { Breakpalm } from "./look/breakpalm-body";
import { type Shell, shell } from "./look/breakpalm-shell";
import { reflect } from "./look/tide";
import { Warning, Wear, WipePath } from "./look/wear";
import type { Weight } from "./look/weight";

const w = new Vector3();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const tilt = new Quaternion();

/** How the giant looks. The rules own its shape and movement: every mesh follows a box. */
export class GiantLook {
  private readonly body: Breakpalm;
  private readonly armour: PlateLook;
  private readonly wear?: Wear;
  private readonly warning?: Warning;
  private readonly path?: WipePath;

  constructor(
    scene: Scene,
    private readonly g: Giant,
    /** Called when a torn plate hits the ground. */
    onLand: (at: Vector3, size: number) => void,
    /** False for a giant that only comes to help in another hunt. */
    isFought = false,
  ) {
    if (isFought) {
      this.wear = new Wear();
      this.warning = new Warning(scene);
      this.path = new WipePath(scene);
    }
    this.armour = new PlateLook(scene, onLand, this.wear);
    this.body = new Breakpalm(scene, g, this.armour);
  }

  rip(plate: Plate, toward?: Vector3) {
    this.body.rip(plate, toward);
  }
  jolt(plate: Plate, amount: number) {
    this.wear?.jolt(plate, amount);
  }
  rock(plate: Plate, at: Vector3, from: Vector3, weight: Weight) {
    this.wear?.rock(plate, at, from, weight);
  }

  draw(dt: number, time: number) {
    this.body.draw(dt, time);
    this.warning?.draw(this.g, time);
    this.path?.draw(this.g, time);
  }
}

/** Shared tearing, wound and falling motion for armour mounted on moving stone. */
export class PlateLook {
  private readonly plates = new Map<Plate, Shell>();
  private readonly loose: { mesh: Object3D; vel: Vector3; spin: Vector3; life: number }[] = [];
  private readonly wounds: { piece: Shell; age: number }[] = [];
  constructor(
    private readonly scene: Scene,
    private readonly onLand: (at: Vector3, size: number) => void,
    private readonly wear?: Wear,
  ) {}
  mount(body: Object3D, plates: Plate[], reflection: boolean) {
    for (const p of plates) {
      const piece = shell(p);
      piece.wound.position.copy(p.local);
      piece.wound.visible = false;
      body.add(piece.wound);
      if (reflection) reflect(piece.group);
      this.scene.add(piece.group);
      this.plates.set(p, piece);
      this.wear?.add(p, piece.group, body, piece.marks());
    }
  }

  /** `toward` is the way it was pulled off, when someone did. */
  rip(plate: Plate, toward?: Vector3) {
    const piece = this.plates.get(plate);
    if (!piece) return;
    this.wear?.drop(plate);
    const mesh = piece.group;
    mesh.position.copy(plate.box.pos);
    mesh.quaternion.copy(plate.box.quat);
    piece.show(stageOf(plate), within(plate));
    piece.tear();
    this.wounds.push({ piece, age: 0 });
    this.plates.delete(plate);
    this.loose.push({
      mesh,
      vel: toward
        ? // Off to the side of whoever pulled it, so that it does not sweep through them.
          toward.clone().setY(0).normalize().applyAxisAngle(Y, 1.3).multiplyScalar(20).setY(4)
        : plate.kind === "coil" || plate.kind === "collar"
          ? new Vector3(plate.side ? -20 : 20, 12, 4)
          : new Vector3((Math.random() - 0.5) * 9, 7, 15),
      spin: new Vector3(1.1, 0.4, 0.7),
      life: 9,
    });
  }

  draw(dt: number, time: number) {
    for (const [plate, piece] of this.plates) {
      const { group, cracks } = piece;
      const loose = Math.min(1, plate.tear / plate.toughness);
      piece.show(stageOf(plate), within(plate));
      piece.pulse(time);
      if (this.wear) {
        this.wear.draw(plate, group, cracks, dt, time);
        continue;
      }
      const h = plate.box.half;
      group.position.copy(plate.box.pos);
      group.quaternion.copy(plate.box.quat);
      const peel = loose * loose * (1 + 0.09 * Math.sin(time * 10));
      if (plate.kind === "leg" || plate.kind === "coil" || plate.kind === "collar") {
        group.scale.set(1 + 0.094 * peel, 1, 1 + 0.094 * peel);
        group.quaternion.multiply(tilt.setFromAxisAngle(X, peel * 0.036));
      } else {
        const axis = plate.kind === "chest" ? X : Z;
        const side = plate.kind === "chest" ? 1 : plate.side ? -1 : 1;
        group.position.add(w.set(0, -h.y, 0).applyQuaternion(plate.box.quat));
        group.quaternion.multiply(tilt.setFromAxisAngle(axis, side * peel * 0.074));
        group.position.add(w.set(0, h.y, 0).applyQuaternion(group.quaternion));
      }
    }
    for (const left of this.wounds) {
      left.age += dt;
      left.piece.cool(left.age);
    }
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
