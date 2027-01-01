import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Scene,
} from "three";
import type { Keelpicker } from "../sim/keelpicker";

/** What belongs to the giant with the wheel but lies on the shore: the piers and its lane. */
export class KeelShore {
  private readonly piers: Group[];
  private readonly lane: Mesh<PlaneGeometry, MeshBasicMaterial>;

  constructor(
    scene: Scene,
    private readonly g: Keelpicker,
  ) {
    const wood = new MeshStandardMaterial({ color: "#8a6a45", roughness: 0.95 });
    this.piers = g.piers.map((p) => {
      const pier = new Group();
      const deck = new Mesh(new BoxGeometry(13, 1, 34), wood);
      deck.position.y = 6;
      pier.add(deck);
      for (const x of [-5, 5])
        for (const z of [-14, 0, 14]) {
          const post = new Mesh(new BoxGeometry(1.4, 9, 1.4), wood);
          post.position.set(x, 4, z);
          pier.add(post);
        }
      pier.traverse((m) => {
        m.castShadow = true;
      });
      pier.position.copy(p.at);
      scene.add(pier);
      return pier;
    });
    this.lane = new Mesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
      new MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    this.lane.visible = false;
    scene.add(this.lane);
  }

  draw(time: number) {
    for (const [i, p] of this.g.piers.entries()) this.piers[i].visible = !p.gone;
    const { lane } = this.g;
    this.lane.visible = !!lane;
    if (!lane) return;
    this.lane.position.set(this.g.hub.x, 0.4, this.g.hub.z);
    this.lane.rotation.y = this.g.yaw;
    this.lane.scale.set(30, 1, lane.far + 24);
    // White like the rings once it can no longer turn.
    this.lane.material.color.set(lane.sure ? "#ffffff" : "#ffc34d");
    this.lane.material.opacity = lane.sure ? 0.55 : 0.28 + 0.08 * Math.sin(time * 14);
  }
}
