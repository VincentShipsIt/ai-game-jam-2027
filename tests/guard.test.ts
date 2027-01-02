/** Breakpalm's hand on its cracked chest plate, and the three ways to get it off. */
import { expect, test } from "bun:test";
import { type BufferAttribute, MeshBasicMaterial, Vector3 } from "three";
import { fightGuide } from "../src/guide";
import { ChaseCamera } from "../src/render/camera";
import { Grip } from "../src/render/look/hand";
import { palm } from "../src/render/look/limbs";
import { swathOf } from "../src/render/look/swath";
import type { Box, Face } from "../src/sim/boxes";
import type { Solids } from "../src/sim/collide";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant, Plate } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import type { Stroke } from "../src/sim/wipe";
import { eye, World, type WorldEvent } from "../src/sim/world";
import { forThumbs } from "../src/words";

const CRACKS = T.stages[0];
const COMES = T.wipe.raise + T.wipe.slide;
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
    me.on = {
      box,
      face: on,
      local: local.setComponent(on.axis, on.sign * box.half.getComponent(on.axis)),
    };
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
  /** It answers at the moment in the step when it decides. */
  const provoke = () => {
    let did = false;
    const own = world as unknown as { decide(dt: number): void };
    const was = own.decide;
    own.decide = () => {
      did ||= g.answerRiders([me], T.slap.patience);
    };
    until(() => did, { brace: true });
    own.decide = was;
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
  return {
    world,
    me,
    g,
    events,
    look,
    seen,
    play,
    until,
    provoke,
    cling,
    fly,
    face,
    onChest,
    onHand,
    tap,
    ways,
    count,
    wear,
  };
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
  expect(f.events.filter((e) => e.type === "warn" && e.kind === "wipe")).toHaveLength(1);
  // Nothing is covered before the announcement is over.
  f.play(T.wipe.raise - 0.2);
  expect(f.g.isGuarded).toBe(false);
  expect(f.g.arms[f.g.guarding!].share).toBe(0);
  f.play(0.2 + T.wipe.slide / 2);
  expect(f.g.arms[f.g.guarding!].share).toBeGreaterThan(0.3);
  expect(f.g.arms[f.g.guarding!].share).toBeLessThan(0.8);
  f.play(T.wipe.slide / 2);
  expect(f.g.arms[f.g.guarding!].share).toBe(1);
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
  for (let i = 0; i < 5 && !plate.broken; i++) f.tap();
  expect(plate.broken).toBe(true);
  f.play(0.1);
  expect(f.ways()).toEqual(["cut"]);
  expect(f.g.gives).toBe(true);
  f.fly(new Vector3(0, 1, f.g.body.z + 120));
  f.play(T.wipe.leave + 0.1);
  expect(f.g.arms[side].stroke).toBe(null);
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
  f.tap();
  expect(f.g.answerRiders([f.me], T.slap.patience)).toBe(true);
  expect(f.g.slapIn!).toBeGreaterThan(1.2);
  f.until(() => f.g.isSet);
  f.play(0.3);
  f.play(T.step, { dodge: true });
  f.until(() => f.count("slap") > 0);
  expect(f.me.health).toBe(100);
  expect(f.ways()).toEqual(["trick"]);
  expect(f.g.gives).toBe(true);
  f.play(T.wipe.leave);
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
  const warned = f.events.findLast((e) => e.type === "warn" && e.kind === "wipe");
  expect(warned).toMatchObject({ who: f.me.id });
  expect(f.ways()).toEqual(["over"]);
  // There is time to go round before it lands.
  f.play(T.wipe.raise - 0.1);
  expect(f.g.chest.covered).not.toBe(open);
  f.play(T.wipe.slide + 0.2);
  expect(f.g.chest.covered).toBe(open);
  // It feels them only while they are there.
  f.fly(new Vector3(0, 1, f.g.body.z + 120));
  f.play(T.guard.patience + 2);
  expect(f.g.chest.covered).toBe(open);
});

/** Somebody clings where the hand will wipe, and it has been announced. */
function beforeWipe(where: "chest" | "front" | "back" | "outside") {
  const f = fight(where === "chest");
  if (where === "chest") {
    const open = f.g.guarding ? -1 : 1;
    f.onChest(7 * open);
    f.until(() => f.g.wipeIn !== null, {}, T.guard.patience + 1);
    return { ...f, hand: f.g.hand[f.g.guarding!], isOn: () => f.me.on?.box === f.g.torso };
  }
  const on: Face =
    where === "outside" ? { axis: 0, sign: 1 } : { axis: 2, sign: where === "front" ? 1 : -1 };
  f.cling(f.g.thigh[1], new Vector3(0, -3, 0), on);
  // Three stomps come before each wipe.
  for (let i = 0; i < 400 && f.g.wipeIn === null; i++) {
    Object.assign(f.me, { health: 100 });
    f.provoke();
    f.play(T.step, { brace: true });
    if (f.g.wipeIn === null) f.until(() => f.g.stompIn === null, { brace: true });
  }
  expect(f.g.wipeIn).not.toBe(null);
  return { ...f, hand: f.g.hand[1], isOn: () => f.me.on?.box === f.g.thigh[1] };
}
const PLACES = ["chest", "front", "back", "outside"] as const;

test("a wipe is announced: the hand draws back first, and touches nobody until then", () => {
  for (const where of PLACES) {
    const f = beforeWipe(where);
    const warned = f.events.findLast((e) => e.type === "warn" && e.kind === "wipe");
    expect(warned).toMatchObject({ who: f.me.id });
    expect(f.g.threatens(f.me)).toBe(true);
    expect(f.g.drawn?.stroke).toBeTruthy();
    f.play(T.wipe.raise - 0.1);
    // Until now nobody who clings there has felt anything.
    expect(f.me.health).toBe(100);
    expect(f.isOn()).toBe(true);
    expect(f.hand.pos.distanceTo(f.me.pos)).toBeGreaterThan(20);
  }
});

test("whoever stays is thrown off ahead of the hand, and is never inside it or the arm", () => {
  for (const where of PLACES) {
    const f = beforeWipe(where);
    f.seen.deepest = 0;
    f.until(() => f.count("thrown") > 0, {}, T.wipe.raise + T.wipe.slide + 0.2);
    expect(f.me.health).toBe(100 - T.hit.wiped);
    // Also while the hand goes home again.
    f.play(2.5);
    expect(f.count("thrown")).toBe(1);
    expect(f.seen.deepest).toBeLessThan(0.1);
  }
});

test("over it: climbing at the hand takes you over its fingertips and onto its back", () => {
  const f = beforeWipe("chest");
  const open = f.g.guarding ? 1 : -1;
  expect(f.g.arms[f.g.guarding!].share).toBe(0);
  f.play(T.wipe.raise);
  f.seen.deepest = 0;
  // Facing the chest, its x runs to the right of the hunter.
  f.until(() => f.me.on?.box === f.hand, { x: open }, T.wipe.slide + 0.5);
  f.play(0.6);
  expect(f.me.state).toBe("climb");
  expect(f.me.on?.box).toBe(f.hand);
  expect(f.me.health).toBe(100);
  expect(f.seen.deepest).toBeLessThan(0.1);
});

test("over it: a hook in the hand that comes takes you onto it as well", () => {
  const f = beforeWipe("chest");
  f.play(T.wipe.raise - 0.5);
  f.play(T.step, { dodge: true });
  f.play(0.35);
  f.face(f.hand.toWorld(new Vector3(0, 6, 0), new Vector3()));
  f.play(0.05, { hook: true });
  f.until(() => f.me.on?.box === f.hand, {}, 3);
  expect(f.me.health).toBe(100);
});

test("round it: on the other half, or off the leg and back, the hand goes by", () => {
  for (const where of PLACES) {
    const f = beforeWipe(where);
    f.play(T.wipe.raise - 0.5);
    if (where === "chest") {
      // Across to the half that comes free.
      const away = f.g.guarding ? -1 : 1;
      f.until(() => f.g.chest.box.toLocal(f.me.pos, new Vector3()).x * away > 6, { x: away }, 3);
    } else f.play(T.step, { dodge: true });
    f.until(() => f.count("wiped") > 1 || (where !== "chest" && f.count("wiped") > 0));
    expect(f.me.health).toBe(100);
    expect(f.count("thrown")).toBe(0);
    if (where !== "chest") expect(f.count("evaded")).toBeGreaterThan(0);
  }
});

test("a hunter in the air in the way of the hand is pushed along by it", () => {
  for (const [x, z] of [
    [7, 5],
    [10, 8],
    [14, 4],
  ]) {
    const f = beforeWipe("chest");
    const open = f.g.guarding ? 1 : -1;
    f.play(T.wipe.raise - 0.25);
    f.seen.deepest = 0;
    f.fly(f.g.chest.box.toWorld(new Vector3(x * open, 2, z), new Vector3()), new Vector3(0, 9, 0));
    f.play(1);
    expect(f.seen.deepest).toBeLessThan(0.1);
  }
});

test("a bare hand never wipes: the last good one wipes across the whole chest and uncovers it", () => {
  const f = fight();
  const side = f.g.guarding!;
  f.g.plates[8 - side].broken = true;
  f.onChest(side ? -6 : 6);
  f.until(() => f.g.wipeIn !== null, {}, T.guard.patience + 1);
  expect(f.g.guarding).toBe(side);
  f.play(T.wipe.raise - 0.1);
  expect(f.g.isGuarded).toBe(false);
  f.until(() => f.count("thrown") > 0, {}, 1.2);
  f.until(() => !!f.g.resting);
  expect(f.g.isGuarded).toBe(true);
});

test("with both hands bare it beats its chest with its head, and breaks its own armour if you are gone", () => {
  // Its chest rises and sinks as it walks, so the leap is tried at different moments of a step.
  for (const [leaves, wait] of [
    [false, 1.5],
    [true, 1.5],
    [true, 3],
    [true, 3.5],
    [true, 4],
  ] as const) {
    const f = fight();
    f.g.plates[7].broken = f.g.plates[8].broken = true;
    f.play(wait);
    f.onChest(3);
    expect(f.g.answerRiders([f.me], T.slap.patience)).toBe(true);
    expect(f.g.slapIn!).toBeGreaterThan(1.2);
    const was = f.g.chest.tear;
    f.until(() => f.g.isSet);
    f.play(0.4);
    if (leaves) f.play(T.step, { dodge: true });
    f.until(() => f.count("slap") > 0);
    expect(f.me.health).toBe(leaves ? 100 : 100 - T.hit.slap.damage);
    expect(f.g.chest.tear > was).toBe(leaves);
  }
});

test("falling to its knees it takes the hand off its wound, and lays it back once it is up", () => {
  const f = fight();
  f.g.setMood("kneel");
  f.play(T.wipe.leave + 0.1);
  expect(f.g.isGuarded).toBe(false);
  expect(f.g.gives).toBe(true);
  f.until(() => f.g.mood === "walk", {}, T.giant.kneel + 1);
  f.until(() => f.g.isGuarded, {}, COMES + 1);
});

test("cracked while it is down, its chest stays open until it stands again", () => {
  const f = fight(false);
  f.g.setMood("kneel");
  f.play(0.5);
  f.wear(f.g.chest, CRACKS + 0.02);
  f.until(() => f.g.mood === "walk", {}, T.giant.kneel + 1);
  // `until` stops at the step in which it stands up.
  expect(f.events.some((e) => e.type === "warn" && e.kind === "wipe")).toBe(false);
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

// ---------------------------------------------------------------- what is seen of it

test("the painted strip is the place where the hand meets you, and no wider", () => {
  type Own = {
    guardIn: number;
    cover(side: 0 | 1): void;
    wipe(side: 0 | 1, stroke: Stroke, who: undefined): void;
    overLeg(side: 0 | 1, on: { box: Box; face: Face; local: Vector3 }): Stroke;
  };
  /** The right hand comes, over the chest or over the front of the shin. */
  const coming = (isLeg: boolean) => {
    const f = fight(false);
    const g = f.g as unknown as Own;
    g.guardIn = 99;
    f.wear(f.g.chest, CRACKS + 0.02);
    const shin = f.g.shin[1];
    if (isLeg) g.wipe(1, g.overLeg(1, { box: shin, face: FRONT, local: new Vector3() }), undefined);
    else g.cover(1);
    return { ...f, box: isLeg ? shin : f.g.torso, stroke: f.g.drawn!.stroke! };
  };
  for (const isLeg of [false, true]) {
    const { g, stroke } = coming(isLeg);
    const strip = swathOf(stroke, g.chest);
    let highest = 0;
    for (let off = 5; off < 14; off += 0.1) {
      const f = coming(isLeg);
      f.cling(f.box, new Vector3(isLeg ? 0 : 8, stroke.end.y + off, 0), FRONT);
      f.play(T.wipe.raise - 0.2);
      const at = f.box.toLocal(f.me.pos, new Vector3()).y - stroke.end.y;
      f.play(0.2 + T.wipe.slide);
      if (f.count("thrown")) highest = Math.max(highest, at);
    }
    expect(Math.abs(highest + strip.left)).toBeLessThan(0.3);
  }
});

/** The trick at the guarding hand, seen through the lens of the game. */
function filmed(aspect: number, isLevel: boolean) {
  const f = fight();
  const chase = new ChaseCamera();
  chase.lens.aspect = aspect;
  f.onHand();
  if (isLevel) f.look.setY(0).normalize();
  const see = (n = 1) => {
    for (let i = 0; i < n; i++) {
      f.play(T.step);
      chase.follow(f.world, f.me, f.look, T.step);
      chase.lens.updateMatrixWorld();
    }
  };
  see(60);
  f.g.answerRiders([f.me], T.slap.patience);
  const struck = f.g.resting!;
  const away = () => chase.lens.position.distanceTo(f.me.pos);
  const inPicture = (at: Vector3) => {
    const p = at.clone().project(chase.lens);
    return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1;
  };
  while (!f.g.isSet) see();
  return { ...f, chase, see, struck, away, inPicture };
}

test("before the giant strikes its own hand the lens draws back, and stays until it lets go", () => {
  for (const [aspect, isLevel] of [
    [1.6, true],
    [1.6, false],
    [0.46, true],
  ] as const) {
    const f = filmed(aspect, isLevel);
    const before = f.away();
    const look = f.look.clone();
    while (f.g.slapIn! > 0.8) f.see();
    f.play(T.step, { dodge: true });
    while (f.count("slap") < 1) f.see();
    expect(f.g.bareFor).toBeGreaterThan(0);
    expect(f.away()).toBeGreaterThan(before * 1.4);
    expect(f.inPicture(f.me.pos)).toBe(true);
    expect(f.inPicture(f.struck.pos)).toBe(true);
    // Of the hand that strikes, the half that meets the other one. An upright phone has room for
    // its fingertips only.
    const end = new Vector3(0, 0, aspect > 1 ? -8 : -16.5);
    const other = f.g.hand.find((h) => h !== f.struck)!;
    expect(f.inPicture(other.toWorld(end, new Vector3()))).toBe(true);
    // Its fingers open now.
    f.see(15);
    expect(f.inPicture(f.struck.pos)).toBe(true);
    f.see(15);
    expect(f.away()).toBeGreaterThan(before * 1.4);
    // The view was never turned for it.
    expect(f.look.distanceTo(look)).toBe(0);
    f.see(150);
    expect(f.away()).toBeLessThan(before * 1.4);
  }
});

test("a hand that is held looks as flat as the rules have it, and bends once it is free", () => {
  const f = fight();
  const side = f.g.guarding!;
  const hand = f.g.hand[side];
  const mesh = palm(hand.half, new MeshBasicMaterial(), side ? 1 : -1);
  const grip = new Grip(f.g, side, mesh, f.world.fighters);
  const position = mesh.geometry.getAttribute("position") as BufferAttribute;
  const flat = Float32Array.from(position.array);
  const bent = () =>
    flat.reduce((most, n, i) => Math.max(most, Math.abs(n - position.array[i])), 0);
  const see = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      f.play(T.step);
      grip.draw(T.step);
    }
  };
  see(0.5);
  expect(bent()).toBe(0);
  // It lets go: the fingers first, while the wrist still lies there.
  (f.g as unknown as { unguard(s: number): void }).unguard(9);
  see(0.15);
  const heel = [...flat.keys()].filter((i) => i % 3 === 2 && flat[i] < -14);
  const moved = heel.reduce(
    (m, i) => Math.max(m, Math.abs(position.array[i - 1] - flat[i - 1])),
    0,
  );
  expect(bent()).toBeGreaterThan(4);
  expect(moved).toBeLessThan(0.1);
  see(2);
  expect(bent()).toBe(0);
});
