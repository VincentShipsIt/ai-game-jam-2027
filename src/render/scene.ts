import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DodecahedronGeometry,
  DynamicDrawUsage,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type Box, nearestFace, random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Plate } from "../sim/giant";
import { T } from "../sim/tuning";
import { eye, type World } from "../sim/world";

const SKY = new Color("#8797a5");
const STONE = "#b9b7aa";
const BRONZE = "#3f7f72";
const GOLD = "#d9a441";
const rand = random(11);
const v = new Vector3();
const w = new Vector3();
const UP = new Vector3(0, 1, 0);
const o = new Object3D();

/** Plain shapes in the colours of the approved look. The final art will replace these. */
function rock(half: Vector3, rough: number) {
  const g = new BoxGeometry(half.x * 2, half.y * 2, half.z * 2, 3, 5, 3).toNonIndexed();
  const p = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The same corner always moves the same way, so the faces stay joined.
    const h = Math.sin(v.x * 12.9 + v.y * 78.2 + v.z * 37.7) * 43758.5;
    const k = h - Math.floor(h);
    const corner =
      Math.abs(v.x) > half.x * 0.9 && Math.abs(v.z) > half.z * 0.9 ? 1 - rough * 0.16 : 1;
    p.setXYZ(
      i,
      v.x * corner + (k - 0.5) * rough,
      v.y + (((k * 7.3) % 1) - 0.5) * rough,
      v.z * corner + (((k * 3.1) % 1) - 0.5) * rough,
    );
  }
  g.computeVertexNormals();
  return g;
}

/** A small person: legs, coat and shoulders merged into one cheap shape. */
function soldier() {
  return mergeGeometries([
    new CylinderGeometry(0.24, 0.43, 0.75, 7).translate(0, 0.08, 0),
    new CapsuleGeometry(0.23, 0.3, 2, 7).scale(1.15, 1, 0.8).translate(0, 0.5, 0),
    new CylinderGeometry(0.09, 0.08, 0.6, 5).translate(-0.14, -0.55, 0.08),
    new CylinderGeometry(0.09, 0.08, 0.6, 5).translate(0.14, -0.55, -0.08),
    new CylinderGeometry(0.075, 0.065, 0.62, 5).rotateX(-0.5).translate(-0.33, 0.38, 0.12),
    new CylinderGeometry(0.075, 0.065, 0.62, 5).rotateX(-0.7).translate(0.33, 0.38, 0.16),
  ]);
}

function glow() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "#fff");
  r.addColorStop(0.25, "#fffc");
  r.addColorStop(1, "#fff0");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(c);
}

/** Soft water spray. */
class Spray {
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

class Debris {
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

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(62, 1, 0.3, 2600);
  private readonly sun = new DirectionalLight("#ffe9c4", 2.6);
  private readonly parts: [Box, Object3D][] = [];
  private readonly plates = new Map<Plate, Group>();
  private readonly loose: { mesh: Object3D; vel: Vector3; spin: Vector3; life: number }[] = [];
  private readonly wound: Mesh;
  private readonly light: PointLight;
  private readonly coats: InstancedMesh;
  private readonly heads: InstancedMesh;
  private readonly poles: InstancedMesh;
  private readonly lanterns: Points;
  private readonly hero = new Group();
  private readonly lance = new Group();
  private readonly legs: Mesh[] = [];
  private readonly lamp = new PointLight("#ffb84d", 9, 14, 1.8);
  private readonly cables: InstancedMesh;
  private readonly hookHead: Mesh;
  private readonly rings: Mesh[] = [];
  private readonly spray = new Spray(glow());
  private readonly stones = new Debris(160, STONE, 30);
  private readonly sea: ShaderMaterial;
  private shake = 0;
  private distance = 7;
  private readonly eyeAt = new Vector3();
  private stride = 0;
  private swing = 0;

  constructor(canvas: HTMLCanvasElement, world: World) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.enabled = true;
    const s = this.scene;
    s.background = SKY;
    s.fog = new FogExp2(SKY, 0.0023);
    s.add(
      new HemisphereLight("#c6d8e6", "#35434a", 1.5),
      new AmbientLight("#8ba0b4", 0.35),
      this.sun,
      this.sun.target,
    );
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -150;
    cam.right = cam.top = 150;
    cam.far = 520;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.6;

    s.add(this.sky());
    this.sea = this.water();
    this.shore();

    const stone = new MeshStandardMaterial({ color: STONE, flatShading: true, roughness: 0.95 });
    const g = world.giant;
    for (const part of g.parts) {
      const mesh = new Mesh(rock(part.half, part === g.torso || part === g.ridge ? 3 : 1.5), stone);
      mesh.castShadow = mesh.receiveShadow = true;
      const body = new Group();
      body.add(mesh);
      if (part === g.ridge || part === g.torso) this.pines(body, part);
      if (part === g.head) {
        const slit = new Mesh(
          new BoxGeometry(1.5, 13, 1),
          new MeshBasicMaterial({ color: "#ffd56b", fog: false }),
        );
        slit.position.z = part.half.z + 0.25;
        body.add(slit);
      }
      s.add(body);
      this.parts.push([part, body]);
    }
    this.light = new PointLight("#ffc14d", 9000, 130, 1.9);
    s.add(this.light);
    const bronze = new MeshStandardMaterial({
      color: BRONZE,
      flatShading: true,
      roughness: 0.5,
      metalness: 0.45,
    });
    const gold = new MeshStandardMaterial({
      color: GOLD,
      flatShading: true,
      roughness: 0.4,
      metalness: 0.55,
      emissive: GOLD,
      emissiveIntensity: 0.16,
    });
    for (const p of g.plates) {
      const h = p.box.half;
      const group = new Group();
      const plate = new Mesh(rock(h, 0.5), bronze);
      plate.castShadow = true;
      group.add(plate);
      for (const y of [-1, 0.05, 1]) {
        const band = new Mesh(new BoxGeometry(h.x * 2 + 0.9, 1.1, h.z * 2 + 0.9), gold);
        band.position.y = y * (h.y - 0.4);
        group.add(band);
      }
      s.add(group);
      this.plates.set(p, group);
    }
    this.wound = new Mesh(
      new BoxGeometry(g.chest.box.half.x * 1.8, g.chest.box.half.y * 1.8, 1.6),
      new MeshBasicMaterial({ color: "#ffc845", fog: false }),
    );
    this.wound.visible = false;
    s.add(this.wound);

    const count = world.fighters.length;
    const coat = new MeshStandardMaterial({ color: "#27394c", flatShading: true, roughness: 0.9 });
    const skin = new MeshStandardMaterial({ color: "#1b2026", flatShading: true });
    this.coats = new InstancedMesh(soldier(), coat, count);
    this.heads = new InstancedMesh(new SphereGeometry(0.21, 7, 6), skin, count);
    this.poles = new InstancedMesh(new CylinderGeometry(0.035, 0.035, 2.7, 4), skin, count);
    for (const m of [this.coats, this.heads, this.poles]) {
      m.frustumCulled = false;
      m.castShadow = true;
      s.add(m);
    }
    const lights = new BufferGeometry();
    lights.setAttribute("position", new BufferAttribute(new Float32Array(count * 3), 3));
    const halo = glow();
    this.lanterns = new Points(
      lights,
      new PointsMaterial({
        map: halo,
        color: "#ffc061",
        size: 2.1,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
      }),
    );
    this.lanterns.frustumCulled = false;
    s.add(this.lanterns);

    this.buildHero(coat, skin, gold, halo);
    const rope = new MeshStandardMaterial({ color: "#10151a", roughness: 0.8 });
    this.cables = new InstancedMesh(new CylinderGeometry(0.06, 0.06, 1, 5), rope, count + 1);
    this.cables.frustumCulled = false;
    this.hookHead = new Mesh(
      new ConeGeometry(0.3, 1.4, 4),
      new MeshStandardMaterial({ color: "#d7dee0", metalness: 0.7, roughness: 0.3 }),
    );
    s.add(this.cables, this.hookHead, this.spray.mesh, this.stones.mesh);
    for (let i = 0; i < 8; i++) {
      const ring = new Mesh(
        new RingGeometry(0.93, 1, 72).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          color: "#f6fbff",
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
        }),
      );
      ring.visible = false;
      this.rings.push(ring);
      s.add(ring);
    }
    this.resize();
    addEventListener("resize", () => this.resize());
  }

  private resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  private sky() {
    const mesh = new Mesh(
      new SphereGeometry(2200, 24, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        vertexShader:
          "varying vec3 d; void main(){ d=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader: `varying vec3 d;
          float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
          float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
          void main(){
            vec2 p=d.xz/(max(d.y,.0)+.28)*2.2;
            float c=n(p)*.55+n(p*2.3+4.)*.3+n(p*5.1)*.15;
            vec3 base=mix(vec3(.27,.34,.42),vec3(.62,.68,.72),smoothstep(.35,.72,c));
            float sun=pow(max(0.,dot(d,normalize(vec3(-.55,.42,-.72)))),7.);
            base+=vec3(.95,.76,.44)*sun*.55*smoothstep(.3,.7,c);
            vec3 fog=vec3(${SKY.r.toFixed(4)},${SKY.g.toFixed(4)},${SKY.b.toFixed(4)});
            gl_FragColor=vec4(mix(fog,base*base,smoothstep(.0,.3,d.y)),1.);
            #include <colorspace_fragment>
          }`,
      }),
    );
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Shallow water over dark rock, with ripples that catch the sky. */
  private water() {
    const m = new ShaderMaterial({
      uniforms: { time: { value: 0 }, eyeAt: { value: new Vector3() }, sky: { value: SKY } },
      vertexShader:
        "varying vec3 p; void main(){ vec4 q=modelMatrix*vec4(position,1.); p=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }",
      fragmentShader: `uniform float time; uniform vec3 eyeAt, sky; varying vec3 p;
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
        void main(){
          float rock=smoothstep(.52,.6,n(p.xz*.045)*.65+n(p.xz*.17)*.35);
          float far=length(eyeAt-p);
          float r=n(p.xz*.55+time*vec2(.5,.8))-n(p.xz*.8-time*vec2(.6,.3));
          vec3 look=normalize(eyeAt-p);
          float shine=pow(1.-max(look.y,0.),3.);
          vec3 wet=mix(vec3(.055,.095,.12),sky*1.05,clamp(shine*.9+r*.16,0.,1.));
          vec3 dry=vec3(.07,.085,.095)*(.7+.6*n(p.xz*.9));
          vec3 c=mix(wet,dry,rock*.85);
          c=mix(c,sky,1.-exp(-pow(far*.0023,2.)));
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new Mesh(new PlaneGeometry(3600, 3600).rotateX(-Math.PI / 2), m);
    this.scene.add(mesh);
    // Shadows need their own surface because the water has a custom material.
    const dark = new Mesh(
      new PlaneGeometry(900, 1300).rotateX(-Math.PI / 2),
      new MeshStandardMaterial({
        color: "#1c2a33",
        transparent: true,
        opacity: 0.34,
        roughness: 1,
      }),
    );
    dark.position.set(0, 0.03, -250);
    dark.receiveShadow = true;
    this.scene.add(dark);
    return m;
  }

  private shore() {
    const slate = new MeshStandardMaterial({ color: "#3a464c", flatShading: true, roughness: 0.9 });
    const cliff = new MeshStandardMaterial({ color: "#77807e", flatShading: true, roughness: 1 });
    const rocks = new InstancedMesh(new DodecahedronGeometry(1, 0), slate, 190);
    for (let i = 0; i < 190; i++) {
      o.position.set((rand() - 0.5) * 460, -0.2, -720 + rand() * 850);
      o.rotation.set(rand() * 0.3, rand() * 6, rand() * 0.3);
      o.scale.set(1 + rand() * 4.5, 0.25 + rand() * 0.7, 1 + rand() * 3.5);
      o.updateMatrix();
      rocks.setMatrixAt(i, o.matrix);
    }
    rocks.castShadow = rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    this.scene.add(rocks);
    for (let i = 0; i < 34; i++) {
      const side = i % 2 ? 1 : -1;
      const high = 24 + rand() * 72;
      const m = new Mesh(rock(new Vector3(32 + rand() * 34, high, 38 + rand() * 20), 11), cliff);
      m.position.set(side * (265 + rand() * 110), high * 0.45, -850 + (i >> 1) * 62);
      m.rotation.y = rand() - 0.5;
      this.scene.add(m);
    }
    // The town everyone is trying to save.
    const house = new MeshStandardMaterial({ color: "#48504f", flatShading: true });
    const window = new MeshBasicMaterial({ color: "#ffc861", fog: false });
    for (let i = 0; i < 46; i++) {
      const h = 7 + rand() * 15;
      const x = (rand() - 0.5) * 300;
      const z = T.field.town + 48 + rand() * 90;
      const m = new Mesh(new BoxGeometry(9 + rand() * 6, h, 9), house);
      m.position.set(x, h / 2, z);
      const roof = new Mesh(new ConeGeometry(9, 7, 4), slate);
      roof.position.set(x, h + 3.5, z);
      roof.rotation.y = Math.PI / 4;
      const lit = new Mesh(new BoxGeometry(1.5, 2.2, 0.3), window);
      lit.position.set(x + (rand() - 0.5) * 5, h * 0.55, z - 4.7);
      this.scene.add(m, roof, lit);
    }
  }

  private pines(body: Group, part: Box) {
    const trees = new InstancedMesh(
      new ConeGeometry(1.7, 4.6, 6),
      new MeshStandardMaterial({ color: "#2c4a3e", flatShading: true }),
      46,
    );
    for (let i = 0; i < 46; i++) {
      o.position.set(
        (rand() * 2 - 1) * part.half.x * 0.88,
        part.half.y + 2,
        (rand() * 2 - 1) * part.half.z * 0.88,
      );
      o.rotation.set(rand() * 0.2, rand() * 6, 0.18);
      o.scale.setScalar(0.6 + rand() * 0.9);
      o.updateMatrix();
      trees.setMatrixAt(i, o.matrix);
    }
    trees.castShadow = true;
    const grass = new Mesh(
      new BoxGeometry(part.half.x * 1.92, 1.1, part.half.z * 1.92),
      new MeshStandardMaterial({ color: "#53684f", flatShading: true }),
    );
    grass.position.y = part.half.y;
    body.add(trees, grass);
  }

  private buildHero(
    coat: MeshStandardMaterial,
    skin: MeshStandardMaterial,
    gold: MeshStandardMaterial,
    halo: CanvasTexture,
  ) {
    const body = new Mesh(new CapsuleGeometry(0.27, 0.42, 3, 8), coat);
    body.position.y = 1.22;
    const skirt = new Mesh(new CylinderGeometry(0.28, 0.52, 0.72, 8, 1, true), coat);
    skirt.position.set(0, 0.78, -0.05);
    coat.side = 2;
    const head = new Mesh(new SphereGeometry(0.17, 10, 8), skin);
    head.position.y = 1.75;
    const lamp = new Mesh(
      new CylinderGeometry(0.07, 0.08, 0.17, 6),
      new MeshBasicMaterial({ color: "#ffd27a", fog: false }),
    );
    lamp.position.set(-0.36, 0.95, -0.12);
    const shine = new Points(
      new BufferGeometry().setAttribute(
        "position",
        new BufferAttribute(new Float32Array([-0.36, 0.95, -0.12]), 3),
      ),
      new PointsMaterial({
        map: halo,
        color: "#ffb13d",
        size: 1.1,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    this.lamp.position.set(-0.5, 1.2, 0);
    for (const x of [-0.13, 0.13]) {
      const leg = new Mesh(new CapsuleGeometry(0.1, 0.55, 2, 6).translate(0, -0.34, 0), skin);
      leg.position.set(x, 0.78, 0);
      this.legs.push(leg);
      this.hero.add(leg);
    }
    const shaft = new Mesh(new CylinderGeometry(0.035, 0.035, 2.3, 6), skin);
    const collar = new Mesh(new CylinderGeometry(0.07, 0.07, 0.22, 6), gold);
    collar.position.y = 1.05;
    const blade = new Mesh(
      new ConeGeometry(0.13, 0.95, 4),
      new MeshStandardMaterial({
        color: "#dfe6e8",
        metalness: 0.75,
        roughness: 0.28,
        flatShading: true,
      }),
    );
    blade.position.y = 1.6;
    blade.scale.z = 0.3;
    this.lance.add(shaft, collar, blade);
    this.lance.position.set(0.4, 1.2, 0.15);
    this.hero.add(body, skirt, head, lamp, shine, this.lamp, this.lance);
    this.hero.traverse((m) => {
      if (m instanceof Mesh) m.castShadow = true;
    });
    this.scene.add(this.hero);
  }

  kick(at: Vector3, size: number) {
    const d = at.distanceTo(this.camera.position);
    const near = Math.max(0, 1 - d / 230);
    this.shake = Math.min(1.5, this.shake + near * size * 0.022);
    this.spray.burst(at, 90 + size * 3, 14 + size * 0.45, 9);
    this.stones.burst(at, 8, 12 + size * 0.3, 0.8, 9);
    return near;
  }
  rip(plate: Plate) {
    const mesh = this.plates.get(plate);
    if (!mesh) return;
    this.plates.delete(plate);
    this.stones.burst(plate.box.pos, 46, 17, 1.6, 6);
    this.shake = Math.min(1.7, this.shake + 0.9);
    this.loose.push({
      mesh,
      vel: new Vector3((Math.random() - 0.5) * 9, 7, 15),
      spin: new Vector3(1.1, 0.4, 0.7),
      life: 9,
    });
  }
  snapStrike() {
    this.swing = 1;
  }

  /** Cable from a fighter's hands to a point. */
  private rope(i: number, from: Vector3, to: Vector3) {
    o.position.copy(from).add(to).multiplyScalar(0.5);
    w.copy(to).sub(from);
    const d = w.length();
    o.quaternion.setFromUnitVectors(UP, w.divideScalar(d || 1));
    o.scale.set(1, d, 1);
    o.updateMatrix();
    this.cables.setMatrixAt(i, o.matrix);
  }

  draw(world: World, me: Fighter, look: Vector3, dt: number, time: number) {
    const g = world.giant;
    for (const [part, mesh] of this.parts) {
      mesh.position.copy(part.pos);
      mesh.quaternion.copy(part.quat);
    }
    for (const [plate, mesh] of this.plates) {
      const loose = plate.tear / plate.toughness;
      mesh.position.copy(plate.box.pos);
      mesh.quaternion.copy(plate.box.quat);
      if (plate.kind === "chest") {
        // It peels open from the top, and the light inside shows through.
        w.set(0, -plate.box.half.y, 0).applyQuaternion(plate.box.quat);
        mesh.position.add(w);
        mesh.quaternion.multiply(tilt.setFromAxisAngle(X, loose * 0.26));
        mesh.position.add(w.set(0, plate.box.half.y, 0).applyQuaternion(mesh.quaternion));
      } else if (loose > 0) {
        const k = loose * loose * 0.055;
        mesh.quaternion.multiply(tilt.setFromAxisAngle(X, k * (1 + Math.sin(time * 9) * 0.2)));
        mesh.scale.setScalar(1 + k);
      }
    }
    const chest = g.chest;
    this.wound.visible = chest.tear > 1;
    this.wound.position.copy(chest.box.pos).add(w.set(0, 0, -0.9).applyQuaternion(g.torso.quat));
    this.wound.quaternion.copy(g.torso.quat);
    if (chest.broken) this.light.position.copy(chest.box.pos).add(w.set(0, 0, 9));
    else g.head.toWorld(w.set(0, 0, 14), this.light.position);
    this.light.intensity =
      (chest.broken ? 9000 : g.mood === "blind" ? 400 : 2600) * (1 + Math.sin(time * 3) * 0.12);
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      l.life -= dt;
      l.vel.y -= 26 * dt;
      l.mesh.position.addScaledVector(l.vel, dt);
      if (l.mesh.position.y < 1.5 && l.vel.y < 0) {
        if (l.vel.y < -12) this.kick(l.mesh.position.clone().setY(0), 18);
        l.mesh.position.y = 1.5;
        l.vel.set(0, 0, 0);
        l.spin.set(0, 0, 0);
      }
      l.mesh.rotation.x += l.spin.x * dt;
      l.mesh.rotation.z += l.spin.z * dt;
      if (l.life <= 0) {
        this.scene.remove(l.mesh);
        this.loose.splice(i, 1);
      }
    }

    const lights = this.lanterns.geometry.getAttribute("position") as BufferAttribute;
    let ropes = 0;
    for (const [i, f] of world.fighters.entries()) {
      // Nobody may stand between the camera and the player.
      const hide = f === me || f.pos.distanceToSquared(this.camera.position) < 16;
      const bob =
        Math.abs(Math.sin(time * 9 + i)) * Math.min(1, Math.hypot(f.vel.x, f.vel.z) / 9) * 0.16;
      o.position.copy(f.pos);
      o.position.y += 0.85 + bob;
      o.rotation.set(
        f.state === "down" ? 1.5 : Math.min(0.35, f.vel.length() * 0.025),
        f.facing,
        0,
        "YXZ",
      );
      o.scale.setScalar(hide || (f.state === "down" && f.downFor > 3) ? 0 : 1);
      o.updateMatrix();
      this.coats.setMatrixAt(i, o.matrix);
      o.position.y += f.state === "down" ? -0.5 : 0.82;
      o.updateMatrix();
      this.heads.setMatrixAt(i, o.matrix);
      const pole = f.id % 3 === 0 && f.state !== "down";
      o.position.x += Math.cos(f.facing) * 0.5;
      o.position.z -= Math.sin(f.facing) * 0.5;
      o.position.y -= 0.1;
      if (!pole) o.scale.setScalar(0);
      o.updateMatrix();
      this.poles.setMatrixAt(i, o.matrix);
      lights.setXYZ(i, o.position.x, pole && !hide ? o.position.y + 1.4 : -50, o.position.z);
      if (f.hook && !hide && f.state === "tether")
        this.rope(
          ropes++,
          eye(f, v).setY(f.pos.y + 1.2),
          f.hook.box.toWorld(f.hook.local, new Vector3()),
        );
    }
    for (const m of [this.coats, this.heads, this.poles]) m.instanceMatrix.needsUpdate = true;
    lights.needsUpdate = true;

    this.drawHero(me, look, dt, time);
    this.hookHead.visible = !!me.hook;
    if (me.hook) {
      const h = me.hook;
      const hand = this.lance.localToWorld(new Vector3(0, 1.1, 0));
      const at = h.box.toWorld(h.local, new Vector3());
      const flown = h.flight > 0 ? 1 - h.flight / Math.max(0.01, h.length / T.hook.speed) : 1;
      at.lerpVectors(hand, at, Math.max(0.02, flown));
      this.rope(ropes++, hand, at);
      this.hookHead.position.copy(at);
      this.hookHead.quaternion.setFromUnitVectors(UP, w.copy(at).sub(hand).normalize());
    }
    this.cables.count = ropes;
    this.cables.instanceMatrix.needsUpdate = true;

    for (const [i, mesh] of this.rings.entries()) {
      const r = world.rings[i];
      mesh.visible = !!r;
      if (!r) continue;
      mesh.position.copy(r.at).setY(0.35);
      mesh.scale.set(r.radius, 1, r.radius);
      (mesh.material as MeshBasicMaterial).opacity = 0.85 * (1 - (r.radius / r.max) ** 3);
    }
    this.spray.update(dt);
    this.stones.update(dt);
    this.sea.uniforms.time.value = time;
    this.aimCamera(world, me, look, dt);
    this.sea.uniforms.eyeAt.value.copy(this.camera.position);
    this.sun.target.position.copy(me.pos).lerp(g.body, 0.35).setY(0);
    this.sun.position.copy(this.sun.target.position).add(w.set(-150, 190, 90));
    this.renderer.render(this.scene, this.camera);
  }

  private drawHero(me: Fighter, look: Vector3, dt: number, time: number) {
    const h = this.hero;
    h.position.copy(me.pos);
    const speed = Math.hypot(me.vel.x, me.vel.z);
    const running = me.state === "ground" && speed > 1;
    this.stride += dt * (running ? speed * 1.15 : 0);
    this.swing = Math.max(0, this.swing - dt * 3.2);
    let yaw = me.facing;
    let lean = running ? 0.22 : 0;
    if (me.state === "air" || me.state === "zip") lean = 0.75;
    if (me.state === "tether") lean = me.hook?.hanging ? -0.5 : -0.38;
    if (me.dodge > 0) lean = 1.1;
    if (this.swing > 0) yaw = Math.atan2(look.x, look.z);
    if (me.state === "down") lean = 1.5;
    const k = 1 - Math.exp(-14 * dt);
    const turn = Math.atan2(Math.sin(yaw - h.rotation.y), Math.cos(yaw - h.rotation.y));
    h.rotation.order = "YXZ";
    h.rotation.y += turn * k;
    h.rotation.x += (lean - h.rotation.x) * k;
    for (const [i, leg] of this.legs.entries())
      leg.rotation.x = running
        ? Math.sin(this.stride + i * Math.PI) * 0.95
        : me.state === "ground"
          ? 0
          : 0.3 + i * 0.5 + Math.sin(time * 4 + i) * 0.12;
    const pull = me.state === "tether" || me.state === "zip";
    const rest = pull ? 1.5 : 1.95;
    this.lance.rotation.x = rest - Math.sin(this.swing * Math.PI) * 1.5;
    this.lance.rotation.z = pull ? 0 : -0.35 + Math.sin(this.swing * Math.PI) * 0.9;
    this.lamp.intensity = 9 + Math.sin(time * 11);
  }

  private aimCamera(world: World, me: Fighter, look: Vector3, dt: number) {
    const far =
      me.state === "zip"
        ? 11
        : me.state === "tether"
          ? me.hook?.hanging
            ? 14
            : 11
          : me.onGiant
            ? 10
            : 7.5;
    this.distance += (far - this.distance) * (1 - Math.exp(-4 * dt));
    const fov = me.state === "zip" ? 78 : me.dodge > 0 ? 68 : 62;
    this.camera.fov += (fov - this.camera.fov) * (1 - Math.exp(-7 * dt));
    this.camera.updateProjectionMatrix();
    v.copy(me.pos);
    v.y += 2.3;
    if (this.eyeAt.distanceTo(v) > 30) this.eyeAt.copy(v);
    this.eyeAt.lerp(v, 1 - Math.exp(-20 * dt));
    w.copy(look).cross(UP).normalize();
    const want = v.copy(this.eyeAt).addScaledVector(w, 1.1);
    const back = look.clone().negate();
    // Keep the camera out of the giant.
    let d = this.distance;
    // Looking up at a giant: move in instead of sinking into the ground.
    if (look.y > 0) d = Math.min(d, Math.max(3.6, (want.y - 0.9) / look.y));
    const hit = world.aimAt(want, back, d + 1);
    if (hit) d = Math.max(1.6, hit.distance - 0.8);
    this.camera.position.copy(want).addScaledVector(back, d);
    this.camera.position.y = Math.max(0.7, this.camera.position.y);
    const inside = world.touching(this.camera.position, 1);
    if (inside) {
      const local = inside.toLocal(this.camera.position, w);
      const face = nearestFace(local, inside.half);
      local.setComponent(face.axis, face.sign * (inside.half.getComponent(face.axis) + 1.2));
      inside.toWorld(local, this.camera.position);
    }
    this.shake = Math.max(0, this.shake - dt * 1.9);
    const s = this.shake * this.shake;
    this.camera.position.x += (Math.random() - 0.5) * s;
    this.camera.position.y += (Math.random() - 0.5) * s;
    this.camera.lookAt(w.copy(want).addScaledVector(look, 60));
    this.camera.rotateZ((Math.random() - 0.5) * s * 0.03);
  }
}
const X = new Vector3(1, 0, 0);
const tilt = new Quaternion();
