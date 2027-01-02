/** Plates all over Breakpalm: every one can be cut by itself, in any order, and its heart comes last. */
import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { nextPlate } from "../src/guide";
import type { Box, Face } from "../src/sim/boxes";
import { choose, createBot } from "../src/sim/bot";
import { type Input, idle } from "../src/sim/fighter";
import type { Giant, Plate } from "../src/sim/giant";
import { T } from "../src/sim/tuning";
import { eye, World, type WorldEvent } from "../src/sim/world";

const FRONT: Face = { axis: 2, sign: 1 };
const NAMES = new World(1).giant.plates.filter((p) => p.kind !== "chest").map((p) => p.name);

/** One hunter and a Breakpalm that never answers, with this many of the eight plates gone. */
function fight(gone = 0) {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const g = world.giant as Giant;
  Object.assign(world, { decide: () => {} });
  const events: WorldEvent[] = [];
  const look = new Vector3(0, 0, -1);
  const eight = g.plates.filter((p) => p !== g.chest);
  for (const p of eight.slice(0, gone)) p.broken = true;
  g.kneels = 2;
  const step = (input: Partial<Input> = {}) => {
    world.send(me.id, { ...idle(), look: look.clone(), ...input });
    world.step();
    events.push(...world.events);
  };
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) step(input);
  };
  const face = (at: Vector3) => look.copy(at).sub(eye(me, new Vector3())).normalize();
  const cling = (box: Box, local: Vector3, on = FRONT) => {
    local.setComponent(on.axis, on.sign * box.half.getComponent(on.axis));
    me.on = { box, face: on, local };
    me.state = "climb";
    me.vel.set(0, 0, 0);
    box.toWorld(local, me.pos);
    play(0.1);
  };
  const count = (type: WorldEvent["type"]) => events.filter((e) => e.type === type).length;
  play(0.05);
  return { world, me, g, eight, events, step, play, face, cling, count };
}

test("there are eight plates to cut, and the one over its heart", () => {
  const { g } = fight();
  expect(NAMES).toHaveLength(8);
  expect(g.plates).toHaveLength(9);
  for (const [place, side] of [
    ["shin", 1],
    ["thigh", 0],
    ["flank", 1],
    ["neck", 0],
    ["shoulder", 0],
    ["shoulder", 1],
    ["hand", 0],
    ["hand", 1],
  ] as const)
    expect(g.plateAt(place, side).broken).toBe(false);
});

for (const gone of [0, 7, 8])
  test(`with ${gone} of eight gone, its heart is ${gone === 8 ? "open" : "shut"} to a blow`, () => {
    const f = fight(gone);
    f.cling(f.g.torso, new Vector3(0, -5, 0));
    f.face(f.g.chest.box.pos);
    f.events.length = 0;
    f.play(0.05, { strike: true });
    f.play(0.5);
    const isShut = gone < 8;
    expect(f.g.isShut(f.g.chest)).toBe(isShut);
    expect(f.g.chest.tear > 0).toBe(!isShut);
    expect(f.count("slides")).toBe(isShut ? 1 : 0);
    // The hand is free again at once: the next blow slides off too, and is not swallowed.
    f.play(0.05, { strike: true });
    f.play(0.5);
    expect(f.count("slides")).toBe(isShut ? 2 : 0);
  });

for (const gone of [7, 8])
  test(`with ${gone} of eight gone, a hook ${gone === 8 ? "holds on" : "slides off"} its heart`, () => {
    const f = fight(gone);
    const { chest } = f.g;
    f.me.on = null;
    f.me.state = "air";
    f.me.pos.copy(chest.box.pos).add(new Vector3(0, 0, 25));
    f.face(chest.box.pos);
    f.events.length = 0;
    for (let i = 0; i < 40 && !f.count("slides") && !f.count("hook"); i++) f.step({ hook: true });
    expect(f.count("slides")).toBe(gone === 8 ? 0 : 1);
    expect(f.me.hook?.plate === chest).toBe(gone === 8);
    if (gone < 8) expect(chest.tear).toBe(0);
  });

test("the eighth plate opens its heart once, with a roar, and bares the flesh of its hands", () => {
  const f = fight(7);
  const [last] = f.eight.slice(7);
  expect(f.g.chest.isAjar).toBe(false);
  expect(f.g.palms.every((p) => p.broken)).toBe(true);
  f.events.length = 0;
  last.broken = true;
  f.play(1);
  expect(f.count("opens")).toBe(1);
  expect(f.count("roar")).toBe(1);
  expect(f.g.chest.isAjar).toBe(true);
  expect(f.g.palms.some((p) => p.broken)).toBe(false);
  // The flesh is no plate: it is neither counted nor pointed at.
  expect(f.g.plates).toHaveLength(9);
  expect(f.g.open).toEqual([f.g.chest]);
});

for (const name of NAMES)
  test(`the ${name} can be reached from the ground and cut off by itself`, () => {
    const world = new World(1);
    const me = world.join()!;
    const g = world.giant as Giant;
    const target = g.plates.find((p) => p.name === name)!;
    const bot = createBot(false, () => target);
    while (!target.broken && world.outcome === "fighting" && world.time < 90) {
      world.send(me.id, bot(world, me));
      world.step();
    }
    expect(target.broken).toBe(true);
    expect(g.plates.filter((p) => p.broken)).toEqual([target]);
  });

/** A whole hunt that goes for the plates in this order. */
function inOrder(seed: number, order: readonly number[]) {
  const world = new World(seed);
  const me = world.join()!;
  const g = world.giant as Giant;
  const list: Plate[] = order.map((i) => g.plates.find((p) => p.name === NAMES[i])!);
  const bot = createBot(false, () => list.find((p) => !p.broken) ?? g.chest);
  const fell: string[] = [];
  let low = 0;
  while (world.outcome === "fighting" && world.time < 400) {
    world.send(me.id, bot(world, me));
    world.step();
    low = Math.min(low, me.pos.y);
    for (const e of world.events) if (e.type === "rip") fell.push(e.plate.name);
  }
  return { outcome: world.outcome, fell, low, first: list[0].name };
}

for (let first = 0; first < NAMES.length; first++)
  test(`a hunt that begins with the ${NAMES[first]} can be won`, () => {
    const order = NAMES.map((_, i) => (first + i * 3) % 8);
    const { outcome, fell, low } = inOrder(first + 1, order);
    expect(outcome).toBe("won");
    expect(fell).toHaveLength(9);
    expect(new Set(fell).size).toBe(9);
    expect(fell.at(-1)).toBe("chest plate 0");
    expect(low).toBeGreaterThan(-0.5);
  }, 60_000);

test("a hunter on foot behind the flank gets over it to its plate", () => {
  // The thigh, shin, both hands, the right shoulder and the neck first, and then the flank.
  const at = ["thigh plate 0", "shin plate 1", "hand plate 1", "hand plate 0", "shoulder plate 0"];
  const order = [...at, "neck plate 0", "flank plate 1", "shoulder plate 1"];
  const { outcome, fell } = inOrder(
    1,
    order.map((name) => NAMES.indexOf(name)),
  );
  expect(fell.slice(0, 8)).toEqual(order);
  expect(outcome).toBe("won");
}, 60_000);

/** Flies to the plate on the flank from the sand, lands on it and cuts, while the giant walks. */
test("the plate on its flank is reached on the cable and cut while it walks", () => {
  const f = fight();
  const plate = f.g.plateAt("flank");
  f.me.pos.set(plate.box.pos.x + 10, 0, plate.box.pos.z + 60);
  const from = f.g.body.z;
  const went = new Set<string>();
  for (let i = 0; i < 360; i++) {
    f.face(plate.box.pos);
    const isOn = f.me.state === "climb";
    f.step({ hook: i > 5 && !isOn, strike: isOn ? i % 30 < 3 : f.me.state === "tether" });
    went.add(f.me.state);
  }
  expect([...went]).toEqual(["ground", "tether", "zip", "climb"]);
  expect(f.me.on?.box).toBe(plate.part);
  expect(f.g.mood).toBe("walk");
  expect(f.g.body.z).toBeGreaterThan(from);
  expect(plate.tear).toBeGreaterThan(0);
});

test("nobody on its flank is taken under water when it goes down", () => {
  for (const mood of ["kneel", "rest"] as const)
    for (const up of [-5, 0, 5]) {
      const f = fight();
      const plate = f.g.plateAt("flank");
      f.cling(plate.part, plate.local.clone().add(new Vector3(0, up, 0)));
      f.g.setMood(mood);
      let low = 9;
      let isCovered = false;
      for (let i = 0; i < 240; i++) {
        f.step();
        low = Math.min(low, f.me.pos.y);
        const isUnder = plate.box.pos.y < T.cut.awash;
        isCovered ||= isUnder;
        // While the sea is over it, neither the guide nor the computer player sends anybody there.
        expect(f.g.open.includes(plate)).toBe(!isUnder);
        if (!isUnder) continue;
        expect(nextPlate(f.world, f.g, f.me)?.plate).not.toBe(plate);
        expect(choose(f.g, f.me)).not.toBe(plate);
      }
      expect(isCovered).toBe(true);
      expect(low).toBeGreaterThanOrEqual(0);
      // And whoever was on it stands on the sand and can run.
      expect(f.me.state).toBe("ground");
      const { x, z } = f.me.pos;
      f.face(f.me.pos.clone().add(new Vector3(0, 0, 50)));
      f.play(1, { y: 1 });
      expect(Math.hypot(f.me.pos.x - x, f.me.pos.z - z)).toBeGreaterThan(8);
    }
});

test("the mark is on a plate in sight, or in the open air beside a hidden one", () => {
  const f = fight();
  const from = new Vector3();
  const way = new Vector3();
  let seen = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    f.me.on = null;
    f.me.state = "air";
    f.me.pos.copy(f.g.body).add(new Vector3(Math.sin(a) * 95, 0, Math.cos(a) * 95));
    f.me.pos.y = 30 + (i % 4) * 20;
    const next = nextPlate(f.world, f.g, f.me)!;
    eye(f.me, from);
    way.copy(next.at).sub(from);
    const far = way.length();
    const hit = f.world.aimAt(from, way.normalize(), far + 2, 0);
    // Either the plate itself is in sight, or the mark is beside it in the open air.
    if (hit?.plate === next.plate) seen++;
    else expect(f.g.parts.some((p) => p.toLocal(next.at, way).toArray().every((x, k) => Math.abs(x) < p.half.getComponent(k)))).toBe(false);
  }
  expect(seen).toBeGreaterThan(12);
});
