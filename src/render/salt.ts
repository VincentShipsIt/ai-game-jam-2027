import { Box3, InstancedMesh, Matrix4, Quaternion, type Scene, Sphere, Vector3 } from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { LANDING, type Salt, TILE, type Tile } from "../sim/salt";
import { T } from "../sim/tuning";
import { halite } from "./look/halite";
import { SaltDust } from "./look/saltDust";
import { saltworks } from "./look/saltworks";

const wide = (TILE.hx * 2) / 3,
  long = (TILE.hz * 2) / 3;
const at = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const axis = new Vector3();
const m = new Matrix4();

/** One batch of nine independently moving shards per tile. The hole is open until the sim restores it. */
export class SaltFloor {
  private readonly shards: InstancedMesh;
  private readonly tiles: Tile[];
  private readonly salts: number[];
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
  ) {
    this.drips = saltworks(scene, salt, detail);
    this.tiles = salt.tiles.filter((t): t is Tile => !!t);
    this.dust = new SaltDust(scene, detail);
    this.previous = this.tiles.map(() => ({ wear: -1, gone: 0 }));
    const count = this.tiles.length * 9;
    this.salts = Array.from({ length: count }, random(31));
    this.stone = halite(detail, count);
    this.shards = new InstancedMesh(this.stone.geometry, this.stone.material, count);
    // Bound the whole flight once, including the lowest visible splash.
    const box = new Box3();
    for (const tile of this.tiles) {
      box.expandByPoint(at.set(tile.x, salt.top, tile.z));
      box.expandByPoint(at.set(tile.x, waterY, tile.z));
    }
    this.shards.boundingSphere = box.expandByScalar(TILE.hx + 1).getBoundingSphere(new Sphere());
    this.shards.receiveShadow = true;
    scene.add(this.shards);
    for (let i = 0; i < count; i++) {
      const tile = this.tiles[Math.floor(i / 9)];
      this.stone.bed.setXY(
        i,
        tile.x / wide + (i % 3) - 1,
        (tile.z - LANDING.z) / long + (Math.floor(i / 3) % 3) - 1,
      );
    }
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
      foot.y === LANDING.top &&
      time > this.lastStep + 0.096 &&
      under.crack > 0 &&
      Math.hypot(me.vel.x, me.vel.z) > T.fighter.quiet + 1
    ) {
      this.lastStep = time;
      this.dust.burst(time, foot.x, foot.y + 0.035, foot.z, 7, 0.21, 2.4);
    }
    let dirty = false;
    for (let j = 0; j < this.tiles.length; j++) {
      const tile = this.tiles[j];
      const elapsed = T.inside.salt.back - tile.gone;
      const falls = tile.gone > 0 && elapsed < 1.5;
      const growing = tile.gone > 0 && !falls;
      const hidden = growing && tile.gone > 2;
      const wear = growing ? 0 : tile.crack;
      const warning = tile.giving > 0;
      const last = this.previous[j];
      if (hidden && last.gone > 2 && last.wear === 0) continue;
      if (!warning && !falls && !growing && last.gone === 0 && last.wear === wear) continue;
      dirty = true;
      if (falls && last.gone === 0)
        this.dust.burst(time, tile.x, LANDING.top, tile.z, 53, 1.96, 6.1);
      else if (warning && last.wear < 1)
        this.dust.burst(time, tile.x, LANDING.top, tile.z, 25, 1.68, 3.8);
      else if (wear - last.wear > 0.29 && last.wear >= 0)
        this.dust.burst(time, tile.x, LANDING.top, tile.z, 19, 1.38, 3.5);
      const before = T.inside.salt.back - last.gone;
      last.wear = wear;
      last.gone = tile.gone;
      for (let k = 0; k < 9; k++) {
        const i = j * 9 + k,
          odd = this.salts[i];
        const dx = (k % 3) - 1,
          dz = Math.floor(k / 3) - 1;
        // The middle crystal only fills the last opening when its neighbours almost meet.
        const span = k === 4 ? 0.23 : 1.28 + 0.3 * Math.abs(dx * dz) + 0.39 * odd;
        const grow = growing ? Math.max(0, 1 - tile.gone / span) : 1;
        if (!grow) {
          this.shards.setMatrixAt(i, m.makeScale(0, 0, 0));
          continue;
        }
        const shake = warning ? Math.sin(time * 53 + odd * 40) : 0;
        const gap = 0.016 + 0.28 * wear;
        const gravity = 9 + odd * 8;
        const drop = falls ? gravity * elapsed * elapsed : 0;
        // Crystals spread along the lip before extending towards the middle.
        const along = Math.sqrt(grow);
        const acrossX = dz === 0 ? grow : Math.sqrt(along);
        const acrossZ = dz === 0 && dx !== 0 ? Math.sqrt(along) : grow;
        at.set(
          tile.x + dx * wide * (1.5 - 0.5 * acrossX) + shake * 0.054,
          LANDING.top - wear * 0.13 * odd - drop + shake * 0.096 - (1 - grow) * 0.45,
          tile.z + dz * long * (1.5 - 0.5 * acrossZ),
        );
        if (
          falls &&
          drop >= LANDING.top - this.waterY &&
          gravity * before * before < LANDING.top - this.waterY
        )
          this.dust.burst(time, at.x, this.waterY + 0.1, at.z, 11, 0.59, 8);
        size.set((wide - gap) * acrossX, 1.1 * along, (long - gap) * acrossZ);
        axis.set(odd - 0.5, 0, this.salts[(i + 7) % this.salts.length] - 0.5).normalize();
        turn.setFromAxisAngle(axis, wear * 0.063 + shake * 0.112 + (falls ? elapsed * 1.6 : 0));
        this.shards.setMatrixAt(i, m.compose(at, turn, size));
        this.stone.bed
          .setZ(i, wear)
          .setW(i, warning ? 0.75 + 0.25 * Math.sin(time * 24) : grow - 1);
      }
    }
    this.dust.draw(time);
    if (dirty) this.shards.instanceMatrix.needsUpdate = this.stone.bed.needsUpdate = true;
  }
}
