import {
  BufferAttribute,
  BufferGeometry,
  type CanvasTexture,
  DodecahedronGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  Vector3,
} from "three";

const v = new Vector3();
const o = new Object3D();

/** Soft water spray. */
export class Spray {
  private readonly max = 700;
  private next = 0;
  private readonly vel = new Float32Array(this.max * 3);
  private readonly life = new Float32Array(this.max);
  private readonly pos = new BufferAttribute(new Float32Array(this.max * 3).fill(-99), 3);
  readonly mesh: Points;
  constructor(map: CanvasTexture) {
    this.mesh = new Points(
      new BufferGeometry().setAttribute("position", this.pos),
      new PointsMaterial({
        map,
        color: "#e6eef1",
        size: 3.4,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
  }
  burst(at: Vector3, count: number, speed: number, spread: number) {
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.pos.setXYZ(i, at.x + Math.cos(a) * spread, 0.3, at.z + Math.sin(a) * spread);
      this.vel.set(
        [Math.cos(a) * s * 0.7, s * (0.4 + Math.random() * 0.7), Math.sin(a) * s * 0.7],
        i * 3,
      );
      this.life[i] = 1.6;
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 24 * dt;
      const y = this.pos.getY(i) + this.vel[i * 3 + 1] * dt;
      if (y < 0) this.life[i] = 0;
      this.pos.setXYZ(
        i,
        this.pos.getX(i) + this.vel[i * 3] * dt,
        this.life[i] > 0 ? y : -99,
        this.pos.getZ(i) + this.vel[i * 3 + 2] * dt,
      );
    }
    this.pos.needsUpdate = true;
  }
}

export class Debris {
  readonly mesh: InstancedMesh;
  private readonly bits: { p: Vector3; v: Vector3; life: number; size: number; spin: number }[] =
    [];
  constructor(
    private readonly max: number,
    color: string,
    private readonly gravity: number,
    see = 1,
  ) {
    this.mesh = new InstancedMesh(
      new DodecahedronGeometry(1, 0),
      new MeshStandardMaterial({ color, flatShading: true, transparent: see < 1, opacity: see }),
      max,
    );
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  burst(at: Vector3, count: number, speed: number, size: number, spread = 4) {
    for (let i = 0; i < count; i++) {
      if (this.bits.length >= this.max) this.bits.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.bits.push({
        p: at.clone().add(v.set(Math.cos(a) * spread, 0, Math.sin(a) * spread)),
        v: new Vector3(
          Math.cos(a) * s * 0.65,
          s * (0.5 + Math.random() * 0.6),
          Math.sin(a) * s * 0.65,
        ),
        life: 1.2 + Math.random() * 1.3,
        size: size * (0.3 + Math.random()),
        spin: Math.random() * 6,
      });
    }
  }
  update(dt: number) {
    let n = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) this.bits.splice(i, 1);
    }
    for (const b of this.bits) {
      b.v.y -= this.gravity * dt;
      b.p.addScaledVector(b.v, dt);
      o.position.copy(b.p);
      o.rotation.set(b.spin + b.life * 3, b.spin * 2, b.life * 2);
      o.scale.setScalar(b.size * Math.min(1, b.life * 2));
      o.updateMatrix();
      this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
