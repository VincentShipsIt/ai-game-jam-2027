import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  NotEqualStencilFunc,
  type Object3D,
  type Scene,
  ShaderMaterial,
  Vector3,
} from "three";

const LENGTH = 16;
/** What is left of a cut's light once something else is the bright shape. */
export const FAINT = 0.25;
/** Steps drawn between two pictures, so that a fast cut is an arc and not a few flat pieces. */
const BETWEEN = 3;
const ROWS = (LENGTH - 1) * BETWEEN + 1;

function band(at: Float32Array, fade: Float32Array, rows: number) {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(at, 3).setUsage(DynamicDrawUsage));
  geometry.setAttribute("fade", new BufferAttribute(fade, 1).setUsage(DynamicDrawUsage));
  const across = new Float32Array(rows * 2).map((_, i) => i % 2);
  geometry.setAttribute("across", new BufferAttribute(across, 1));
  const index: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    const k = i * 2;
    index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  geometry.setIndex(index);
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: { tint: { value: new Color(1, 0.8, 0.4) } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      vertexShader: `attribute float fade,across;
        varying float f,u;
        void main(){f=fade;u=across;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 tint;
        varying float f,u;
        void main(){
          float core=smoothstep(.1,.2,u)*(1.-smoothstep(.45,.65,u));
          vec3 c=mix(vec3(.03,.04,.08),tint*1.5,core);
          float a=f*(1.-smoothstep(.55,1.,u))*mix(.7,1.,core)*smoothstep(0.,.06,u);
          gl_FragColor=vec4(c,clamp(a,0.,1.));
          #include <colorspace_fragment>
        }`,
    }),
  );
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 6;
  return mesh;
}

/**
 * The arc a cut leaves in the air: a band between the point and the middle of the edge. A bright
 * core with a dark rim on both sides shows against dark stone and against a bright sky.
 */
export class Slash {
  private readonly tips = Array.from({ length: LENGTH }, () => new Vector3());
  private readonly roots = Array.from({ length: LENGTH }, () => new Vector3());
  private readonly heat = new Float32Array(LENGTH);
  private readonly at = new Float32Array(ROWS * 6);
  private readonly fade = new Float32Array(ROWS * 2);
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private isFresh = true;
  private readonly mid = new Vector3();

  constructor(scene: Scene) {
    this.mesh = band(this.at, this.fade, ROWS);
    scene.add(this.mesh);
  }

  tint(color: Color) {
    this.mesh.material.uniforms.tint.value.copy(color);
  }

  /** Read the same stencil as the outline. Never write into it. */
  behindHunter(enabled: boolean) {
    const m = this.mesh.material;
    m.stencilWrite = enabled;
    m.stencilWriteMask = 0;
    m.stencilRef = 1;
    m.stencilFunc = NotEqualStencilFunc;
  }

  clear() {
    this.isFresh = true;
    this.mesh.visible = false;
  }

  /** What was cut so far stays as a faint trace. */
  dim() {
    for (let i = 0; i < LENGTH; i++) this.heat[i] *= FAINT;
  }

  /** `bright` is 0 while the weapon only moves along with the body. */
  draw(tip: Vector3, root: Vector3, bright: number, dt: number, fadeDistance = Infinity) {
    if (tip.distanceToSquared(this.tips[0]) > 400) this.isFresh = true;
    if (this.isFresh) {
      for (let i = 0; i < LENGTH; i++) {
        this.tips[i].copy(tip);
        this.roots[i].copy(root);
      }
      this.heat.fill(0);
      this.isFresh = false;
    }
    if (dt > 0) {
      this.tips.unshift(this.tips.pop()!);
      this.roots.unshift(this.roots.pop()!);
      this.heat.copyWithin(1, 0, LENGTH - 1);
    }
    this.tips[0].copy(tip);
    this.roots[0].copy(root);
    this.heat[0] = bright;
    let sum = 0;
    for (let i = 1; i < LENGTH; i++) {
      this.heat[i] *= Math.exp(-5 * dt);
      sum += this.heat[i];
    }
    this.mesh.visible = sum + bright > 0.02;
    if (!this.mesh.visible) return;
    // A close camera can see several metres of travel between samples in a
    // dive. Fade by distance as well as time to keep the light at the tip.
    let travel = 0;
    for (let r = 0; r < ROWS; r++) {
      const i = Math.min(LENGTH - 2, Math.floor(r / BETWEEN));
      const t = r / BETWEEN - i;
      const span = this.tips[i].distanceTo(this.roots[i]);
      this.mid.lerpVectors(this.roots[i], this.roots[i + 1], t).toArray(this.at, r * 6 + 3);
      // Keep the length of the edge between two pictures, which bends the band into an arc.
      const x = this.at[r * 6 + 3],
        y = this.at[r * 6 + 4],
        z = this.at[r * 6 + 5];
      this.mid.lerpVectors(this.tips[i], this.tips[i + 1], t);
      this.mid.set(this.mid.x - x, this.mid.y - y, this.mid.z - z).setLength(span);
      this.mid.set(this.mid.x + x, this.mid.y + y, this.mid.z + z).toArray(this.at, r * 6);
      const h = (this.heat[i] * (1 - t) + this.heat[i + 1] * t) * (1 - r / (ROWS - 1));
      if (r > 0 && fadeDistance < Infinity) {
        const sample = Math.floor((r - 1) / BETWEEN);
        travel += this.tips[sample].distanceTo(this.tips[sample + 1]) / BETWEEN;
      }
      this.fade[r * 2] = this.fade[r * 2 + 1] = h * Math.max(0, 1 - travel / fadeDistance);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.fade.needsUpdate = true;
  }
}

const STEPS = 24;
const p = new Vector3();
const q = new Vector3();

/**
 * The whole arc of one stroke, laid out along its path at once. A cut lasts a few pictures only,
 * too few to trace a clean arc from where the weapon happened to be.
 */
export class Arc {
  private readonly at = new Float32Array((STEPS + 1) * 6);
  private readonly fade = new Float32Array((STEPS + 1) * 2);
  private readonly mesh = band(this.at, this.fade, STEPS + 1);
  private head = 0;
  private glow = 0;

  constructor(parent: Object3D) {
    parent.add(this.mesh);
  }
  /** `path` gives the outer and inner edge at `t` from 0 to 1. */
  lay(path: (t: number, tip: Vector3, root: Vector3) => void, tint: Color) {
    for (let i = 0; i <= STEPS; i++) {
      path(i / STEPS, p, q);
      p.toArray(this.at, i * 6);
      q.toArray(this.at, i * 6 + 3);
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.material.uniforms.tint.value.copy(tint);
    this.head = 0;
    this.glow = 1;
  }
  /** `head` is how far the cut has come. */
  draw(head: number, dt: number) {
    if (this.glow <= 0) {
      this.mesh.visible = false;
      return;
    }
    this.head = Math.max(this.head, head);
    if (this.head >= 1) this.glow = Math.max(0, this.glow - dt * 4);
    for (let i = 0; i <= STEPS; i++) {
      const behind = this.head - i / STEPS;
      const f = behind < 0 ? 0 : Math.max(0, 1 - behind * 1.1) * this.glow;
      this.fade[i * 2] = this.fade[i * 2 + 1] = f;
    }
    this.mesh.geometry.attributes.fade.needsUpdate = true;
    this.mesh.visible = this.head > 0 && this.glow > 0;
  }
  dim() {
    this.glow = Math.min(this.glow, FAINT);
  }
  clear() {
    this.glow = 0;
    this.mesh.visible = false;
  }
}
