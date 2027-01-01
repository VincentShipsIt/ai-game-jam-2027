import { InstancedMesh, Matrix4, Quaternion, type Scene, Vector3 } from "three";
import { random } from "../sim/boxes";
import type { Fighter } from "../sim/fighter";
import { LANDING, type Salt, TILE, type Tile } from "../sim/salt";
import { T } from "../sim/tuning";
import { halite } from "./look/halite";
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
  private readonly stone: ReturnType<typeof halite>;
  constructor(scene: Scene, salt: Salt, detail: boolean) {
    this.drips = saltworks(scene, salt, detail);
    this.tiles = salt.tiles.filter((t): t is Tile => !!t);
    const count = this.tiles.length * 9;
    this.salts = Array.from({ length: count }, random(31));
    this.stone = halite(detail, count);
    this.shards = new InstancedMesh(this.stone.geometry, this.stone.material, count);
    this.shards.frustumCulled = false;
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
    for (let j = 0; j < this.tiles.length; j++) {
      const tile = this.tiles[j];
      const elapsed = T.inside.salt.back - tile.gone;
      const falls = tile.gone > 0 && elapsed < 1.5;
      const growing = tile.gone > 0 && !falls;
      const wear = growing ? 0 : tile.crack;
      const warning = tile.giving > 0;
      for (let k = 0; k < 9; k++) {
        const i = j * 9 + k,
          odd = this.salts[i];
        const dx = (k % 3) - 1,
          dz = Math.floor(k / 3) - 1;
        const grow = growing
          ? Math.max(0, 1 - tile.gone / (0.7 + 0.45 * (Math.abs(dx) + Math.abs(dz)) + 0.2 * odd))
          : 1;
        if (!grow) {
          this.shards.setMatrixAt(i, m.makeScale(0, 0, 0));
          continue;
        }
        const shake = warning ? Math.sin(time * 53 + odd * 40) : 0;
        const gap = 0.016 + 0.28 * wear;
        const drop = falls ? (9 + odd * 8) * elapsed * elapsed : 0;
        at.set(
          tile.x + dx * wide * (1.5 - 0.5 * grow) + shake * 0.054,
          LANDING.top - wear * 0.13 * odd - drop + shake * 0.096 - (1 - grow) * 0.82,
          tile.z + dz * long * (1.5 - 0.5 * grow),
        );
        size.set((wide - gap) * grow, 1.1 * grow, (long - gap) * grow);
        axis.set(odd - 0.5, 0, this.salts[(i + 7) % this.salts.length] - 0.5).normalize();
        turn.setFromAxisAngle(axis, wear * 0.063 + shake * 0.112 + (falls ? elapsed * 1.6 : 0));
        this.shards.setMatrixAt(i, m.compose(at, turn, size));
        this.stone.bed
          .setZ(i, wear)
          .setW(i, warning ? 0.75 + 0.25 * Math.sin(time * 24) : grow - 1);
      }
    }
    this.shards.instanceMatrix.needsUpdate = this.stone.bed.needsUpdate = true;
  }
}
