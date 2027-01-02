import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  type Scene,
  Vector3,
} from "three";
import type { Fighter, Hook } from "../sim/fighter";
import { T } from "../sim/tuning";
import { UP } from "./shapes";

const segments = 20;
/** Points in the lit trail, and the seconds between two of them. */
const TRAIL = 22;
const GAP = 1 / 60;
const hand = new Vector3(),
  along = new Vector3(),
  across = new Vector3(),
  rise = new Vector3();
const last = new Vector3(),
  point = new Vector3(),
  o = new Object3D();
const ice = new Color("#cef4ff"),
  gold = new Color("#ffb44c").multiplyScalar(3);

function strokes(capacity: number, opacity: number) {
  const mesh = new InstancedMesh(
    new OctahedronGeometry(),
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      opacity,
    }),
    capacity,
  );
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  return mesh;
}

/** All the moving marks around one hunter, both on shore and inside. */
export class Cable {
  private readonly line = new InstancedMesh(
    new CylinderGeometry(0.052, 0.052, 1, 5),
    new MeshStandardMaterial({ color: "#162233", roughness: 0.38, emissive: "#101622" }),
    segments,
  );
  private readonly tip = new Mesh(
    new ConeGeometry(0.26, 1.2, 4),
    new MeshStandardMaterial({ color: "#d7dee0", metalness: 0.7, roughness: 0.3 }),
  );
  readonly anchor = new Vector3();
  private caught: Hook | null = null;
  private slack = 0;
  private tight = 0;
  private readonly wind = strokes(18, 0.42);
  private distance = 0;
  private readonly sparks = strokes(48, 0.94);
  private readonly flecks = Array.from({ length: this.sparks.instanceMatrix.count }, () => ({
    p: new Vector3(),
    v: new Vector3(),
    life: 0,
    size: 0,
  }));
  private next = 0;
  /** Where the lantern was, newest first. */
  private readonly path = Array.from({ length: TRAIL }, () => new Vector3());
  private readonly ribbon = strokes(TRAIL - 1, 0.85);
  private since = 0;

  constructor(scene: Scene) {
    this.line.frustumCulled = false;
    this.line.instanceMatrix.setUsage(DynamicDrawUsage);
    this.line.count = 0;
    this.tip.visible = false;
    this.wind.material.color.copy(ice);
    this.sparks.material.color.copy(gold);
    this.ribbon.material.color.copy(gold);
    scene.add(this.line, this.tip, this.wind, this.sparks, this.ribbon);
  }

  /** Some of the line is out. */
  get isOut() {
    return this.returning;
  }
  /** The line still comes back to the drum. */
  private get returning() {
    return !!this.caught || this.slack > 0;
  }

  scrape(at: Vector3, velocity: Vector3, bite = false) {
    for (let i = 0; i < (bite ? 22 : 6); i++) {
      const spark = this.flecks[this.next++ % this.flecks.length];
      spark.p.copy(at);
      spark.v
        .randomDirection()
        .multiplyScalar((bite ? 16 : 4) * (0.5 + Math.random()))
        .addScaledVector(velocity, bite ? 9 : -0.32);
      spark.v.y += 3;
      spark.life = 0.13 + Math.random() * 0.16;
      spark.size = (bite ? 0.085 : 0.035) * (0.45 + Math.random());
    }
  }

  draw(me: Fighter, drum: Object3D, dt: number, time: number, reduced: boolean) {
    this.rope(me, drum, dt, time);
    this.streaks(me, dt, reduced);
    let count = 0;
    for (const f of this.flecks) {
      if (f.life <= 0) continue;
      f.life -= dt;
      f.v.y -= 28 * dt;
      f.p.addScaledVector(f.v, dt);
      const width = f.size * Math.min(1, Math.max(0, f.life * 8));
      o.position.copy(f.p);
      o.scale.set(width, width * 5, width);
      o.quaternion.setFromUnitVectors(UP, along.copy(f.v).normalize());
      o.updateMatrix();
      this.sparks.setMatrixAt(count++, o.matrix);
    }
    this.sparks.count = count;
    if (count) this.sparks.instanceMatrix.needsUpdate = true;
  }

  private rope(me: Fighter, drum: Object3D, dt: number, time: number) {
    const hook = me.hook;
    this.tip.visible = !!hook;
    if (!hook && !this.returning) {
      this.line.count = 0;
      return;
    }
    drum.localToWorld(hand.set(0, 0, 0));
    let whip = 0;
    if (hook) {
      this.slack = 0;
      hook.box.toWorld(hook.local, this.anchor);
      if (hook.flight > 0) {
        const flown = Math.max(
          0.02,
          1 - (hook.flight * T.hook.speed) / Math.max(0.01, hook.length),
        );
        this.anchor.lerp(hand, 1 - flown);
        whip = Math.sin(Math.PI * flown) * 1.25;
      } else if (this.caught !== hook) {
        this.tight = 1;
        this.scrape(this.anchor, along.subVectors(hand, this.anchor).normalize(), true);
      }
      this.caught = hook.flight > 0 ? null : hook;
      this.tip.position.copy(this.anchor);
    } else {
      if (this.caught) this.slack = me.state === "air" ? 1 : 0;
      this.caught = null;
      this.slack = Math.max(0, this.slack - dt * 6.5);
      if (!this.slack) {
        this.line.count = 0;
        return;
      }
    }
    const length = along.subVectors(this.anchor, hand).length();
    along.divideScalar(length || 1);
    across.set(along.z, 0, -along.x).normalize();
    this.tip.quaternion.setFromUnitVectors(UP, along);
    this.tight = Math.max(0, this.tight - dt * 6);
    // A wave runs out from the hand. Both ends are fixed until the hook lets go.
    const extent = hook ? 1 : this.slack;
    const wave =
      Math.min(1, length / 12) *
      (hook ? whip + this.tight * 0.26 + 0.022 + me.strain * 0.04 : 1 - extent);
    last.copy(hand);
    for (let i = 1; i <= segments; i++) {
      const u = i / segments;
      const bow = Math.sin(Math.PI * u);
      point
        .lerpVectors(hand, this.anchor, u * extent)
        .addScaledVector(across, bow * wave * Math.sin(u * 10 - time * 32));
      point.y -= bow * (whip * 0.75 + (1 - extent) * 3);
      o.position.lerpVectors(last, point, 0.5);
      const span = along.subVectors(point, last).length();
      o.quaternion.setFromUnitVectors(UP, along.divideScalar(span || 1));
      o.scale.set(extent, span + 0.006, extent);
      o.updateMatrix();
      this.line.setMatrixAt(i - 1, o.matrix);
      last.copy(point);
    }
    this.line.count = segments;
    this.line.instanceMatrix.needsUpdate = true;
  }

  /** A line of light from the lantern shows the arc you fly. */
  trail(at: Vector3, bright: number, dt: number) {
    if (at.distanceToSquared(this.path[0]) > 900) for (const p of this.path) p.copy(at);
    this.since += dt;
    if (this.since >= GAP) {
      this.since %= GAP;
      const oldest = this.path.pop()!;
      this.path.unshift(oldest.copy(at));
    }
    this.ribbon.count = bright > 0.02 ? this.path.length - 1 : 0;
    for (let i = 0; i < this.ribbon.count; i++) {
      along.subVectors(this.path[i], this.path[i + 1]);
      const span = along.length();
      const width = 0.075 * bright * (1 - i / this.ribbon.count);
      o.position.lerpVectors(this.path[i], this.path[i + 1], 0.5);
      o.quaternion.setFromUnitVectors(UP, span ? along.divideScalar(span) : UP);
      o.scale.set(width, span * 0.62, width);
      o.updateMatrix();
      this.ribbon.setMatrixAt(i, o.matrix);
    }
    if (this.ribbon.count) this.ribbon.instanceMatrix.needsUpdate = true;
  }

  private streaks(me: Fighter, dt: number, reduced: boolean) {
    this.wind.count = 0;
    const speed = me.vel.length();
    if (reduced || speed <= T.swing.flow || me.state === "down") return;
    const rush = Math.min(1, (speed - T.swing.flow) / (T.swing.fast - T.swing.flow));
    this.distance += speed * dt;
    along.copy(me.vel).divideScalar(speed);
    if (Math.abs(along.y) > 0.99) across.set(Math.cos(me.facing), 0, -Math.sin(me.facing));
    else across.set(along.z, 0, -along.x).normalize();
    rise.crossVectors(along, across).normalize();
    o.quaternion.setFromUnitVectors(UP, along);
    this.wind.material.opacity = 0.48 * rush;
    for (let i = 0; i < this.wind.instanceMatrix.count; i++) {
      const angle = i * 2.4;
      const r = 0.86 + (i % 5) * 0.43;
      const t = (this.distance / (10 + (i % 6)) + i * 0.618) % 1;
      const taper = Math.sin(t * Math.PI);
      const width = (0.012 + 0.016 * rush) * taper;
      o.position.copy(me.pos);
      o.position.y += 1;
      o.position
        .addScaledVector(across, Math.cos(angle) * r)
        .addScaledVector(rise, Math.sin(angle) * r)
        .addScaledVector(along, 4 - t * 11);
      o.scale.set(width, taper * rush * (0.6 + (i % 4) * 0.45), width);
      o.updateMatrix();
      this.wind.setMatrixAt(this.wind.count++, o.matrix);
    }
    this.wind.instanceMatrix.needsUpdate = true;
  }
}
