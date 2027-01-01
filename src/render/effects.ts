import {
  DodecahedronGeometry,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from "three";
import { tau } from "./look/sculpt";
import { STONE } from "./shapes";
import { weather } from "./storm";

const v = new Vector3();
const o = new Object3D();

/** Throw fans of water from a contact. The GPU follows each arc, stretching the
 * spray along its projected velocity. Broad, slow wisps fall away before the tips. */
export class Spray {
  private readonly origin: InstancedBufferAttribute;
  private readonly launch: InstancedBufferAttribute;
  private cursor = 0;
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;

  constructor(private readonly capacity: number) {
    const geo = new InstancedBufferGeometry();
    const card = new PlaneGeometry(2, 2);
    geo.index = card.index;
    geo.setAttribute("position", card.attributes.position);
    const stream = () =>
      new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.origin = stream();
    this.launch = stream();
    geo.setAttribute("origin", this.origin);
    geo.setAttribute("launch", this.launch);
    geo.instanceCount = 0;
    this.mesh = new Mesh(
      geo,
      new ShaderMaterial({
        depthWrite: false,
        transparent: true,
        uniforms: { time: { value: 0 }, grain: { value: weather } },
        vertexShader: `attribute vec4 origin,launch;
        uniform float time;
        varying vec2 q;
        varying float opacity,seed,light;
        void main(){
          float t=time-origin.w;
          vec3 p=origin.xyz+launch.xyz*t;
          p.y-=12.*t*t;
          if(p.y<-.01||t>1.42){
            gl_Position=vec4(2.,2.,2.,1.);
            return;
          }
          vec4 view=viewMatrix*vec4(p,1.);
          vec2 vel=(mat3(viewMatrix)*(launch.xyz-vec3(0.,24.*t,0.))).xy;
          vec2 axis=normalize(vel+vec2(.0001));
          float width=launch.w*(1.+t*.88);
          float extent=width+min(width*2.35,length(vel)*.031);
          q=position.xy;
          view.xy+=axis*q.y*extent+vec2(axis.y,-axis.x)*q.x*width;
          float life=min(1.,t*12./launch.y);
          float clearance=smoothstep(.55+width*4.,1.8+width*10.,-view.z);
          opacity=clearance*(1.-smoothstep(.26,1.,life))*(1.-smoothstep(.55,1.42,t));
          seed=origin.x*7.+origin.z;
          light=.55+.65*max(0.,normalize(launch.xyz).y)-life*.3;
          gl_Position=projectionMatrix*view;
        }`,
        fragmentShader: `varying vec2 q;varying float opacity,seed,light;uniform sampler2D grain;
        void main(){
          vec2 p=q*vec2(4.,2.)+seed;
          float fleck=texture2D(grain,p/256.).x*.65+texture2D(grain,p*3.2/256.).y*.35;
          float feather=1.-smoothstep(.03,1.,dot(q,q));
          float a=opacity*feather*smoothstep(.18,.73,fleck);
          gl_FragColor=vec4(mix(vec3(.29,.44,.64),vec3(1.48,1.5,1.51),fleck)*light,a);
          #include <colorspace_fragment>
        }`,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  burst(at: Vector3, count: number, speed: number, spread: number) {
    const rand = Math.random;
    const stride = spread < 1;
    const fans = stride ? 9 : 37;
    const scale = stride ? 0.097 : speed * 0.052;
    const n = Math.ceil(count / fans);
    for (let i = 0; i < fans; i++) {
      const angle = ((i + rand()) * tau) / fans;
      const x = Math.cos(angle),
        z = Math.sin(angle);
      const lift = (stride ? 0.72 : 0.48) + rand() * 0.65;
      for (let j = 0; j < n; j++) {
        const s = speed * (stride ? 0.54 + rand() * 0.45 : 0.21 + rand() * 0.78);
        const r = spread * (0.91 + 0.25 * rand());
        const width = scale * (0.15 + 1.23 * rand() ** 3) * (1.43 - s / speed);
        const k = this.cursor++ % this.capacity;
        this.origin.setXYZW(
          k,
          at.x + x * r,
          0.035,
          at.z + z * r,
          this.mesh.material.uniforms.time.value,
        );
        this.launch.setXYZW(
          k,
          (x + rand() * 0.28 - 0.14) * s * 0.83,
          s * lift,
          (z + rand() * 0.28 - 0.14) * s * 0.83,
          width,
        );
      }
    }
    this.mesh.geometry.instanceCount = Math.min(this.cursor, this.capacity);
    this.origin.needsUpdate = this.launch.needsUpdate = true;
  }
  update(dt: number) {
    this.mesh.material.uniforms.time.value += dt;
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
