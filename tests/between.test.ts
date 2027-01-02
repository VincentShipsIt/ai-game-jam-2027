import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { player } from "../e2e/faults/players";
import { Between } from "../src/render/between";
import { ChaseCamera } from "../src/render/camera";
import { Keelpicker } from "../src/sim/keelpicker";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

/** Everything a picture could have moved, as the rules hold it. */
function state(world: World) {
  const all: number[] = [world.time, world.rings.length];
  for (const f of world.fighters)
    all.push(...f.pos.toArray(), ...f.vel.toArray(), f.facing, f.health, f.hook?.flight ?? -1);
  const giants = [world.giant, ...world.friends.map((f) => f.actor)];
  for (const g of giants) {
    all.push(...g.body.toArray());
    if (g instanceof Keelpicker) all.push(...g.hub.toArray(), g.curl, g.yaw);
    for (const b of [...g.parts, ...g.plates.map((p) => p.box)])
      all.push(...b.pos.toArray(), ...b.quat.toArray(), ...b.prevPos.toArray());
  }
  for (const f of world.friends) all.push(...f.at.toArray(), ...f.quat.toArray());
  for (const r of world.rings) all.push(r.radius);
  return all;
}

function hunt(map: number, seed: number, who: string, pictures: number, seconds = 20) {
  const world = new World(seed, map);
  if (map === 2) world.invite([0, 1]);
  const me = world.join()!;
  const bot = player(who, map, seed);
  const between = new Between();
  const seen: number[][] = [];
  for (let i = 0; i < seconds * 60; i++) {
    world.send(me.id, { ...bot(world, me), call: i % 600 === 300 });
    between.before(world);
    world.step();
    for (let k = 0; k < pictures; k++)
      between.show(world, k / pictures, () => {
        // What the crosshair asks while the picture is drawn.
        world.aimAt(me.pos, new Vector3(0, 0.2, -1).normalize());
        world.plateNear(me, new Vector3(0, 0, -1));
      });
    if (i % 20 === 0) seen.push(state(world));
  }
  return seen;
}

for (const [map, name] of ["Breakpalm", "Keelpicker", "Hushbill and friends"].entries())
  test(`the rules never notice pictures between two steps: ${name}`, () => {
    for (const who of ["bot", "wild"]) expect(hunt(map, 3, who, 5)).toEqual(hunt(map, 3, who, 0));
  });

test("a picture halfway shows everyone halfway, at their true speed, and puts them back", () => {
  const world = new World(2, 1);
  const me = world.join()!;
  const between = new Between();
  for (let i = 0; i < 90; i++) world.step();
  const box = world.giant.head;
  const old = box.pos.clone();
  const stood = me.pos.clone();
  between.before(world);
  world.step();
  me.pos.x += 1;
  const now = state(world);
  const moved = box.pos.clone().sub(old);
  expect(moved.length()).toBeGreaterThan(0);
  between.show(world, 0.5, () => {
    expect(box.pos.distanceTo(old.clone().addScaledVector(moved, 0.5))).toBeLessThan(1e-9);
    expect(box.pos.clone().sub(box.prevPos).distanceTo(moved)).toBeLessThan(1e-9);
    expect(me.pos.x).toBeCloseTo((stood.x + now[2 + 11 * me.id]) / 2, 9);
  });
  expect(state(world)).toEqual(now);
  expect(() =>
    between.show(world, 0.5, () => {
      throw new Error("lost the picture");
    }),
  ).toThrow("lost the picture");
  expect(state(world)).toEqual(now);
});

test("whoever is put somewhere else is not drawn on the way there", () => {
  const world = new World(1, 0);
  const me = world.join()!;
  const between = new Between();
  between.before(world);
  world.step();
  me.pos.x += 80;
  const at = me.pos.clone();
  between.show(world, 0.3, () => expect(me.pos.equals(at)).toBe(true));
  // And after leaving the body there is no step to come from.
  me.pos.x += 1;
  between.forget();
  between.show(world, 0.3, () => expect(me.pos.x).toBe(at.x + 1));
});

/** How unevenly the lens travels from picture to picture, in metres, and how often it cuts. */
function travel(isBetween: boolean) {
  const world = new World(4, 0);
  const me = world.join()!;
  const bot = player("swing", 0, 4);
  const between = new Between();
  const chase = new ChaseCamera();
  chase.lens.aspect = 16 / 9;
  chase.tether = null;
  const look = new Vector3(0, 0, -1);
  const last = new Vector3();
  const way = new Vector3();
  const step = new Vector3();
  let size = 0;
  const seen = { uneven: 0, cuts: 0 };
  for (let i = 0; i < 20 * 60; i++) {
    const input = bot(world, me);
    world.send(me.id, input);
    between.before(world);
    world.step();
    for (let k = 0; k < 5; k++)
      between.show(world, isBetween ? k / 5 : 1, () => {
        // A mouse turns the view with every picture.
        look.lerp(input.look, 0.01).normalize();
        chase.follow(world, me, look, T.step / 5);
        const at = chase.lens.position;
        const far = at.distanceTo(me.pos);
        step.copy(at).sub(last);
        if (i > 60) {
          seen.uneven += step.distanceTo(way);
          if (Math.max(far / size, size / far) > 1.2) seen.cuts++;
        }
        size = far;
        way.copy(step);
        last.copy(at);
      });
  }
  return seen;
}

test("at 300 pictures a second the lens travels evenly and never cuts", () => {
  const even = travel(true);
  expect(even.cuts).toBe(0);
  expect(even.uneven).toBeLessThan(travel(false).uneven / 10);
});
