import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  type CanvasTexture,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Points,
  PointsMaterial,
  type Scene,
  SphereGeometry,
  type Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Fighter } from "../sim/fighter";
import type { World } from "../sim/world";
import { GOLD, glow } from "./shapes";

const o = new Object3D();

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

/** The player's hunter and the company around them. */
export class HunterLook {
  /** The cable leaves from the tip of this lance. */
  readonly lance = new Group();
  private readonly coats: InstancedMesh;
  private readonly heads: InstancedMesh;
  private readonly poles: InstancedMesh;
  private readonly lanterns: Points;
  private readonly hero = new Group();
  private readonly legs: Mesh[] = [];
  private readonly lamp = new PointLight("#ffb84d", 9, 14, 1.8);
  private stride = 0;
  private swing = 0;

  constructor(scene: Scene, world: Pick<World, "fighters">) {
    const count = world.fighters.length;
    const coat = new MeshStandardMaterial({ color: "#27394c", flatShading: true, roughness: 0.9 });
    const skin = new MeshStandardMaterial({ color: "#1b2026", flatShading: true });
    this.coats = new InstancedMesh(soldier(), coat, count);
    this.heads = new InstancedMesh(new SphereGeometry(0.21, 7, 6), skin, count);
    this.poles = new InstancedMesh(new CylinderGeometry(0.035, 0.035, 2.7, 4), skin, count);
    for (const m of [this.coats, this.heads, this.poles]) {
      m.frustumCulled = false;
      m.castShadow = true;
      scene.add(m);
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
    scene.add(this.lanterns);

    this.buildHero(scene, coat, skin, halo);
  }

  private buildHero(
    scene: Scene,
    coat: MeshStandardMaterial,
    skin: MeshStandardMaterial,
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
    const collar = new Mesh(
      new CylinderGeometry(0.07, 0.07, 0.22, 6),
      new MeshStandardMaterial({ color: GOLD, flatShading: true, roughness: 0.4, metalness: 0.55 }),
    );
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
    scene.add(this.hero);
  }

  /** Start of a strike or a haul. */
  strike() {
    this.swing = 1;
  }

  draw(
    world: Pick<World, "fighters">,
    me: Fighter,
    look: Vector3,
    camera: Vector3,
    dt: number,
    time: number,
  ) {
    const lights = this.lanterns.geometry.getAttribute("position") as BufferAttribute;
    for (const [i, f] of world.fighters.entries()) {
      // Nobody may stand between the camera and the player.
      const hide = f === me || f.pos.distanceToSquared(camera) < 16;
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
    }
    for (const m of [this.coats, this.heads, this.poles]) m.instanceMatrix.needsUpdate = true;
    lights.needsUpdate = true;
    this.drawHero(me, look, dt, time);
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
}
