import { Mesh, MeshBasicMaterial, RingGeometry, type Scene, type Vector3 } from "three";

const LIFE = 0.9;

/** What a blind giant hears. Gold rings close in on the noise; the white ones of an impact grow. */
export class Echoes {
  private readonly pool: {
    ring: Mesh<RingGeometry, MeshBasicMaterial>;
    age: number;
    size: number;
  }[] = [];

  constructor(scene: Scene) {
    const ring = new RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const ringMesh = new Mesh(
        ring,
        new MeshBasicMaterial({
          color: "#ffc34d",
          transparent: true,
          depthWrite: false,
        }),
      );
      ringMesh.visible = false;
      scene.add(ringMesh);
      this.pool.push({ ring: ringMesh, age: 9, size: 0 });
    }
  }

  add(at: Vector3, loud: number) {
    const echo = this.pool.reduce((old, e) => (e.age > old.age ? e : old));
    echo.age = 0;
    echo.size = loud < 1 ? 5 : 8 + loud * 3;
    echo.ring.position.copy(at).setY(0.45);
  }

  draw(dt: number) {
    for (const echo of this.pool) {
      const { ring } = echo;
      echo.age += dt;
      const k = echo.age / LIFE;
      ring.visible = k < 1;
      if (k >= 1) continue;
      const r = echo.size * (1 - 0.75 * k);
      ring.scale.set(r, 1, r);
      ring.material.opacity = 0.9 * (1 - k * k);
    }
  }
}
