import {
  BufferAttribute,
  BufferGeometry,
  type CanvasTexture,
  DodecahedronGeometry,
  DoubleSide,
  DynamicDrawUsage,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Points,
  PointsMaterial,
  ShaderMaterial,
  Vector3,
} from "three";
import { Sculpt, tau } from "./look/sculpt";
import { noise } from "./look/tide";
import { STONE } from "./shapes";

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
  private readonly crowns = Array.from({ length: 3 }, () => {
    const s = new Sculpt();
    s.grid(128, 8, (u, v) => {
      const a = u * tau;
      const r = 12 + v * (10 + 5 * Math.sin(a * 17));
      return [
        [
          Math.cos(a) * r,
          v * (12 + 5 * Math.sin(11 * a) + 4 * Math.cos(21 * a) + Math.random() * 4),
          Math.sin(a) * r,
        ],
        "#ffffff",
      ];
    });
    const m = new ShaderMaterial({
      transparent: true,
      side: DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
      uniforms: { age: { value: 0 } },
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;uniform float age;${noise}
      void main(){
       vec2 p=q*vec2(210.,7.);
       float foam=.62*n(p-vec2(0.,age*6.))+.38*n(p*4.);
       float a=smoothstep(.19,.62,foam+.32-q.y*.45)*(1.-smoothstep(.41,1.,age))*(1.-smoothstep(.68,1.,q.y));
       gl_FragColor=vec4(mix(vec3(.33,.51,.68),vec3(.98),foam),a);
       #include <colorspace_fragment>
      }`,
    });
    const sheet = s.mesh(m);
    sheet.visible = sheet.castShadow = false;
    return { sheet, m, scale: 1 };
  });
  private crown = 0;
  constructor(map: CanvasTexture) {
    this.mesh = new Points(
      new BufferGeometry().setAttribute("position", this.pos),
      new PointsMaterial({
        map,
        color: "#e6eef1",
        size: 2.6,
        transparent: true,
        opacity: 0.73,
        depthWrite: false,
      }),
    );
    this.mesh.frustumCulled = false;
    for (const c of this.crowns) this.mesh.add(c.sheet);
  }
  burst(at: Vector3, count: number, speed: number, spread: number) {
    const c = this.crowns[this.crown++ % this.crowns.length];
    c.sheet.position.copy(at);
    c.sheet.visible = true;
    c.m.uniforms.age.value = 0;
    c.scale = speed / 24;
    for (let n = 0; n < count * 2; n++) {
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
    for (const { sheet, m, scale } of this.crowns) {
      if (!sheet.visible) continue;
      m.uniforms.age.value += dt / 1.26;
      const age = m.uniforms.age.value;
      const width = 0.8 + age * scale;
      sheet.scale.set(width, Math.max(0.01, scale * 4 * age * (1 - age)), width);
      sheet.visible = age < 1;
    }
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
  private readonly shard: boolean;
  readonly mesh: InstancedMesh;
  private readonly bits: { p: Vector3; v: Vector3; life: number; size: number; spin: number }[] =
    [];
  constructor(
    private readonly max: number,
    color: string,
    private readonly gravity: number,
    see = 1,
    private readonly splinter = false,
  ) {
    this.shard = color === STONE;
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
    const impact = this.shard && at.y === 0;
    if (impact) {
      count *= 3;
      speed *= 1.33;
      size *= 2.25;
      spread = 12;
    }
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
  update(dt: number, eye?: Vector3) {
    let n = 0;
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life -= dt;
      if (b.life <= 0) this.bits.splice(i, 1);
    }
    for (const b of this.bits) {
      b.v.y -= this.gravity * dt;
      b.p.addScaledVector(b.v, dt);
      // Keep simulating nearby pieces so they can reappear as the camera moves away.
      const clearance = eye ? Math.min(1, (eye.distanceTo(b.p) - 2) / 3) : 1;
      if (clearance <= 0) continue;
      o.position.copy(b.p);
      o.rotation.set(b.spin + b.life * 3, b.spin * 2, b.life * 2);
      o.scale.setScalar(b.size * clearance * Math.min(1, b.life * 2));
      if (this.shard) {
        o.scale.y *= 0.32;
        o.scale.z *= 1.75;
      } else if (this.splinter) {
        o.scale.multiplyScalar(0.55);
        o.scale.x *= 0.41;
        o.scale.z *= 2.2;
      }
      o.updateMatrix();
      this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
