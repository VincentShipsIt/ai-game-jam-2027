import { Group, InstancedMesh, Matrix4, Mesh, type Object3D, type Scene, Vector3 } from "three";
import type { Box } from "../sim/boxes";
import type { Plate } from "../sim/giant";
import type { Serpent } from "../sim/serpent";
import { PlateLook } from "./giant";
import { prow, span, temple } from "./look/masonry";
import { paint, Sculpt } from "./look/sculpt";
import { reflect } from "./look/tide";

// Join corresponding edges of the rigid sections. The inside of a bend overlaps,
// while the outside opens into a wedge of stone. Keep the underside clear.
function joints(g: Serpent) {
  const s = new Sculpt(),
    corners: [Box, Vector3][] = [];
  const join = (a: Box, b: Box) => {
    for (let face = 0; face < 4; face++) {
      s.grid(1, 1, (u, v) => {
        const box = v ? b : a;
        const corner = (face + u) % 4;
        const local = new Vector3(
          (corner < 2 ? 1 : -1) * (box.half.x - 0.24),
          (v ? -1 : 1) * (box.half.y - 0.24),
          (corner === 1 || corner === 2 ? 1 : -1) * (box.half.z - 0.24),
        );
        corners.push([box, local]);
        return [local.toArray(), face === 3 ? "#626e75" : "#a1a7ad"];
      });
    }
  };
  for (let i = 1; i < g.links.length; i++) join(g.links[i - 1], g.links[i]);
  join(g.neck[0], g.neck[1]);
  const mesh = s.mesh(paint()),
    pos = mesh.geometry.getAttribute("position"),
    p = new Vector3();
  mesh.frustumCulled = false;
  return {
    mesh,
    draw() {
      for (let i = 0; i < corners.length; i++) {
        const [part, local] = corners[i];
        part.toWorld(local, p);
        pos.setXYZ(i, p.x, p.y, p.z);
      }
      pos.needsUpdate = true;
    },
  };
}

export class AqueductLook {
  private readonly parts: [Box, Object3D][] = [];
  private readonly armour: PlateLook;
  private readonly head = prow();
  private readonly seams: ReturnType<typeof joints>;
  private readonly spans: InstancedMesh;
  private readonly repeated: Box[];
  private readonly matrix = new Matrix4();

  constructor(
    scene: Scene,
    private readonly g: Serpent,
    onLand: (at: Vector3, size: number) => void,
  ) {
    this.armour = new PlateLook(scene, onLand);
    this.seams = joints(g);
    const first = g.links[0].half;
    this.repeated = g.links.filter((b) => b.half.equals(first));
    this.spans = new InstancedMesh(
      span(first.x, 2 * first.y, false),
      paint(),
      this.repeated.length,
    );
    this.spans.castShadow = this.spans.receiveShadow = true;
    this.spans.frustumCulled = false;
    reflect(this.spans);
    scene.add(this.spans, this.seams.mesh);
    for (const part of g.parts) {
      const body = new Group();
      if (part === g.head) body.add(this.head.group);
      else if (part === g.torso) body.add(temple());
      else if (!this.repeated.includes(part)) {
        const mesh = new Mesh(
          span(part.half.x, part.half.y * 2, g.neck.includes(part), part === g.neck[1]),
          paint(),
        );
        mesh.castShadow = mesh.receiveShadow = true;
        body.add(mesh);
      }
      this.armour.mount(
        body,
        g.plates.filter((p) => p.part === part),
        false,
      );
      if (part === g.head || part === g.torso) reflect(body);
      if (body.children.length) {
        this.parts.push([part, body]);
        scene.add(body);
      }
    }
  }
  rip(plate: Plate) {
    this.armour.rip(plate);
  }
  draw(dt: number, time: number) {
    for (const [part, body] of this.parts) {
      body.position.copy(part.pos);
      body.quaternion.copy(part.quat);
    }
    for (let i = 0; i < this.spans.count; i++) {
      const part = this.repeated[i];
      this.spans.setMatrixAt(
        i,
        this.matrix.makeRotationFromQuaternion(part.quat).setPosition(part.pos),
      );
    }
    this.spans.instanceMatrix.needsUpdate = true;
    this.seams.draw();
    this.armour.draw(dt, time);
    this.head.flame.visible = this.g.mood !== "dead";
    for (const lamp of this.head.lamps)
      lamp.material.opacity = this.g.mood === "asleep" ? 0.39 : 0.82 + 0.1 * Math.sin(time * 3);
  }
}
