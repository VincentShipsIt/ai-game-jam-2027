import {
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  type Scene,
  type Vector3,
} from "three";

const LIFE = 0.9;

/** What a blind giant hears. Gold rings close in on the noise; the white ones of an impact grow. */
export class Echoes {
  private readonly pool: { ring: Mesh; beam: Mesh; age: number; size: number }[] = [];

  constructor(scene: Scene) {
    const ring = new RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
    const beam = new CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
    const tint = [];
    const pos = beam.getAttribute("position");
    for (let i = 0; i < pos.count; i++) tint.push(1, 1, 1, 1 - pos.getY(i));
    beam.setAttribute("color", new Float32BufferAttribute(tint, 4));
    for (let i = 0; i < 8; i++) {
      const gold = () =>
        new MeshBasicMaterial({
          color: "#ffc34d",
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        });
      const echo = { ring: new Mesh(ring, gold()), beam: new Mesh(beam, gold()), age: 9, size: 0 };
      echo.beam.material.vertexColors = true;
      echo.ring.visible = echo.beam.visible = false;
      scene.add(echo.ring, echo.beam);
      this.pool.push(echo);
    }
  }

  add(at: Vector3, loud: number) {
    const echo = this.pool.reduce((old, e) => (e.age > old.age ? e : old));
    echo.age = 0;
    echo.size = loud < 1 ? 5 : 8 + loud * 3;
    echo.ring.position.copy(at).setY(0.45);
    echo.beam.position.copy(at);
  }

  draw(dt: number) {
    for (const echo of this.pool) {
      const { ring, beam } = echo;
      echo.age += dt;
      const k = echo.age / LIFE;
      ring.visible = beam.visible = k < 1;
      if (k >= 1) continue;
      const r = echo.size * (1 - 0.75 * k);
      ring.scale.set(r, 1, r);
      beam.scale.set(r, echo.size * 0.35 * (1 - k), r);
      (ring.material as MeshBasicMaterial).opacity = 0.9 * (1 - k * k);
      (beam.material as MeshBasicMaterial).opacity = 0.105 * (1 - k);
    }
  }
}
