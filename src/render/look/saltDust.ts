import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  type Scene,
  Vector3,
} from "three";
import { random } from "../../sim/boxes";
import { glow } from "../shapes";

/** Powder, spinning crystals and distant spray share one fixed pool. */
export class SaltDust {
  private readonly rand = random(205);
  private readonly pool;
  private readonly chip = new Object3D();
  private readonly chips;
  private readonly dust;
  private readonly positions;
  private readonly colors;
  private cursor = 0;
  constructor(
    scene: Scene,
    private readonly detail: boolean,
  ) {
    const count = detail ? 180 : 60;
    this.pool = Array.from({ length: count }, () => ({
      p: new Vector3(),
      v: new Vector3(),
      start: 0,
      life: 0,
      r: 0,
    }));
    this.chips = new InstancedMesh(
      new BoxGeometry(),
      new MeshStandardMaterial({ color: "#fff0d4", emissive: "#6d463a" }),
      count,
    );
    this.positions = new BufferAttribute(new Float32Array(count * 3), 3);
    this.colors = new BufferAttribute(new Float32Array(count * 4), 4);
    this.dust = new Points(
      new BufferGeometry()
        .setAttribute("position", this.positions)
        .setAttribute("color", this.colors),
      new PointsMaterial({
        map: glow(),
        size: 1.22,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
      }),
    );
    this.chips.frustumCulled = this.dust.frustumCulled = false;
    scene.add(this.dust, this.chips);
  }

  burst(time: number, x: number, y: number, z: number, n: number, spread: number, speed: number) {
    const rand = this.rand;
    for (let i = 0; i < (this.detail ? n : n * 0.42); i++) {
      const b = this.pool[this.cursor++ % this.pool.length];
      const a = rand() * Math.PI * 2,
        r = spread * Math.sqrt(rand()),
        vx = Math.cos(a),
        vz = Math.sin(a);
      b.p.set(x + vx * r, y, z + vz * r);
      b.start = time;
      const mist = i % 3 === 0;
      b.r = mist ? 0 : (0.007 + rand() ** 2 * 0.019) * speed;
      b.life = mist ? 0.36 + rand() * 0.32 : 0.22 + rand() * 0.44;
      const v = speed * (mist ? 0.22 : 0.41 + rand() * 0.65);
      b.v.set(vx * v * 0.66, v, vz * v * 0.66);
    }
  }

  draw(time: number) {
    let grains = 0,
      clouds = 0;
    for (let i = 0; i < this.pool.length; i++) {
      const b = this.pool[i],
        t = time - b.start;
      if (t >= b.life) continue;
      const f = 1 - t / b.life;
      const p = this.chip.position.copy(b.p).addScaledVector(b.v, t);
      if (b.r === 0) {
        this.positions.setXYZ(clouds, p.x, p.y, p.z);
        this.colors.setXYZW(clouds++, 1, 0.85, 0.77, f * 0.23);
      } else {
        p.y -= 13 * t * t;
        this.chip.rotation.set(t * 9 + i, t * 6, i);
        this.chip.scale.set(b.r * f, b.r * 0.52 * f, b.r * 1.4 * f);
        this.chip.updateMatrix();
        this.chips.setMatrixAt(grains++, this.chip.matrix);
      }
    }
    this.chips.count = grains;
    this.chips.visible = grains > 0;
    this.chips.instanceMatrix.needsUpdate = grains > 0;
    this.dust.visible = clouds > 0;
    this.dust.geometry.setDrawRange(0, clouds);
    this.positions.needsUpdate = this.colors.needsUpdate = clouds > 0;
  }
}
