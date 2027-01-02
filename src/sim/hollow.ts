import { Vector3 } from "three";
import { Box, random } from "./boxes";
import type { Fighter, Input } from "./fighter";
import { COST_GOODS, GOODS, type Good, type Goods, noGoods } from "./goods";
import { type Bud, type Floor, Inside } from "./inside";
import { T } from "./tuning";

/** Something worth taking, grown into the body. Strike the low ones, hook the high ones. */
export interface Deposit {
  box: Box;
  area: number;
  good: Good;
  amount: number;
  high: boolean;
  health: number;
}
/** A shaft of daylight. Hold still in it to leave with everything you carry. */
export interface Shaft {
  at: Vector3;
  area: number;
}

const LEVELS = [
  { z: -20, half: 26, top: 0 },
  { z: -92, half: 20, top: 5 },
  { z: -158, half: 20, top: 10 },
  { z: -222, half: 18, top: 15 },
] as const;
const STARTS = [
  new Vector3(0, 0, 2),
  new Vector3(0, 5, -80),
  new Vector3(0, 10, -146),
  new Vector3(0, 15, -212),
];
const WIDTH = 19;
/**
 * The four deposits of each level, in the order `build` puts them: two low ones, one at the back and
 * the big one high up. So three fifths of a trip are the giant's own good and one fifth is lamp oil.
 */
const MIX = ["own", "other", "oil", "own"] as const;

/**
 * A small dungeon in the giant on the shore: four levels, each richer than the one below, while the sea
 * fills the body from underneath. You can leave from every level. The only question is when.
 */
export class Hollow extends Inside {
  // Filled by `build`, which runs before the fields of this class would be.
  declare readonly deposits: Deposit[];
  declare readonly shafts: Shaft[];
  /** What you carry out. This is the only thing the rest of the game needs from a hollow. */
  declare readonly carried: Goods;
  tide: number = T.hollow.tide.start;
  private soaked = 0;

  /**
   * `living`: the giant was spared. The same dungeon, but it keeps part of its own good.
   * `own`: what this giant holds most of.
   */
  constructor(
    seed: number,
    people: number,
    lives: number,
    readonly living = false,
    own: Good = "stone",
  ) {
    super(seed, people, lives);
    const pick = random(seed);
    const others = COST_GOODS.filter((g) => g !== own);
    for (const [i, d] of this.deposits.entries()) {
      const kind = MIX[i % MIX.length];
      if (kind === "own") d.good = own;
      else if (kind === "oil" && own !== "oil") d.good = "oil";
      else d.good = others[Math.floor(pick() * others.length)];
      if (living && d.good === own) d.amount = Math.round(d.amount * T.hollow.spared);
    }
  }

  override get starts() {
    return STARTS;
  }
  protected override get deep() {
    return Math.max(-11, (this.tide ?? -11) - 2.5);
  }
  override touching() {
    return null;
  }

  protected override build() {
    const deposits: Deposit[] = [];
    const shafts: Shaft[] = [];
    Object.assign(this, { deposits, shafts, carried: noGoods() });
    const floors: Floor[] = [];
    const buds: Bud[] = [];
    const H = T.hollow;
    for (const [area, level] of LEVELS.entries()) {
      const { z, half, top } = level;
      floors.push({ x: 0, z, hx: WIDTH, hz: half, top });
      const side = this.rand() < 0.5 ? -1 : 1;
      // Low steps give each level its own shape without blocking the way.
      const step = { x: side * 10, z: z - 4, hx: 6, hz: 6, top: top + 0.7 };
      const back = { x: -side * 5, z: z - half + 5, hx: 8, hz: 4, top: top + 0.7 };
      floors.push(step, back);
      const put = (x: number, y: number, at: number, high: boolean) => {
        const box = new Box("deposit", new Vector3(1.1, 1.2, 1.1));
        box.pos.set(x, y, at);
        box.remember();
        const amount = (H.goods + H.deeper * area) * (high ? H.high : 1);
        // The constructor says what it is, once it knows the giant.
        deposits.push({ box, area, good: "stone", amount, high, health: H.deposit });
      };
      const wide = () => (this.rand() - 0.5) * 6;
      put(side * (11 + this.rand() * 3), top + 1.9, z - 3 + wide(), false);
      put(-side * (13 + this.rand() * 3), top + 1.2, z + 4 + wide(), false);
      put(-side * 5 + wide(), top + 1.9, z - half + 4, false);
      put(-side * 20, top + 9 + this.rand() * 2, z - 2 + wide(), true);
      shafts.push({ area, at: new Vector3(-side * 14, top, z + half - 6) });
      if (area === LEVELS.length - 1) continue;
      const box = new Box("bud", new Vector3(1.6, 1.6, 1.6));
      box.pos.set(0, top + 14, z - half - 16);
      buds.push({ box, area, open: false });
    }
    this.floors.splice(0, Infinity, ...floors);
    this.buds.splice(0, Infinity, ...buds);
    // The heart is out of reach from here, or gone.
    this.heart.pos.set(0, -999, 0);

    const at = (area: number, dz: number) => LEVELS[area].z + dz;
    const x = (i: number) => (i % 2 ? 1 : -1) * (3 + this.rand() * 9);
    for (const area of LEVELS.keys()) {
      const dancers = 2 + Math.min(2, area);
      for (let i = 0; i < dancers; i++) this.add("dancer", area, x(i), at(area, 2 - i * 5));
      this.add("singer", area, x(area), at(area, -12));
      for (let i = 0; i < 1 + Math.ceil(area / 2); i++)
        this.add("dancer", area, x(i + 1), at(area, -i * 5), 1);
      if (area > 1) this.add("singer", area, x(area + 1), at(area, -13), 1);
    }
  }

  protected override targets() {
    return this.deposits.filter((d) => d.health > 0 && d.area === this.area).map((d) => d.box);
  }
  protected override caught(_f: Fighter, box: Box) {
    const d = this.deposits.find((x) => x.box === box);
    if (d) this.loosen(d, T.hollow.hookDamage);
    return !!d;
  }
  protected override struck(f: Fighter, toward: Vector3, damage: number) {
    let at: Vector3 | null = null;
    for (const d of this.deposits) {
      if (d.health <= 0 || d.area !== this.area || Math.abs(d.box.pos.y - f.pos.y) > 4) continue;
      a.copy(d.box.pos).sub(f.pos).setY(0);
      const far = a.length();
      if (far > T.inside.strike.reach + 1 || a.normalize().dot(toward) < 0.3) continue;
      at = d.box.pos;
      this.loosen(d, damage);
    }
    return at;
  }
  private loosen(d: Deposit, damage: number) {
    if (d.health <= 0) return;
    d.health -= damage;
    if (d.health > 0) return;
    this.carried[d.good] += d.amount;
    this.events.push({ type: "loose", at: d.box.pos.clone(), good: d.good, amount: d.amount });
  }

  override step() {
    const was = this.tide;
    if (this.outcome === "fighting") this.tide += T.hollow.tide.speed * T.step;
    super.step();
    if (this.outcome !== "fighting") return;
    const top = LEVELS[this.area].top;
    if (was < top && this.tide >= top) this.events.push({ type: "flood" });
    this.soak();
    this.leave();
  }

  /** Seconds until the sea reaches the level you are on. Zero once it is there. */
  get dry() {
    return Math.max(0, (LEVELS[this.area].top - this.tide) / T.hollow.tide.speed);
  }

  private soak() {
    this.soaked += T.step;
    if (this.soaked < 0.5) return;
    this.soaked = 0;
    for (const f of this.fighters) {
      if (!f.alive || f.state === "zip" || f.pos.y + T.hollow.tide.deep > this.tide) continue;
      const damage = T.hollow.tide.hurt / 2;
      f.health -= damage;
      f.sinceHurt = 0;
      this.events.push({ type: "hurt", who: f.id, damage });
      if (f.health > 0) continue;
      f.release();
      f.state = "down";
      f.downFor = 0;
      this.events.push({ type: "fell", who: f.id });
    }
  }

  /** The shaft of light this fighter stands in, if any. */
  under(f: Fighter) {
    return this.shafts.find(
      (s) => s.area === this.area && Math.hypot(s.at.x - f.pos.x, s.at.z - f.pos.z) < 4,
    );
  }
  private leave() {
    const going = this.fighters.some(
      (f) => f.state === "ground" && this.inputs.get(f.id)?.brace && this.under(f),
    );
    this.mercy = going ? this.mercy + T.step / T.hollow.leave : Math.max(0, this.mercy - T.step);
    if (this.mercy < 1) return;
    this.outcome = "out";
    this.events.push({ type: "out" });
  }

  /** Nobody follows you in here. When the last one falls, the others pull you out by the cable. */
  protected override person(f: Fighter, input: Input, dt: number) {
    if (f.state !== "down") {
      super.person(f, input, dt);
      return;
    }
    f.downFor += dt;
    if (f.downFor < 1.8 || this.fighters.some((x) => x.alive)) return;
    for (const good of GOODS) this.carried[good] = Math.floor(this.carried[good] * T.hollow.saved);
    this.outcome = "lost";
    this.events.push({ type: "lost" });
  }
}

const a = new Vector3();
