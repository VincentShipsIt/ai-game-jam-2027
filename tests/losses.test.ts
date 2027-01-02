import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { createBot } from "../src/sim/bot";
import { GROUND, TETHER } from "../src/sim/company";
import type { Giant, GiantEvent } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

/** A company with the one person far off and the giant left to itself. */
function gather(size = 60, seed = 3) {
  const world = new World(seed, 0, size + 1);
  const me = world.join()!;
  Object.assign(world, { decide: () => {} });
  const giant = world.giant as Giant;
  me.pos.set(150, 0, giant.body.z + 200);
  const play = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      world.step();
      each?.();
    }
  };
  const runners = world.fighters.filter((f) => f !== me && !world.company.isFlyer(f.id));
  return { world, me, giant, play, runners };
}

test("in a fight several of the company fall, each to a blow that was announced", () => {
  let fell = 0;
  const seeds = [1, 2, 3];
  for (const seed of seeds) {
    const world = new World(seed);
    const me = world.join()!;
    const bot = createBot();
    const own = world as unknown as { hearGiant(): void };
    const hear = own.hearGiant.bind(world);
    let said: GiantEvent[] = [];
    own.hearGiant = () => {
      said.push(...world.giant.events);
      hear();
    };
    let warned = -99;
    while (world.outcome === "fighting" && world.time < 300) {
      world.send(me.id, bot(world, me));
      said = [];
      world.step();
      for (const e of world.events) {
        if (e.type === "warn") warned = world.time;
        if (e.type !== "fell" || e.who === me.id) continue;
        fell++;
        expect(world.time - warned).toBeLessThan(5);
        const blow = said.some(
          (s) =>
            s.type === "slap" || (s.type === "impact" && (s.kind === "stomp" || s.kind === "slam")),
        );
        expect(blow || world.giant.mood === "sweep").toBe(true);
        expect(world.giant.low).toBe(false);
      }
    }
    expect(world.outcome).toBe("won");
  }
  expect(fell / seeds.length).toBeGreaterThanOrEqual(4);
  expect(fell / seeds.length).toBeLessThanOrEqual(14);
});

test("a step or a ring that nobody announced throws down but never kills", () => {
  const { world, giant, play, runners } = gather();
  const [a, b] = runners;
  for (const f of [a, b]) {
    f.pos.set(giant.body.x + 120, 0, giant.body.z + (f === a ? 0 : 80));
    f.health = 10;
  }
  play(T.step);
  giant.events.push({ type: "impact", kind: "step", at: a.pos.clone() });
  (world as unknown as { hearGiant(): void }).hearGiant();
  world.rings.push({
    id: 99,
    at: b.pos.clone().setX(b.pos.x - 10),
    radius: 10,
    max: 30,
    damage: 28,
  });
  play(0.1);
  for (const f of [a, b]) {
    expect(f.sinceHurt).toBeLessThan(1);
    expect(f.alive).toBe(true);
  }
});

test("more than a few heed a warning too late, and those caught under the foot fall", () => {
  const { world, giant, play, runners } = gather(300);
  play(0.5);
  const foot = giant.feet[1].clone().setY(0);
  const crowd = runners.filter((f) => [GROUND, TETHER].includes(world.company.mode[f.id]));
  expect(crowd.length).toBeGreaterThan(60);
  for (const [n, f] of crowd.entries()) {
    const turn = n * 2.4;
    f.pos.set(foot.x + 10.5 * Math.abs(Math.cos(turn)), 0, foot.z + 8 * Math.sin(turn));
    f.vel.set(0, 0, 0);
  }
  play(T.step);
  giant.attack("stomp", new Vector3(foot.x + 5, 0, foot.z));
  let fell = 0;
  play(2, () => {
    for (const e of world.events) if (e.type === "fell") fell++;
  });
  // Most get away in time.
  expect(fell).toBeGreaterThan(crowd.length * 0.03);
  expect(fell).toBeLessThan(crowd.length * 0.4);
});
