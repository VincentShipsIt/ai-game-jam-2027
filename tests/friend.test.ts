import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { breathGuide, friendGuide } from "../src/guide";
import type { FriendEvent } from "../src/sim/friend";
import type { Hushbill } from "../src/sim/hushbill";
import { createHushbillBot } from "../src/sim/hushbill-bot";
import { giantFell, give, newRound, stepThrough } from "../src/sim/round";
import { newTown, readTown } from "../src/sim/town";
import { World } from "../src/sim/world";

const all = { timber: 1e9, stone: 1e9, bronze: 1e9 };

/** The computer plays the last hunt with these giants spared. */
function hunt(seed: number, friends: number[], until = 900) {
  const world = new World(seed, 2);
  const giant = world.giant as Hushbill;
  const me = world.join()!;
  world.invite(friends);
  const bot = createHushbillBot();
  const came: (FriendEvent & { time: number })[] = [];
  const pinned = { time: 0, torn: 0 };
  let hurt = 0;
  while (world.outcome === "fighting" && world.time < until) {
    world.send(me.id, bot(world, me));
    world.step();
    if (giant.isPinned) pinned.time += 1 / 60;
    for (const e of world.events) {
      if (e.type === "friend") came.push({ ...e, time: world.time });
      if (e.type === "hurt" && e.who === me.id) hurt += e.damage;
      if (e.type === "rip" && giant.isPinned) pinned.torn++;
    }
  }
  return { world, giant, came, pinned, hurt };
}

test("giants you spared help in the last hunt, and you still have to win it", () => {
  let [time, harm] = [0, 0];
  let [timeAlone, harmAlone] = [0, 0];
  for (const seed of [1, 2, 3]) {
    const alone = hunt(seed, []);
    const helped = hunt(seed, [0, 1]);
    expect(alone.came).toEqual([]);
    expect(helped.world.outcome).toBe("won");
    expect(helped.world.time).toBeGreaterThan(100);
    // Each comes once, one after the other, and lies down again.
    const parts = helped.came.map((e) => `${e.part} ${e.map}`);
    expect(parts).toEqual(["hears 0", "helps 0", "rests 0", "hears 1", "helps 1", "rests 1"]);
    time += helped.world.time;
    timeAlone += alone.world.time;
    harm += helped.hurt;
    harmAlone += alone.hurt;
  }
  expect(time).toBeLessThan(timeAlone * 0.95);
  expect(harm).toBeLessThan(harmAlone);
});

test("Breakpalm holds the bill down long enough to tear a shutter", () => {
  const { pinned } = hunt(1, [0], 60);
  expect(pinned.time).toBeGreaterThan(8);
  expect(pinned.torn).toBeGreaterThan(0);
});

test("you are told to hold on while the bill goes for Breakpalm, unless you stand under it", () => {
  const world = new World(1, 2);
  const giant = world.giant as Hushbill;
  const me = world.join()!;
  world.invite([0]);
  const bot = createHushbillBot();
  while (!(world.friends[0].state === "helping" && giant.breath === "hush")) {
    expect(world.time).toBeLessThan(60);
    world.send(me.id, bot(world, me));
    world.step();
  }
  me.pos.copy(giant.aim).add(new Vector3(60, 0, 0));
  me.state = "tether";
  expect(breathGuide(giant, me).hint).toContain("Let go");
  expect(friendGuide(world.friends, giant, me)?.hint).toContain("Keep holding");
  me.pos.copy(giant.aim);
  expect(friendGuide(world.friends, giant, me)).toBeNull();
});

test("its hand can be hooked while it helps, and is gone afterwards", () => {
  const { world } = hunt(1, [0], 32);
  const [hand] = world.friends[0].parts;
  // The bill and its own arm cover some of it, so look from all around.
  const hooked = Array.from({ length: 16 }, (_, i) => {
    const way = new Vector3(Math.sin((i * Math.PI) / 8), 0, Math.cos((i * Math.PI) / 8));
    return world.aimAt(hand.pos.clone().addScaledVector(way, -40), way, 60, 0)?.box;
  });
  expect(hooked.filter((box) => box === hand).length).toBeGreaterThan(3);
  expect(world.touching(hand.pos.clone(), 0)).not.toBeNull();
  const later = hunt(1, [0], 50).world;
  expect(later.friends[0].parts).toEqual([]);
});

test("nobody comes on the other maps, or uninvited", () => {
  const world = new World(1, 0);
  world.invite([0, 1]);
  expect(world.friends).toEqual([]);
  const last = new World(1, 2);
  last.invite([0, 0, 2, 7]);
  expect(last.friends.map((f) => f.map)).toEqual([0]);
});

test("a town remembers which giants it spared on the way", () => {
  let r = newRound();
  for (const spared of [true, false]) {
    giantFell(r, 1, spared);
    give(r, { ...all }, all);
    r = stepThrough(r)!;
  }
  expect(r.map).toBe(2);
  expect(r.friends).toEqual([0]);
  const town = { ...newTown(0), round: r };
  expect(readTown(JSON.stringify(town))?.round.friends).toEqual([0]);
  // Towns saved before this had no such list.
  const old = JSON.parse(JSON.stringify(town));
  delete old.round.friends;
  expect(readTown(JSON.stringify(old))?.round.friends).toEqual([]);
  old.round.friends = ["x"];
  expect(readTown(JSON.stringify(old))).toBeNull();
});
