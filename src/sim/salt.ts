import { T } from "./tuning";

export interface Tile {
  x: number;
  z: number;
  /** 0 is whole. At 1 it gives way. */
  crack: number;
  /** Seconds until it drops, once it gives way. */
  giving: number;
  /** Seconds until it has grown back. Above zero there is only a hole. */
  gone: number;
}

/** Half a tile. Eight tiles wide and ten long fill the terrace. */
export const TILE = { hx: 2.125, hz: 2.1 };
/** The rock where the way starts. It is part of the grid, so no salt lies under it. */
export const LANDING = { x: 0, z: -99.2, hx: 8.5, hz: 4.2, top: 6 };
const COLUMNS = 8;
const ROWS = 10;
const LEFT = -17;
const FRONT = -95;

/** Breakpalm's salt terrace. Running cracks it, and what is cracked breaks under a hard landing. */
export class Salt {
  readonly top = LANDING.top;
  readonly tiles: (Tile | null)[] = [];
  /** Tiles that dropped in this step. */
  dropped: Tile[] = [];
  constructor() {
    for (let row = 0; row < ROWS; row++)
      for (let column = 0; column < COLUMNS; column++) {
        const x = LEFT + (column * 2 + 1) * TILE.hx;
        const z = FRONT - (row * 2 + 1) * TILE.hz;
        const rock = Math.abs(x - LANDING.x) < LANDING.hx && Math.abs(z - LANDING.z) < LANDING.hz;
        this.tiles.push(rock ? null : { x, z, crack: 0, giving: 0, gone: 0 });
      }
  }
  /** The tile at a place, also when it is only a hole now. */
  at(x: number, z: number): Tile | null {
    const column = Math.floor((x - LEFT) / (TILE.hx * 2));
    const row = Math.floor((FRONT - z) / (TILE.hz * 2));
    if (column < 0 || column >= COLUMNS || row < 0 || row >= ROWS) return null;
    return this.tiles[row * COLUMNS + column];
  }
  holds(x: number, z: number) {
    return this.at(x, z)?.gone === 0;
  }
  /** Weight on a tile. Running wears it down and leaves time to get off; a hard landing does not. */
  press(x: number, z: number, amount: number, isHard = false) {
    const tile = this.at(x, z);
    if (!tile || tile.gone > 0) return;
    const whole = tile.crack < 1;
    tile.crack = Math.min(1, tile.crack + amount);
    if (tile.crack < 1) return;
    if (isHard) this.drop(tile);
    else if (whole) tile.giving = T.inside.salt.give;
  }
  private drop(tile: Tile) {
    tile.gone = T.inside.salt.back;
    tile.giving = 0;
    this.dropped.push(tile);
  }
  step(dt: number) {
    const S = T.inside.salt;
    this.dropped = [];
    for (const tile of this.tiles) {
      if (!tile) continue;
      if (tile.gone > 0) {
        tile.gone = Math.max(0, tile.gone - dt);
        if (tile.gone === 0) tile.crack = 0;
      } else if (tile.giving > 0) {
        tile.giving -= dt;
        if (tile.giving <= 0) this.drop(tile);
      } else tile.crack = Math.max(0, tile.crack - S.heal * dt);
    }
  }
}
