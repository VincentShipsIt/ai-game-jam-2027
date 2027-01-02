import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { createBot } from "../src/sim/bot";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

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

test("it cannot hear anyone who flies, however fast", () => {
  const { me, giant, play } = alone(60);
  me.state = "air";
  me.pos.y = 40;
  me.vel.set(25, 12, 0);
  expect(play(1, () => ({}))).not.toContain("heard");
  expect(me.state).toBe("air");
  expect(giant.heard.who).not.toBe(me.id);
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
    giant.plateAt("shoulder", 1).broken = broken;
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
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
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

test("it walks on its knuckles: a hand comes down, carries weight and stays where it is", () => {
  const { world, giant, play } = alone(150);
  play(10, () => ({}));
  let landings = 0;
  let highest = 0;
  for (let i = 0; i < 60 * 30; i++) {
    const was = giant.hands.map((hand) => hand.clone());
    play(T.step, () => ({}));
    expect(giant.mood).toBe("walk");
    for (const e of world.events)
      if (e.type === "impact" && e.size === T.hit.knuckle.ring) landings++;
    // One of them always stands still on the water.
    const firm = giant.hands.filter(
      (hand, n) => hand.y < giant.hand[n].half.y + 0.2 && hand.distanceTo(was[n]) < 0.01,
    );
    expect(firm.length).toBeGreaterThan(0);
    highest = Math.max(highest, ...giant.hands.map((hand) => hand.y));
  }
  // One every three and a half seconds.
  expect(landings).toBeGreaterThan(6);
  expect(highest).toBeGreaterThan(10);
  expect(world.giant.progress).toBeGreaterThan(0.1);
});

test("a walking hand is a weak step, and you cannot run up it", () => {
  const { world, me, giant, play } = alone();
  me.pos.set(giant.hands[1].x, 0, giant.hands[1].z + 22);
  let hurt = 0;
  for (let i = 0; i < 60 * 9; i++) {
    const walking = me.state === "ground";
    play(T.step, () => ({ y: 1, brace: true }));
    // Being thrown onto it is another matter.
    if (walking && giant.mood === "walk") expect(me.state).not.toBe("climb");
    for (const e of world.events) if (e.type === "hurt") hurt = Math.max(hurt, e.damage);
  }
  expect(hurt).toBeLessThanOrEqual(T.hit.step.damage);
});

test("its larger hand can still be dodged by someone who reacts late", () => {
  for (const x of [-35, -20, 20, 35])
    for (const z of [35, 50, 62]) {
      const { world, me, giant, play } = alone();
      play(1, () => ({}));
      me.pos.set(giant.body.x + x, 0, giant.body.z + z);
      me.health = 100;
      giant.attack("slam", me.pos.clone());
      play(0.8, () => ({}));
      const events = play(4, () => {
        const ring = world.rings.some((r) => {
          const gap = Math.hypot(me.pos.x - r.at.x, me.pos.z - r.at.z) - r.radius;
          return gap > 0 && gap < 4;
        });
        const look = new Vector3(0, 0, 1);
        return ring ? { look, y: -1, dodge: me.dodgeWait <= 0 } : { look, y: 1 };
      });
      expect(events).not.toContain("hurt");
    }
});

test("it lifts its head when it kneels, so the chest plate can be hooked from the front", () => {
  const { world, me, giant } = alone();
  giant.setMood("kneel");
  for (let i = 0; i < 180; i++) giant.step(T.step);
  let free = 0;
  for (const x of [-20, -10, 0, 10, 20]) {
    me.pos.set(giant.body.x + x, 0, giant.body.z + 65);
    const from = eye(me, new Vector3());
    const look = giant.chest.box.pos.clone().sub(from).normalize();
    if (world.aimAt(from, look)?.plate === giant.chest) free++;
  }
  expect(free).toBe(5);
});
