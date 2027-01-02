import { expect, test } from "bun:test";
import { Vector3 } from "three";
import type { Box } from "../src/sim/boxes";
import { type Input, idle } from "../src/sim/fighter";
import type { Keelpicker } from "../src/sim/keelpicker";
import { createKeelpickerBot } from "../src/sim/keelpicker-bot";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";

const K = T.keelpicker;

function hunt(seed = 1, size?: number) {
  const world = new World(seed, 1, size);
  return { world, me: world.join()!, giant: world.giant as Keelpicker };
}
function play(seed: number, seconds: number, jam = false) {
  const { world, me, giant } = hunt(seed);
  const bot = createKeelpickerBot(jam);
  let rolls = 0;
  let jams = 0;
  let mood = "";
  while (world.outcome === "fighting" && world.time < seconds) {
    world.send(me.id, bot(world, me));
    world.step();
    if (giant.mood !== mood && giant.mood === "roll") rolls++;
    if (giant.mood !== mood && giant.jammed) jams++;
    mood = giant.mood;
    for (const f of world.fighters)
      if (!Number.isFinite(f.pos.x + f.pos.y + f.pos.z)) throw new Error(`lost fighter ${f.id}`);
  }
  return { world, me, giant, rolls, jams };
}
/** One person alone beside the wheel. */
function beside(x: number, ahead: number) {
  const { world, me, giant } = hunt(1, 1);
  me.pos.set(x, 0, giant.hub.z + ahead);
  const step = (input: Partial<Input> = {}) => {
    world.send(me.id, { ...idle(), ...input });
    world.step();
  };
  return { world, me, giant, step };
}

test("an average player wins against the wheel, with and without jamming it", () => {
  for (const jam of [false, true]) {
    let rolls = 0;
    let jams = 0;
    for (const seed of [1, 2, 3, 4]) {
      const hunt = play(seed, 900, jam);
      expect(hunt.world.outcome).toBe("won");
      expect(hunt.world.time).toBeGreaterThan(90);
      rolls += hunt.rolls;
      jams += hunt.jams;
    }
    expect(rolls).toBeGreaterThan(4);
    if (jam) expect(jams).toBeGreaterThan(0);
    else expect(jams).toBe(0);
  }
});

test("a player who does nothing loses the town to the wheel", () => {
  const { world, me } = hunt(4);
  while (world.outcome === "fighting" && world.time < 1200) {
    world.send(me.id, idle());
    world.step();
  }
  expect(world.outcome).toBe("lost");
});

test("the hunt for the wheel replays exactly from the same seed", () => {
  const a = play(7, 70);
  const b = play(7, 70);
  expect(a.me.pos).toEqual(b.me.pos);
  expect(a.giant.hub).toEqual(b.giant.hub);
});

test("a plate at the front of the wheel tears itself off while the giant heaves back", () => {
  const torn = (["brace", "walk"] as const).map((mood) => {
    const { world, me, giant, step } = beside(36, 22);
    giant.setMood(mood);
    const from = () => eye(me, new Vector3());
    const at = (p: Vector3) => p.clone().sub(from()).normalize();
    for (let i = 0; i < 60 * (K.warn + K.pull); i++) {
      const plate =
        me.hook?.plate ??
        giant.rings.find(
          (p) => p.box.pos.z > giant.hub.z && world.aimAt(from(), at(p.box.pos))?.plate === p,
        );
      step(plate ? { look: at(plate.box.pos), hook: !!me.hook || i % 30 === 0 } : {});
    }
    return Math.max(...giant.rings.map((p) => p.tear));
  });
  expect(torn[0]).toBeGreaterThan(30);
  expect(torn[0]).toBeGreaterThan(torn[1] * 2);
});

test("after a torn plate it rolls at you: stand still and it hits, run aside and it does not", () => {
  for (const aside of [false, true]) {
    const { world, me, giant, step } = beside(50, 60);
    giant.rings[0].broken = true;
    const start = giant.hub.clone();
    let hit = false;
    let sure = false;
    for (let i = 0; i < 60 * 14 && !(sure && giant.mood === "walk"); i++) {
      sure ||= !!giant.lane?.sure;
      const look = new Vector3(Math.cos(giant.yaw), 0, -Math.sin(giant.yaw));
      step(aside && sure ? { y: 1, look } : {});
      hit ||=
        giant.rolling && world.events.some((e) => e.type === "hurt" && e.damage === K.hit.damage);
    }
    expect(sure).toBe(true);
    expect(hit).toBe(!aside);
    expect(giant.hub.distanceTo(start)).toBeGreaterThan(30);
    expect(me.health > 90 || !aside).toBe(true);
  }
});

test("a pier mends its armour when it eats it, and not when it rolls over it", () => {
  for (const crushed of [false, true]) {
    const { giant, step } = beside(150, 0);
    giant.rings[2].broken = true;
    giant.rings[2].tear = giant.rings[2].toughness;
    // That plate has been answered for already.
    step();
    Object.assign(giant, { rolls: 1 });
    const pier = giant.piers[0];
    if (crushed) {
      pier.at.set(0, 0, giant.hub.z + 40);
      giant.aim.set(0, 0, giant.hub.z + 90);
      giant.setMood("roll");
    } else pier.at.set(20, 0, giant.body.z + 60);
    for (let i = 0; i < 60 * 15 && !pier.gone; i++) step();
    step();
    expect(pier.gone).toBe(true);
    expect(giant.rings[2].broken).toBe(crushed);
  }
});

test("cables from both sides jam the wheel, cables from one side do not", () => {
  for (const both of [false, true]) {
    const { world, me, giant } = hunt(2, 8);
    giant.setMood("brace");
    giant.clock = K.warn + 0.5;
    const plate = giant.rings[0];
    const pull = (f: (typeof world.fighters)[number], x: number) => {
      f.pos.set(giant.hub.x + x, 0, giant.hub.z + 20);
      f.state = "tether";
      f.hook = {
        flight: 0,
        box: plate.box,
        plate,
        local: new Vector3(),
        length: 50,
        hanging: false,
      };
    };
    for (const f of world.fighters) pull(f, f === me || !both ? 36 : -36);
    giant.feel(world.fighters, true);
    expect(giant.jammed).toBe(both);
    expect(giant.gives).toBe(both);
  }
});

test("nobody rides a rolling wheel", () => {
  const { world, me, giant, step } = beside(0, 0);
  giant.setMood("roll");
  giant.aim.set(0, 0, giant.hub.z + 90);
  me.on = { box: giant.rim[0], face: { axis: 1, sign: 1 }, local: new Vector3(0, 8, 0) };
  me.state = "climb";
  let thrown = false;
  for (let i = 0; i < 60 * (K.curl + 0.5); i++) {
    step({ brace: true });
    thrown ||= world.events.some((e) => e.type === "thrown");
  }
  expect(thrown).toBe(true);
});

test("no gap opens between the winch house and the turning rim", () => {
  const { world, giant } = hunt(1, 1);
  const at = new Vector3();
  const local = new Vector3();
  const holds = (box: Box) => {
    box.toLocal(at, local);
    const { x, y, z } = box.half;
    return Math.abs(local.x) <= x && Math.abs(local.y) <= y && Math.abs(local.z) <= z;
  };
  for (let turn = 0; turn < 1; turn += 0.05) {
    giant.spin = (turn * Math.PI) / 4;
    world.step();
    for (let down = 20; down < 34; down += 0.5)
      for (const z of [-10, -5, 0, 5, 10]) {
        at.set(0, -down, z).applyQuaternion(giant.axle.quat).add(giant.hub);
        expect([giant.axle, ...giant.rim].some(holds)).toBe(true);
      }
  }
});
