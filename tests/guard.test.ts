/** Breakpalm's hand on its cracked chest plate, and the three ways to get it off. */
import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { fightGuide } from "../src/guide";
import type { Box, Face } from "../src/sim/boxes";
import type { Solids } from "../src/sim/collide";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant, Plate } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import { eye, World, type WorldEvent } from "../src/sim/world";
import { forThumbs } from "../src/words";

const CRACKS = T.stages[0];
const COMES = T.guard.raise + T.guard.slide;
const FRONT: Face = { axis: 2, sign: 1 };
const BACK_OF_HAND: Face = { axis: 1, sign: 1 };

/** One hunter and Breakpalm, which only answers when `answers` is set. */
function fight(cracked = true, answers = false) {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const g = world.giant as Giant;
  if (!answers) Object.assign(world, { decide: () => {} });
  const events: WorldEvent[] = [];
  const look = new Vector3(0, 0, -1);
  const seen = { deepest: 0 };
  const stone = world as unknown as { solid: Solids };
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      world.send(me.id, { ...idle(), look: look.clone(), ...input });
      world.step();
      events.push(...world.events);
      seen.deepest = Math.max(seen.deepest, stone.solid.depth(me.pos));
    }
  };
  const until = (done: () => boolean, input: Partial<Input> = {}, most = 12) => {
    for (let i = 0; i < most * 60 && !done(); i++) play(T.step, input);
    expect(done()).toBe(true);
  };
  const cling = (box: Box, local: Vector3, on: Face) => {
    me.on = { box, face: on, local: local.setComponent(on.axis, on.sign * box.half.getComponent(on.axis)) };
    me.state = "climb";
    me.vel.set(0, 0, 0);
    box.toWorld(local, me.pos);
    play(0.1);
  };
  const fly = (at: Vector3, vel = new Vector3()) => {
    me.on = null;
    me.state = "air";
    me.airTime = 1;
    me.pos.copy(at);
    me.vel.copy(vel);
  };
  const face = (p: Vector3) => look.copy(p).sub(eye(me, new Vector3())).normalize();
  /** On the half of the chest at this side, by the sign of its x. */
  const onChest = (x: number) => {
    cling(g.torso, new Vector3(x, -5, 0), FRONT);
    face(g.chest.box.toWorld(new Vector3(x, 0, 0), new Vector3()));
  };
  const onHand = () => {
    const hand = g.resting!;
    cling(hand, new Vector3(0, 0, 2), BACK_OF_HAND);
    face(g.plates[7 + g.guarding!].box.pos);
  };
  const tap = () => {
    play(0.05, { strike: true });
    play(0.4);
  };
  const ways = () => events.flatMap((e) => (e.type === "bared" ? [e.way] : []));
  const count = (type: WorldEvent["type"]) => events.filter((e) => e.type === type).length;
  const wear = (p: Plate, share: number) => {
    p.tear = p.toughness * share;
  };
  if (cracked) {
    wear(g.chest, CRACKS + 0.02);
    until(() => !!g.resting);
  }
  return { world, me, g, events, look, seen, play, until, cling, fly, face, onChest, onHand, tap, ways, count, wear };
}

test("when its chest plate cracks it roars and lays one hand on it, announced", () => {
  const f = fight(false);
  f.wear(f.g.chest, CRACKS - 0.02);
  f.play(3);
  expect(f.g.guarding).toBe(null);
  expect(f.count("roar")).toBe(0);
  f.wear(f.g.chest, CRACKS + 0.02);
  f.play(T.step);
  expect(f.g.guarding).not.toBe(null);
  f.play(0.1);
  expect(f.count("roar")).toBe(1);
  expect(f.events.filter((e) => e.type === "warn" && e.kind === "guard")).toHaveLength(1);
  // Nothing is covered before the announcement is over.
  f.play(T.guard.raise - 0.2);
  expect(f.g.isGuarded).toBe(false);
  f.play(T.guard.slide + 0.2);
  expect(f.g.isGuarded).toBe(true);
  expect(f.g.mood).toBe("walk");
});

test("it walks on with a hand on its chest, and more slowly", () => {
  const gone = (isCracked: boolean) => {
    const f = fight(isCracked);
    const { z } = f.g.body;
    f.play(12);
    return f.g.body.z - z;
  };
  const slow = gone(true);
  expect(slow).toBeGreaterThan(5);
  expect(slow).toBeLessThan(gone(false) * 0.9);
});

test("the hand covers one half of the plate, and the other half can be cut as before", () => {
  const f = fight();
  const { chest } = f.g;
  const side = f.g.guarding ? 1 : -1;
  const ahead = (x: number) => {
    const from = chest.box.toWorld(new Vector3(x, 0, 30), new Vector3());
    const to = chest.box.toWorld(new Vector3(x, 0, 0), new Vector3());
    return f.world.aimAt(from, to.sub(from).normalize(), T.hook.range, 0);
  };
  for (const x of [3, 6, 10]) {
    expect(ahead(x * side)?.box.name).toMatch(/^hand/);
    expect(ahead(-x * side)?.plate).toBe(chest);
  }
  // A blow from the covered half lands on the hand.
  f.onHand();
  const was = chest.tear;
  f.tap();
  expect(chest.tear).toBe(was);
  expect(f.g.plates[7 + f.g.guarding!].tear).toBeGreaterThan(0);
  f.onChest(-6 * side);
  f.tap();
  expect(chest.tear).toBeGreaterThan(was);
});

test("its plate cut off, the hand drops for good and the chest gives fully for a while", () => {
  const f = fight();
  const side = f.g.guarding!;
  const plate = f.g.plates[7 + side];
  f.onHand();
  f.wear(plate, 0.999);
  f.until(() => plate.broken, { strike: f.world.time % 0.5 < 0.1 }, 0.1 + 2);
  f.play(0.1);
  expect(f.ways()).toEqual(["cut"]);
  expect(f.g.gives).toBe(true);
  f.fly(new Vector3(0, 1, f.g.body.z + 120));
  f.play(T.guard.leave + 0.1);
  expect(f.g.laid[side]).toBe(0);
  f.play(T.guard.sore);
  expect(f.g.gives).toBe(false);
  // Only the other hand is left for it.
  f.until(() => f.g.guarding !== null);
  expect(f.g.guarding).toBe(side ? 0 : 1);
  f.g.plates[7].broken = f.g.plates[8].broken = true;
  f.play(T.guard.sore + T.guard.reel + 3);
  expect(f.g.guarding).toBe(null);
  // With its plate whole again a hand can guard again.
  f.g.plates[7].broken = false;
  f.play(0.1);
  expect(f.g.guarding).toBe(0);
});

test("gone in time from the hand that guards, the other hand strikes it and the chest lies bare", () => {
  const f = fight();
  f.onHand();
  expect(f.g.answerRiders([f.me], T.slap.patience)).toBe(true);
  expect(f.g.slapIn!).toBeGreaterThan(1.2);
  f.until(() => f.g.isSet);
  f.play(0.3);
  const was = f.g.chest.tear;
  f.play(T.step, { dodge: true });
  f.until(() => f.count("slap") > 0);
  expect(f.me.health).toBe(100);
  expect(f.ways()).toEqual(["trick"]);
  expect(f.g.chest.tear).toBeGreaterThan(was);
  expect(f.g.gives).toBe(true);
  f.play(T.guard.leave);
  expect(f.g.isGuarded).toBe(false);
  // Striking back flies on to the chest that now lies open.
  f.play(0.05, { strike: true });
  f.until(() => f.events.some((e) => e.type === "blow" && e.move === "counter"), {}, 2);
  expect(f.me.cut?.plate).toBe(f.g.chest);
  f.until(() => !f.g.gives);
  f.until(() => f.g.isGuarded);
});

test("whoever stays on the hand is struck, and the hand stays where it is", () => {
  const f = fight();
  f.onHand();
  f.g.answerRiders([f.me], T.slap.patience);
  f.until(() => f.count("slap") > 0);
  expect(f.me.health).toBe(100 - T.hit.slap.damage);
  expect(f.ways()).toEqual([]);
  expect(f.g.isGuarded).toBe(true);
});

test("working at the open half draws the other hand over, and the first half comes free", () => {
  const f = fight();
  const side = f.g.guarding!;
  const open = side ? -1 : 1;
  f.onChest(6 * open);
  f.until(() => f.g.guarding !== side, {}, T.guard.patience + 1);
  expect(f.g.guarding).toBe(side ? 0 : 1);
  const warned = f.events.findLast((e) => e.type === "warn" && e.kind === "guard");
  expect(warned).toMatchObject({ who: f.me.id });
  expect(f.ways()).toEqual(["over"]);
  expect(f.g.gives).toBe(true);
  // There is time to go round before it lands.
  f.play(T.guard.raise - 0.1);
  expect(f.g.chest.covered).not.toBe(open);
  f.play(T.guard.slide + 0.2);
  expect(f.g.chest.covered).toBe(open);
  // It feels them only while they are there.
  f.fly(new Vector3(0, 1, f.g.body.z + 120));
  f.play(T.guard.patience + 2);
  expect(f.g.chest.covered).toBe(open);
});

test("the hand that moves in pushes whoever clings there to the open half, and never swallows them", () => {
  for (const y of [2, -4, -9]) {
    const f = fight();
    const open = f.g.guarding ? -1 : 1;
    f.onChest(7 * open);
    f.me.on!.local.y = y;
    f.seen.deepest = 0;
    f.until(() => f.g.chest.covered === open && !!f.g.resting);
    f.play(0.3);
    expect(f.seen.deepest).toBeLessThan(0.1);
    expect(f.me.health).toBe(100);
    const x = f.g.chest.box.toLocal(f.me.pos, new Vector3()).x * open;
    expect(x).toBeLessThan(0);
  }
});

test("a hunter in the air in front of the chest is pushed along by the hand", () => {
  for (const [x, z] of [
    [7, 5],
    [10, 8],
    [14, 4],
  ]) {
    const f = fight();
    const open = f.g.guarding ? -1 : 1;
    f.onChest(6 * open);
    f.until(() => f.g.chest.covered === 0 || f.g.guarding === (open > 0 ? 1 : 0));
    f.play(T.guard.raise - 0.25);
    f.seen.deepest = 0;
    f.fly(f.g.chest.box.toWorld(new Vector3(x * open, 2, z), new Vector3()), new Vector3(0, 9, 0));
    f.play(1);
    expect(f.seen.deepest).toBeLessThan(0.1);
  }
});

test("falling to its knees it takes the hand off its wound, and lays it back once it is up", () => {
  const f = fight();
  f.g.setMood("kneel");
  f.play(T.guard.leave + 0.1);
  expect(f.g.isGuarded).toBe(false);
  expect(f.g.gives).toBe(true);
  f.until(() => f.g.mood === "walk", {}, T.giant.kneel + 1);
  f.until(() => f.g.isGuarded, {}, COMES + 1);
});

test("the horn still draws down the hand that guards, and that arm still gives way", () => {
  const f = fight();
  const side = f.g.guarding!;
  f.g.plates[4 + side].broken = true;
  const at = new Vector3(f.g.body.x + (side ? 30 : -30), 0, f.g.body.z + 50);
  Object.assign(f.g.heard, { call: true, loud: 2, who: 0 });
  f.g.heard.at.copy(at);
  f.g.answer(at, () => 0);
  expect(f.g.mood).toBe("slam");
  expect(f.g.guarding).toBe(null);
  f.until(() => f.g.mood === "rest");
});

test("the screen says what to do about the hand, for mouse and thumbs, until it is known", () => {
  const f = fight();
  const { chest } = f.g;
  const hint = (near: Plate | null, done = {}) => fightGuide(f.g, f.me, near, done);
  expect(hint(chest)).toContain("open half");
  expect(hint(chest, { hand: 99, heavy: 99, dive: 99 })).toBe("");
  f.onHand();
  const plate = f.g.plates[7 + f.g.guarding!];
  expect(hint(plate)).toContain("Cut this hand");
  f.g.answerRiders([f.me], T.slap.patience);
  f.until(() => f.g.isSet);
  expect(hint(plate)).toContain("its own hand");
  expect(forThumbs(hint(plate))).not.toMatch(/mouse|Space|Shift/);
  f.play(T.step, { dodge: true });
  f.until(() => f.g.bareFor > 0);
  f.me.moves.drop();
  expect(hint(chest)).toContain("bare");
});
