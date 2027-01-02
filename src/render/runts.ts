import { Color, InstancedMesh, MeshBasicMaterial, Object3D, type Scene, type Vector3 } from "three";
import { RUNTS, type Runt } from "../sim/runts";
import { paint, Sculpt } from "./look/sculpt";

/** How the stand-ins look: a shell of plain shapes on two arms, with one light in front. */
function shell() {
  const s = new Sculpt();
  s.oval("#3d4c55", [0, 1.15, -0.1], 1.05, 0.78, 1.15, 9);
  s.oval("#2f7c70", [0, 1.5, -0.3], 0.86, 0.6, 0.9, 7);
  s.oval("#27323a", [0, 0.95, 0.85], 0.5, 0.42, 0.45, 7);
  for (const side of [-1, 1]) {
    s.sweep(
      "#4b5a62",
      [
        [side * 0.7, 1.35, 0.2, 0.3],
        [side * 1.3, 1.2, 0.5, 0.26],
        [side * 1.25, 0.25, 0.95, 0.34],
      ],
      6,
    );
    s.oval("#33414a", [side * 1.25, 0.2, 1.05], 0.42, 0.26, 0.5, 7);
    s.sweep(
      "#33414a",
      [
        [side * 0.55, 0.8, -0.6, 0.28],
        [side * 0.8, 0.1, -0.85, 0.2],
      ],
      5,
    );
  }
  return s;
}
function lit() {
  const s = new Sculpt();
  s.oval("#ffffff", [0, 1.0, 1.26], 0.2, 0.15, 0.09, 7);
  for (const side of [-1, 1]) s.oval("#ffffff", [side * 0.42, 1.95, 0.05], 0.1, 0.1, 0.24, 5);
  return s;
}

const o = new Object3D();
const plain = new Color(1, 1, 1);
const hot = new Color(2.6, 2.1, 1.5);

/** Draws them all at once. They are there from the first picture on, under the sea. */
export class RuntsLook {
  private readonly shells = new InstancedMesh(shell().geometry(), paint(), RUNTS.count);
  private readonly lights = new InstancedMesh(
    lit().geometry(),
    new MeshBasicMaterial({ color: "#ffc45c", fog: false }),
    RUNTS.count,
  );
  private readonly heights: number[] = new Array(RUNTS.count).fill(-9);

  constructor(
    scene: Scene,
    private readonly splash: (at: Vector3, isBig: boolean) => void,
  ) {
    for (const mesh of [this.shells, this.lights]) {
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    this.shells.castShadow = this.shells.receiveShadow = true;
    for (let i = 0; i < RUNTS.count; i++) this.shells.setColorAt(i, plain);
  }

  draw(all: readonly Runt[]) {
    const isSeen = all.some((r) => r.mood !== "gone");
    this.shells.visible = this.lights.visible = isSeen;
    if (!isSeen) return;
    for (const [i, r] of all.entries()) {
      const isStruck = r.mood === "struck" || r.mood === "dead";
      // Up out of the water and down into it again.
      const was = this.heights[i];
      if (was < -0.5 && r.pos.y >= -0.5) this.splash(r.pos, true);
      else if (was > 0.3 && r.pos.y <= 0.3) this.splash(r.pos, false);
      this.heights[i] = r.pos.y;
      o.position.copy(r.pos);
      const hop = r.mood === "hop" ? Math.min(1, r.clock / RUNTS.hop.time) : 1;
      // Gathered before a hop and after it, stretched in between.
      const long = r.mood === "hop" ? 1 + 0.16 * Math.sin(Math.PI * hop) : 1;
      const idle = r.mood === "stay" ? 0.05 * Math.sin(r.clock * 11) : 0;
      o.rotation.set(
        r.mood === "dead"
          ? -r.clock * 9
          : isStruck
            ? -0.5 * (1 - r.clock / 0.32)
            : 0.25 * (1 - hop),
        r.yaw,
        0,
        "YXZ",
      );
      o.scale.set(r.size, r.size * (2 - long + idle), r.size * long);
      o.updateMatrix();
      this.shells.setMatrixAt(i, o.matrix);
      this.lights.setMatrixAt(i, o.matrix);
      this.shells.setColorAt(i, isStruck && r.clock < 0.07 ? hot : plain);
    }
    this.shells.instanceMatrix.needsUpdate = this.lights.instanceMatrix.needsUpdate = true;
    if (this.shells.instanceColor) this.shells.instanceColor.needsUpdate = true;
  }
}
