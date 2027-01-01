import { expect, test } from "bun:test";
import { createBot } from "../src/sim/bot";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

/** One person alone in front of the giant, close enough to be struck. */
function alone(x = 30) {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const giant = world.giant as Giant;
  me.pos.set(x, 0, giant.body.z + 50);
  const play = (seconds: number, input: () => Partial<Input>) => {
    const events: string[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      world.send(me.id, { ...idle(), ...input() });
      world.step();
      for (const e of world.events) events.push(e.type);
    }
    return events;
  };
  return { world, me, giant, play };
}

test("it hears who runs and turns its head, and hears nothing of a quiet walk", () => {
  for (const brace of [false, true]) {
    const { me, giant, play } = alone();
    const from = me.pos.clone();
    // Sideways, back and forth.
    let i = 0;
    const events = play(3, () => ({ brace, x: i++ % 60 < 30 ? 1 : -1 }));
    expect(me.pos.distanceTo(from)).toBeLessThan(12);
    expect(events.includes("heard")).toBe(!brace);
    expect(giant.heard.who === me.id).toBe(!brace);
    if (brace) expect(giant.turn).toBe(0);
    else expect(giant.turn).toBeGreaterThan(0.3);
  }
});

test("nobody makes a sound: it walks on without a single attack", () => {
  // Out of the way of its feet, but well within its reach.
  const { giant, play } = alone(60);
  const moods = new Set<string>();
  play(40, () => {
    moods.add(giant.mood);
    return {};
  });
  expect([...moods]).toEqual(["walk"]);
});

test("the horn is bait: the hand comes down where it was blown, not where you are", () => {
  for (const x of [-30, 30]) {
    const { world, me, giant, play } = alone(x);
    const spot = me.pos.clone();
    let first = true;
    let landed = false;
    for (let i = 0; i < 60 * 12 && !landed; i++) {
      const away = giant.mood === "walk" || giant.clock < 2;
      play(T.step, () => ({
        call: first,
        brace: true,
        y: away ? -1 : 0,
      }));
      first = false;
      landed = world.events.some((e) => e.type === "impact") && giant.mood === "slam";
    }
    expect(landed).toBe(true);
    expect(giant.attackSide).toBe(x > 0 ? 1 : 0);
    expect(Math.hypot(giant.aim.x - spot.x, giant.aim.z - spot.z)).toBeLessThan(1);
    expect(me.pos.distanceTo(spot)).toBeGreaterThan(T.hit.slam.radius);
    expect(me.health).toBe(100);
  }
});

test("blows to its head leave it deaf for a while", () => {
  const { giant, play, me } = alone();
  giant.setMood("blind");
  play(2, () => ({ x: 1 }));
  expect(giant.heard.loud).toBe(0);
  play(T.giant.blind, () => ({ x: -1 }));
  expect(giant.heard.who).toBe(me.id);
});

test("an arm without its shoulder plate gives way when that hand comes down", () => {
  for (const broken of [false, true]) {
    const { giant, play } = alone();
    giant.plates[5].broken = broken;
    let first = true;
    let fell = false;
    play(12, () => {
      const call = first;
      first = false;
      fell ||= giant.low && giant.gives;
      return { call, brace: true, y: giant.mood === "walk" ? -1 : 0 };
    });
    expect(fell).toBe(broken);
  }
});

test("someone who baits the hand can ride it up and tear off a shoulder plate, and still win", () => {
  let torn = 0;
  for (const seed of [1, 2, 3, 6]) {
    const world = new World(seed);
    const me = world.join()!;
    const bot = createBot(true);
    let rode = false;
    while (world.outcome === "fighting" && world.time < 600) {
      world.send(me.id, bot(world, me));
      world.step();
      rode ||= !!me.on && (world.giant as Giant).hand.includes(me.on.box);
    }
    expect(world.outcome).toBe("won");
    expect(rode).toBe(true);
    torn += world.giant.plates.filter((p) => p.kind === "shoulder" && p.broken).length;
  }
  expect(torn).toBeGreaterThan(2);
});
