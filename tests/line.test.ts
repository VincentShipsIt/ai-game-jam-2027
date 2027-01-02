import { expect, test } from "bun:test";
import { type InstancedMesh, Line3, PerspectiveCamera, Scene, Vector2, Vector3 } from "three";
import { Cable } from "../src/render/cable";
import { ChaseCamera } from "../src/render/camera";
import { arcOf, BACK, bend, Line, type LineState } from "../src/render/line";
import { exitOf, leastWidth, RIM } from "../src/render/look/cord";
import { createBot } from "../src/sim/bot";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { Inside } from "../src/sim/inside";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

/** One hunter in front of a shin plate, and what its cable shows. */
function before() {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const g = world.giant as Giant;
  Object.assign(world, { decide: () => {} });
  const plate = g.plateAt("shin", 1);
  me.pos.set(plate.box.pos.x - 10, 0, plate.box.pos.z + 45);
  const line = new Line();
  const seen: LineState[] = [];
  const heard = { threw: 0, bit: 0, tightened: 0, letGo: 0, events: 0 };
  const step = (input: Partial<Input> = {}) => {
    const look = plate.box.pos.clone().sub(eye(me, new Vector3())).normalize();
    world.send(me.id, { ...idle(), look, ...input });
    world.step();
    for (const e of world.events) if (e.type === "throw" && e.who === me.id) heard.events++;
    line.step(me, me.pos, T.step);
    if (seen.at(-1) !== line.state) seen.push(line.state);
    for (const k of ["threw", "bit", "tightened", "letGo"] as const) if (line[k]) heard[k]++;
  };
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) step(input);
  };
  return { world, me, g, plate, line, seen, heard, step, play };
}

test("a throw is heard in the step the hook leaves, outside and inside", () => {
  const f = before();
  f.step({ hook: true });
  expect(f.heard.events).toBe(1);
  expect(f.me.hook!.flight).toBeGreaterThan(0);
  f.play(0.5, { hook: true });
  expect(f.heard.events).toBe(1);

  const hall = new Inside(1, 1, 10);
  const me = hall.fighters[0];
  hall.send(me.id, { ...idle(), hook: true });
  hall.step();
  expect(hall.events).toContainEqual({ type: "throw", who: me.id });
});

test("thrown, bitten, reeled in, let go and home again within a quarter of a second", () => {
  const f = before();
  f.play(T.step);
  f.play(0.05, { hook: true });
  expect(f.line.state).toBe("thrown");
  expect(f.line.out).toBeGreaterThan(0);
  expect(f.line.out).toBeLessThan(1);
  f.play(0.5);
  expect(f.me.state).toBe("zip");
  expect(f.line.state).toBe("reeling");
  expect(f.line.reel).toBeGreaterThan(0);
  f.step({ dodge: true });
  expect(f.line.state).toBe("back");
  f.play(BACK / 2);
  expect(f.line.out).toBeGreaterThan(0.2);
  expect(f.line.out).toBeLessThan(1);
  f.play(BACK / 2 + 0.05);
  expect(f.seen).toEqual(["home", "thrown", "reeling", "back", "home"]);
  expect(f.heard).toEqual({ threw: 1, bit: 1, tightened: 1, letGo: 1, events: 1 });
});

test("the cable is slack, tight or reeled in as the rules have it, and keeps their tension", () => {
  const f = before();
  f.play(0.5, { hook: true });
  expect(f.me.state).toBe("tether");
  f.me.strain = 0;
  f.me.taut = 0;
  f.line.step(f.me, f.me.pos, T.step);
  expect(f.line.state).toBe("slack");
  f.me.strain = 0.6;
  f.line.step(f.me, f.me.pos, T.step);
  expect(f.line.state).toBe("tight");
  expect(f.line.tension).toBe(0.6);
  expect(f.line.tightened).toBe(true);

  // Hanging on it.
  f.me.hook!.hanging = true;
  f.me.pos.y = 20;
  const at = f.me.hook!.box.toWorld(f.me.hook!.local, new Vector3());
  f.me.hook!.length = at.distanceTo(f.me.pos);
  f.me.hook!.box.velocityAt(f.me.hook!.local, T.step, f.me.vel);
  f.line.step(f.me, f.me.pos, T.step);
  expect(f.line.state).toBe("tight");
  f.me.reel = 20;
  f.line.step(f.me, f.me.pos, T.step);
  expect(f.line.state).toBe("reeling");
  f.me.reel = -10;
  f.line.step(f.me, f.me.pos, T.step);
  expect(f.line.state).toBe("slack");
});

test("in a hunt, moves that carry the hunter against gravity show a cable that pulls that way", () => {
  const count: Record<string, { all: number; pulled: number; along: number }> = {};
  const way = new Vector3();
  // One hunt has only a handful of rises, and a single one round an overhang would decide.
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const world = new World(seed);
    const me = world.join()!;
    const bot = createBot();
    const line = new Line();
    while (world.outcome === "fighting" && world.time < 60) {
      world.send(me.id, bot(world, me));
      world.step();
      line.step(me, me.pos, T.step);
      const act = me.moves.act;
      if (!act || !me.course || me.state !== "air") continue;
      if (!(act.isCarried || act.move === "rise") || (act.move === "pass" && act.hasLanded))
        continue;
      count[act.move] ??= { all: 0, pulled: 0, along: 0 };
      const c = count[act.move];
      c.all++;
      if (!line.isCarrying) continue;
      c.pulled++;
      if (way.copy(me.vel).normalize().dot(line.way) > 0) c.along++;
    }
  }
  for (const move of ["pass", "rise"]) {
    const c = count[move];
    expect(c.pulled / c.all).toBeGreaterThan(0.75);
    expect(c.along / c.pulled).toBeGreaterThan(0.9);
  }
  // A steep dive is a fall.
  expect(count.dive.pulled / count.dive.all).toBeLessThan(0.5);
});

test("the cable comes home when the giant falls", () => {
  const world = new World(7);
  const me = world.join()!;
  const bot = createBot();
  const line = new Line();
  const step = () => {
    world.step();
    line.step(me, me.pos, T.step);
  };
  while (world.outcome === "fighting" && world.time < 300) {
    world.send(me.id, bot(world, me));
    step();
  }
  expect(world.outcome).toBe("won");
  expect(line.isOut).toBe(true);
  for (let t = 0; t < BACK + 0.1; t += T.step) step();
  expect(line.isOut).toBe(false);
});

test("the least width of the cable on a phone and on a desk", () => {
  expect(leastWidth(390, 844)).toBe(3);
  expect(leastWidth(1440, 900)).toBe(3.5);
  expect(RIM).toBeGreaterThanOrEqual(1);
});

test("a marker sits where the cable leaves the picture", () => {
  const camera = new PerspectiveCamera(60, 2, 0.3, 1000);
  camera.updateMatrixWorld();
  const screen = new Vector2(1000, 500);
  const at = new Vector2(),
    way = new Vector2();
  const from = new Vector3(0, 0, -10);
  const exit = (x: number, y: number, z: number) =>
    exitOf(camera, from, new Vector3(x, y, z), screen, 20, at, way);
  expect(exit(2, 1, -30)).toBe(false);
  expect(exit(100, 0, -30)).toBe(true);
  expect(at.x).toBeCloseTo(480);
  expect(way.x).toBeCloseTo(1);
  expect(exit(0, 100, -30)).toBe(true);
  expect(at.y).toBeCloseTo(230);
  // Behind the eye.
  expect(exit(-5, 0, 10)).toBe(true);
  expect(at.x).toBeCloseTo(-480);
});

test("the camera turns a little toward the hook, unless the player turns it", () => {
  const turned = (hands: number) => {
    const f = before();
    f.me.pos.set(f.g.body.x, 30, f.g.body.z + 110);
    f.me.state = "swing";
    const chase = new ChaseCamera();
    chase.lens.aspect = 16 / 9;
    chase.idle = hands;
    chase.tether = f.me.pos.clone().add(new Vector3(30, 25, -20));
    const look = new Vector3(0, 0, -1);
    let most = 0;
    const last = look.clone(),
      now = new Vector3();
    for (let i = 0; i < 120; i++) {
      chase.follow(f.world, f.me, look, T.step);
      chase.lens.getWorldDirection(now);
      if (i) most = Math.max(most, last.angleTo(now));
      last.copy(now);
    }
    // It is only picture: aim and steering stay with the player.
    expect(chase.isSwung).toBe(false);
    expect(chase.seen.angleTo(look)).toBeLessThan(1e-6);
    chase.lens.updateMatrixWorld();
    const seen = f.me.pos
      .clone()
      .setY(f.me.pos.y + 1.3)
      .project(chase.lens);
    expect(Math.abs(seen.x)).toBeLessThan(0.8);
    expect(Math.abs(seen.y)).toBeLessThan(0.8);
    return { now, most, shift: chase.shift.length() };
  };
  const free = turned(5),
    held = turned(0);
  const angle = free.now.angleTo(held.now);
  expect(angle).toBeGreaterThan(0.1);
  expect(angle).toBeLessThan(0.6);
  expect(free.most).toBeLessThan(0.03);
  expect(free.shift).toBeGreaterThan(0.1);
  expect(held.shift).toBe(0);
});

test("a thrown cable flies out as one arc, without a knot", () => {
  const path = new Float32Array(48 * 3);
  const from = new Vector3(0, 1, 0);
  for (const to of [new Vector3(0, 30, -30), new Vector3(20, 0, 5), new Vector3(0, 40, 0)]) {
    const straight = new Line3(from, to);
    const b = arcOf(from.distanceTo(to), 0.5, {
      hang: 0,
      side: 0,
      wave: 1,
      turns: 2,
      phase: 0,
      tremble: 1,
    });
    bend(from, to, b, path);
    const at = (i: number) => new Vector3().fromArray(path, i * 3);
    const off = (i: number) => at(i).sub(straight.closestPointToPoint(at(i), true, new Vector3()));
    const middle = off(24);
    expect(middle.length()).toBeGreaterThan(0.5);
    let last = 0;
    for (let i = 1; i < 47; i++) {
      // Always to the same side, out to the middle and back.
      expect(off(i).normalize().dot(middle.clone().normalize())).toBeGreaterThan(0.999);
      const d = off(i).length();
      if (i <= 23) expect(d).toBeGreaterThan(last);
      else if (i > 24) expect(d).toBeLessThan(last);
      last = d;
    }
  }
});

test("the wake behind the hunter is gone while a cable is out", () => {
  const f = before();
  const scene = new Scene();
  const cable = new Cable(scene);
  const wake = scene.children.at(-1) as InstancedMesh;
  const at = new Vector3();
  const fly = () => {
    for (let i = 0; i < 40; i++) {
      cable.follow(f.me, T.step);
      cable.trail(at.set(i, 10, 0), 1, T.step + 1e-4);
    }
    return wake.count;
  };
  expect(fly()).toBeGreaterThan(0);
  f.step({ hook: true });
  expect(fly()).toBe(0);
});
