import {
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type WebGLRenderer,
} from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { HEART, type Inside, type Spirit } from "../sim/inside";
import { T } from "../sim/tuning";
import { ChaseCamera } from "./camera";
import { Debris } from "./effects";
import { HunterLook } from "./hunter";
import type { Quality } from "./quality";
import { BRONZE, GOLD, glow, rock, UP } from "./shapes";

const DUSK = new Color("#8a6f78");
const NOISE = `
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); }
  float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }`;
const v = new Vector3();
const w = new Vector3();
const o = new Object3D();

/** One defender: driftwood limbs, a shell mask and a skirt of shells. It moves like a dancer. */
class SpiritLook {
  readonly root = new Group();
  private readonly body = new Group();
  private readonly arms: Group[] = [];
  private readonly legs: Mesh[] = [];
  private readonly skirt = new Group();
  private readonly plates: Mesh[] = [];
  private readonly mask: MeshStandardMaterial;

  constructor(
    readonly spirit: Spirit,
    wood: MeshStandardMaterial,
    shell: MeshStandardMaterial,
    bronze: MeshStandardMaterial,
  ) {
    this.mask = shell.clone();
    this.mask.emissive.set("#ffb347");
    this.mask.emissiveIntensity = 0;
    const torso = new Mesh(new CylinderGeometry(0.24, 0.13, 0.95, 6), wood);
    torso.position.y = 1.65;
    const neck = new Mesh(new CylinderGeometry(0.06, 0.09, 0.35, 5), wood);
    neck.position.y = 2.2;
    const mask = new Mesh(new SphereGeometry(0.2, 8, 7), this.mask);
    mask.scale.set(0.8, 1.45, 0.75);
    mask.position.set(0, 2.5, 0.05);
    this.body.add(torso, neck, mask);
    for (let i = 0; i < 4; i++) {
      const strand = new Mesh(new ConeGeometry(0.06, 0.7, 4), wood);
      strand.position.set((i - 1.5) * 0.1, 2.68, -0.22);
      strand.rotation.x = -1.1 - i * 0.12;
      this.body.add(strand);
    }
    for (let layer = 0; layer < 2; layer++) {
      const petals = new Mesh(
        new ConeGeometry(0.55 + layer * 0.28, 0.75, 9, 1, true),
        layer ? shell : bronze,
      );
      petals.position.y = 1.15 - layer * 0.14;
      this.skirt.add(petals);
    }
    this.body.add(this.skirt);
    for (const side of [-1, 1]) {
      const arm = new Group();
      arm.position.set(side * 0.27, 2.02, 0);
      const upper = new Mesh(new CapsuleGeometry(0.06, 0.95, 2, 5), wood);
      upper.position.y = -0.5;
      const blade = new Mesh(new ConeGeometry(0.1, side > 0 ? 1.5 : 0.8, 4), shell);
      blade.scale.z = 0.35;
      blade.rotation.x = Math.PI;
      blade.position.y = side > 0 ? -1.7 : -1.3;
      arm.add(upper, blade);
      this.arms.push(arm);
      this.body.add(arm);
      const leg = new Mesh(new CapsuleGeometry(0.075, 0.85, 2, 5).translate(0, -0.5, 0), wood);
      leg.position.set(side * 0.13, 1.1, 0);
      this.legs.push(leg);
      this.body.add(leg);
    }
    if (spirit.kind === "guardian") {
      for (const side of [-1, 1]) {
        const plate = new Mesh(new SphereGeometry(0.42, 7, 5), bronze);
        plate.scale.set(1, 0.75, 1.1);
        plate.position.set(side * 0.5, 2.02, 0);
        this.plates.push(plate);
        this.body.add(plate);
      }
      this.root.scale.setScalar(2.15);
    }
    this.root.add(this.body);
    this.root.traverse((m) => {
      if (m instanceof Mesh) m.castShadow = true;
    });
  }

  draw(dt: number, time: number) {
    const s = this.spirit;
    this.root.visible = s.mood !== "asleep" && s.mood !== "gone";
    if (!this.root.visible) return;
    this.root.position.copy(s.pos);
    if (s.mood === "rise") this.root.position.y -= 2.6 * (1 - Math.min(1, s.clock / 1.1)) ** 2;
    this.root.rotation.y = s.facing;
    const big = s.kind === "guardian";
    const t = time * (big ? 1.5 : 2.3) + s.id * 1.7;
    let lean = 0;
    let arm = [-0.5 + Math.sin(t) * 0.35, -0.5 - Math.sin(t) * 0.35];
    let spread = [-0.55, 0.55];
    let sink = 0;
    let twist = Math.sin(t * 0.5) * 0.25;
    const windup = big ? T.inside.guardian.windup : T.inside[s.kind].windup;
    const k = Math.min(1, s.clock / windup);
    switch (s.mood) {
      case "windup":
        lean = -0.35 * k;
        arm = s.move === "sweep" ? [-1.4 * k, -1.4 * k] : [-0.6, -2.9 * k];
        spread = s.move === "sweep" ? [-1.2 * k, 1.2 * k] : [-0.9, 0.3];
        sink = 0.25 * k;
        twist = -0.5 * k;
        break;
      case "attack":
        lean = s.move === "leap" ? 0.3 : 0.55;
        arm = s.move === "sweep" ? [-1.5, -1.5] : [0.6, -1.5];
        spread = s.move === "sweep" ? [-1.4, 1.4] : [-0.5, 0.1];
        twist = 0.5;
        break;
      case "recover":
        lean = 0.3 * (1 - Math.min(1, s.clock));
        break;
      case "stagger":
        lean = -0.55 + Math.sin(time * 16) * 0.06;
        arm = [0.5, 0.7];
        sink = 0.2;
        break;
      case "kneel":
        sink = 0.62;
        lean = 0.5;
        arm = [0.15, 0.15];
        spread = [-0.1, 0.1];
        twist = 0;
        break;
      default:
    }
    const e = 1 - Math.exp(-13 * dt);
    const b = this.body;
    b.rotation.x += (lean - b.rotation.x) * e;
    b.rotation.y += (twist - b.rotation.y) * e;
    b.position.y += (-sink - b.position.y) * e;
    const speed = Math.hypot(s.vel.x, s.vel.z);
    for (const [i, group] of this.arms.entries()) {
      group.rotation.x += (arm[i] - group.rotation.x) * e;
      group.rotation.z += (spread[i] - group.rotation.z) * e;
      const walk = Math.sin(time * 9 + i * Math.PI) * Math.min(1, speed / 6) * 0.9;
      this.legs[i].rotation.x += ((s.mood === "kneel" ? 1.4 : walk) - this.legs[i].rotation.x) * e;
    }
    this.skirt.rotation.y += dt * (1 + speed * 0.5) * s.turn;
    this.mask.emissiveIntensity =
      s.mood === "windup" ? 0.3 + k * 2.2 : s.mood === "attack" ? 2 : 0.05;
    for (const [i, plate] of this.plates.entries()) {
      const p = s.plates[i];
      plate.visible = !p.broken;
      plate.rotation.z = (p.tear / p.toughness) * (i ? -0.7 : 0.7);
    }
  }
}

/** Draws the country inside the giant. Plain shapes for now, in the colours of the approved look. */
export class InsideView {
  readonly scene = new Scene();
  private readonly chase = new ChaseCamera();
  readonly camera = this.chase.lens;
  private readonly hunters: HunterLook;
  private readonly spirits: SpiritLook[];
  private readonly buds: { petals: Mesh[]; light: PointLight; core: Mesh }[] = [];
  private readonly heart: ShaderMaterial;
  private readonly heartMesh: Mesh;
  private readonly heartLight = new PointLight("#ffab5a", 900, 90, 1.7);
  private readonly membrane: ShaderMaterial;
  private readonly water: ShaderMaterial;
  private readonly falls: ShaderMaterial;
  private readonly pollen: Points;
  private readonly shots: InstancedMesh;
  private readonly rings: Mesh[] = [];
  private readonly wood = new Debris(140, "#4b3b36", 15);
  private readonly splash = new Debris(160, "#c9c3c9", 22, 0.6);
  private readonly cable: Mesh;
  private readonly sun = new DirectionalLight("#ffc9a8", 1.7);

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly quality: Quality,
    hall: Inside,
  ) {
    const s = this.scene;
    const rand = random(5);
    s.background = DUSK;
    s.fog = new FogExp2(DUSK, 0.0085);
    s.add(
      new HemisphereLight("#e3b4b4", "#2e3b35", 1.5),
      new AmbientLight("#8b8fa6", 0.4),
      this.sun,
      this.sun.target,
      this.heartLight,
    );
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -42;
    cam.right = cam.top = 42;
    cam.far = 130;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.15;

    // Living walls, lit from behind, with veins that carry the heartbeat.
    this.membrane = new ShaderMaterial({
      side: BackSide,
      uniforms: { time: { value: 0 }, fog: { value: DUSK }, eyeAt: { value: new Vector3() } },
      vertexShader:
        "varying vec3 p; varying vec2 q; void main(){ vec4 a=modelMatrix*vec4(position,1.); p=a.xyz; q=uv; gl_Position=projectionMatrix*viewMatrix*a; }",
      fragmentShader: `uniform float time; uniform vec3 fog, eyeAt; varying vec3 p; varying vec2 q; ${NOISE}
        void main(){
          vec2 u=vec2(q.x*46.,p.z*.075);
          u+=vec2(n(u*.7),n(u*.7+9.))*2.2;
          float a=abs(n(u)-.5), b=abs(n(u*2.3+5.)-.5);
          float vein=smoothstep(.07,.0,a)+.5*smoothstep(.05,.0,b);
          float beat=pow(.5+.5*sin(time*2.4+p.z*.035),6.);
          vec3 c=mix(vec3(.20,.085,.10),vec3(.60,.24,.25),n(u*.5+3.));
          c=mix(c,vec3(.15,.05,.07),clamp(vein,0.,1.)*.7);
          c+=vec3(.9,.33,.22)*vein*beat*.5;
          float d=length(eyeAt-p);
          gl_FragColor=vec4(mix(c,fog,1.-exp(-pow(d*.0062,2.))),1.);
          #include <colorspace_fragment>
        }`,
    });
    const tube = new Mesh(
      new CylinderGeometry(74, 74, 420, 40, 1, true).rotateX(Math.PI / 2),
      this.membrane,
    );
    tube.scale.y = 0.85;
    tube.position.set(0, 2, -110);
    s.add(tube);

    const cap = new Mesh(new SphereGeometry(74, 32, 20), this.membrane);
    cap.scale.y = 0.85;
    cap.position.set(0, 2, -232);
    s.add(cap);

    const limestone = new MeshStandardMaterial({
      color: "#b8ad9e",
      flatShading: true,
      roughness: 1,
    });
    const slate = new MeshStandardMaterial({
      color: "#3c4449",
      flatShading: true,
      roughness: 0.85,
    });
    const moss = new MeshStandardMaterial({ color: "#566b3c", flatShading: true, roughness: 1 });
    const bark = new MeshStandardMaterial({ color: "#3a2f2c", flatShading: true, roughness: 1 });
    const leaves = new MeshStandardMaterial({ color: "#3c5a3c", flatShading: true, roughness: 1 });
    const shell = new MeshStandardMaterial({
      color: "#e3d9c6",
      flatShading: true,
      roughness: 0.5,
      side: DoubleSide,
    });
    const bronze = new MeshStandardMaterial({
      color: BRONZE,
      flatShading: true,
      metalness: 0.4,
      roughness: 0.5,
      side: DoubleSide,
    });

    for (let i = 0; i < 19; i++) {
      for (const side of [-1, 1]) {
        const r = 58 + rand() * 6;
        const rib = new Mesh(new TorusGeometry(r, 3.1 + rand() * 1.3, 6, 16, 1.32), limestone);
        rib.position.set(0, -8, 26 - i * 16);
        rib.rotation.y = side > 0 ? 0 : Math.PI;
        rib.scale.y = 0.94;
        s.add(rib);
      }
    }

    this.water = new ShaderMaterial({
      transparent: true,
      uniforms: { time: { value: 0 }, eyeAt: { value: new Vector3() }, fog: { value: DUSK } },
      vertexShader:
        "varying vec3 p; void main(){ vec4 q=modelMatrix*vec4(position,1.); p=q.xyz; gl_Position=projectionMatrix*viewMatrix*q; }",
      fragmentShader: `uniform float time; uniform vec3 eyeAt, fog; varying vec3 p; ${NOISE}
        void main(){
          float r=n(p.xz*1.1+time*vec2(.4,.7))-n(p.xz*1.6-time*vec2(.6,.2));
          vec3 look=normalize(eyeAt-p);
          float shine=pow(1.-max(look.y,0.),2.5);
          vec3 c=mix(vec3(.05,.075,.085),vec3(.52,.36,.38),clamp(shine*.9+r*.18,0.,1.));
          float path=exp(-pow((p.x+r*3.)/(3.+.03*length(eyeAt-p)),2.))*shine;
          c+=vec3(1.,.55,.22)*path*.75;
          float d=length(eyeAt-p);
          gl_FragColor=vec4(mix(c,fog,1.-exp(-pow(d*.0085,2.))),.9);
          #include <colorspace_fragment>
        }`,
    });
    const deep = new Mesh(new PlaneGeometry(160, 420).rotateX(-Math.PI / 2), this.water);
    deep.position.set(0, -10, -110);
    s.add(deep);

    const leafAt: Vector3[] = [];
    const tree = (x: number, y: number, z: number, size: number) => {
      const trunk = new Mesh(new CylinderGeometry(0.12 * size, 0.3 * size, 2.4 * size, 5), bark);
      trunk.position.set(x, y + 1.1 * size, z);
      trunk.rotation.z = (rand() - 0.5) * 0.7;
      trunk.castShadow = true;
      s.add(trunk);
      for (let i = 0; i < 5; i++)
        leafAt.push(
          new Vector3(
            x + (rand() - 0.5) * 3.4 * size,
            y + (2 + rand() * 1.3) * size,
            z + (rand() - 0.5) * 2.6 * size,
          ),
        );
    };
    for (const f of hall.floors) {
      const deepness = f.top + 12;
      const stone = f.round
        ? new Mesh(new CylinderGeometry(f.hx, f.hx * 0.86, deepness, 30), slate)
        : new Mesh(rock(new Vector3(f.hx, deepness / 2, f.hz), 0.5), slate);
      stone.position.set(f.x, f.top - deepness / 2 - (f.wet ? 0.28 : 0), f.z);
      stone.receiveShadow = stone.castShadow = true;
      s.add(stone);
      if (f.wet) {
        const pool = new Mesh(
          f.round
            ? new CylinderGeometry(f.hx, f.hx, 0.01, 40)
            : new PlaneGeometry(f.hx * 2, f.hz * 2).rotateX(-Math.PI / 2),
          this.water,
        );
        pool.position.set(f.x, f.top + 0.04, f.z);
        s.add(pool);
      }
      const edge = f.round ? 34 : Math.round((f.hx + f.hz) * 0.7);
      for (let i = 0; i < edge; i++) {
        // Moss cushions mark every edge, so a fall is never a surprise.
        const side = rand() < 0.5 ? -1 : 1;
        const along = rand() * 2 - 1;
        const round = (i / edge) * Math.PI * 2;
        const onX = rand() < f.hz / (f.hx + f.hz);
        const x = f.round
          ? Math.cos(round) * (f.hx - 0.8)
          : onX
            ? side * (f.hx - 0.5)
            : along * f.hx;
        const z = f.round
          ? Math.sin(round) * (f.hx - 0.8)
          : onX
            ? along * f.hz
            : side * (f.hz - 0.5);
        const tuft = new Mesh(new IcosahedronGeometry(0.7 + rand() * 0.9, 1), moss);
        tuft.scale.y = 0.35;
        tuft.position.set(f.x + x, f.top, f.z + z);
        tuft.receiveShadow = true;
        s.add(tuft);
      }
    }
    for (let i = 0; i < 30; i++) {
      // Hills along both walls, out of reach.
      const side = i % 2 ? 1 : -1;
      const size = 9 + rand() * 9;
      const hill = new Mesh(new IcosahedronGeometry(size, 1), moss);
      const x = side * (43 + rand() * 9);
      const z = 20 - i * 9;
      hill.scale.y = 0.8;
      hill.position.set(x, -4 + rand() * 5, z);
      s.add(hill);
      tree(x - side * 3, hill.position.y + size * 0.72, z, 1.6 + rand() * 1.5);
    }
    const crowns = new InstancedMesh(new IcosahedronGeometry(1.5, 1), leaves, leafAt.length);
    for (const [i, at] of leafAt.entries()) {
      o.position.copy(at);
      o.rotation.set(0, rand() * 6, 0);
      o.scale.set(1 + rand() * 0.9, 0.42 + rand() * 0.2, 1 + rand() * 0.6);
      o.updateMatrix();
      crowns.setMatrixAt(i, o.matrix);
    }
    crowns.castShadow = true;
    s.add(crowns);

    this.falls = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader:
        "varying vec2 q; void main(){ q=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
      fragmentShader: `uniform float time; varying vec2 q; ${NOISE}
        void main(){ float a=n(vec2(q.x*9.,q.y*14.+time*5.)); float e=smoothstep(0.,.25,q.x)*smoothstep(1.,.75,q.x);
          gl_FragColor=vec4(vec3(.86,.80,.84),e*(.22+.5*a)*smoothstep(0.,.1,q.y)); }`,
    });
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 1 : -1;
      const fall = new Mesh(new PlaneGeometry(3 + rand() * 3, 62), this.falls);
      fall.position.set(side * (31 + rand() * 7), 20, 4 - i * 27);
      fall.rotation.y = -side * 0.8;
      s.add(fall);
    }

    for (const b of hall.buds) {
      const petals: Mesh[] = [];
      const group = new Group();
      group.position.copy(b.box.pos);
      for (let i = 0; i < 6; i++) {
        const petal = new Mesh(
          new SphereGeometry(1.5, 6, 5).scale(0.55, 1.2, 0.2).translate(0, 1.3, 0),
          shell,
        );
        petal.rotation.set(0, (i / 6) * Math.PI * 2, 0, "YXZ");
        petals.push(petal);
        group.add(petal);
      }
      const core = new Mesh(
        new SphereGeometry(0.9, 10, 8),
        new MeshBasicMaterial({ color: "#ffd277", fog: false }),
      );
      const light = new PointLight("#ffc065", 0, 60, 1.6);
      const stem = new Mesh(new CylinderGeometry(0.3, 0.7, 34, 6), bark);
      stem.position.y = 17.5;
      group.add(core, light, stem);
      s.add(group);
      this.buds.push({ petals, light, core });
    }

    this.heart = new ShaderMaterial({
      uniforms: { time: { value: 0 }, beat: { value: 0 }, cuts: { value: 0 } },
      vertexShader: `uniform float beat; varying vec3 p, m; void main(){ p=position; m=normalize(normalMatrix*normal);
        vec3 a=position*(1.+beat*.055*(1.+.5*sin(position.y*.8)));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(a,1.); }`,
      fragmentShader: `uniform float time, beat, cuts; varying vec3 p, m; ${NOISE}
        void main(){ vec2 u=vec2(atan(p.x,p.z)*2.6,p.y*.55); u+=n(u*1.3)*1.2;
          float vein=smoothstep(.06,.0,abs(n(u)-.5))+.6*smoothstep(.045,.0,abs(n(u*2.1+7.)-.5));
          vec3 c=mix(vec3(.36,.13,.14),vec3(.72,.36,.33),.5+.5*m.y);
          float core=exp(-dot(p.xy,p.xy)*.045);
          c+=vec3(1.,.60,.22)*(vein*(.55+beat*.9)+core*(.5+.6*beat));
          c*=1.-cuts*.16; gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    });
    const shape = new SphereGeometry(5.6, 36, 28);
    const pos = shape.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const down = Math.max(0, -v.y / 5.6);
      const narrow = 1 - down * down * 0.62;
      const lobe = v.y > 0 ? 1 + 0.2 * Math.abs(v.x / 5.6) : 1;
      pos.setXYZ(i, v.x * narrow * 1.12, v.y * (v.y < 0 ? 1.4 : 1) * lobe, v.z * narrow * 0.85);
    }
    shape.computeVertexNormals();
    this.heartMesh = new Mesh(shape, this.heart);
    this.heartMesh.position.copy(HEART);
    s.add(this.heartMesh);
    this.heartLight.position.set(HEART.x, 9, HEART.z + 9);
    const flesh = new MeshStandardMaterial({ color: "#8d5450", flatShading: true, roughness: 0.7 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const root = new Mesh(new CylinderGeometry(1.5, 0.8, 46, 7), flesh);
      const from = new Vector3(HEART.x + Math.cos(a) * 2.6, HEART.y + 4, HEART.z + Math.sin(a) * 2);
      const to = new Vector3(Math.cos(a) * 34, 46, HEART.z + Math.sin(a) * 24);
      root.scale.y = from.distanceTo(to) / 46;
      root.position.copy(from).lerp(to, 0.5);
      root.quaternion.setFromUnitVectors(UP, to.sub(from).normalize());
      s.add(root);
    }

    const dust = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++)
      dust.set([(rand() - 0.5) * 80, rand() * 34 - 2, 24 - rand() * 270], i * 3);
    this.pollen = new Points(
      new BufferGeometry().setAttribute("position", new BufferAttribute(dust, 3)),
      new PointsMaterial({
        map: glow(),
        color: "#ffc46b",
        size: 0.5,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    s.add(this.pollen);

    const drift = new MeshStandardMaterial({ color: "#54433c", flatShading: true, roughness: 1 });
    this.spirits = hall.spirits.map((x) => new SpiritLook(x, drift, shell, bronze));
    for (const x of this.spirits) s.add(x.root);
    this.hunters = new HunterLook(s, hall);
    this.shots = new InstancedMesh(
      new SphereGeometry(0.42, 8, 6),
      new MeshBasicMaterial({ color: "#ffd9a0", fog: false }),
      24,
    );
    this.shots.frustumCulled = false;
    this.cable = new Mesh(
      new CylinderGeometry(0.05, 0.05, 1, 5),
      new MeshStandardMaterial({ color: "#14181c" }),
    );
    this.cable.visible = false;
    s.add(this.shots, this.cable, this.wood.mesh, this.splash.mesh);
    for (let i = 0; i < 4; i++) {
      const ring = new Mesh(
        new RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          color: GOLD,
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        }),
      );
      ring.visible = false;
      this.rings.push(ring);
      s.add(ring);
    }
    this.resize();
    window.addEventListener("resize", () => this.resize());
  }

  private resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  strike(at: Vector3, hit: boolean, heavy: boolean) {
    this.hunters.strike();
    if (!hit) return;
    this.wood.burst(at, heavy ? 12 : 5, heavy ? 11 : 7, 0.08, 0.3);
    this.chase.bump(heavy ? 0.5 : 0.26, 0.7);
  }
  haul(at: Vector3, caught: boolean) {
    this.hunters.strike();
    this.wood.burst(at, caught ? 12 : 4, 9, 0.11, 0.4);
    if (caught) this.chase.bump(0.5);
  }
  burst(at: Vector3, count: number) {
    this.wood.burst(at, count, 8, 0.13, 0.5);
  }
  land(at: Vector3) {
    this.splash.burst(at, 50, 13, 0.3, 3);
    this.chase.bump(0.85);
  }
  rumble(amount: number) {
    this.chase.bump(amount, 0.8);
  }

  draw(hall: Inside, me: Fighter, look: Vector3, dt: number, time: number) {
    for (const s of this.spirits) s.draw(dt, time);
    this.hunters.draw(hall, me, look, this.camera.position, dt, time);
    for (const [i, b] of this.buds.entries()) {
      const open = hall.buds[i].open ? 1 : 0;
      for (const p of b.petals)
        p.rotation.x += (0.12 + open * 1.25 - p.rotation.x) * (1 - Math.exp(-3 * dt));
      b.light.intensity += (open * 700 - b.light.intensity) * (1 - Math.exp(-3 * dt));
      b.core.visible = open > 0;
      b.core.scale.setScalar(1 + Math.sin(time * 4) * 0.12);
    }
    const beat =
      Math.max(0, Math.sin(time * 2.4)) ** 6 + 0.5 * Math.max(0, Math.sin(time * 2.4 - 0.9)) ** 8;
    this.heart.uniforms.beat.value = beat;
    this.heart.uniforms.cuts.value = hall.cuts;
    this.heartMesh.rotation.z = Math.sin(time * 0.7) * 0.03 - hall.lean * 0.7;
    this.heartLight.intensity = 700 + beat * 900;
    for (const m of [this.membrane, this.water]) m.uniforms.eyeAt.value.copy(this.camera.position);
    for (const m of [this.membrane, this.water, this.falls, this.heart])
      m.uniforms.time.value = time;
    this.pollen.position.set(
      Math.sin(time * 0.13) * 3 + hall.lean * 20,
      Math.sin(time * 0.2) * 1.5,
      0,
    );
    let n = 0;
    for (const shot of hall.shots.slice(0, 24)) {
      o.position.copy(shot.pos);
      o.rotation.set(0, 0, 0);
      o.scale.setScalar(1 + Math.sin(time * 20) * 0.15);
      o.updateMatrix();
      this.shots.setMatrixAt(n++, o.matrix);
    }
    this.shots.count = n;
    this.shots.instanceMatrix.needsUpdate = true;
    for (const [i, mesh] of this.rings.entries()) {
      const r = hall.rings[i];
      mesh.visible = !!r;
      if (!r) continue;
      mesh.position.copy(r.at);
      mesh.position.y += 0.25;
      mesh.scale.set(r.radius, 1, r.radius);
      (mesh.material as MeshBasicMaterial).opacity = 1 - (r.radius / r.max) ** 3;
    }
    const h = me.hook;
    this.cable.visible = !!h;
    if (h) {
      const hand = this.hunters.lance.localToWorld(v.set(0, 1.1, 0));
      const at = h.box.toWorld(h.local, w);
      const flown = h.flight > 0 ? 1 - h.flight / Math.max(0.01, h.length / T.hook.speed) : 1;
      at.lerpVectors(hand, at.clone(), Math.max(0.02, flown));
      this.cable.position.copy(hand).add(at).multiplyScalar(0.5);
      at.sub(hand);
      const d = at.length();
      this.cable.scale.y = d;
      this.cable.quaternion.setFromUnitVectors(UP, at.divideScalar(d || 1));
    }
    this.wood.update(dt);
    this.splash.update(dt);
    this.chase.roll = hall.lean * 0.75;
    this.chase.follow(hall, me, look, dt);
    this.sun.target.position.copy(me.pos);
    this.sun.position.copy(me.pos).add(w.set(-22, 62, -30));
    this.sun.castShadow = this.quality.shadows;
    this.renderer.render(this.scene, this.camera);
  }
}
