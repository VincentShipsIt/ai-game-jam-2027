import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { Box } from "../src/sim/boxes";
import { hang, link, ride } from "../src/sim/cable";
import { Fighter, type Input, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import { createSwingBot } from "../src/sim/swing-bot";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

const DT = T.step;
const still = new Vector3();

/** A hunter on a cable from a fixed point, without a giant. */
function onCable(from: Vector3, vel = new Vector3()) {
  const f = new Fighter(0);
  f.pos.copy(from);
  f.vel.copy(vel);
  const box = new Box("stone", new Vector3(1, 1, 1));
  const local = new Vector3();
  f.hook = { flight: 0, box, plate: null, local, length: from.length(), hanging: false };
  return f;
}
/** A hunt with one person in the air beside the giant, and the hook on its flank. */
function inAir(map = 0, seed = 1) {
  const world = new World(seed, map);
  const me = world.join()!;
  const { torso } = world.giant;
  me.pos.copy(torso.pos).add(new Vector3(torso.half.x + 34, -14, 0));
  me.state = "air";
  const look = torso.pos
    .clone()
    .setY(torso.pos.y + 6)
    .sub(me.pos)
    .normalize();
  const play = (seconds: number, input: Partial<Input>) => {
    for (let i = 0; i < seconds * 60; i++) {
      world.send(me.id, { ...idle(), look, ...input });
      world.step();
    }
  };
  return { world, me, look, play };
}

test("the cable swings on an arc: gravity makes you faster, and the cable never gets longer", () => {
  const f = onCable(new Vector3(40, 0, 0));
  let most = 0;
  for (let i = 0; i < 60 * 2; i++) {
    ride(f, still, still, still, 0, DT);
    expect(f.pos.length()).toBeLessThan(40.01);
    most = Math.max(most, f.vel.length());
  }
  // Falling 40 m with this gravity gives 44 m a second.
  expect(most).toBeGreaterThan(38);
  expect(most).toBeLessThan(46);
});

test("reeling in makes a swing faster", () => {
  const swing = (reel: number) => {
    const f = onCable(new Vector3(0, -40, 0), new Vector3(20, 0, 0));
    for (let i = 0; i < 30; i++) ride(f, still, still, still, reel, DT);
    return f.vel.length();
  };
  expect(swing(T.swing.reel)).toBeGreaterThan(swing(0) + 15);
});

test("an arm that rises takes you along", () => {
  const f = onCable(new Vector3(0, -30, 0));
  for (let i = 0; i < 10; i++) {
    f.hook!.box.pos.y += 25 * DT;
    ride(f, f.hook!.box.pos, new Vector3(0, 25, 0), still, 0, DT);
  }
  expect(f.vel.y).toBeGreaterThan(20);
});

test("hooking again at once makes you faster than hooking late", () => {
  const after = (loose: number) => {
    const f = onCable(new Vector3(0, -10, 0), new Vector3(30, 0, 0));
    f.letGo();
    f.loose = loose;
    link(f);
    return f.vel.length();
  };
  expect(after(0.1)).toBeGreaterThan(after(0.6));
  expect(after(0.6)).toBeGreaterThan(30);
  expect(after(1)).toBe(30);
});

test("holding on stone swings, and letting go keeps the speed", () => {
  const { me, play } = inAir();
  play(0.4, { hook: true, x: 1 });
  expect(me.state).toBe("swing");
  me.vel.set(0, 0, 25);
  play(0.1, { hook: true, x: 1 });
  const speed = me.vel.length();
  expect(speed).toBeGreaterThan(17);
  play(DT, { hook: false });
  expect(me.state).toBe("air");
  expect(me.hook).toBeNull();
  expect(me.vel.length()).toBeGreaterThan(speed - 1);
});

test("whoever keeps the key down gets a fast swing, whoever lets go comes to rest", () => {
  const f = onCable(new Vector3(0, -35, 0));
  const aside = new Vector3(1, 0, 0);
  const swing = (steer: Vector3, seconds: number) => {
    let most = 0;
    for (let i = 0; i < seconds * 60; i++) {
      hang(f, still, still, still, steer, false, false, 0, DT);
      most = Math.max(most, f.vel.length());
    }
    return most;
  };
  expect(swing(aside, 0.15)).toBeLessThan(6);
  expect(swing(still, 1)).toBeLessThan(6);
  expect(f.vel.length()).toBeLessThan(0.5);
  expect(Math.abs(f.pos.x)).toBeLessThan(3);
  expect(swing(aside, 1.8)).toBeGreaterThan(20);
  swing(still, 3);
  expect(f.vel.length()).toBeLessThan(0.5);
});

test("a tap pulls you straight there, and arriving fast turns into a run", () => {
  const { world, me, play } = inAir();
  play(DT, { hook: true });
  play(0.3, { y: 1 });
  expect(me.state).toBe("zip");
  let fastest = 0;
  const from = new Vector3();
  let far = 0;
  for (let i = 0; i < 90; i++) {
    play(DT, { y: 1 });
    if (me.state !== "climb") continue;
    if (fastest === 0) from.copy(me.pos);
    fastest = Math.max(fastest, me.vel.length());
    far = Math.max(far, from.distanceTo(me.pos));
  }
  expect(world.outcome).toBe("fighting");
  expect(fastest).toBeGreaterThan(T.fighter.climbTop + 3);
  expect(far).toBeGreaterThan(8);
});

test("hands off the keys, you brace in front of a plate; steered, you swing around it", () => {
  const hold = (input: Partial<Input>) => {
    const world = new World(1);
    const me = world.join()!;
    const plate = (world.giant as Giant).plateAt("thigh");
    const out = plate.outward(me.pos.copy(plate.box.pos), new Vector3()).clone();
    me.pos.copy(plate.box.pos).addScaledVector(out, 26);
    me.pos.y = Math.max(8, me.pos.y + 6);
    me.state = "air";
    const look = new Vector3();
    let fast = 0;
    for (let i = 0; i < 120; i++) {
      look
        .copy(plate.box.pos)
        .sub(me.pos)
        .setY(plate.box.pos.y - me.pos.y - 1.7)
        .normalize();
      world.send(me.id, { ...idle(), look, hook: true, ...(i > 20 ? input : {}) });
      world.step();
      if (i > 60) fast = Math.max(fast, me.vel.length());
    }
    return { me, plate, fast };
  };
  const braced = hold({});
  expect(braced.me.hook?.plate).toBe(braced.plate);
  expect(braced.me.pos.distanceTo(braced.plate.box.pos)).toBeLessThan(28);
  expect(braced.plate.tear).toBeGreaterThan(0);
  const swung = hold({ x: 1 });
  expect(swung.plate.tear).toBeGreaterThan(0);
  expect(swung.fast).toBeGreaterThan(braced.fast);
});

test("a hand that sweeps into someone who stands still is not a run", () => {
  const { world, me } = inAir();
  me.pos.set(0, 0, me.pos.z + 150);
  me.state = "ground" as Fighter["state"];
  const giant = world.giant;
  // The hand comes at 80 metres a second. It hits, but the hunter brought no speed along.
  const hand = giant.parts.find((p) => p.name === "hand0")!;
  for (let i = 0; i < 60 * 25 && me.state !== "climb"; i++) {
    me.pos.copy(hand.pos).setY(0);
    world.send(me.id, idle());
    world.step();
    for (const e of world.events)
      if (e.type === "flow" && e.who === me.id) expect(e.part).not.toBe("run");
  }
});

for (const [map, name] of ["Breakpalm", "Keelpicker", "Hushbill"].entries())
  test(`hooks chain around ${name} without touching the ground`, () => {
    let links = 0;
    let frames = 0;
    let flown = 0;
    let speed = 0;
    for (const turn of [1, -1] as const) {
      const world = new World(2, map);
      const me = world.join()!;
      const bot = createSwingBot(turn);
      while (world.outcome === "fighting" && world.time < 40) {
        world.send(me.id, bot(world, me));
        world.step();
        expect(Number.isFinite(me.pos.length())).toBe(true);
        links = Math.max(links, me.links);
        if (world.time < 15) continue;
        frames++;
        if (me.state !== "ground" && me.state !== "down") flown++;
        speed += me.vel.length();
      }
    }
    expect(links).toBeGreaterThan(3);
    expect(flown / frames).toBeGreaterThan(0.9);
    expect(speed / frames).toBeGreaterThan(25);
  });

test("the same seed replays the same swings", () => {
  const where = () => {
    const world = new World(7);
    const me = world.join()!;
    const bot = createSwingBot();
    while (world.time < 25) {
      world.send(me.id, bot(world, me));
      world.step();
    }
    return me.pos.toArray();
  };
  expect(where()).toEqual(where());
});
