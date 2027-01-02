import {
  Box3,
  type BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  type Scene,
  type ShaderMaterial,
  Sphere,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import type { Inside } from "../sim/inside";
import { type Salt, TILE, type Tile } from "../sim/salt";
import { T } from "../sim/tuning";
import { halite } from "./look/halite";
import { saltRelief } from "./look/saltBed";
import { saltBloom } from "./look/saltBloom";
import { fracture, pan } from "./look/saltCuts";
import { SaltDust } from "./look/saltDust";
import { saltworks, saltworksShapes } from "./look/saltworks";
import { geometryOf } from "./look/sculpt";
import type { Made } from "./steps";

const at = new Vector3();
const m = new Matrix4();
const CRUST = 1.94;

/** `detail` is off in the light picture, which gets a coarser floor. */
export function* saltShapes({ salt, floors }: Inside, detail: boolean) {
  const works = yield* saltworksShapes(salt!, detail);
  const relief = yield* saltRelief(floors, detail);
  const whole = pan(detail);
  const cuts = [];
  for (let i = 0; i < 4; i++) {
    yield;
    cuts.push(fracture(i, detail));
  }
  return { works, relief, whole, cuts };
}

/** Draw only the populated batches. The intact surface needs neither fragments nor joints. */
class Batch {
  private readonly state;
  readonly mesh;
  constructor(
    scene: Scene,
    bounds: Sphere,
    count: number,
    geometry: BufferGeometry,
    material: Material,
    readonly phasing: number[] = [],
  ) {
    this.state = new InstancedBufferAttribute(new Float32Array(count * 4), 4);
    geometry.setAttribute("state", this.state);
    this.mesh = new InstancedMesh(geometry, material, count);
    this.mesh.boundingSphere = bounds;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);
  }
  put(tile: Tile, y: number, wear = 0, shake = 0, fall = 0, turn = 0) {
    const i = this.mesh.count++;
    this.mesh.setMatrixAt(i, m.makeTranslation(tile.x, y, tile.z));
    this.state.setXYZW(i, wear, shake, fall, turn);
  }
}
export class SaltFloor {
  private readonly whole;
  private readonly bloom;
  private readonly cracks: Batch[] = [];
  private readonly batches: Batch[];
  private readonly tiles: Tile[];
  private readonly turns: number[];
  private readonly drips;
  private readonly dust;
  private readonly previous;
  private lastStep = 0;
  private readonly stone: ReturnType<typeof halite>;
  constructor(
    scene: Scene,
    private readonly salt: Salt,
    detail: boolean,
    private readonly waterY: number,
    shapes: Made<typeof saltShapes>,
    water: ShaderMaterial,
  ) {
    this.drips = saltworks(scene, shapes.works);
    this.tiles = salt.tiles.filter((t): t is Tile => !!t);
    this.dust = new SaltDust(scene, detail);
    this.previous = this.tiles.map(() => ({ wear: -1, gone: 0 }));
    const count = this.tiles.length;
    this.turns = Array.from({ length: count }, random(31)).map((t) => Math.floor(t * 32));
    this.stone = halite(detail, shapes.relief, water);
    // Bound the whole flight once, including the lowest visible splash.
    const box = new Box3();
    for (const tile of this.tiles) {
      box.expandByPoint(at.set(tile.x, salt.top, tile.z));
      box.expandByPoint(at.set(tile.x, waterY, tile.z));
    }
    const bounds = box.expandByScalar(TILE.hx + 1).getBoundingSphere(new Sphere());
    this.whole = new Batch(scene, bounds, count, geometryOf(shapes.whole), this.stone.material);
    for (const { shape, phasing } of shapes.cuts)
      this.cracks.push(
        new Batch(scene, bounds, count, geometryOf(shape), this.stone.material, phasing),
      );
    const film = saltBloom(this.stone.falling);
    this.bloom = new Batch(scene, bounds, count, film.geometry, film.material);
    this.batches = [this.whole, ...this.cracks, this.bloom];
  }

  draw(time: number, me: Fighter, falling: boolean) {
    this.drips.value = time;
    this.stone.falling.set(me.pos.x, me.pos.y + 1, me.pos.z, falling ? 1 : 0);
    const foot = me.pos;
    const under = this.salt.at(foot.x, foot.z);
    if (
      under &&
      !under.gone &&
      me.state === "ground" &&
      foot.y === this.salt.top &&
      time > this.lastStep + 0.096 &&
      under.crack > 0 &&
      Math.hypot(me.vel.x, me.vel.z) > T.fighter.quiet + 1
    ) {
      this.lastStep = time;
      this.dust.burst(time, foot.x, foot.y + 0.035, foot.z, 7, 0.21, 2.4);
    }
    const top = this.salt.top;
    for (let i = 0; i < this.batches.length; i++) this.batches[i].mesh.count = 0;
    for (let j = 0; j < this.tiles.length; j++) {
      const tile = this.tiles[j],
        last = this.previous[j];
      const elapsed = T.inside.salt.back - tile.gone;
      const before = T.inside.salt.back - last.gone;
      if (tile.gone > 0 && elapsed < 1.5 && !last.gone)
        this.dust.burst(time, tile.x, top, tile.z, 53, 1.96, 6.1);
      else if (tile.giving > 0 && last.wear < 1)
        this.dust.burst(time, tile.x, top, tile.z, 25, 1.68, 3.8);
      else if (tile.crack - last.wear > 0.29 && last.wear >= 0 && !tile.gone)
        this.dust.burst(time, tile.x, top, tile.z, 19, 1.38, 3.5);
      last.wear = tile.crack;
      last.gone = tile.gone;
      if (tile.gone > 0 && elapsed >= 1.5) {
        if (tile.gone < CRUST) this.bloom.put(tile, top, 1 - tile.gone / CRUST);
        continue;
      }
      if (!tile.crack) {
        this.whole.put(tile, top);
        continue;
      }
      const pattern = this.turns[j];
      const cut = this.cracks[pattern % 4];
      const flash = tile.giving > 0 ? 0.75 + 0.25 * Math.sin(time * 24) : 0;
      cut.put(tile, top, tile.crack, flash, tile.gone ? elapsed : 0, Math.floor(pattern / 4));
      if (tile.gone)
        for (let k = 0; k < cut.phasing.length; k++) {
          const gravity = 9 + cut.phasing[k] * 8;
          if (
            gravity * elapsed * elapsed >= top - this.waterY &&
            gravity * before * before < top - this.waterY
          )
            this.dust.burst(time, tile.x, this.waterY + 0.1, tile.z, 11, 1.86, 8);
        }
    }
    this.dust.draw(time);
    for (let i = 0; i < this.batches.length; i++) {
      const mesh = this.batches[i].mesh;
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.geometry.attributes.state.needsUpdate = true;
      }
    }
  }
}
