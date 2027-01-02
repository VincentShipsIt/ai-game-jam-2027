import {
  AdditiveBlending,
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  FogExp2,
  HemisphereLight,
  InstancedMesh,
  type Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PointLight,
  Points,
  PointsMaterial,
  RingGeometry,
  Scene,
  type ShaderMaterial,
  SphereGeometry,
  Sprite,
  Texture,
  Vector3,
  type WebGLRenderer,
} from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { Giant } from "../sim/giant";
import { Hollow } from "../sim/hollow";
import { HEART, type Inside } from "../sim/inside";
import type { Feel } from "../sim/stages";
import type { Flow } from "../sim/world";
import { ChaseCamera, type Solid } from "./camera";
import { Debris } from "./effects";
import { HunterLook } from "./hunter";
import { clash } from "./look/clash";
import { country, drowned, dusk } from "./look/country";
import { flower, heart } from "./look/heart";
import { deposit, shaft } from "./look/hollow";
import { paint } from "./look/sculpt";
import { SpiritLook } from "./look/spirits";
import { LungLook } from "./lung";
import { picture } from "./picture";
import type { Quality } from "./quality";
import { ShaftLook } from "./shaft";
import { shaftSolid } from "./shaft-camera";
import { GOLD, glow } from "./shapes";
import { StreetLook } from "./street";

const v = new Vector3();
const w = new Vector3();
const o = new Object3D();

export class InsideView {
  readonly scene = new Scene();
  private readonly chase = new ChaseCamera();
  readonly camera = this.chase.lens;
  private readonly hunters: HunterLook;
  private readonly spirits: SpiritLook[];
  private readonly buds: ReturnType<typeof flower>[];
  private readonly pulse: ReturnType<typeof heart> | null;
  private readonly deposits: ReturnType<typeof deposit>[] = [];
  private readonly shafts: ReturnType<typeof shaft>[] = [];
  private readonly heartLight = new PointLight("#ffab5a", 900, 90, 1.7);

  private readonly water: ShaderMaterial;
  private readonly deep: Mesh;
  private readonly breathe: ReturnType<typeof country>["breathe"];

  private readonly pollen: Points;
  private readonly shots: InstancedMesh;
  private readonly rings: Mesh[] = [];
  private readonly sparks = clash(this.scene);
  private readonly ripple: ReturnType<typeof country>["ripple"];
  private readonly wood = new Debris(140, "#8c6453", 15, 1, true);
  private readonly splash = new Debris(160, "#c9c3c9", 22, 0.6);
  private readonly salt: ShaftLook | null;
  private readonly solid: Solid | null;
  private viewer: Fighter | null = null;
  /** The hunter's figure follows the moves only beside a giant that is fought with them. */
  private readonly cutter: { fighters: Fighter[]; giant: Giant } | null;
  private readonly street: StreetLook | null;
  private readonly lung: LungLook | null;
  private readonly sun = new DirectionalLight("#ffdbb0", 3.65);

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly quality: Quality,
    hall: Inside,
  ) {
    const s = this.scene;
    const rand = random(5);
    const hollow = hall instanceof Hollow ? hall : null;
    const dead = !!hollow && !hollow.living;
    s.background = dead ? drowned : dusk;
    s.fog = new FogExp2(dead ? drowned : dusk, dead ? 0.0125 : 0.0083);
    s.add(
      dead
        ? new HemisphereLight("#cfe4e8", "#42565c", 1.5)
        : new HemisphereLight("#c8bcdb", "#6583a4", 1.1),
      new AmbientLight("#7995ba", 0.31),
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

    const land = country(s, hall, !dead, hollow ? () => hollow.tide : undefined);
    this.water = land.water;
    this.ripple = land.ripple;
    this.deep = land.deep;
    this.breathe = land.breathe;
    this.salt = hall.salt && new ShaftLook(s, hall.salt, quality.shadows);
    this.solid = hall.salt && shaftSolid(hall.salt, () => this.viewer ?? hall.fighters[0]);
    this.cutter = hall.salt && {
      fighters: hall.fighters,
      giant: new Giant(),
    };
    this.street = hall.street && new StreetLook(s, hall.street);
    this.lung = hall.lung && new LungLook(s, hall.lung);
    const before = s.children.length;
    this.buds = hall.buds.map((b) => flower(s, b));
    const own = s.children[s.children.length - 1];
    this.salt?.adopt(own);
    this.pulse = hollow ? null : heart(s);
    if (this.salt) for (const o of s.children.slice(before)) if (o !== own) this.salt.elsewhere(o);
    for (const d of hollow?.deposits ?? []) this.deposits.push(deposit(s, d));
    for (const way of hollow?.shafts ?? []) {
      const light = shaft(4, 46);
      light.group.position.copy(way.at);
      s.add(light.group);
      this.shafts.push(light);
    }
    this.heartLight.position.set(HEART.x, 14, HEART.z + 3);
    const dust = new Float32Array(900 * 3);
    for (let i = 0; i < 900; i++)
      dust.set([(rand() - 0.5) * 80, rand() * 34 - 2, 24 - rand() * 270], i * 3);
    this.pollen = new Points(
      new BufferGeometry().setAttribute("position", new BufferAttribute(dust, 3)),
      new PointsMaterial({
        map: glow(),
        color: "#ffc46b",
        size: 0.32,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    );
    s.add(this.pollen);
    this.salt?.elsewhere(this.pollen);

    this.spirits = hall.spirits
      .filter((x) => !(hall.salt && x.area === 1))
      .map((x) => new SpiritLook(x));
    for (const x of this.spirits) {
      s.add(x.root);
      if (x.warning) s.add(x.warning);
      this.salt?.elsewhere(x.root);
    }
    this.hunters = new HunterLook(s, hall);
    this.shots = new InstancedMesh(
      new SphereGeometry(0.42, 8, 6),
      new MeshBasicMaterial({ color: "#ffd9a0", fog: false }),
      24,
    );
    this.shots.frustumCulled = false;
    s.add(this.shots, this.wood.mesh, this.splash.mesh);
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
    if (this.salt) {
      this.sun.castShadow = quality.shadows;
      this.salt.warm(s, () => picture(renderer, quality).render(s, this.camera, "inside"));
    }
    window.addEventListener("resize", this.resize);
  }

  /** The paint and its brush tile are also used on shore. Everything else belongs to this visit. */
  leave() {
    window.removeEventListener("resize", this.resize);
    const owned = new Set<Material>();
    this.scene.traverse((m) => {
      if (m instanceof Mesh || m instanceof Points || m instanceof Sprite) {
        for (const mat of Array.isArray(m.material) ? m.material : [m.material])
          if (mat !== paint()) owned.add(mat);
      }
      if (m instanceof Mesh || m instanceof Points) m.geometry.dispose();
      if (m instanceof InstancedMesh) m.dispose();
    });
    for (const mat of owned) {
      if ("map" in mat && mat.map instanceof Texture && mat.map !== paint().map) mat.map.dispose();
      mat.dispose();
    }
    const mirror = this.water.uniforms.image.value as Texture;
    mirror.renderTarget?.dispose();
    this.sun.shadow.dispose();
  }

  private readonly resize = () => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  };

  strike(at: Vector3, hit: boolean, heavy: boolean) {
    this.hunters.strike();
    if (!hit) return;
    // The event reports the centre of the struck box. Bring the flash to its facing surface.
    const tip = this.hunters.tip(v);
    const contact = w.copy(at).lerp(tip, Math.min(0.62, 1.56 / Math.max(0.01, tip.distanceTo(at))));
    this.sparks.strike(contact, heavy);
    this.ripple(at, heavy ? 1.25 : 0.84);
    this.wood.burst(contact, heavy ? 16 : 9, heavy ? 11 : 7, 0.11, 0.15);
    this.chase.bump(heavy ? 0.5 : 0.26, 0.7);
  }
  /** A blow of one of the moves in the shaft. */
  blow(at: Vector3, weight: number, feel: Feel) {
    const tip = this.hunters.tip(v);
    const contact = w.copy(at).lerp(tip, Math.min(0.5, 1.2 / Math.max(0.01, tip.distanceTo(at))));
    this.sparks.strike(contact, feel !== "dull" && weight > 0.4);
    if (feel === "dull") {
      this.chase.bump(0.08, 0.5);
      return;
    }
    const k = feel === "deep" ? 1 : 0.6;
    this.salt?.burst(
      contact,
      Math.round((6 + 16 * weight) * k),
      6 + 8 * weight,
      0.08 + 0.08 * weight,
    );
    this.chase.bump((0.12 + 0.6 * weight) * k, 1);
  }
  chips(at: Vector3, count: number, speed?: number, size?: number) {
    this.salt?.burst(at, count, speed, size);
  }
  arrive() {
    this.hunters.arrive();
  }
  flow(part: Flow, speed: number) {
    this.hunters.flow(part, speed);
  }
  get swung() {
    return this.chase.isSwung ? this.chase.seen : null;
  }
  haul(at: Vector3, caught: boolean) {
    this.hunters.strike();
    this.wood.burst(at, caught ? 12 : 4, 9, 0.11, 0.4);
    if (caught) this.chase.bump(0.5);
  }
  burst(at: Vector3, count: number) {
    this.wood.burst(at, count, 6, 0.075, 0.5);
  }
  land(at: Vector3) {
    this.ripple(at, 1.6);
    this.splash.burst(at, 85, 11, 0.125, 2.7);
    this.chase.bump(0.85);
  }
  rumble(amount: number) {
    this.chase.bump(amount, 0.8);
  }

  draw(hall: Inside, me: Fighter, look: Vector3, dt: number, time: number) {
    const inShaft = !!hall.salt?.owns(me);
    this.viewer = me;
    this.hunters.draw(
      inShaft && this.cutter ? this.cutter : hall,
      me,
      look,
      this.camera.position,
      dt,
      time,
    );
    const beat =
      Math.max(0, Math.sin(time * 2.4)) ** 6 + 0.5 * Math.max(0, Math.sin(time * 2.4 - 0.9)) ** 8;
    this.heartLight.intensity = this.pulse ? (365 + beat * 395) * (1 - hall.cuts / 3) : 0;
    for (const d of this.deposits) d(dt, time);
    this.street?.draw(time, dt, me.pos, this.quality.shadows);
    this.lung?.draw(time, dt);
    if (hall instanceof Hollow) {
      this.deep.position.y = hall.tide;
      for (const [i, way] of this.shafts.entries()) {
        way.group.visible = hall.shafts[i].area === hall.area;
        way.material.uniforms.time.value = time;
        way.material.uniforms.strength.value = 0.8 + hall.mercy * 0.8;
      }
    }
    this.water.uniforms.time.value = time;
    this.water.uniforms.hunter.value.copy(me.pos);
    this.water.uniforms.pulse.value = this.pulse ? (1 + 0.45 * beat) * (1 - hall.cuts / 3) : 0;

    this.pollen.position.set(Math.sin(time * 0.13) * 3, Math.sin(time * 0.2) * 1.5, 0);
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
    this.chase.follow(inShaft && this.solid ? this.solid : hall, me, look, dt);
    // Looking up at the heart can put the chase camera below a raised pool.
    // Keep the entire sight line above each terrace the camera crosses.
    const eye = this.camera.position;
    const floor = hall.floorAt(me.pos.x, me.pos.z, me.pos.y);
    this.salt?.draw(hall, me, eye, dt, time);
    if (!inShaft && (Number.isFinite(floor) || me.state === "zip")) {
      const base = me.pos.y + 1.6;
      for (let i = 1; i <= 16; i++) {
        const t = i / 16;
        v.lerpVectors(me.pos, eye, t);
        const top = hall.floorAt(v.x, v.z, Infinity);
        if (top === -Infinity) continue;
        if (top > base && t < 0.55) {
          eye.lerpVectors(me.pos, eye, (i - 1) / 16).setY(base + 0.6);
          break;
        }
        eye.y = Math.max(eye.y, base + (top + 0.48 - base) / t);
      }
    }
    for (const bud of this.buds) bud(dt, time, eye, me.pos);
    this.pulse?.(beat, hall.cuts, time, hall.outcome === "spare", eye);
    const closed = !!this.salt?.isClosed;
    if (!closed)
      this.breathe(
        this.quality.shadows,
        eye,
        me.state === "air" && !Number.isFinite(floor) ? me.pos : undefined,
      );
    this.sparks.update(dt);
    this.wood.update(dt, eye);
    this.splash.update(dt, eye);
    if (!closed) for (const s of this.spirits) s.draw(dt, time, eye, me.pos);
    this.water.uniforms.eyeAt.value.copy(this.camera.position);
    this.sun.target.position.copy(me.pos);
    this.sun.position.copy(me.pos).add(w.set(-41, 54, -24));
    this.sun.castShadow = this.quality.shadows;
    picture(this.renderer, this.quality).render(this.scene, this.camera, "inside");
  }
}
