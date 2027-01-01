import {
  BoxGeometry,
  Color,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  type Scene,
  Vector3,
} from "three";
import { random } from "../sim/boxes";
import { type Salt, TILE } from "../sim/salt";
import { T } from "../sim/tuning";

/** Each tile is three by three shards, so cracks are real gaps and not a picture of them. */
const SIDE = 3;
const THICK = 1.1;
const WHOLE = new Color("#f4f1ea");
const WORN = new Color("#9aa4b3");
const at = new Vector3();
const size = new Vector3();
const turn = new Quaternion();
const axis = new Vector3();
const m = new Matrix4();
const tint = new Color();

/** The salt terrace: shards that drift apart as a tile wears down, shake, fall and grow back. */
export class SaltFloor {
  private readonly shards: InstancedMesh;
  private readonly salts: number[];
  constructor(
    scene: Scene,
    private readonly salt: Salt,
  ) {
    const count = salt.tiles.length * SIDE * SIDE;
    const rand = random(31);
    this.salts = Array.from({ length: count }, rand);
    this.shards = new InstancedMesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({ roughness: 0.75 }),
      count,
    );
    this.shards.frustumCulled = false;
    this.shards.receiveShadow = true;
    scene.add(this.shards);
  }
  draw(time: number) {
    const S = T.inside.salt;
    let i = 0;
    for (const tile of this.salt.tiles)
      for (let k = 0; k < SIDE * SIDE; k++, i++) {
        const odd = this.salts[i];
        const fallen = tile && tile.gone > 0 ? S.back - tile.gone : 0;
        const grown = tile && tile.gone > 0 ? Math.max(0, 1 - tile.gone) : 1;
        if (!tile || (fallen > 1.5 && grown === 0)) {
          this.shards.setMatrixAt(i, m.makeScale(0, 0, 0));
          continue;
        }
        const { crack } = tile;
        const falls = fallen > 0 && fallen <= 1.5;
        const shake = tile.giving > 0 ? Math.sin(time * 70 + odd * 40) * 0.07 : 0;
        const wide = (TILE.hx * 2) / SIDE;
        const long = (TILE.hz * 2) / SIDE;
        at.set(
          tile.x + ((k % SIDE) - 1) * wide + shake,
          this.salt.top -
            THICK / 2 -
            crack * odd * 0.16 -
            (falls ? (9 + odd * 8) * fallen * fallen : 0),
          tile.z + (Math.floor(k / SIDE) - 1) * long,
        );
        const whole = falls ? 1 : grown;
        const gap = 0.03 + (falls ? 0.34 : crack * 0.34);
        size.set((wide - gap) * whole, THICK, (long - gap) * whole);
        axis.set(odd - 0.5, 0, this.salts[(i + 7) % this.salts.length] - 0.5).normalize();
        turn.setFromAxisAngle(axis, (grown < 1 ? 0 : crack * 0.07) + (falls ? fallen * 1.6 : 0));
        this.shards.setMatrixAt(i, m.compose(at, turn, size));
        this.shards.setColorAt(
          i,
          tint.lerpColors(WHOLE, WORN, grown < 1 ? 0 : crack).multiplyScalar(0.9 + odd * 0.1),
        );
      }
    this.shards.instanceMatrix.needsUpdate = true;
    if (this.shards.instanceColor) this.shards.instanceColor.needsUpdate = true;
  }
}
