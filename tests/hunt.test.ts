import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { createBot } from "../src/sim/bot";
import { idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

function play(seed: number, seconds: number) {
  const world = new World(seed);
  const me = world.join()!;
  const bot = createBot();
  const log: string[] = [];
  for (let i = 0; i < seconds * 60 && world.outcome === "fighting"; i++) {
    world.send(me.id, bot(world, me));
    world.step();
    for (const e of world.events)
      if (["rip", "knees", "roar", "snap", "won", "lost", "takeover", "thrown"].includes(e.type))
        log.push(`${world.time.toFixed(1)} ${e.type}${e.type === "rip" ? ` ${e.plate.name}` : ""}`);
    for (const f of world.fighters)
      if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z)) throw new Error(`lost fighter ${f.id}`);
  }
  return { world, me, log };
}

test("an average player can win the hunt, and it lasts a few minutes", () => {
  const results = [1, 2, 3].map((seed) => play(seed, 600));
  if (process.env.LOG)
    for (const r of results)
      console.log(
        r.world.outcome,
        r.world.giant.progress.toFixed(2),
        r.world.reserves,
        r.log.join(" | "),
      );
  for (const { world } of results) {
    expect(world.outcome).toBe("won");
    expect(world.time).toBeGreaterThan(75);
  }
});

test("a player who does nothing loses the town", () => {
  const world = new World(4);
  const me = world.join()!;
  for (let i = 0; i < 60 * 900 && world.outcome === "fighting"; i++) {
    world.send(me.id, idle());
    world.step();
  }
  if (process.env.LOG)
    console.log(
      "idle",
      world.outcome,
      world.time,
      world.giant.plates.map((p) => p.tear | 0),
    );
  expect(world.outcome).toBe("lost");
});

test("the same seed and inputs replay the same fight", () => {
  const a = play(7, 60);
  const b = play(7, 60);
  expect(a.me.pos).toEqual(b.me.pos);
  expect(a.log).toEqual(b.log);
});

test("people take over computer fighters and hand them back", () => {
  const world = new World(1, 0, 3);
  const people = [world.join()!, world.join()!, world.join()!];
  expect(new Set(people.map((p) => p.id)).size).toBe(3);
  expect(world.join()).toBeNull();
  world.leave(people[1].id);
  expect(world.join()!.id).toBe(people[1].id);
  expect(world.fighters).toHaveLength(3);
});

test("a dodge passes through a ring, standing still does not", () => {
  for (const dodge of [true, false]) {
    const world = new World(1, 0, 1);
    const me = world.join()!;
    me.pos.set(0, 0, 0);
    world.rings.push({ id: 99, at: new Vector3(0, 0, -20), radius: 12, max: 40, damage: 20 });
    for (let i = 0; i < 40; i++) {
      const input = idle();
      input.dodge = dodge && i === 14;
      input.look.set(1, 0, 0);
      world.send(me.id, input);
      world.step();
    }
    expect(me.health).toBe(dodge ? 100 : 80);
  }
});

test("holding too long on a fast plate snaps the cable", () => {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  me.strain = 0.999;
  const plate = (world.giant as Giant).plateAt("shin");
  me.pos.set(-14, 0, world.giant.body.z - 25);
  me.state = "tether";
  me.held.hook = true;
  me.hook = { flight: 0, box: plate.box, plate, local: new Vector3(), length: 25, hanging: false };
  let snapped = false;
  for (let i = 0; i < 60 * 8 && !snapped; i++) {
    const input = idle();
    input.hook = true;
    world.send(me.id, input);
    world.step();
    snapped = world.events.some((e) => e.type === "snap");
    if (!snapped && me.hook) me.strain = Math.max(me.strain, 0.97);
  }
  expect(snapped).toBe(true);
  expect(me.health).toBeLessThan(100);
  expect(T.hook.snapDamage).toBeGreaterThan(0);
});

// Hauling lives on with the giants that are not cut yet.
test("a haul tears more when the giant has just pulled the cable tight", () => {
  const tornBy = (caught: boolean) => {
    const world = new World(1, 1, 1);
    const me = world.join()!;
    const plate = world.giant.plates[1];
    const { x, z } = plate.box.pos;
    me.pos.set(x + Math.sign(x || 1) * 20, 0, z + 25);
    me.state = "tether";
    me.held.hook = true;
    me.hook = {
      flight: 0,
      box: plate.box,
      plate,
      local: new Vector3(),
      length: 25,
      hanging: false,
    };
    const input = { ...idle(), hook: true };
    let waited = 0;
    for (let i = 0; i < 60 * 20; i++) {
      // Early in the pull, or well after it started.
      const ready = caught ? me.taut > 0 : me.taut > T.hook.catchTime;
      const before = plate.tear;
      world.send(me.id, { ...input, strike: ready });
      world.step();
      me.strain = 0;
      waited++;
      const haul = world.events.find((e) => e.type === "haul");
      if (haul?.type === "haul") {
        expect(haul.caught).toBe(caught);
        return plate.tear - before;
      }
    }
    throw new Error(`no haul in ${waited} steps`);
  };
  expect(tornBy(true)).toBeGreaterThan(tornBy(false) * 2);
});
