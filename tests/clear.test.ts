import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { player } from "../e2e/faults/players";
import type { Box } from "../src/sim/boxes";
import type { Giant } from "../src/sim/giant";
import { LANDS } from "../src/sim/round";
import { World } from "../src/sim/world";

const at = new Vector3();
const inside = (box: Box, p: Vector3) => {
  box.toLocal(p, at);
  return Math.abs(at.x) < box.half.x && Math.abs(at.y) < box.half.y && Math.abs(at.z) < box.half.z;
};

for (const [map, name] of LANDS.entries())
  test(`${name}: the company stays out of stone and armour, on foot and in flight`, () => {
    const world = new World(2, map);
    const me = world.join()!;
    const bot = player("bot", map, 2);
    const g = world.giant;
    const chest = new Vector3();
    let looks = 0,
      caught = 0;
    for (let s = 0; s < 60 * 50; s++) {
      world.send(me.id, bot(world, me));
      world.step();
      // Whoever is rolled over is hit, not pushed aside.
      if (s % 10 || g.mood === "roll") continue;
      const solid = [...g.parts, ...g.plates.filter((p) => !p.broken).map((p) => p.box)].filter(
        (b) => !g.strikes(b),
      );
      for (const f of world.fighters) {
        if (f === me || !f.alive) continue;
        looks++;
        chest.copy(f.pos).y += 1;
        if (solid.some((b) => inside(b, chest))) caught++;
      }
    }
    expect(caught / looks).toBeLessThan(0.001);
  });

test("when Breakpalm kneels, nobody of the company stays inside its arms", () => {
  const world = new World(3, 0, 120);
  const me = world.join()!;
  Object.assign(world, { decide: () => {} });
  const g = world.giant as Giant;
  me.pos.set(150, 0, g.body.z + 200);
  for (const f of world.fighters) if (f !== me) g.post(f, f.id * 2.4, false, f.pos);
  for (let s = 0; s < 60 * 8; s++) world.step();
  g.setMood("kneel");
  const chest = new Vector3();
  let caught = 0;
  for (let s = 0; s < 60 * 6; s++) {
    world.step();
    if (s < 90) continue;
    for (const f of world.fighters) {
      if (f === me || !f.alive) continue;
      chest.copy(f.pos).y += 1;
      if ([...g.fore, ...g.hand, ...g.shin].some((b) => inside(b, chest))) caught++;
    }
  }
  expect(caught).toBe(0);
});

test("carrying on as a hunter who flew over stone starts on open ground", () => {
  const world = new World(3, 0, 3);
  const me = world.join()!;
  Object.assign(world, { decide: () => {} });
  const g = world.giant as Giant;
  world.step();
  const [, next, other] = world.fighters;
  other.pos.set(150, 0, g.body.z + 150);
  next.pos.copy(g.foot[0].pos).setY(30);
  next.state = "air";
  world.step();
  me.pos.copy(next.pos).setY(0);
  me.state = "down";
  me.downFor = 3;
  world.step();
  expect(world.events.some((e) => e.type === "takeover")).toBe(true);
  expect(me.pos.y).toBe(0);
  expect(inside(g.foot[0], me.pos.clone().setY(1))).toBe(false);
});
