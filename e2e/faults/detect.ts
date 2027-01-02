import "./canvas";
import { Vector3 } from "three";
import { ChaseCamera, watchLook } from "../../src/render/camera";
import type { Turn } from "../../src/replay";
import { type Box, random } from "../../src/sim/boxes";
import type { Fighter, Input } from "../../src/sim/fighter";
import { trialIn } from "../../src/sim/trials";
import { T } from "../../src/sim/tuning";
import type { World } from "../../src/sim/world";
import { BODY, Body } from "./body";
import { doing } from "./doing";
import { Drawn, hit, type MakeLook, makeLook, type Piece, toBox } from "./drawn";
import { along, FRAME, turnOf } from "./replay";

export const KINDS = ["hunter", "camera", "rope", "hover"] as const;
export type Kind = (typeof KINDS)[number];

/** From how many metres on each kind counts as a fault. */
export const LIMIT = {
  /** How far the capsule sinks into the drawn body. */
  hunter: 0.15,
  /** How far the sphere of the near plane sinks in. */
  camera: 0.05,
  /** How deep the cable runs inside. */
  rope: 0.1,
  /** Open air between the hunter and what they cling to. */
  hover: 1,
  /** The end of the cable at the hook may be buried. */
  hook: 1,
  /** Steps without a fault that end it. */
  gap: 6,
};

export interface Fault {
  kind: Kind;
  map: number;
  seed: number;
  player: string;
  fps: number;
  /** First step, and the step at which it was deepest. */
  step: number;
  worst: number;
  depth: number;
  seconds: number;
  part: string;
  /** What the hunter did at the deepest step. */
  doing: string;
  /** What the hunter did when it began. */
  began: string;
  state: string;
  speed: number;
  limbSpeed: number;
  sinceJump: number;
  /** Where it was deepest, in the world and in the space of the part's box. */
  at: number[];
  local: number[];
  /** Signed distance of that spot from the nearest box of the rules. Negative is inside a box. */
  box: number;
  /** The same for the nearest box of unbroken armour. */
  plate: number;
  /** The giant's mood then. */
  mood: string;
  /** The part the hunter clung to or was hooked to. */
  held: string;
}

export interface Tally {
  steps: number;
  inside: Record<Kind, number>;
  faults: Fault[];
}

const zero = (): Record<Kind, number> => ({ hunter: 0, camera: 0, rope: 0, hover: 0 });
const round = (v: number, k = 100) => Math.round(v * k) / k;
const list = (v: Vector3) => v.toArray().map((c) => round(c));

interface Open {
  fault: Fault;
  last: number;
  count: number;
  /** Depth before the costly measure, to know when to measure again. */
  rough: number;
  isStruck: boolean;
}

export interface Setup {
  player: string;
  seed: number;
  fps?: number;
  make?: MakeLook;
  kinds?: readonly Kind[];
  /** Where the camera looks after each step. Without it the camera watches as for a computer player. */
  turn?: (out: Turn) => Turn;
  /** Width over height of the picture. */
  aspect?: number;
  /** Lets an experiment change what the camera sees as solid. */
  solid?: (world: World, drawn: Drawn) => Parameters<ChaseCamera["follow"]>[0];
  /** Lets an experiment look at every fault as it begins. */
  watch?: (fault: Fault, d: Detector) => void;
}

/** Watches one hunt and notes every time hunter, camera or cable are where they should not be. */
export class Detector {
  readonly drawn: Drawn;
  readonly chase = new ChaseCamera();
  readonly body: Body;
  readonly tally: Tally = { steps: 0, inside: zero(), faults: [] };
  readonly look = new Vector3(0, 0, -1);
  step = 0;
  /** The same direction as a saved hunt keeps it. */
  readonly turn: Turn = { yaw: Math.PI, pitch: 0 };
  private readonly eased = new Vector3(0, 0, -1);
  private readonly goal = new Vector3();
  private readonly open = new Map<Kind, Open>();
  private readonly kinds: Set<Kind>;
  private readonly fps: number;
  private readonly solid: Parameters<ChaseCamera["follow"]>[0];
  private readonly was = new Vector3();
  private readonly moved = new Vector3();
  private readonly limb = new Vector3();
  private readonly h = hit();
  private readonly h2 = hit();
  private readonly p = new Vector3();
  private readonly q = new Vector3();
  private readonly dir = new Vector3();
  private readonly spot = new Vector3();
  private jumped = -99;
  private thrown = -99;
  private state = "";
  private clock = 0;
  private time = 0;
  /**
   * The picture shakes at random. Its own stream, because building looks draws a varying number
   * of random numbers.
   */
  private readonly dice: () => number;

  constructor(
    readonly world: World,
    readonly me: Fighter,
    readonly setup: Setup,
  ) {
    const g = world.giant;
    const make = setup.make ?? makeLook;
    this.drawn = new Drawn(
      g,
      (s) => make(s, g),
      setup.make ? "" : (trialIn(g)?.id ?? `map${world.map}`),
      world.friends,
    );
    this.body = new Body(world);
    this.chase.lens.aspect = setup.aspect ?? FRAME.width / FRAME.height;
    this.chase.lens.updateProjectionMatrix();
    this.kinds = new Set(setup.kinds ?? KINDS);
    this.fps = setup.fps ?? 60;
    this.solid = setup.solid?.(world, this.drawn) ?? world;
    this.was.copy(me.pos);
    this.dice = random(setup.seed + 101);
    this.aim();
    this.draw(T.step);
  }

  /** One step of the rules, then as many pictures as fall into it. */
  advance(input: Input) {
    this.run(() => {
      this.world.send(this.me.id, input);
      this.world.step();
    });
  }

  /** The same, when something else moves the rules on. */
  run(move: () => void) {
    const { world, me } = this;
    this.was.copy(me.pos);
    move();
    this.step++;
    if (world.outcome !== "fighting" && world.outcome !== "calm") {
      if (world.events.some((e) => e.type === "won")) world.giant.setMood("dead");
      return;
    }
    this.react();
    this.aim();
    const now = this.step * T.step;
    this.moved.subVectors(me.pos, this.was).divideScalar(T.step);
    // A snap onto a face in one step is no speed.
    if (this.moved.length() > Math.max(100, me.vel.length() * 2)) this.moved.copy(me.vel);
    const flies = me.state !== "ground" && me.state !== "climb";
    if (flies && (this.state === "ground" || this.state === "climb")) this.jumped = now;
    // A hook that bites in mid flight starts a new launch too.
    if (this.state === "air" && (me.state === "swing" || me.state === "tether")) this.jumped = now;
    this.state = me.state;
    this.tally.steps++;

    // The rules pose the giant for every step. Pictures between steps only move camera and hunter.
    this.drawn.pose(T.step, this.time + T.step);
    const frame = 1 / this.fps;
    this.clock += T.step;
    let drew = false;
    while (this.clock >= frame - 1e-9) {
      this.clock -= frame;
      this.draw(frame);
      drew = true;
      if (this.kinds.has("camera")) this.camera();
    }
    if (!drew && this.kinds.has("camera")) {
      // Between two pictures the last one stays on screen.
      const o = this.open.get("camera");
      if (o && o.last === this.step - 1) this.keep(o);
    }
    if (me.alive) {
      if (!drew) this.body.pose(world, me, this.look, this.chase.lens.position, 0, this.time);
      if (this.kinds.has("hunter")) this.hunter();
      if (this.kinds.has("rope")) this.rope();
      if (this.kinds.has("hover")) this.hover();
    }
    for (const [kind, o] of this.open) if (this.step - o.last > LIMIT.gap) this.close(kind);
  }

  private react() {
    const { me, chase, drawn } = this;
    const now = this.step * T.step;
    const kick = (at: Vector3, size: number) =>
      chase.bump(Math.max(0, 1 - at.distanceTo(chase.lens.position) / 230) * size * 0.022);
    for (const e of this.world.events) {
      const mine = "who" in e && e.who === me.id;
      switch (e.type) {
        case "impact":
          kick(e.at, e.size);
          break;
        case "slap":
          kick(e.at, 48);
          break;
        case "rip":
          drawn.rip(e.plate);
          chase.bump(0.9, 1.7);
          break;
        case "mend":
          drawn.mend(e.plate);
          chase.bump(0.6);
          break;
        case "stage":
          if (e.to === "cracked") chase.bump(0.35, 1.2);
          if (e.to === "loose") chase.bump(0.7, 1.2);
          break;
        case "flow":
          if (!mine) break;
          this.body.look.flow(e.part, e.speed);
          if (e.part === "leap" || e.part === "launch") this.jumped = now;
          break;
        case "thrown":
          if (mine) this.thrown = this.jumped = now;
          break;
        case "hurt":
          if (mine && me.state === "air") this.thrown = this.jumped = now;
          break;
        case "snap":
          if (mine) this.thrown = this.jumped = now;
          break;
        case "haul":
          if (!mine) break;
          this.body.look.strike();
          if (e.caught) chase.bump(0.55);
          break;
        case "strike":
          if (mine) this.body.look.strike();
          break;
        case "blow": {
          if (!mine) break;
          if (e.move === "arrive") this.body.look.arrive();
          if (e.feel === "dull") {
            chase.bump(0.08, 0.5);
            break;
          }
          const w = e.weight * (e.feel === "deep" ? 1 : 0.6);
          chase.bump(0.12 + 0.6 * w, 1);
          if (me.cut?.plate) drawn.look.jolt?.(me.cut.plate, w);
          break;
        }
      }
    }
  }

  /** One direction for each step, rounded, so that a replay looks exactly the same way. */
  private aim() {
    const { world, me, eased, goal } = this;
    if (this.setup.turn) this.setup.turn(this.turn);
    else {
      if (world.outcome === "calm") goal.copy(world.mouth(this.p)).sub(me.pos).normalize();
      else watchLook(world, me, goal.copy(eased));
      goal.y = Math.min(goal.y, 0.35);
      eased.lerp(goal.normalize(), 1 - Math.exp(-2.5 * T.step)).normalize();
      turnOf(eased, this.turn);
    }
    along(this.turn, this.look);
  }

  private draw(dt: number) {
    const { world, me, look } = this;
    this.time += dt;
    const real = Math.random;
    Math.random = this.dice;
    try {
      this.body.pose(world, me, look, this.chase.lens.position, dt, this.time);
      this.chase.follow(this.solid, me, look, dt);
    } finally {
      Math.random = real;
    }
  }

  /** The deepest any point of the capsule's axis lies. */
  private capsule(reach: number) {
    const { low, high } = this.body;
    const half = low.distanceTo(high) / 2;
    const around = this.drawn.distance(this.body.middle, reach + half, this.h);
    if (!around.piece) return this.h;
    let best = Infinity;
    const steps = 4;
    for (let i = 0; i <= steps; i++) {
      this.p.lerpVectors(low, high, i / steps);
      const h = this.drawn.distance(this.p, reach, this.h2, true);
      if (h.piece && h.d < best) {
        best = h.d;
        this.h.d = h.d;
        this.h.piece = h.piece;
        this.h.at.copy(h.at);
        this.spot.copy(this.p);
      }
    }
    if (best === Infinity) {
      this.h.piece = null;
      this.h.d = reach;
    }
    return this.h;
  }

  private hunter() {
    const h = this.capsule(BODY.radius);
    if (!h.piece) return;
    const rough = BODY.radius - h.d;
    if (rough < LIMIT.hunter) return;
    this.note("hunter", rough, h.piece, this.spot, BODY.radius);
  }

  private camera() {
    const { position, near } = this.chase.lens;
    const h = this.drawn.distance(position, near, this.h);
    if (!h.piece) return;
    const rough = near - h.d;
    if (rough < LIMIT.camera) return;
    this.note("camera", rough, h.piece, position, near);
  }

  private rope() {
    const hook = this.me.hook;
    if (!hook || hook.flight > 0) return;
    const from = this.body.belt;
    const to = hook.box.toWorld(hook.local, this.q);
    const dir = this.dir.subVectors(to, from);
    const length = dir.length() - LIMIT.hook;
    if (length <= 0.2) return;
    dir.normalize();
    let best = 0;
    let piece: Piece | null = null;
    let t = 0;
    while (t < length) {
      this.p.copy(from).addScaledVector(dir, t);
      const h = this.drawn.distance(this.p, 4, this.h);
      if (h.piece && h.d < 0) {
        if (-h.d > best) {
          best = -h.d;
          piece = h.piece;
          this.spot.copy(this.p);
        }
        t += Math.max(0.25, -h.d * 0.7);
      } else t += Math.max(0.25, h.d * 0.9);
    }
    if (piece && best >= LIMIT.rope) this.note("rope", best, piece, this.spot, 0);
  }

  private hover() {
    const { me } = this;
    if (me.state !== "climb" || !me.on) return;
    const reach = 12;
    let gap = Infinity;
    let piece: Piece | null = null;
    const h = this.capsule(LIMIT.hover + BODY.radius);
    if (h.piece) return;
    for (const l of this.body.limbs) {
      const e = this.drawn.distance(l, Math.min(gap, reach), this.h2, true);
      if (e.piece && e.d < gap) {
        gap = e.d;
        piece = e.piece;
      }
      if (gap < LIMIT.hover) return;
    }
    const c = this.capsule(Math.min(gap + BODY.radius, reach));
    if (c.piece && c.d - BODY.radius < gap) {
      gap = c.d - BODY.radius;
      piece = c.piece;
    }
    if (gap < LIMIT.hover) return;
    this.note("hover", Math.min(gap, reach), piece, this.body.middle, -1, me.on.box);
  }

  private keep(o: Open) {
    if (o.last === this.step) return;
    o.last = this.step;
    o.count++;
    o.fault.seconds = round(o.count * T.step, 1000);
    this.tally.inside[o.fault.kind]++;
  }

  private close(kind: Kind) {
    const o = this.open.get(kind);
    if (!o) return;
    this.open.delete(kind);
    this.tally.faults.push(o.fault);
  }

  private note(
    kind: Kind,
    rough: number,
    piece: Piece | null,
    at: Vector3,
    radius: number,
    own?: Box,
  ) {
    let o = this.open.get(kind);
    const isNew = !o;
    if (o) {
      this.keep(o);
      if (rough <= o.rough + 0.05) return;
      o.rough = rough;
    }
    let depth = rough;
    if (radius >= 0 && rough > radius) depth = radius + this.drawn.depth(at);
    if (o && depth <= o.fault.depth) return;
    const { me, world } = this;
    const box = own ?? (piece ? this.drawn.boxOf(piece, at) : null);
    if (piece) this.drawn.velocity(piece, at, T.step, this.limb);
    else this.limb.set(0, 0, 0);
    const now = this.step * T.step;
    let nearest = Infinity;
    for (const b of world.giant.parts) nearest = Math.min(nearest, toBox(b, at));
    let plate = 99;
    for (const b of world.giant.plates) if (!b.broken) plate = Math.min(plate, toBox(b.box, at));
    const held = me.on?.box ?? me.hook?.box ?? null;
    if (!o) {
      const carried = !!held && !!box && this.carrier(held) === this.carrier(box);
      const limbSpeed = this.limb.length();
      // Struck: had the limb stayed where it was 0.1 s ago the hunter would be clear, and had
      // the hunter stayed the limb would still have reached them.
      let isStruck = false;
      if (kind === "hunter" && piece && !carried && limbSpeed > 2) {
        const edge = radius - LIMIT.hunter;
        const inside = (v: Vector3) => this.drawn.one(piece, v, radius, this.h2, true).d < edge;
        isStruck =
          !inside(this.p.copy(at).addScaledVector(this.limb, 0.1)) &&
          inside(this.p.copy(at).addScaledVector(this.moved, -0.1));
      }
      const fault: Fault = {
        kind,
        map: world.map,
        seed: this.setup.seed,
        player: this.setup.player,
        fps: this.fps,
        step: this.step,
        worst: this.step,
        depth: 0,
        seconds: 0,
        part: "",
        doing: "",
        began: doing(me, { sinceThrown: now - this.thrown, isStruck }),
        state: me.state,
        speed: round(this.moved.length(), 10),
        limbSpeed: round(limbSpeed, 10),
        sinceJump: this.jumped < 0 ? -1 : round(now - this.jumped),
        at: [],
        local: [],
        box: 0,
        plate: 0,
        mood: world.giant.mood,
        held: held?.name ?? "",
      };
      o = { fault, last: -1, count: 0, rough, isStruck };
      this.open.set(kind, o);
      this.keep(o);
    }
    const f = o.fault;
    f.depth = round(depth);
    f.worst = this.step;
    f.part = box?.name ?? "unknown";
    f.at = list(at);
    f.local = box ? list(box.toLocal(at, this.p)) : [];
    f.box = round(nearest);
    f.plate = round(plate);
    f.doing = doing(me, { sinceThrown: now - this.thrown, isStruck: o.isStruck });
    f.state = me.state;
    f.speed = round(this.moved.length(), 10);
    f.limbSpeed = round(this.limb.length(), 10);
    f.held = held?.name ?? "";
    f.sinceJump = this.jumped < 0 ? -1 : round(now - this.jumped);
    if (isNew) this.setup.watch?.(f, this);
  }

  private carrier(box: Box) {
    return this.world.giant.plates.find((p) => p.box === box)?.part ?? box;
  }

  finish(): Tally {
    for (const kind of [...this.open.keys()]) this.close(kind);
    this.tally.faults.sort((a, b) => a.step - b.step);
    return this.tally;
  }
}

/** The picture shakes at random. With a seed the same hunt gives the same faults. */
export function seeded<V>(seed: number, run: () => V): V {
  const real = Math.random;
  Math.random = random(seed + 101);
  try {
    return run();
  } finally {
    Math.random = real;
  }
}
