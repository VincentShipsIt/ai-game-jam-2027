import { expect, test } from "bun:test";
import { Vector3 } from "three";
import type { Box } from "../src/sim/boxes";
import { type Input, idle } from "../src/sim/fighter";
import { type Keelpicker, SIZE } from "../src/sim/keelpicker";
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

for (const [kind, mood, after] of [
  ["roll", "roll", K.curl],
  ["dig", "brace", K.warn],
] as const)
  test(`it announces each ${kind} once, in the step it begins`, () => {
    const { world, me, giant } = hunt(1);
    const bot = createKeelpickerBot(true);
    const begun: number[] = [];
    const warned: number[] = [];
    const waits: number[] = [];
    let was = "";
    let moved = true;
    for (let i = 0; world.outcome === "fighting" && world.time < 900; i++) {
      world.send(me.id, bot(world, me));
      const z = giant.hub.z;
      world.step();
      if (giant.mood === mood && was !== mood) {
        begun.push(i);
        moved = false;
      }
      was = giant.mood;
      for (const e of world.events) {
        if (e.type !== "warn" || e.kind !== kind) continue;
        warned.push(i);
        expect(e.who).toBeNull();
        // The wheel for a roll, the ground between the claws for a dig.
        const from = giant.hub.clone();
        if (kind === "dig") from.addVectors(giant.foot[0].pos, giant.foot[1].pos).divideScalar(2);
        expect(Math.hypot(e.at.x - from.x, e.at.z - from.z)).toBeLessThan(1);
      }
      if (!moved && giant.mood === mood && giant.hub.z !== z) {
        moved = true;
        waits.push((i - begun[begun.length - 1]) * T.step);
      }
    }
    expect(begun.length).toBeGreaterThan(2);
    expect(warned).toEqual(begun);
    expect(waits.length).toBeGreaterThan(2);
    for (const wait of waits) expect(Math.abs(wait - after)).toBeLessThan(0.05);
  });

test("a dig that is broken off and a roll right after it are announced once each", () => {
  const { giant } = hunt();
  for (const mood of ["brace", "rest", "roll", "walk", "brace"] as const) giant.setMood(mood);
  const kinds = giant.events.flatMap((e) => (e.type === "warn" ? [e.kind] : []));
  expect(kinds).toEqual(["dig", "roll", "dig"]);
});

const holds = (box: Box, at: Vector3) => {
  const p = box.toLocal(at, new Vector3());
  return Math.abs(p.x) <= box.half.x && Math.abs(p.y) <= box.half.y && Math.abs(p.z) <= box.half.z;
};
/** How far the front of a box points down. */
const tiltOf = (box: Box) => -Math.asin(new Vector3(0, 0, 1).applyQuaternion(box.quat).y);

test("it holds its head up and roars as it braces, then ducks to heave", () => {
  const { giant, step } = beside(150, 0);
  const high = () =>
    giant.head.toWorld(SIZE.skullAt.clone().negate(), new Vector3()).y - giant.body.y;
  expect(high()).toBeCloseTo(SIZE.headAt.y);
  giant.setMood("brace");
  for (let i = 0; i < 60 * 1.5; i++) step();
  expect(high()).toBeGreaterThan(17);
  expect(tiltOf(giant.head)).toBeLessThan(-0.15);
  expect(giant.gape).toBeGreaterThan(0.5);
  for (let i = 0; i < 60 * (K.warn + K.pull + K.breath / 2 - 1.5); i++) step();
  expect(high()).toBeLessThan(16);
  expect(tiltOf(giant.head)).toBeGreaterThan(-0.15);
});

test("the jaw lies close under the shut head and its box follows the chin down in a roar", () => {
  const { giant, step } = beside(150, 0);
  const { jaw, head, beak } = giant;
  const at = new Vector3();
  const shut = () => holds(head, at) || holds(beak, at);
  const near = () =>
    [head, beak].some((box) => {
      const p = box.toLocal(at, new Vector3());
      const gap = p.clone().clamp(box.half.clone().negate(), box.half);
      return p.distanceTo(gap) <= 1.5;
    });
  for (let i = 0; i < 8; i++) {
    at.set(
      (i & 1 ? 1 : -1) * jaw.half.x,
      (i & 2 ? 1 : -1) * jaw.half.y,
      (i & 4 ? 1 : -1) * jaw.half.z,
    );
    jaw.toWorld(at, at);
    expect(near()).toBe(true);
  }
  giant.setMood("brace");
  for (let i = 0; i < 60 * 1.5; i++) step();
  // The front of the chin has left the beak.
  jaw.toWorld(at.set(0, -jaw.half.y / 2, jaw.half.z / 2), at);
  expect(shut()).toBe(false);
  expect(holds(jaw, at)).toBe(true);
  expect(giant.parts).toContain(jaw);
  expect(giant.parts).toContain(beak);
});

test("a bite lands where and when it always did", () => {
  const { world, giant, step } = beside(150, 0);
  giant.setMood("bite");
  const from = giant.body.clone();
  let landed: { t: number; at: Vector3 } | null = null;
  for (let i = 1; i <= 60 * 3 && !landed; i++) {
    step();
    for (const e of world.events)
      if (e.type === "impact") landed = { t: i * T.step, at: e.at.clone() };
  }
  expect(landed).not.toBeNull();
  expect(Math.abs(landed!.t - 1.6)).toBeLessThan(0.05);
  expect(Math.hypot(landed!.at.x - from.x, landed!.at.z - from.z - 42)).toBeLessThan(0.01);
});

test("every plate of the wheel and the plate over the hub can be hooked from the ground", () => {
  for (let n = 0; n < 5; n++) {
    const { me, giant, step } = beside(30, 0);
    const plate = giant.plates[n];
    if (plate === giant.hubPlate) {
      giant.setMood("kneel");
      for (let i = 0; i < 60; i++) step();
    } else {
      giant.spin = 1.2 - (giant.rim.indexOf(plate.part) * Math.PI) / 4;
      step();
    }
    for (let i = 0; i < 90 && me.state !== "tether"; i++)
      step({ look: plate.box.pos.clone().sub(eye(me, new Vector3())).normalize(), hook: true });
    expect([plate.name, me.state, me.hook?.plate?.name]).toEqual([
      plate.name,
      "tether",
      plate.name,
    ]);
  }
});

test("the open wound in the hub lets you in", () => {
  const { world, me, giant, step } = beside(36, 0);
  giant.hubPlate.broken = true;
  giant.setMood("open");
  for (let i = 0; i < 600 && world.outcome === "fighting"; i++)
    step({
      look: giant.hubPlate.box.pos.clone().sub(eye(me, new Vector3())).normalize(),
      hook: i % 40 === 0,
    });
  expect(world.outcome).toBe("won");
});

test("the way in on its back is reached from the front and from both sides", () => {
  for (const spared of [true, false])
    for (const turn of [-100, -60, -30, 0, 30, 60, 100]) {
      const { world, me, giant } = hunt(5);
      world.rest(spared);
      world.stepOut(me);
      const a = (turn * Math.PI) / 180;
      me.pos.set(giant.body.x + Math.sin(a) * 100, 0, giant.body.z + Math.cos(a) * 100);
      const way = world.mouth(new Vector3());
      for (const box of giant.parts) if (box !== giant.torso) expect(holds(box, way)).toBe(false);
      let isIn = false;
      for (let i = 0; i < 60 * 30 && !isIn; i++) {
        const input = idle();
        world.mouth(way).y += 2;
        input.look.copy(way).sub(eye(me, new Vector3())).normalize();
        input.y = 1;
        input.hook = !me.onGiant && i % 80 < 8;
        world.send(me.id, input);
        world.step();
        isIn = world.events.some((e) => e.type === "enter");
      }
      expect([spared, turn, isIn]).toEqual([spared, turn, true]);
    }
});

test("a hunter climbs up and stands on its head, its neck hump, its back and its claws", () => {
  const stands = (me: ReturnType<typeof beside>["me"], box: Box, inset = 0) =>
    me.state === "climb" &&
    me.on?.box === box &&
    me.on.face.axis === 1 &&
    me.on.face.sign === 1 &&
    Math.abs(me.on.local.x) <= box.half.x - inset &&
    Math.abs(me.on.local.z) <= box.half.z - inset;
  for (const [name, x, z] of [
    ["beak", 0, 95],
    ["head", 40, 60],
    ["neck", 0, 95],
    ["torso", 55, -5],
  ] as const) {
    const { me, giant, step } = beside(x, z + K.behind);
    const box = giant[name];
    for (let i = 0; i < 60 * 10 && !stands(me, box, 3); i++) {
      const top = box.toWorld(new Vector3(0, box.half.y + 1, 0), new Vector3());
      step({
        look: top.sub(eye(me, new Vector3())).normalize(),
        y: me.state === "climb" ? 1 : 0,
        hook: me.state === "ground" && i % 60 < 5,
      });
    }
    for (let i = 0; i < 30; i++) step();
    expect([name, stands(me, box)]).toEqual([name, true]);
  }
  for (const i of [0, 1]) {
    const { me, giant, step } = beside(0, 0);
    const foot = giant.foot[i];
    me.pos.set(foot.pos.x + (i ? 20 : -20), 0, foot.pos.z);
    for (let n = 0; n < 300 && !(stands(me, foot) && !me.route?.via.length); n++)
      step({ look: foot.pos.clone().sub(me.pos).setY(0).normalize(), y: 1 });
    expect(stands(me, foot)).toBe(true);
  }
});
