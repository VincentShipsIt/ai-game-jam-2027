import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { idle } from "../src/sim/fighter";
import type { Plate } from "../src/sim/giant";
import type { Serpent } from "../src/sim/serpent";
import { createSerpentBot } from "../src/sim/serpent-bot";
import { World } from "../src/sim/world";

function hunt(seed: number, size?: number) {
  const world = new World(seed, 1, size);
  return { world, me: world.join()!, giant: world.giant as Serpent };
}
function play(seed: number, seconds: number, coils = 2) {
  const { world, me, giant } = hunt(seed);
  const bot = createSerpentBot(coils);
  const log: string[] = [];
  let early = 0;
  while (world.outcome === "fighting" && world.time < seconds) {
    world.send(me.id, bot(world, me));
    world.step();
    for (const e of world.events) if (e.type === "rip") log.push(`${world.time} ${e.plate.name}`);
    if (log.length === 0) early = giant.chest.tear;
    for (const f of world.fighters)
      if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z)) throw new Error(`lost fighter ${f.id}`);
  }
  return { world, me, giant, log, early };
}

test("an average player can win the second hunt, whatever the order, and it takes longer", () => {
  for (const coils of [1, 2, 3])
    for (const seed of [1, 2, 3]) {
      const { world } = play(seed, 900, coils);
      expect(world.outcome).toBe("won");
      expect(world.time).toBeGreaterThan(90);
      expect(world.giant.progress).toBeLessThan(0.7);
    }
});

test("a player who does nothing loses the town to the second giant", () => {
  const { world, me } = hunt(4);
  while (world.outcome === "fighting" && world.time < 900) {
    world.send(me.id, idle());
    world.step();
  }
  expect(world.outcome).toBe("lost");
});

test("the second hunt replays exactly from the same seed", () => {
  const a = play(7, 60);
  const b = play(7, 60);
  expect(a.me.pos).toEqual(b.me.pos);
  expect(a.log).toEqual(b.log);
});

/** Hold a cable to a plate from the ground for a while, without hauling. */
function hold(plate: (g: Serpent) => Plate, when: (g: Serpent) => boolean, seconds: number) {
  const { world, me, giant } = hunt(1, 1);
  const target = plate(giant);
  for (let i = 0; i < 60 * 60 && !when(giant); i++) world.step();
  const at = target.box.pos;
  me.pos.set(at.x + 27, 0, at.z);
  me.state = "tether";
  me.held.hook = true;
  me.hook = {
    flight: 0,
    box: target.box,
    plate: target,
    local: new Vector3(),
    length: 27,
    hanging: false,
  };
  me.hook.length = me.pos.distanceTo(at);
  const before = target.tear;
  for (let i = 0; i < 60 * seconds; i++) {
    world.send(me.id, { ...idle(), look: new Vector3(-1, 0, 0), hook: true });
    world.step();
    me.strain = 0;
  }
  return target.tear - before;
}

test("a band tears when its own coil rises, and hardly while another one does", () => {
  const middle = (g: Serpent) => g.coils[1].bands[0];
  const own = hold(middle, (g) => g.mood === "walk" && g.turn === 1 && g.clock < 0.1, 2.2);
  const other = hold(middle, (g) => g.mood === "walk" && g.turn === 0 && g.clock < 0.1, 2.2);
  expect(own).toBeGreaterThan(other * 2);
});

test("the collar holds until the head is stuck", () => {
  const collar = (g: Serpent) => g.collar;
  const up = hold(collar, (g) => g.mood === "walk", 2);
  const { world, giant } = hunt(1, 1);
  for (let i = 0; i < 60; i++) world.step();
  giant.aim.set(giant.body.x + 5, 0, giant.body.z + 45);
  giant.setMood("bite");
  expect(giant.gives).toBe(false);
  for (let i = 0; i < 60 * 2; i++) world.step();
  expect(giant.gives).toBe(true);
  expect(giant.head.pos.y).toBeLessThan(14);
  expect(up).toBeLessThan(3);
});

test("each broken coil keeps its head stuck longer, and it never lifts again", () => {
  const { world, giant } = hunt(1, 1);
  const before = giant.stuckFor;
  for (const band of giant.coils[2].bands) band.broken = true;
  expect(giant.crippled).toBe(1);
  expect(giant.stuckFor).toBeGreaterThan(before);
  let high = 0;
  for (let i = 0; i < 60 * 60; i++) {
    world.step();
    if (i > 120) high = Math.max(high, giant.coils[2].lift);
  }
  expect(giant.kneels).toBe(1);
  expect(high).toBeLessThan(0.5);
});

test("whoever a coil comes down on is pushed clear at once", () => {
  const { world } = hunt(2);
  const inside = new Map<number, number>();
  for (let i = 0; i < 60 * 90; i++) {
    world.step();
    for (const f of world.fighters) {
      const stuck = f.state === "ground" && world.touching(f.pos.clone().setY(1.2), -1.5);
      inside.set(f.id, stuck ? (inside.get(f.id) ?? 0) + 1 : 0);
      if (inside.get(f.id)! > 2) throw new Error(`fighter ${f.id} is stuck inside the body`);
    }
  }
});
