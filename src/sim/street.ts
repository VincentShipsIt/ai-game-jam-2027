import { Vector3 } from "three";
import { Box } from "./boxes";
import { T } from "./tuning";

/** The rock where the way into the second stretch starts. */
export const LANDING = { x: 0, z: -99.2, hx: 8.5, hz: 4.2, top: 6 };
/** A square tube of house fronts. `half` is from the axle to a wall, `y` the height of the axle. */
export const TUBE = { half: 17, y: LANDING.top + 17, front: -103.4, back: -140 };
const QUARTER = Math.PI / 2;
/** A wall leaning further in than this is ground to stand on. Steeper, it only holds you in. */
const STEEP = 0.3;
/** How close to a wall the middle of a body comes. */
const BODY = 0.8;

interface Wall {
  box: Box;
  /** Which way it faces: into the street. */
  x: number;
  y: number;
}

/**
 * Keelpicker's street. Every few seconds it rolls a quarter turn, always the same way, so the wall
 * on the left of the way in becomes the floor. Who is left on the old floor slides into the gutter.
 */
export class Street {
  readonly walls: Wall[] = Array.from({ length: 4 }, () => ({
    box: new Box("front", new Vector3(TUBE.half, 1, (TUBE.front - TUBE.back) / 2)),
    x: 0,
    y: 0,
  }));
  /** They hang on the axle and stay where they are, whatever the houses do. */
  readonly lamps = [-111, -122, -133].map((z) => {
    const box = new Box("lamp", new Vector3(0.9, 1.1, 0.9));
    box.pos.set(0, TUBE.y - 1, z);
    box.remember();
    return box;
  });
  angle = 0;
  /** How many quarter turns are done. */
  turns = 0;
  /** Seconds until it turns. Below zero it is turning. */
  turnIn: number = T.inside.street.first;
  /** Radians per second. */
  private speed = 0;
  private readonly slid = new Map<Vector3, number>();

  constructor() {
    this.pose();
  }
  get isWarning() {
    return this.turnIn > 0 && this.turnIn <= T.inside.street.warn;
  }
  get isTurning() {
    return this.turnIn <= 0;
  }
  /** The wall that is the floor after the next turn. */
  get coming() {
    return (this.turns + 1) % 4;
  }

  step(dt: number) {
    const S = T.inside.street;
    this.turnIn -= dt;
    const before = this.angle;
    if (this.turnIn <= -S.time) {
      this.turns++;
      this.turnIn = S.every;
      this.slid.clear();
    }
    const t = Math.max(0, -this.turnIn / S.time);
    this.angle = (this.turns + t * t * (3 - 2 * t)) * QUARTER;
    this.speed = (this.angle - before) / dt;
    this.pose();
  }
  private pose() {
    for (const [i, wall] of this.walls.entries()) {
      // Wall 0 is the first floor, and each next one stands to the left of the one before.
      const lean = this.angle - i * QUARTER;
      wall.x = -Math.sin(lean);
      wall.y = Math.cos(lean);
      wall.box.remember();
      wall.box.quat.setFromAxisAngle(AXLE, lean);
      const out = TUBE.half + wall.box.half.y;
      wall.box.pos.set(-wall.x * out, TUBE.y - wall.y * out, (TUBE.front + TUBE.back) / 2);
    }
  }

  holds(z: number) {
    return z <= TUBE.front && z >= TUBE.back;
  }
  /** In the street, or just past its near end, where the landing is the only way out. */
  reaches(z: number) {
    return z <= TUBE.front + 2 && z >= TUBE.back;
  }
  private under(x: number) {
    let best: Wall | null = null;
    let top = Number.NEGATIVE_INFINITY;
    for (const w of this.walls) {
      if (w.y <= STEEP) continue;
      const y = TUBE.y - (TUBE.half + w.x * x) / w.y;
      if (y > top) {
        top = y;
        best = w;
      }
    }
    return { wall: best, top };
  }
  floorAt(x: number) {
    return this.under(x).top;
  }
  /** Where the old floor and the coming one meet. */
  private get gutter() {
    return Math.cos(this.angle - this.turns * QUARTER - 0.75 * Math.PI) * TUBE.half * Math.SQRT2;
  }

  /** Nobody gets through the houses, or past the end of the street beside the landing. */
  keep(p: Vector3, vel: Vector3) {
    for (const w of this.walls) {
      if (w.y > STEEP) continue;
      const inside = w.x * p.x + w.y * (p.y - TUBE.y) + TUBE.half - BODY;
      if (inside >= 0) continue;
      p.x -= w.x * inside;
      p.y -= w.y * inside;
    }
    const atDoor = Math.abs(p.x) < LANDING.hx && p.y > LANDING.top - 0.5;
    if (atDoor || p.z <= TUBE.front - 0.5) return;
    p.z = TUBE.front - 0.5;
    vel.z = Math.min(0, vel.z);
  }

  /**
   * Moves who stands here along with the houses, or lets them slide. A planted lance holds on
   * longer. True at the moment somebody crashes into the gutter after a long slide.
   */
  ride(p: Vector3, isPlanted: boolean, dt: number): boolean {
    const S = T.inside.street;
    const { wall } = this.under(p.x);
    if (!wall || !this.isTurning) return false;
    if (wall.y > (isPlanted ? S.hold : S.grip)) {
      p.x -= this.speed * (p.y - TUBE.y) * dt;
      return false;
    }
    const was = p.x - this.gutter;
    const slide = wall.x * wall.y * S.slide * dt;
    p.x += slide;
    const far = (this.slid.get(p) ?? 0) + Math.abs(slide);
    this.slid.set(p, far);
    if (was === 0 || Math.sign(p.x - this.gutter) === Math.sign(was)) return false;
    p.x = this.gutter;
    this.slid.set(p, 0);
    return far > S.crash;
  }

  /** The wall this close to a point, for the camera. The ground does not count. */
  near(p: Vector3, pad: number): Box | null {
    if (!this.holds(p.z)) return null;
    for (const w of this.walls)
      if (w.y < 0.6 && w.x * p.x + w.y * (p.y - TUBE.y) + TUBE.half < pad) return w.box;
    return null;
  }
}
const AXLE = new Vector3(0, 0, 1);
