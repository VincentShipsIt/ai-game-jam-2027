import {
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  type Scene,
  Vector3,
} from "three";
import type { Fighter } from "../sim/fighter";
import { T } from "../sim/tuning";
import { Line } from "./line";
import { Cord } from "./look/cord";
import { UP } from "./shapes";

/** Points in the lit trail, and the seconds between two of them. */
const TRAIL = 22;
const GAP = 1 / 60;
/** Metres behind the hunter before the wake begins. */
const WAKE = 2.5;
const along = new Vector3(),
  across = new Vector3(),
  rise = new Vector3();
const o = new Object3D();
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
  /** What the cable is doing. */
  readonly line: Line;
  private readonly cord: Cord;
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
  private readonly ribbon = strokes(TRAIL - 1, 0.3);
  private since = 0;
  private hush = 0;

  constructor(scene: Scene, isInside = false) {
    this.line = new Line(isInside);
    this.cord = new Cord(scene, isInside);
    this.wind.material.color.copy(ice);
    this.sparks.material.color.copy(gold);
    this.ribbon.material.color.set("#d9b98a");
    scene.add(this.wind, this.sparks, this.ribbon);
  }

  /** Some of the line is out. */
  get isOut() {
    return this.line.isOut;
  }
  get anchor() {
    return this.line.anchor;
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

  /** Reads what the cable does now, before the body is posed. */
  follow(me: Fighter, dt: number) {
    this.line.step(me, along.copy(me.pos).setY(me.pos.y + 1), dt);
  }
  /** `from` is the one place the cable leaves the hunter, in the world. */
  draw(me: Fighter, from: Vector3, dt: number, time: number, reduced: boolean) {
    this.line.leave(from);
    this.cord.floor =
      me.state === "ground" || (me.state === "tether" && !me.hook?.hanging)
        ? me.pos.y + 0.3
        : Number.NEGATIVE_INFINITY;
    this.cord.draw(this.line, dt, time, reduced);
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

  /**
   * A faint wake shows the arc you fly freely. It begins well behind the hunter and is gone while
   * a cable is out, because then the cable is the one line that explains the flight.
   */
  trail(at: Vector3, bright: number, dt: number) {
    if (at.distanceToSquared(this.path[0]) > 900) for (const p of this.path) p.copy(at);
    this.since += dt;
    if (this.since >= GAP) {
      this.since %= GAP;
      const oldest = this.path.pop()!;
      this.path.unshift(oldest.copy(at));
    }
    this.hush = this.line.isOut ? 1 : Math.max(0, this.hush - dt * 3);
    bright *= 1 - this.hush;
    this.ribbon.count = bright > 0.02 ? this.path.length - 1 : 0;
    let behind = 0;
    for (let i = 0; i < this.ribbon.count; i++) {
      along.subVectors(this.path[i], this.path[i + 1]);
      const span = along.length();
      const open = Math.min(1, Math.max(0, (behind - WAKE) / WAKE));
      behind += span;
      const width = 0.05 * bright * open * (1 - i / this.ribbon.count);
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
    this.wind.material.opacity = 0.48 * rush * (1 - 0.5 * this.hush);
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
