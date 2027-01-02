/**
 * The part of the page that moves the camera, without a browser: the steps and pictures of `frame`
 * in main.ts, and the real `View` and `InsideView` with everything but their camera left out. So a
 * hunt is seen through the same lines of code as in the game: who bumps the camera, what is
 * corrected after it, and where the aim lies.
 */
import "../faults/canvas";
import { Vector3 } from "three";
import { Controls } from "../../src/input";
import { bestLook, ChaseCamera, watchLook } from "../../src/render/camera";
import { InsideView } from "../../src/render/inside";
import { View } from "../../src/render/scene";
import type { Fighter, Input } from "../../src/sim/fighter";
import { HEART, type Inside } from "../../src/sim/inside";
import { WORN } from "../../src/sim/stages";
import { T } from "../../src/sim/tuning";
import { eye, type World } from "../../src/sim/world";
import { Body } from "../faults/body";

export const DT = T.step;

/** Stands in for everything a view draws that is no camera. */
const nothing: unknown = new Proxy(() => nothing, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === "then" ? undefined : nothing),
  set: () => true,
  has: () => false,
  apply: () => nothing,
});

/** An object of a class, made without its constructor. What is not in `own` does nothing. */
function bare<V extends object>(type: { prototype: V }, own: Record<string, unknown>): V {
  const at: V = Object.create(type.prototype);
  for (const [key, value] of Object.entries(own))
    Object.defineProperty(at, key, { value, writable: true, configurable: true });
  return new Proxy(at, {
    get: (o, key, self) => (key in o ? Reflect.get(o, key, self) : nothing),
  });
}

/** The numbers inside the camera that say which of its parts turned the view. */
export interface Inner {
  fixX: number;
  fixY: number;
  leanX: number;
  leanY: number;
  cling: number;
  shake: number;
  side: number;
  up: number;
}
const num = (o: unknown, ...path: string[]) => {
  let at: unknown = o;
  for (const key of path) at = at && typeof at === "object" ? Reflect.get(at, key) : undefined;
  return typeof at === "number" ? at : 0;
};

/** Where the computer player looks inside. The same lines as `watchInside` in main.ts. */
function watchInside(hall: Inside, me: Fighter, out: Vector3) {
  const near = hall.spirits
    .filter((s) => s.alive && s.area === hall.area)
    .sort((a, b) => a.pos.distanceTo(me.pos) - b.pos.distanceTo(me.pos))[0];
  const bud = hall.buds.find((b) => b.open && b.area === hall.area);
  if (me.state === "swing" && (hall.street || hall.lung) && near) {
    out.set(0, -0.2, -1).normalize();
    return;
  }
  out.copy(hall.choosing ? HEART : (near?.box.pos ?? bud?.box.pos ?? HEART)).sub(me.pos);
  if (!near && !hall.choosing && me.state === "air") out.set(0, -0.1, -1);
  out.normalize();
  if (near) out.setY(-0.14).normalize();
}

export class Page {
  readonly chase = new ChaseCamera();
  readonly body: Body;
  /** What the mouse turned. `guide` of the game turns it too. */
  readonly controls = { yaw: Math.PI, pitch: -0.08, still: 9 };
  readonly look = new Vector3(0, 0, -1);
  private readonly shown = new Vector3(0, 0, -1);
  private readonly goal = new Vector3();
  private readonly view: View | null = null;
  private readonly hallView: InsideView | null = null;
  /** Seconds the picture stands still after a hard blow. */
  freeze = 0;
  time = 0;
  /** Milliseconds the camera took for the last picture. */
  cost = 0;
  /** How far the game turned the player's own look in this picture: right and down are positive. */
  readonly guided = { x: 0, y: 0 };
  /** A hit shook the camera since the last picture. */
  wasHit = false;
  /** Where the camera put the lens before anything else moved it. */
  readonly placed = new Vector3();

  constructor(
    readonly world: World,
    readonly me: Fighter,
    readonly hall: Inside | null,
    /** The computer plays, and the game steers the view. */
    readonly isWatched: boolean,
    aspect = 16 / 9,
  ) {
    const { chase } = this;
    chase.lens.aspect = aspect;
    const follow = chase.follow.bind(chase);
    chase.follow = (...a) => {
      const from = performance.now();
      follow(...a);
      this.cost = performance.now() - from;
      this.placed.copy(chase.lens.position);
    };
    const bump = chase.bump.bind(chase);
    chase.bump = (...a) => {
      this.wasHit = true;
      bump(...a);
    };
    const rules = (hall ?? world) as World;
    this.body = new Body(rules);
    const { body } = this;
    const hunters = new Proxy(body.look, {
      get(o, key) {
        if (key === "draw")
          return (w: World, f: Fighter, look: Vector3, lens: Vector3, dt: number, time: number) =>
            body.pose(w, f, look, lens, dt, time);
        const value: unknown = Reflect.get(o, key, o);
        return typeof value === "function" ? value.bind(o) : value;
      },
    });
    const own = { chase, camera: chase.lens, hunters };
    if (hall) this.hallView = bare(InsideView, own);
    else this.view = bare(View, { ...own, world, pulled: null, isWaiting: false });
    if (hall) this.controls.pitch = -0.1;
  }

  get lens() {
    return this.chase.lens;
  }
  get inner(): Inner {
    const c = this.chase;
    return {
      fixX: num(c, "fix", "x", "x"),
      fixY: num(c, "fix", "y", "x"),
      leanX: num(c, "lean", "x", "x"),
      leanY: num(c, "lean", "y", "x"),
      cling: num(c, "cling"),
      shake: num(c, "shake"),
      side: num(c, "side"),
      up: num(c, "up"),
    };
  }
  /** Where the cross points, as `sight` in main.ts. */
  cross(out: Vector3) {
    const swung = this.view?.swung;
    return swung ? out.copy(swung) : this.ahead(out);
  }
  private ahead(out: Vector3) {
    const { yaw, pitch } = this.controls;
    const c = Math.cos(pitch);
    return out.set(Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c);
  }
  /** The hand on the mouse, as `Controls.turn`. */
  turn(x: number, y: number) {
    const { controls } = this;
    if (x || y) controls.still = 0;
    controls.yaw -= x;
    controls.pitch = Math.min(1.35, Math.max(-1.1, controls.pitch - y));
  }
  /** Points the throw at what the cross covers, as `aimed` in main.ts. */
  aimed(input: Input) {
    const { lens, me } = this;
    const dir = this.cross(new Vector3());
    const aim = (this.hall ?? this.world).aimAt(lens.position, dir, me.rig.range + 12);
    const target = aim ? aim.point : lens.position.clone().addScaledVector(dir, me.rig.range);
    input.look = target.clone().sub(eye(me, new Vector3())).normalize();
    return input;
  }

  /** One step of the rules with this input, and what the picture makes of its events. */
  step(input: Input | null) {
    const { world, hall, me } = this;
    this.controls.still += DT;
    const rules = hall ?? world;
    if (input) rules.send(me.id, input);
    rules.step();
    this.notice();
  }
  /** What the picture makes of the events of this step. */
  notice() {
    if (this.hall) this.reactInside(this.hall);
    else this.react();
  }

  /** The events that move the camera or stop the picture, as `react` in main.ts. */
  private react() {
    const { world, me } = this;
    const view = this.view!;
    for (const e of world.events) {
      if (e.type === "impact") view.kick(e.at, e.size);
      else if (e.type === "won") world.giant.setMood("dead");
      else if (e.type === "mend") view.mend(e.plate);
      else if (e.type === "rip") {
        view.rip(e.plate);
        if (!world.giant.isDirect) this.freeze = 0.09;
      } else if (e.type === "strike" && e.who === me.id) view.strike(e.at, e.hit);
      else if (e.type === "blow" && e.who === me.id) {
        if (e.move === "arrive") view.arrive(e.at, e.feel, me);
        else if (e.move === "pass") view.pass(e.at, e.speed, me);
        else view.blow(e.at, e.move, e.weight, e.feel, me);
      } else if (e.type === "wiped") view.wipe(e.at);
      else if (e.type === "stage") {
        if (e.to === "cracked" || e.to === "loose") view.crack(e.plate, WORN.indexOf(e.to), me);
      } else if (e.type === "slap") view.slap(e.at);
      else if (e.type === "haul" && e.who === me.id) {
        view.haul(e.at, e.caught);
        if (e.caught) this.freeze = 0.05;
      } else if (e.type === "friend" && e.part === "helps") view.kick(e.at, 60);
    }
  }

  /** As `reactInside` in main.ts. */
  private reactInside(hall: Inside) {
    const view = this.hallView!;
    for (const e of hall.events) {
      if ("who" in e && e.who !== this.me.id) continue;
      if (e.type === "strike") {
        view.strike(e.at, e.hit, e.heavy);
        if (e.hit) this.freeze = e.heavy ? 0.07 : 0.03;
      } else if (e.type === "haul") {
        view.haul(e.at, e.caught);
        if (e.caught) this.freeze = 0.05;
      } else if (e.type === "loose") this.freeze = 0.05;
      else if (e.type === "flood") view.rumble(0.5);
      else if (e.type === "rip") {
        view.rumble(0.8);
        this.freeze = 0.1;
      } else if (e.type === "groan") view.rumble(0.45);
      else if (e.type === "turn") view.rumble(0.6);
      else if (e.type === "breath") view.rumble(e.isIn ? 0.25 : 0.6);
      else if (e.type === "land") view.land(e.at);
      else if (e.type === "cut") view.rumble(0.8);
    }
  }

  /** One picture, as the second half of `frame` in main.ts. */
  draw() {
    const { world, me, hall, controls, look, goal } = this;
    this.time += DT;
    this.guided.x = this.guided.y = 0;
    if (this.isWatched) {
      if (hall) watchInside(hall, me, goal);
      else watchLook(world, me, goal.copy(this.shown));
      goal.y = Math.min(goal.y, 0.35);
      this.shown.lerp(goal.normalize(), 1 - Math.exp(-2.5 * DT)).normalize();
      look.copy(this.shown);
      controls.yaw = Math.atan2(look.x, look.z);
      controls.pitch = Math.asin(look.y);
    } else {
      const isDirect = !hall && world.giant.isDirect && world.outcome === "fighting";
      const better = bestLook(me, goal, isDirect ? this.ahead(look) : undefined);
      const { yaw, pitch } = controls;
      if (better) Controls.prototype.guide.call(controls, better, DT);
      this.guided.x = yaw - controls.yaw;
      this.guided.y = pitch - controls.pitch;
      this.ahead(look);
    }
    if (hall) this.hallView!.draw(hall, me, look, DT, this.time);
    else {
      this.view!.idle = this.isWatched ? Number.POSITIVE_INFINITY : controls.still;
      this.view!.draw(world, me, look, DT, this.time);
    }
    this.lens.updateMatrixWorld();
  }
}
