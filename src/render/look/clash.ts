import {
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  type Scene,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { glow, UP } from "../shapes";
import { halo } from "./coast";

const FLASH = 1.4;
/** One short spray per confirmed strike. Each fleck stretches along its trajectory. */
export function clash(scene: Scene) {
  const rand = random(18);
  const velocity = Array.from({ length: 36 }, () => new Vector3());
  const sparks = new InstancedMesh(
    new OctahedronGeometry(),
    new MeshBasicMaterial(),
    velocity.length,
  );
  const flare = halo(glow(), FLASH, "#ffb949");
  const piece = new Object3D(),
    dir = new Vector3();
  sparks.visible = flare.visible = false;
  scene.add(sparks, flare);
  let age = 1;
  return {
    /** `flash` is false where something else is the bright shape of this blow. */
    strike(at: Vector3, heavy: boolean, flash = true) {
      age = 0;
      flare.scale.setScalar(flash ? FLASH : 0);
      sparks.position.copy(at);
      flare.position.copy(at);
      sparks.count = heavy ? 36 : 24;
      for (const v of velocity)
        v.set(rand() - 0.5, rand() - 0.34, rand() - 0.5)
          .normalize()
          .multiplyScalar(3 + rand() * (heavy ? 12 : 8));
    },
    calm() {
      flare.scale.setScalar(0);
    },
    update(dt: number) {
      if (age > 0.38) return;
      age += dt;
      sparks.visible = age < 0.38;
      flare.visible = age < 0.16;
      flare.material.opacity = 1.8 * Math.max(0, 1 - age / 0.16) ** 2;
      sparks.material.color.setRGB(6, 2.1, 0.35).multiplyScalar(Math.max(0, 1 - age / 0.38));
      for (let i = 0; i < sparks.count; i++) {
        const v = velocity[i];
        piece.position.copy(v).multiplyScalar(age);
        piece.position.y -= 11 * age ** 2;
        dir.copy(v).y -= 22 * age;
        piece.quaternion.setFromUnitVectors(UP, dir.normalize());
        piece.scale.set(0.023, v.length() * 0.018, 0.023).multiplyScalar(1 - age / 0.42);
        piece.updateMatrix();
        sparks.setMatrixAt(i, piece.matrix);
      }
      sparks.instanceMatrix.needsUpdate = true;
      sparks.computeBoundingSphere();
    },
  };
}
