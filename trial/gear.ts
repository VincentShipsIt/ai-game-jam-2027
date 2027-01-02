import { knives } from "arms/knives";
import { lance } from "arms/lance";
import { sword } from "arms/sword";
import { winch } from "arms/winch";
import { CylinderGeometry, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from "three";

import { noOutline } from "../src/render/look/outfit";
import { paint } from "../src/render/look/sculpt";

// Equipment is part of the player. Its visible pixels also mask the ghost.
const equipment = noOutline(paint().clone());
const up = new Vector3(0, 1, 0);
export class Gear {
  readonly pair = knives(2, equipment);
  readonly sword = sword(1, equipment);
  readonly lance = lance(1, equipment);
  readonly reel = winch({ winch: 2, cable: 2, reel: 2 }, equipment);
  readonly rope = new Mesh(
    new CylinderGeometry(0.014, 0.014, 1, 8).translate(0, 0.5, 0),
    noOutline(new MeshStandardMaterial({ color: "#bd8650" })),
  );
  constructor(scene: Object3D, right: Object3D, left: Object3D, belt: Object3D) {
    right.add(this.pair.right.root, this.sword.root, this.lance.root);
    left.add(this.pair.left.root);
    belt.add(this.reel.root);
    scene.add(this.rope);
  }
  show(name: string, anchor: Vector3 | null, t: number) {
    this.sword.root.visible = name === "Sword";
    this.lance.root.visible = name === "Lance";
    this.pair.left.root.visible = this.pair.right.root.visible =
      !this.sword.root.visible &&
      !this.lance.root.visible &&
      !["Climb", "Ceiling", "Shake"].includes(name);
    const { reel, rope } = this;
    rope.visible = !!anchor;
    reel.hook.visible = !anchor;
    reel.drum.rotation.z = name === "Reel" ? t * 10 : 0;
    if (!anchor) {
      reel.setGuide(-0.77);
      return;
    }
    const d = reel.root.worldToLocal(anchor.clone());
    reel.setGuide(Math.atan2(d.x, 0.17 - d.z));
    reel.ring.getWorldPosition(rope.position);
    d.copy(anchor).sub(rope.position);
    rope.scale.y = d.length();
    rope.quaternion.setFromUnitVectors(up, d.normalize());
  }
}
