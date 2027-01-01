import {
  BoxGeometry,
  CircleGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  type Scene,
  Vector3,
} from "three";
import type { Hushbill } from "../sim/hushbill";
import { T } from "../sim/tuning";

const STREAKS = 620;
const FIELD = 105;
const UP = new Vector3(0, 1, 0);
const at = new Vector3();
const wind = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const m = new Matrix4();

/** The breath made visible: streaks that run into the bill, and the spot it is about to stab. */
export class BreathShore {
  private readonly streaks: InstancedMesh;
  private readonly places = Array.from({ length: STREAKS }, () => new Vector3());
  private readonly spot: Mesh<CircleGeometry, MeshBasicMaterial>;
  private last = 0;

  constructor(
    scene: Scene,
    private readonly g: Hushbill,
  ) {
    this.streaks = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshBasicMaterial({
        color: "#f2f7f8",
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
      STREAKS,
    );
    this.streaks.frustumCulled = false;
    this.spot = new Mesh(
      new CircleGeometry(T.hit.stab.radius, 40).rotateX(-Math.PI / 2),
      new MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    for (const p of this.places) this.scatter(p);
    scene.add(this.streaks, this.spot);
  }
  private scatter(p: Vector3) {
    const a = Math.random() * Math.PI * 2;
    const r = 14 + Math.sqrt(Math.random()) * FIELD;
    p.set(Math.sin(a) * r, 0.5 + Math.random() ** 1.6 * 14, Math.cos(a) * r).add(this.g.gullet.at);
  }

  draw(time: number) {
    const dt = Math.min(0.1, time - this.last);
    this.last = time;
    const { g } = this;
    this.streaks.visible = g.breath === "in";
    if (this.streaks.visible)
      for (const [i, p] of this.places.entries()) {
        at.copy(p).setY(0);
        if (!g.wind(at, wind) || at.distanceTo(g.gullet.at) < 9) this.scatter(p);
        // They run faster than people are dragged, or the wind would look weak.
        p.addScaledVector(wind, 3.2 * dt);
        const speed = wind.length();
        turn.setFromAxisAngle(UP, Math.atan2(wind.x, wind.z));
        m.compose(p, turn, size.set(0.09, 0.09, 2 + speed * 0.55));
        this.streaks.setMatrixAt(i, m);
      }
    this.streaks.instanceMatrix.needsUpdate = true;
    const { mark } = g;
    this.spot.visible = !!mark;
    if (!mark) return;
    this.spot.position.copy(mark.at).setY(0.4);
    // White like every other blow once it comes down.
    this.spot.material.color.set(mark.sure ? "#ffffff" : "#ffc34d");
    this.spot.material.opacity = mark.sure ? 0.75 : 0.5 + 0.14 * Math.sin(time * 16);
  }
}
