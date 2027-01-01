import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { idle } from "../src/sim/fighter";
import type { Hauler } from "../src/sim/hauler";
import { createHaulerBot } from "../src/sim/hauler-bot";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

function hunt(seed: number, size?: number) {
  const world = new World(seed, 2, size);
  return { world, me: world.join()!, giant: world.giant as Hauler };
}
function play(seed: number, seconds: number, arms = 2) {
  const { world, me, giant } = hunt(seed);
  const bot = createHaulerBot(arms);
  const log: string[] = [];
  while (world.outcome === "fighting" && world.time < seconds) {
    world.send(me.id, bot(world, me));
    world.step();
    for (const e of world.events) if (e.type === "rip") log.push(`${world.time} ${e.plate.name}`);
    for (const f of world.fighters)
      if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z)) throw new Error(`lost fighter ${f.id}`);
  }
  return { world, me, giant, log };
}

test("an average player can win the last hunt, with one broken arm or both", () => {
  for (const arms of [1, 2])
    for (const seed of [1, 2, 3, 19]) {
      const { world } = play(seed, 900, arms);
      expect(world.outcome).toBe("won");
      expect(world.time).toBeGreaterThan(90);
      expect(world.giant.progress).toBeLessThan(0.8);
    }
});

test("a player who does nothing loses the town to the last giant", () => {
  const { world, me } = hunt(4);
  while (world.outcome === "fighting" && world.time < 1000) {
    world.send(me.id, idle());
    world.step();
  }
  expect(world.outcome).toBe("lost");
});

test("the last hunt replays exactly from the same seed", () => {
  const a = play(7, 60);
  const b = play(7, 60);
  expect(a.me.pos).toEqual(b.me.pos);
  expect(a.log).toEqual(b.log);
});

/** Stand on a bare hand, let the giant answer, and hook its shoulder from the raised fist. */
function ride(brace: boolean, hook: boolean) {
  const { world, me, giant } = hunt(1, 1);
  giant.bands[0].tear = giant.bands[0].toughness;
  giant.bands[0].broken = true;
  const hand = giant.hand[0];
  me.on = { box: hand, face: { axis: 1, sign: 1 }, local: new Vector3(7, hand.half.y, 5) };
  me.state = "climb";
  let top = 0;
  let thrown = false;
  let struck = false;
  for (let i = 0; i < 60 * 20 && !(struck && giant.mood === "walk"); i++) {
    const input = { ...idle(), brace: brace || giant.mood !== "hammer" };
    const cap = giant.caps[0].box.pos;
    input.look.copy(cap).sub(eye(me, new Vector3())).normalize();
    input.hook = hook && giant.mood === "hammer" && giant.hands[0].y > 72 ? true : !!me.hook;
    world.send(me.id, input);
    world.step();
    struck ||= giant.mood === "hammer";
    top = Math.max(top, me.pos.y);
    thrown ||= world.events.some((e) => e.type === "thrown");
  }
  return { me, giant, top, thrown, struck, torn: giant.caps[0].tear };
}

test("its own blow tears the shoulder armour when you ride the fist and hold on", () => {
  const held = ride(true, true);
  expect(held.struck).toBe(true);
  expect(held.top).toBeGreaterThan(70);
  expect(held.thrown).toBe(false);
  expect(held.torn).toBeGreaterThan(T.plate.cap * 0.3);
  expect(held.torn).toBeLessThan(T.plate.cap);
  expect(ride(true, false).torn).toBe(0);
});

test("whoever does not hang on is thrown off when the fist lands", () => {
  expect(ride(false, false).thrown).toBe(true);
});

test("the hand cannot be climbed on foot while its wrist still wears the band", () => {
  for (const bare of [false, true]) {
    const { world, me, giant } = hunt(1, 1);
    giant.bands[1].broken = bare;
    let climbed = false;
    for (let i = 0; i < 60 * 5; i++) {
      const hand = giant.hands[1];
      if (i === 0) me.pos.set(hand.x, 0, hand.z + 20);
      world.send(me.id, { ...idle(), y: 1 });
      world.step();
      climbed ||= me.on?.box === giant.hand[1];
    }
    expect(climbed).toBe(bare);
  }
});

test("a broken shoulder leaves the arm limp, and the gate only gives when it rears or falls", () => {
  const { world, giant } = hunt(1, 1);
  expect(giant.gives).toBe(false);
  giant.setMood("rear");
  expect(giant.gives).toBe(true);
  giant.setMood("walk");
  giant.caps[0].broken = true;
  let high = 0;
  for (let i = 0; i < 60 * 60; i++) {
    world.step();
    if (i > 240) high = Math.max(high, giant.hands[0].y - giant.body.y);
  }
  expect(giant.kneels).toBe(1);
  expect(high).toBeLessThan(25);
});
