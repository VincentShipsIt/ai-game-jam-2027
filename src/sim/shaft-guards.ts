/**
 * The five guards of the salt shaft. Each one fights with the height of the room in its own way,
 * announces every blow, leaves an opening after it, and has moves it fears and moves it shrugs off.
 */
import { Vector3 } from "three";
import { Box } from "./boxes";
import type { Fighter } from "./fighter";
import type { Spirit, SpiritMood } from "./inside";
import { LEVELS, type Place, ROOM, Shaft } from "./shaft";
import { type Armour, type Bite, bite, stageOf } from "./stages";
import { T } from "./tuning";
import type { Move } from "./weapons";

export type Breed = "spitter" | "leaper" | "flier" | "shell" | "crust";

const same = (k: number) => [k, k, k] as const;
/**
 * How much of each move gets through, while the guard is whole, cracked and loose. The last stage
 * is always loose, and what lifts takes it away.
 */
export const BITES: Record<Breed, Bite> = {
  // Thin and brittle: quick cuts, cuts on arrival and in flight. Weight only knocks it about.
  spitter: {
    quick: [1.1, 0.35, 0.2],
    heavy: [0.35, 0.6, 0.3],
    arrive: [1.1, 0.35, 0.2],
    pass: [1.4, 1.1, 0.7],
    dive: same(0.5),
    rise: [0.5, 0.6, 1.4],
    counter: same(1.2),
  },
  // A hard dome on its back, soft underneath.
  leaper: {
    quick: [0.8, 0.25, 0.2],
    heavy: [0.45, 1.1, 0.4],
    arrive: [0.8, 0.25, 0.2],
    pass: [0.8, 0.6, 0.5],
    dive: same(0.3),
    rise: [1.4, 1.3, 1.5],
    counter: same(1.5),
  },
  // Wings that beat slow blows away. Speed goes through them.
  flier: {
    quick: [0.4, 0.25, 0.2],
    heavy: [0.4, 1, 0.4],
    arrive: [1.1, 0.35, 0.2],
    pass: [1.4, 1.1, 0.7],
    dive: [1.2, 1.4, 0.8],
    rise: [0.6, 0.6, 1.4],
    counter: same(1.3),
  },
  // Behind, above and below its great shell.
  shell: {
    quick: [1, 0.25, 0.2],
    heavy: [0.5, 1.25, 0.5],
    arrive: [1, 0.25, 0.2],
    pass: [1, 0.7, 0.6],
    dive: [1.2, 1.5, 0.9],
    rise: [1.3, 1.3, 1.5],
    counter: same(1.2),
  },
  // Thick salt, already split. Weight breaks it.
  crust: {
    quick: [0.35, 0.2, 0.15],
    heavy: [1.3, 1.4, 0.5],
    arrive: [0.4, 0.25, 0.2],
    pass: same(0.5),
    dive: [1.3, 1.4, 0.8],
    rise: [0.5, 0.5, 1.5],
    counter: same(1),
  },
};
/** What gets through the front of the great shell. */
export const FRONT = 0.1;

const SIZES: Record<Breed, [number, number]> = {
  spitter: [0.9, 1.4],
  leaper: [1.5, 1.4],
  flier: [1.6, 1.3],
  shell: [1.6, 1.9],
  crust: [1.8, 1.9],
};
/** Who guards where, from the bottom up. */
export const GUARDS: [Breed, string, number, number][] = [
  ["leaper", "left shelf", -14, -121],
  ["spitter", "front shelf", -15, -102],
  ["shell", "root", 0, -141],
  ["flier", "", 2, -126],
  ["crust", "crown", 0, -156],
];

/** What a guard is doing besides the moods every defender has. */
export type Doing = "" | "hop" | "crouch" | "fall" | "lob" | "shake";

export interface Spit {
  pos: Vector3;
  vel: Vector3;
  life: number;
  by: Guard;
  /** Thrown in an arc onto a marked spot. */
  isLob: boolean;
  /** The nearest it came to someone. */
  near: number;
  at: Vector3;
}

/** What the guards need from the fight around them. */
export interface Arena {
  readonly shaft: Shaft;
  readonly guards: Guard[];
  readonly spits: Spit[];
  readonly rand: () => number;
  readonly fighters: readonly Fighter[];
  warn(g: Guard): void;
  /** A blow of `g` lands around `at`. */
  strike(g: Guard, at: Vector3, radius: number, damage: number, isGround?: boolean): void;
  /** The blow is over. Whoever got out of its way may answer. */
  spent(g: Guard, at: Vector3): void;
  landed(at: Vector3, size: number): void;
  harm(g: Guard, amount: number): void;
  rider(g: Guard): Fighter | null;
}

const a = new Vector3();
const b = new Vector3();
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);
const turnBy = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export class Guard implements Armour {
  readonly box: Box;
  readonly pos: Vector3;
  readonly vel: Vector3;
  readonly aim: Vector3;
  readonly from: Vector3;
  tear = 0;
  broken = false;
  seam = false;
  readonly toughness: number;
  doing: Doing = "";
  /** Seconds until it acts again. */
  rest: number;
  /** Its aim stands still. */
  isSet = false;
  /** Who its blow is meant for. */
  prey: Fighter | null = null;
  /** Who last clung to it. */
  rider: Fighter | null = null;
  hasHit = false;
  /** How long the present flight, wind-up or rest lasts. */
  span = 1;
  /** The way of a hop through the air. */
  path: Vector3[] = [];
  /** Where it began to fall. */
  fellFrom = 0;
  /** Seconds someone has clung to it. */
  borne = 0;
  /** Seconds since a blow glanced off its front, and since any blow. For the picture and the hint. */
  sinceBlocked = 99;
  sinceCut = 99;
  /** Seconds it stays near after arriving somewhere, before it leaves again. */
  settled = 0;
  orbit: number;
  readonly goal = new Vector3();
  home: Place | null;

  constructor(
    readonly spirit: Spirit,
    readonly breed: Breed,
    home: Place | null,
    at: Vector3,
    rand: () => number,
  ) {
    const [w, h] = SIZES[breed];
    this.box = new Box("guard", new Vector3(w, h, w));
    this.pos = spirit.pos;
    this.vel = spirit.vel;
    this.aim = spirit.aim;
    this.from = spirit.from;
    this.home = home;
    this.pos.copy(at);
    this.goal.copy(at);
    this.toughness = T.shaft[breed].health;
    this.rest = 2 + rand() * 3;
    this.orbit = rand() * 6;
    this.follow();
    this.box.remember();
  }
  get alive() {
    return this.spirit.alive;
  }
  get mood() {
    return this.spirit.mood;
  }
  get clock() {
    return this.spirit.clock;
  }
  get facing() {
    return this.spirit.facing;
  }
  set facing(v: number) {
    this.spirit.facing = v;
  }
  get stage() {
    return stageOf(this);
  }
  /** Light enough to be pulled off its ledge by someone level with it or below. */
  yields(to: Vector3) {
    return (
      this.breed === "spitter" &&
      this.stage !== "loose" &&
      !this.isAirborne &&
      to.y < this.pos.y + 3 &&
      to.distanceTo(this.pos) > 6
    );
  }
  get flies() {
    return this.breed === "flier";
  }
  /** Open after its own blow, or knocked over. */
  get isOpen() {
    return this.mood === "recover" || (this.mood === "stagger" && this.doing !== "fall");
  }
  get isComing() {
    return this.mood === "windup" || this.mood === "attack";
  }
  get isAirborne() {
    return (
      this.doing === "hop" ||
      this.doing === "fall" ||
      (this.breed === "leaper" && this.mood === "attack") ||
      this.flies
    );
  }
  /** 0 to 1 through the wind-up. */
  get wound() {
    return this.mood === "windup" || this.doing === "crouch"
      ? Math.min(1, this.clock / this.span)
      : 0;
  }
  set(mood: SpiritMood, doing: Doing = "", span = 1) {
    this.spirit.set(mood);
    this.doing = doing;
    this.span = span;
    this.hasHit = false;
    if (mood !== "attack") this.isSet = false;
  }
  follow() {
    this.box.remember();
    this.box.pos.copy(this.pos).setY(this.pos.y + this.box.half.y);
    this.spirit.health = this.spirit.full * Math.max(0, 1 - this.tear / this.toughness);
  }
  /** The point of its body nearest to `p`. */
  edge(p: Vector3, out: Vector3) {
    const { pos, half } = this.box;
    return out.set(
      Math.max(pos.x - half.x, Math.min(pos.x + half.x, p.x)),
      Math.max(pos.y - half.y, Math.min(pos.y + half.y, p.y)),
      Math.max(pos.z - half.z, Math.min(pos.z + half.z, p.z)),
    );
  }
  /** Whether a blow from `p` meets the front of the great shell. */
  blocks(p: Vector3, move: Move) {
    if (this.breed !== "shell" || move === "wrench") return false;
    // Over the rim from above, under it from below.
    if (move === "dive" || move === "rise") return false;
    if (p.y > this.pos.y + this.box.half.y * 2 || p.y < this.pos.y - 0.5) return false;
    a.set(p.x - this.pos.x, 0, p.z - this.pos.z);
    if (a.lengthSq() < 0.01) return true;
    a.normalize();
    return a.x * Math.sin(this.facing) + a.z * Math.cos(this.facing) > T.shaft.shell.front;
  }
  /** The share of a move from `p` that gets through. */
  share(move: Move, p: Vector3) {
    if (move === "wrench") return 1;
    if (this.blocks(p, move)) return FRONT;
    return bite(this, move, BITES[this.breed]) * (this.isOpen ? T.shaft.open : 1);
  }
  face(p: Vector3, rate: number, dt: number) {
    const want = turnBy(this.facing, Math.atan2(p.x - this.pos.x, p.z - this.pos.z));
    this.facing += Math.max(-rate * dt, Math.min(rate * dt, want));
  }
}

/** A spot on a place, away from its edges. */
export function spotOn(place: Place, p: Vector3, out: Vector3, inset = 2.5) {
  const ix = Math.min(inset, (place.x1 - place.x0) / 2);
  const iz = Math.min(inset, (place.z1 - place.z0) / 2);
  return out.set(
    Math.max(place.x0 + ix, Math.min(place.x1 - ix, p.x)),
    place.top,
    Math.max(place.z0 + iz, Math.min(place.z1 - iz, p.z)),
  );
}
/** Guards keep this far off the walls, so there is room to fight around them. */
const ELBOW = 4.5;
const offWalls = (p: Vector3) =>
  p.set(
    Math.max(-ROOM.half + ELBOW, Math.min(ROOM.half - ELBOW, p.x)),
    p.y,
    Math.max(ROOM.back + ELBOW, Math.min(ROOM.front - ELBOW, p.z)),
  );
export const middle = (place: Place, out: Vector3) =>
  out.set((place.x0 + place.x1) / 2, place.top, (place.z0 + place.z1) / 2);

/** The spot on the rim of a place that faces the open middle. */
export function rimOf(place: Place, out: Vector3) {
  middle(place, out);
  const toward = new Vector3(0, place.top, -122);
  return spotOn(place, out.lerp(toward, 0.8), out, 1.3);
}

/** Where guards on foot like to be. The floor is only where they land after a fall. */
const perches = (shaft: Shaft) =>
  shaft.places.filter((p) => p.stuff === "rock" || p.stuff === "root" || p.stuff === "rib");

/** The place under someone's feet, or the one below them. */
export function placeUnder(shaft: Shaft, p: Vector3) {
  return shaft.under(p.x, p.z, p.y, 0.8)?.place ?? null;
}

/** An arc through open air between two spots, or nothing when stone is in the way. */
export function arcTo(shaft: Shaft, from: Vector3, to: Vector3): Vector3[] | null {
  const lift = 3 + Math.max(0, to.y - from.y) * 0.4 + flat(from, to) * 0.12;
  for (const k of [1, 0.5, 1.6]) {
    const path: Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      const p = new Vector3().lerpVectors(from, to, u);
      // Up early when climbing, down late.
      if (to.y > from.y + 3) p.y = from.y + (to.y - from.y) * (1 - (1 - u) ** 2);
      else if (to.y < from.y - 3) p.y = from.y + (to.y - from.y) * u * u;
      p.y += Math.sin(u * Math.PI) * lift * k;
      path.push(p);
    }
    let ok = true;
    for (let i = 1; i < 12 && ok; i++) ok = !shaft.body(path[i], 0.7, 2.2);
    if (ok) return path;
  }
  const up = (p: Vector3) => p.clone().setY(p.y + 1.5);
  const way = shaft.route(up(from), up(to), 0.8);
  return way.length ? [from.clone(), up(from), ...way, to.clone()] : null;
}
function hop(g: Guard, to: Vector3, span: number, path: Vector3[]) {
  g.from.copy(g.pos);
  g.aim.copy(to);
  g.path = path;
  g.set("drift", "hop", span);
  g.vel.set(0, 0, 0);
}
function fly(g: Guard) {
  const k = Math.min(1, g.clock / g.span);
  const { path } = g;
  let total = 0;
  for (let i = 1; i < path.length; i++) total += path[i].distanceTo(path[i - 1]);
  let left = total * k;
  for (let i = 1; i < path.length; i++) {
    const d = path[i].distanceTo(path[i - 1]);
    if (left <= d || i === path.length - 1) {
      g.pos.lerpVectors(path[i - 1], path[i], d ? Math.min(1, left / d) : 1);
      break;
    }
    left -= d;
  }
  if (k >= 1) g.pos.copy(g.aim);
  if (flat(g.from, g.aim) > 1) g.facing = Math.atan2(g.aim.x - g.from.x, g.aim.z - g.from.z);
  return k >= 1;
}

/** Knocked off its feet. */
export function toss(g: Guard, vel: Vector3) {
  g.set("stagger", "fall", 1);
  g.vel.copy(vel);
  g.fellFrom = g.pos.y;
  g.pos.y += 0.05;
}
export function stagger(g: Guard, span: number) {
  if (g.doing === "fall") return;
  if (g.isAirborne && !g.flies) {
    toss(g, a.set(0, 2, 0));
    return;
  }
  g.set("stagger", "", span);
  g.vel.set(0, 0, 0);
}

function nearest(arena: Arena, g: Guard) {
  let best: Fighter | null = null;
  for (const f of arena.fighters)
    if (
      f.alive &&
      Shaft.holds(f.pos) &&
      (!best || f.pos.distanceTo(g.pos) < best.pos.distanceTo(g.pos))
    )
      best = f;
  return best;
}

function begin(arena: Arena, g: Guard, prey: Fighter, span: number, doing: Doing = "") {
  g.prey = prey;
  g.set("windup", doing, span);
  g.aim.copy(prey.pos);
  g.from.copy(g.pos);
  g.vel.set(0, 0, 0);
  arena.warn(g);
}
function recover(g: Guard, span: number) {
  g.set("recover", "", span);
  g.vel.set(0, 0, 0);
}
function resume(arena: Arena, g: Guard) {
  const lobbed = g.doing === "lob";
  g.set("drift");
  g.rest = T.shaft[g.breed].rest * (0.7 + arena.rand() * 0.6) * (lobbed ? 2.5 : 1);
}

/** Each roamer keeps mostly to its own side of the shaft. */
const ROAMS: Partial<Record<Breed, string[]>> = {
  leaper: ["left shelf", "right shelf", "knuckle", "far shelf", "high shelf"],
  spitter: ["front shelf", "right shelf", "far shelf", "upper shelf", "step", "high shelf"],
};

/** Another perch to go to: away from `away`, and rather above it. */
function elsewhere(arena: Arena, g: Guard, away: Vector3, least: number, most: number) {
  let best: Place | null = null;
  let score = -Infinity;
  const here = placeUnder(arena.shaft, g.pos);
  for (const p of perches(arena.shaft)) {
    if (p === here || !ROAMS[g.breed]?.includes(p.name)) continue;
    middle(p, b);
    const d = b.distanceTo(away);
    if (d < least) continue;
    const taken = arena.guards.some((o) => o !== g && o.alive && !o.flies && o.home === p);
    const s =
      -Math.abs(d - (least + most) / 2) -
      (taken ? 30 : 0) +
      (b.y > away.y ? 8 : 0) +
      arena.rand() * 8;
    if (s > score) {
      score = s;
      best = p;
    }
  }
  return best;
}
function leave(arena: Arena, g: Guard, to: Place | null, span: number) {
  if (!to) return false;
  const at = middle(to, new Vector3());
  at.x += (arena.rand() - 0.5) * 4;
  at.z += (arena.rand() - 0.5) * 4;
  spotOn(to, offWalls(at), at, 3);
  // The spitter stands at the rim, where it overlooks the open middle.
  if (g.breed === "spitter") rimOf(to, at);
  const path = arcTo(arena.shaft, g.pos, at);
  if (!path) return false;
  g.home = to;
  hop(g, at, span + g.pos.distanceTo(at) / 60, path);
  return true;
}

export function think(arena: Arena, g: Guard, dt: number) {
  if (!g.alive) return;
  g.spirit.clock += dt;
  g.sinceBlocked += dt;
  g.sinceCut += dt;
  g.settled += dt;
  const { shaft } = arena;

  if (g.doing === "fall") {
    g.vel.y -= T.fighter.gravity * dt;
    const before = g.vel.y;
    const met = shaft.move(g.pos, g.vel, dt, b, 0.6, 2);
    if (met && b.y > 0 && before <= 0) {
      // Only a foot on the edge, or the top of a pillar: it slides off.
      if (!shaft.footing(met, g.pos, g.vel, 0.6, true)) return;
      const drop = g.fellFrom - g.pos.y;
      const crust = shaft.crustOf(met);
      // Thrown onto cracked salt it goes through, as ever.
      shaft.press(crust, T.inside.salt.thrown, true);
      if (crust && crust.gone > 0) return;
      g.vel.set(0, 0, 0);
      g.home = met.place ?? g.home;
      g.settled = 0;
      g.set("stagger", "", drop > T.shaft.high ? 2.6 : 1.2);
      if (drop > T.shaft.high) {
        arena.landed(g.pos, 10);
        arena.harm(g, g.toughness * T.shaft.drop * Math.min(2, drop / 12));
      }
    }
    return;
  }
  if (!g.flies && !g.isAirborne && shaft.floorAt(g.pos.x, g.pos.z, g.pos.y) < g.pos.y - 0.5) {
    toss(g, a.set(0, 0, 0));
    return;
  }
  if (g.doing === "hop") {
    if (fly(g)) {
      g.settled = 0;
      resume(arena, g);
      g.rest *= 0.6;
    }
    return;
  }
  const prey = nearest(arena, g);
  if (g.mood === "wait") {
    if (prey) g.set("drift");
    return;
  }
  if (g.mood === "recover" || g.mood === "stagger") {
    if (g.clock > g.span) resume(arena, g);
    return;
  }
  if (!prey && g.mood === "drift") return;
  switch (g.breed) {
    case "spitter":
      return spit(arena, g, prey!, dt);
    case "leaper":
      return leap(arena, g, prey!, dt);
    case "flier":
      return swoop(arena, g, prey!, dt);
    case "shell":
      return rush(arena, g, prey!, dt);
    case "crust":
      return pound(arena, g, prey!, dt);
  }
}

/** Down on the floor, or far from home, a guard on foot climbs back. */
function astray(arena: Arena, g: Guard, prey: Fighter) {
  const here = placeUnder(arena.shaft, g.pos);
  if (here && here.top > ROOM.floor) return false;
  if (g.settled < 1.5) return false;
  const home =
    g.breed === "crust"
      ? arena.shaft.named("crown")
      : g.breed === "shell"
        ? arena.shaft.named("root")
        : elsewhere(arena, g, prey.pos, 14, 34);
  return leave(arena, g, home, 1.1);
}

/** The spitter leans out over the rim toward what it aims at. */
export function muzzle(g: Guard, toward: Vector3, out: Vector3) {
  out
    .set(toward.x - g.pos.x, 0, toward.z - g.pos.z)
    .normalize()
    .multiplyScalar(2)
    .add(g.pos);
  return out.setY(g.pos.y + 2.6);
}

function spit(arena: Arena, g: Guard, prey: Fighter, dt: number) {
  const K = T.shaft.spitter;
  if (g.doing === "crouch") {
    if (g.clock >= g.span && !leave(arena, g, elsewhere(arena, g, prey.pos, 18, 36), K.hop))
      resume(arena, g);
    return;
  }
  if (g.mood === "drift") {
    g.face(prey.pos, 6, dt);
    g.rest -= dt;
    if (astray(arena, g, prey)) return;
    const d = prey.pos.distanceTo(g.pos);
    if (d < K.shy && g.settled > 3) {
      g.set("drift", "crouch", K.crouch);
      return;
    }
    if (g.rest > 0) return;
    const sees = arena.shaft.clear(
      muzzle(g, prey.pos, new Vector3()),
      a.copy(prey.pos).setY(prey.pos.y + 1.2),
    );
    if (d < K.far && sees) begin(arena, g, prey, K.windup);
    else if (g.settled > 6) {
      g.rest = 1.5;
      leave(arena, g, elsewhere(arena, g, prey.pos, 16, 32), K.hop);
    }
    return;
  }
  const target = g.prey!;
  if (g.mood === "windup") {
    if (g.clock < g.span * K.lock) {
      g.aim.copy(target.pos).setY(target.pos.y + 1.2);
      g.face(target.pos, 8, dt);
    } else g.isSet = true;
    if (g.clock < g.span) return;
    g.set("attack");
    const from = muzzle(g, g.aim, new Vector3());
    arena.spits.push({
      pos: from,
      vel: g.aim.clone().sub(from).normalize().multiplyScalar(K.shot),
      life: 3,
      by: g,
      isLob: false,
      near: Infinity,
      at: g.aim.clone(),
    });
    return;
  }
  if (g.clock > 0.25) recover(g, K.recover);
}

/** Where a leaper can come down on someone: the ground under them. */
function mark(shaft: Shaft, f: Fighter, out: Vector3) {
  const s = shaft.under(f.pos.x, f.pos.z, f.pos.y, 0.8);
  if (!s?.place || f.pos.y - s.top > 6) return null;
  spotOn(s.place, offWalls(out.copy(f.pos)), out, 1.5);
  if (shaft.floorAt(out.x, out.z, out.y) !== out.y) return null;
  return s.place;
}

function leap(arena: Arena, g: Guard, prey: Fighter, dt: number) {
  const K = T.shaft.leaper;
  const { shaft } = arena;
  if (g.mood === "drift") {
    g.face(prey.pos, 6, dt);
    g.rest -= dt;
    if (g.rest > 0) return;
    const onto = mark(shaft, prey, b);
    // It keeps to the ledges, and comes down to the floor only after a while.
    const low = onto?.top === ROOM.floor;
    if (
      onto &&
      b.distanceTo(g.pos) < K.far &&
      (!low || g.settled > 8) &&
      arcTo(shaft, g.pos, b.clone())
    ) {
      begin(arena, g, prey, K.windup);
      mark(shaft, prey, g.aim);
      return;
    }
    // While you are close it stays and gathers itself.
    if (prey.pos.distanceTo(g.pos) < 14 && g.pos.y > ROOM.floor && g.settled < 6) {
      g.rest = 0.5;
      return;
    }
    // From ledge to ledge, toward you.
    let best: Place | null = null;
    let least = g.pos.distanceTo(prey.pos) - 4;
    const here = placeUnder(shaft, g.pos);
    for (const p of perches(shaft)) {
      if (p === here || !ROAMS.leaper!.includes(p.name)) continue;
      middle(p, b);
      if (b.distanceTo(g.pos) > 40) continue;
      const d = b.distanceTo(prey.pos) + arena.rand() * 6;
      if (d < least) {
        least = d;
        best = p;
      }
    }
    if (!best && (g.settled > 7 || here?.top === ROOM.floor))
      best = elsewhere(arena, g, prey.pos, 8, 26);
    if (!leave(arena, g, best, K.hop)) g.rest = 1;
    return;
  }
  if (g.mood === "windup") {
    if (g.clock < g.span * K.lock) {
      if (mark(shaft, g.prey!, b) && b.distanceTo(g.pos) < K.far + 6) g.aim.copy(b);
      g.face(g.aim, 8, dt);
    } else if (!g.isSet) {
      g.isSet = true;
      const path = arcTo(shaft, g.pos, g.aim);
      if (!path) {
        resume(arena, g);
        return;
      }
      g.path = path;
    }
    if (g.clock < g.span) return;
    g.from.copy(g.pos);
    g.set("attack", "", K.leap);
    g.isSet = true;
    return;
  }
  if (!fly(g)) return;
  g.settled = 0;
  g.home = placeUnder(shaft, g.pos) ?? g.home;
  arena.landed(g.pos, 16);
  arena.strike(g, g.pos, K.radius, K.damage);
  arena.spent(g, g.pos);
  recover(g, K.recover);
}

/** Keeps a flier in the open air of the middle. */
function air(p: Vector3) {
  p.x = Math.max(-ROOM.half + 8, Math.min(ROOM.half - 8, p.x));
  p.z = Math.max(ROOM.back + 10, Math.min(ROOM.front - 10, p.z));
  p.y = Math.max(LEVELS[1] + 3, Math.min(LEVELS[4] + 2, p.y));
  return p;
}

function swoop(arena: Arena, g: Guard, prey: Fighter, dt: number) {
  const K = T.shaft.flier;
  const { shaft } = arena;
  const rider = arena.rider(g);
  g.borne = rider ? g.borne + dt : Math.max(0, g.borne - dt);
  if (g.mood === "drift") {
    g.rest -= dt;
    if (rider) {
      g.vel.multiplyScalar(Math.exp(-3 * dt));
      if (g.borne > K.bears) {
        g.borne = 0;
        begin(arena, g, rider, K.windup, "shake");
      }
      return;
    }
    g.orbit += dt * 0.45;
    g.goal.set(
      Math.sin(g.orbit) * 7 + prey.pos.x * 0.3,
      Math.max(LEVELS[2], prey.pos.y + 5) + Math.sin(g.orbit * 1.7) * 3,
      -124 + Math.cos(g.orbit) * 10,
    );
    air(g.goal);
    a.subVectors(g.goal, g.pos);
    const d = a.length();
    a.multiplyScalar(Math.min(K.speed, d * 1.5) / (d || 1));
    g.vel.lerp(a, 1 - Math.exp(-2 * dt));
    shaft.move(g.pos, g.vel, dt, b, 1.2, 2.4);
    g.face(prey.pos, 4, dt);
    if (
      g.rest <= 0 &&
      prey.pos.distanceTo(g.pos) < K.far &&
      shaft.clear(g.box.pos, a.copy(prey.pos).setY(prey.pos.y + 1.5))
    )
      begin(arena, g, prey, K.windup);
    return;
  }
  if (g.mood === "windup") {
    g.vel.multiplyScalar(Math.exp(-5 * dt));
    if (g.doing === "shake") {
      g.aim.copy(g.box.pos);
      g.isSet = g.clock > g.span * K.lock;
      if (g.clock < g.span) return;
      g.set("attack", "shake", 0.3);
      arena.strike(g, g.box.pos, 4.5, K.damage, false);
      arena.spent(g, g.pos);
      return;
    }
    if (g.clock < g.span * K.lock) {
      g.aim.copy(g.prey!.pos);
      g.face(g.aim, 8, dt);
    } else g.isSet = true;
    if (g.clock < g.span) return;
    g.from.copy(g.pos);
    // Through the spot and a little beyond.
    g.goal.subVectors(g.aim, g.from).normalize().multiplyScalar(6).add(g.aim);
    g.set("attack", "", K.swoop);
    g.isSet = true;
    return;
  }
  if (g.doing === "shake") {
    if (g.clock > g.span) recover(g, K.recover);
    return;
  }
  const k = Math.min(1, g.clock / g.span);
  a.lerpVectors(g.from, g.goal, k).sub(g.pos).divideScalar(dt);
  const met = shaft.move(g.pos, a, dt, b, 1.2, 2.4);
  g.vel.copy(a);
  if (!g.hasHit) arena.strike(g, g.box.pos, K.radius, K.damage, false);
  if (k >= 1 || met) {
    arena.spent(g, g.aim);
    recover(g, K.recover);
  }
}

/** Walks on its own ground and never off it. */
function walk(shaft: Shaft, g: Guard, dir: Vector3, speed: number, dt: number) {
  g.vel.copy(dir).setY(0).multiplyScalar(speed);
  const x = g.pos.x + g.vel.x * dt;
  const z = g.pos.z + g.vel.z * dt;
  const ok = (px: number, pz: number) =>
    shaft.floorAt(px, pz, g.pos.y) === g.pos.y &&
    Math.abs(px) < ROOM.half - ELBOW + 1.6 &&
    pz > ROOM.back + ELBOW - 1.6 &&
    !shaft.body(b.set(px, g.pos.y + 0.1, pz), 1, 2.5);
  const look = 1.6;
  if (ok(x + Math.sign(g.vel.x) * look, g.pos.z) && ok(x, g.pos.z)) g.pos.x = x;
  else g.vel.x = 0;
  if (ok(g.pos.x, z + Math.sign(g.vel.z) * look) && ok(g.pos.x, z)) g.pos.z = z;
  else g.vel.z = 0;
  return Math.hypot(g.vel.x, g.vel.z) > 0.1;
}

function rush(arena: Arena, g: Guard, prey: Fighter, dt: number) {
  const K = T.shaft.shell;
  const { shaft } = arena;
  if (g.mood === "drift") {
    g.face(prey.pos, K.turn, dt);
    g.rest -= dt;
    if (astray(arena, g, prey)) return;
    const level = Math.abs(prey.pos.y - g.pos.y) < 4;
    const d = flat(prey.pos, g.pos);
    a.subVectors(prey.pos, g.pos).setY(0).normalize();
    const facing = a.x * Math.sin(g.facing) + a.z * Math.cos(g.facing);
    if (level && d > 5) walk(shaft, g, a, K.speed, dt);
    else g.vel.set(0, 0, 0);
    if (g.rest <= 0 && level && d < K.near && facing > 0.8) begin(arena, g, prey, K.windup);
    return;
  }
  if (g.mood === "windup") {
    if (g.clock < g.span * K.lock) {
      g.face(g.prey!.pos, 3, dt);
      g.aim
        .set(Math.sin(g.facing), 0, Math.cos(g.facing))
        .multiplyScalar(K.dash * K.rush)
        .add(g.pos);
    } else g.isSet = true;
    if (g.clock < g.span) return;
    g.set("attack", "", K.rush);
    g.isSet = true;
    return;
  }
  const ahead = new Vector3(Math.sin(g.facing), 0, Math.cos(g.facing));
  const moved = walk(shaft, g, ahead, K.dash, dt);
  // The shell is held out in front, and that is what hits.
  if (!g.hasHit) arena.strike(g, ahead.multiplyScalar(1.8).add(g.pos), K.radius, K.damage);
  if (g.clock >= g.span || !moved) {
    arena.spent(g, g.pos);
    recover(g, K.recover);
  }
}

function pound(arena: Arena, g: Guard, prey: Fighter, dt: number) {
  const K = T.shaft.crust;
  const { shaft } = arena;
  if (g.mood === "drift") {
    g.face(prey.pos, 3, dt);
    g.rest -= dt;
    if (astray(arena, g, prey)) return;
    const level = Math.abs(prey.pos.y - g.pos.y) < 4;
    const d = flat(prey.pos, g.pos);
    a.subVectors(prey.pos, g.pos).setY(0).normalize();
    if (level && d > 4) walk(shaft, g, a, K.speed, dt);
    else g.vel.set(0, 0, 0);
    if (g.rest > 0) return;
    if (level && d < K.near) {
      begin(arena, g, prey, K.windup);
      g.aim.copy(g.pos);
    } else if (!level && prey.pos.distanceTo(g.pos) < K.far && mark(shaft, prey, b)) {
      begin(arena, g, prey, K.windup, "lob");
      mark(shaft, prey, g.aim);
    }
    return;
  }
  if (g.mood === "windup") {
    if (g.doing === "lob" && g.clock < g.span * K.lock && mark(shaft, g.prey!, b)) g.aim.copy(b);
    g.isSet = g.clock >= g.span * K.lock;
    g.face(g.prey!.pos, 3, dt);
    if (g.clock < g.span) return;
    const doing = g.doing;
    g.set("attack", doing, 0.3);
    if (doing === "lob") {
      const from = g.box.pos.clone().setY(g.pos.y + 3.5);
      const t = K.lob;
      const vel = g.aim.clone().sub(from).divideScalar(t);
      vel.y += 0.5 * T.fighter.gravity * t;
      arena.spits.push({
        pos: from,
        vel,
        life: t,
        by: g,
        isLob: true,
        near: Infinity,
        at: g.aim.clone(),
      });
    } else {
      arena.landed(g.pos, 18);
      arena.strike(g, g.pos, K.radius, K.damage);
      arena.spent(g, g.pos);
    }
    return;
  }
  if (g.clock <= g.span) return;
  if (g.doing === "lob") {
    recover(g, K.recover * 0.6);
    g.doing = "lob";
  } else recover(g, K.recover);
}
