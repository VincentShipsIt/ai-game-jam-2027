import type { Object3D, Scene } from "three";
import { noOutline } from "../src/render/look/outfit";
import { paint, Sculpt } from "../src/render/look/sculpt";
import { type Pose, smooth } from "./sequence";

// A loose scute gives the wrench a contact point in an otherwise empty stage.
export function plate(scene: Scene, hook: Object3D) {
  const s = new Sculpt();
  s.loft(
    "#343633",
    [
      [-0.38, 0.03, 0.01],
      [-0.26, 0.24, 0.086],
      [0.15, 0.31, 0.095],
      [0.31, 0.2, 0.04],
      [0.34, 0, 0],
    ],
    7,
  );
  s.loft(
    "#547574",
    [
      [-0.34, 0.04, 0.025, 0, -0.045],
      [-0.14, 0.24, 0.066, 0, -0.075],
      [0.16, 0.27, 0.078, 0, -0.07],
      [0.28, 0.18, 0.04, 0, -0.045],
    ],
    7,
  );
  s.sweep("#bc864b", [
    [0, -0.36, -0.073, 0.018],
    [0.02, -0.16, -0.144, 0.034],
    [-0.01, 0.14, -0.143, 0.029],
    [0, 0.31, -0.07, 0.009],
  ]);
  for (const x of [-0.18, 0.18]) s.oval("#d5aa62", [x, 0.12, -0.131], 0.027, 0.03, 0.022);
  const scute = s.mesh(noOutline(paint().clone()));
  const barb = hook.clone();
  barb.position.set(0, 0.08, -0.16);
  scute.add(barb);
  scene.add(scute);
  return (m: Pose) => {
    scute.visible = m.name === "Wrench";
    if (!scute.visible || !m.anchor) return;
    const p = smooth((m.progress - 0.43) / 0.28);
    scute.rotation.set(-0.1 + p * 0.68, 0.24 - p * 1.1, 0.08 + p * 0.85);
    scute.position.copy(m.anchor).sub(barb.position.clone().applyQuaternion(scute.quaternion));
  };
}
