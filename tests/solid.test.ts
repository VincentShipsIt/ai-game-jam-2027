import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { createBot } from "../src/sim/bot";
import { Box, type Face, faceNormal } from "../src/sim/boxes";
import { contact, Solids } from "../src/sim/collide";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import type { Giant, Plate } from "../src/sim/giant";
import { createSwingBot } from "../src/sim/swing-bot";
import { T } from "../src/sim/tuning";
import { eye, World, type WorldEvent } from "../src/sim/world";

const DT = T.step;
const l = new Vector3();

/** How deep a point is inside a box. Zero outside. */
function depth(box: Box, p: Vector3) {
  box.toLocal(p, l);
  const { x, y, z } = box.half;
  return Math.max(0, Math.min(x - Math.abs(l.x), y - Math.abs(l.y), z - Math.abs(l.z)));
}
/** How deep the hunter is inside stone or armour of the giant. */
function sunk(world: World, me: Fighter) {
  const g = world.giant;
  let most = 0;
  for (const b of g.parts) if (!g.strikes(b)) most = Math.max(most, depth(b, me.pos));
  for (const p of g.plates)
    if (!p.broken && !g.strikes(p.part)) most = Math.max(most, depth(p.box, me.pos));
  return most;
}

function block(half: [number, number, number], at: [number, number, number] = [0, 0, 0]) {
  const box = new Box("block", new Vector3(...half));
  box.pos.set(...at);
  box.remember();
  return box;
}

// ---------------------------------------------------------------- the one function

test("a fast move stops at a thin wall it would have crossed in one step", () => {
  const s = new Solids(0.5, 1.5);
  s.add(block([10, 10, 0.2]));
  const to = new Vector3(0, 0, -5);
  const hit = s.move(new Vector3(0, 0, 5), to, new Vector3(0, 0, -600), DT, contact());
  expect(hit.box).not.toBeNull();
  expect(to.z).toBeCloseTo(0.7, 1);
});

test("meeting a wall at a slant, the body slides on and keeps its speed along it", () => {
  const s = new Solids(0.5, 1.5);
  s.add(block([50, 50, 5]));
  const vel = new Vector3(30, 0, -30);
  const from = new Vector3(0, 0, 5.6);
  const to = from.clone().addScaledVector(vel, DT);
  s.move(from, to, vel, DT, contact());
  expect(vel.x).toBeCloseTo(30, 5);
  expect(vel.z).toBeCloseTo(0, 5);
  expect(to.x).toBeCloseTo(0.5, 2);
  expect(to.z).toBeGreaterThanOrEqual(5.5);
});

test("in a corner between two walls the body goes on along the crease", () => {
  const s = new Solids(0.5, 1.5);
  s.add(block([5, 50, 50], [-10, 0, 0]));
  s.add(block([50, 50, 5], [0, 0, -10]));
  const at = new Vector3(-4, 0, -4);
  const vel = new Vector3();
  for (let i = 0; i < 60; i++) {
    vel.set(-20, 10, -20);
    const from = at.clone();
    s.move(from, at.addScaledVector(vel, DT), vel, DT, contact());
  }
  expect(at.x).toBeGreaterThanOrEqual(-4.5);
  expect(at.z).toBeGreaterThanOrEqual(-4.5);
  expect(at.y).toBeCloseTo(10, 0);
});

test("a limb that sweeps through the place in one step takes the body along", () => {
  const s = new Solids(0.5, 1.5);
  const limb = block([1, 10, 10], [-6, 0, 0]);
  limb.pos.x = 6;
  s.add(limb);
  const to = new Vector3();
  const hit = s.move(new Vector3(), to, new Vector3(), DT, contact());
  expect(hit.box).toBe(limb);
  expect(hit.push).toBeGreaterThan(100);
  expect(to.x).toBeCloseTo(7.5, 1);
});

test("a way that ends right on a surface is free, one that ends behind it is not", () => {
  const s = new Solids(0.5, 1.5);
  const wall = block([10, 14, 10], [0, 20, 0]);
  wall.quat.setFromAxisAngle(new Vector3(1, 0, 0), 0.07);
  wall.remember();
  s.add(wall);
  const from = new Vector3(0, 0, 50);
  for (let y = -10; y <= 10; y += 0.7) {
    const on = wall.toWorld(new Vector3(0.3, y, 10 + s.room(-Math.sin(0.07))), new Vector3());
    expect(s.blocks(from, on)).toBeNull();
  }
  expect(s.blocks(from, wall.toWorld(new Vector3(0, 0, -10.5), new Vector3()))).toBe(wall);
});

test("under an overhang the head has room", () => {
  const s = new Solids(0.5, 1.5);
  s.add(block([10, 2, 10], [0, 10, 0]));
  const to = new Vector3(0, 9, 0);
  s.move(new Vector3(0, 4, 0), to, null, DT, contact());
  expect(to.y).toBeCloseTo(6, 1);
});

// ---------------------------------------------------------------- in the hunt

function hunt(seed = 1) {
  const world = new World(seed, 0, 1);
  const me = world.join()!;
  const g = world.giant as Giant;
  Object.assign(world, { decide: () => {} });
  const events: WorldEvent[] = [];
  const seen = { deepest: 0, jump: 0 };
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      const was = me.pos.clone();
      const speed = me.vel.length();
      const ref = me.on?.box ?? me.hook?.box ?? g.torso;
      world.send(me.id, { ...idle(), ...input });
      world.step();
      events.push(...world.events);
      seen.deepest = Math.max(seen.deepest, sunk(world, me));
      const carried = ref.toWorld(
        was.clone().sub(ref.prevPos).applyQuaternion(ref.prevQuat.clone().invert()),
        new Vector3(),
      );
      const moved = Math.min(was.distanceTo(me.pos), carried.distanceTo(me.pos));
      seen.jump = Math.max(seen.jump, moved - Math.max(speed, me.vel.length()) * DT);
    }
  };
  const cling = (box: Box, local: Vector3, face: Face) => {
    local.setComponent(face.axis, face.sign * box.half.getComponent(face.axis));
    me.on = { box, face, local };
    me.state = "climb";
    box.toWorld(local, me.pos).addScaledVector(faceNormal(face, box, new Vector3()), 2);
    play(0.3);
    seen.deepest = seen.jump = 0;
  };
  const fly = (at: Vector3, vel: Vector3) => {
    me.on = null;
    me.state = "air";
    me.airTime = 1;
    me.pos.copy(at);
    me.vel.copy(vel);
  };
  return { world, me, g, events, seen, play, cling, fly };
}
const lookAt = (me: Fighter, p: Vector3) => p.clone().sub(eye(me, new Vector3())).normalize();

test("a leap off the torso under the shoulder does not go into the shoulder", () => {
  const h = hunt();
  h.g.attack("stomp", h.g.body.clone().add(new Vector3(20, 0, 0)));
  h.play(0.7);
  h.cling(h.g.torso, new Vector3(0, 2.5, 8.8), { axis: 0, sign: 1 });
  // Running up the side, as it happened.
  h.me.vel.set(0, 25, 0);
  const look = new Vector3(-0.7, -0.6, -0.3).normalize();
  h.play(DT, { dodge: true, y: 1, look });
  expect(h.me.state).toBe("air");
  h.play(1, { y: 1, look });
  expect(h.seen.deepest).toBe(0);
  expect(h.seen.jump).toBeLessThan(1);
});

test("every leap off every side of the body stays outside it", () => {
  const h = hunt();
  let leaps = 0;
  for (const box of [
    h.g.torso,
    h.g.thigh[0],
    h.g.shin[1],
    h.g.upper[1],
    h.g.shoulders[0],
    h.g.head,
  ])
    for (const axis of [0, 1, 2] as const)
      for (const sign of [1, -1] as const) {
        h.cling(box, new Vector3(1, 1, 1), { axis, sign });
        if (h.me.state !== "climb" || sunk(h.world, h.me) > 0) continue;
        const look = h.g.torso.pos.clone().sub(h.me.pos).setY(0).normalize();
        h.play(DT, { dodge: true, y: 1, look });
        leaps++;
        h.play(0.5, { y: 1, look });
        expect(h.seen.deepest).toBeLessThan(0.05);
      }
  expect(leaps).toBeGreaterThan(20);
});

test("a hook that bites in fast flight does not let the hunter through the head", () => {
  const h = hunt(2);
  const { head } = h.g;
  const at = head.toWorld(new Vector3(15.9, -4.5, 1.25), new Vector3());
  const vel = new Vector3(-53.8, -5.6, 22.8).applyQuaternion(head.quat);
  h.fly(at, vel);
  h.me.hook = {
    flight: 0.001,
    box: head,
    plate: null,
    local: new Vector3(10, 10.07, 6.21),
    length: 20,
    hanging: false,
  };
  h.me.held.hook = true;
  const look = new Vector3(-0.4, 0.88, 0.28).applyQuaternion(head.quat).normalize();
  h.play(DT, { hook: true, x: -0.7, y: 0.7, look });
  expect(h.me.state).toBe("swing");
  h.play(0.6, { hook: true, x: -0.7, y: 0.7, look });
  expect(h.seen.deepest).toBe(0);
});

test("hooked from behind a thigh, the pull goes round the leg to the chest", () => {
  const h = hunt(2);
  open(h.g);
  h.cling(h.g.thigh[0], new Vector3(0, -6, 0), { axis: 2, sign: -1 });
  const chest = h.g.chest;
  const look = lookAt(h.me, chest.box.pos);
  h.play(DT, { hook: true, look });
  expect(h.me.hook?.plate).toBe(chest);
  for (let i = 0; i < 240 && h.me.on?.box !== h.g.torso; i++) h.play(DT, { look });
  expect(h.me.on?.box).toBe(h.g.torso);
  expect(h.seen.deepest).toBe(0);
  expect(h.seen.jump).toBeLessThan(1);
});

test("a pull to a point behind a limb finds its way round", () => {
  const h = hunt();
  const plate = h.g.plateAt("thigh");
  open(h.g);
  const { pos } = plate.box;
  h.fly(new Vector3(pos.x, pos.y, pos.z - 30), new Vector3());
  h.me.hook = {
    flight: 0,
    box: h.g.chest.box,
    plate: h.g.chest,
    local: new Vector3(0, -4, h.g.chest.box.half.z),
    length: 60,
    hanging: false,
  };
  h.me.state = "zip";
  for (let i = 0; i < 300 && h.me.state === "zip"; i++) h.play(DT);
  expect(h.me.on?.box).toBe(h.g.torso);
  expect(h.seen.deepest).toBe(0);
  expect(h.seen.jump).toBeLessThan(1);
});

test("armour is solid for whoever flies at it or hangs beside it", () => {
  for (const place of ["thigh", "shin", "shoulder", "chest"] as const) {
    const h = hunt();
    const plate = h.g.plateAt(place);
    const out = place === "shoulder" || place === "thigh" ? new Vector3(-1, 0, 0) : new Vector3(0, 0, 1);
    out.applyQuaternion(plate.box.quat);
    const from = plate.box.pos.clone().addScaledVector(out, 16);
    h.fly(from, out.clone().multiplyScalar(-40));
    h.play(0.6);
    expect(h.seen.deepest).toBe(0);
    expect(h.me.state).toBe("climb");

    const k = hunt();
    const other = k.g.plateAt(place);
    k.fly(other.box.pos.clone().addScaledVector(out, 14), out.clone().multiplyScalar(-30));
    k.me.hook = {
      flight: 0,
      box: other.box,
      plate: other,
      local: new Vector3(),
      length: 30,
      hanging: true,
    };
    k.me.state = "tether";
    k.me.held.hook = true;
    k.play(1, { hook: true, look: out.clone().negate() });
    expect(k.seen.deepest).toBe(0);
  }
});

/** Takes every other plate off, so that the heart lies open. */
function open(g: Giant) {
  for (const p of g.plates) if (p !== g.chest) p.broken = true;
}

/** Leaps off a plate, flees, and strikes back. */
function counter(h: ReturnType<typeof hunt>, plate: Plate, from: Vector3) {
  h.fly(from, new Vector3());
  h.me.cut = { plate, time: h.world.time };
  h.me.moves.leapt(true, true);
  h.me.moves.missed();
  const look = lookAt(h.me, plate.box.pos);
  h.play(DT, { strike: true, look });
  expect(h.me.moves.act?.move).toBe("counter");
  for (let i = 0; i < 120 && h.me.moves.act?.isCarried; i++) h.play(DT, { look });
  h.play(0.3, { look });
}

test("striking back from above the knee, the hunter flies all the way and lands where they arrive", () => {
  const h = hunt();
  const plate = h.g.plateAt("shin");
  counter(h, plate, plate.box.pos.clone().add(new Vector3(0, 22, 24)));
  expect(h.me.state).toBe("climb");
  expect(h.seen.jump).toBeLessThan(1);
  expect(h.seen.deepest).toBe(0);
});

test("striking back at a plate behind stone never sets the hunter down through it", () => {
  for (const [place, off] of [
    ["thigh", [10, 10, 20]],
    ["shoulder", [-30, 0, -30]],
    ["shoulder", [-20, 0, -20]],
    ["shoulder", [10, 20, 10]],
    ["chest", [0, -10, -30]],
  ] as const) {
    const h = hunt();
    const plate = h.g.plateAt(place);
    counter(h, plate, plate.box.pos.clone().add(new Vector3(...off)));
    expect(h.seen.jump).toBeLessThan(1.2);
    expect(h.seen.deepest).toBeLessThan(0.05);
  }
});

test("the push off at the top of a rising cut is flown, not jumped", () => {
  const h = hunt();
  const plate = h.g.plateAt("thigh");
  plate.tear = plate.toughness * (T.stages[0] + 0.05);
  h.cling(plate.part, new Vector3(-3, -5, 0), { axis: 2, sign: 1 });
  h.play(DT, { dodge: true, look: lookAt(h.me, plate.box.pos) });
  h.play(0.05);
  for (let i = 0; i < 120; i++) h.play(DT, { strike: true, look: lookAt(h.me, plate.box.pos) });
  const moves = h.events.flatMap((e) => (e.type === "blow" ? [e.move] : []));
  expect(moves).toContain("rise");
  expect(moves).toContain("dive");
  expect(h.seen.jump).toBeLessThan(1);
});

test("running up over the top of a thigh stays outside the stone", () => {
  const h = hunt(2);
  open(h.g);
  h.cling(h.g.thigh[0], new Vector3(1.5, 6, 0), { axis: 2, sign: -1 });
  const look = new Vector3(0.44, 0.5, 0.74).applyQuaternion(h.g.thigh[0].quat).normalize();
  h.me.vel.set(0, 30, 0);
  h.play(1.5, { y: 1, look });
  expect(h.seen.deepest).toBeLessThan(0.05);
  expect(h.seen.jump).toBeLessThan(1.2);
});

test("the arm that strikes at its own body moves there without a jump", () => {
  const h = hunt();
  h.cling(h.g.torso, new Vector3(3, -8, 0), { axis: 2, sign: 1 });
  expect(h.g.answerRiders([h.me], T.slap.patience)).toBe(true);
  let most = 0;
  for (let i = 0; i < 60 * 3.5; i++) {
    h.play(DT);
    for (const b of [...h.g.hand, ...h.g.fore, ...h.g.upper])
      most = Math.max(most, b.pos.distanceTo(b.prevPos));
  }
  expect(most).toBeLessThan(15);
});

test("through whole hunts the hunter neither sinks into the giant nor jumps from place to place", () => {
  for (const [seed, make] of [
    [5, () => createBot()],
    [2, () => createSwingBot()],
  ] as const) {
    const world = new World(seed);
    const me = world.join()!;
    const bot = make();
    let inside = 0;
    let jumps = 0;
    while (world.outcome === "fighting" && world.time < 60) {
      const was = me.pos.clone();
      const speed = me.vel.length();
      const ref = me.on?.box ?? me.course?.box ?? me.hook?.box ?? null;
      world.send(me.id, bot(world, me));
      world.step();
      if (world.events.some((e) => e.type === "takeover") || me.state === "down") continue;
      if (me.state !== "ground" && sunk(world, me) > 0.1) inside++;
      let moved = was.distanceTo(me.pos);
      const by = me.on?.box ?? ref;
      if (by) {
        l.copy(was).sub(by.prevPos).applyQuaternion(by.prevQuat.clone().invert());
        moved = Math.min(moved, by.toWorld(l, l).distanceTo(me.pos));
      }
      if (me.state !== "ground" && moved > 1.6 && moved > Math.max(speed, me.vel.length()) * DT + 1)
        jumps++;
    }
    expect(inside).toBeLessThan(5);
    expect(jumps).toBeLessThan(3);
  }
});

test("pressed by a moving limb against another, the body is squeezed out the nearest way", () => {
  const s = new Solids(0.5, 0);
  s.add(block([10, 10, 10], [10.5, 20, 0]));
  const limb = block([10, 10, 10], [-10.5, 20, -8]);
  limb.pos.x = -8.5;
  s.add(limb);
  const to = new Vector3(0, 20, 0);
  s.move(new Vector3(0, 20, 0), to, new Vector3(), DT, contact());
  expect(s.depth(to)).toBe(0);
  expect(to.distanceTo(new Vector3(0, 20, 0))).toBeLessThan(5);
});

test("kneeling and rising again, the legs turn without flipping over", () => {
  const h = hunt();
  h.play(170 * DT);
  h.g.setMood("kneel");
  let most = 0;
  for (let i = 0; i < 60 * 14; i++) {
    h.g.step(DT);
    for (const b of [...h.g.thigh, ...h.g.shin]) most = Math.max(most, b.quat.angleTo(b.prevQuat));
  }
  expect(most).toBeLessThan(0.3);
});

/** How deep someone who stands at `p` is, at the height of the shins, inside the giant. */
const deepAt = (g: Giant, p: Vector3) =>
  Math.max(...g.parts.map((b) => depth(b, p.clone().setY(1))));

test("on the ground every flank is a wall, for whoever runs, dodges or lands beside it", () => {
  let along = 0;
  let deepest = 0;
  let highest = 0;
  for (const mood of ["walk", "kneel"] as const)
    for (let i = 0; i < 40; i++)
      for (const way of ["run", "dodge", "fly"]) {
        const { world, me, g, play, fly } = hunt();
        const turn = (i / 40) * Math.PI * 2;
        const out = new Vector3(Math.sin(turn), 0, Math.cos(turn));
        const middle = () =>
          g.body
            .clone()
            .setY(0)
            .add(new Vector3(0, 0, -17));
        const start = middle().addScaledVector(out, 165);
        if (way === "fly") fly(start.setY(30), out.clone().multiplyScalar(-40));
        else me.pos.copy(start);
        if (mood === "kneel") g.setMood("kneel");
        for (let k = 0; k < 14 * 60; k++) {
          const look = middle().sub(me.pos).setY(0).normalize();
          play(DT, { y: 1, look, dodge: way === "dodge" && k % 50 < 2 });
          if (me.state !== "ground") continue;
          highest = Math.max(highest, me.pos.y);
          deepest = Math.max(deepest, deepAt(g, me.pos));
          if (g.flanks.some((b) => world.touching(me.pos, 1) === b)) along++;
        }
      }
  expect(deepest).toBe(0);
  expect(highest).toBe(0);
  expect(along).toBeGreaterThan(1000);
});

test("whoever stands still is pushed along by a flank that comes, and is free to walk away", () => {
  const { me, g, play } = hunt();
  const [, flank] = g.flanks;
  // In front of it, on its way to the town.
  me.pos.copy(g.body).add(new Vector3(120, 0, 8)).setY(0);
  const from = me.pos.z;
  let most = 0;
  for (let i = 0; i < 60 * 25; i++) {
    const was = me.pos.clone();
    play(DT);
    most = Math.max(most, was.distanceTo(me.pos));
    expect(depth(flank, me.pos.clone().setY(1))).toBe(0);
  }
  expect(me.pos.z - from).toBeGreaterThan(40);
  expect(most).toBeLessThan(0.3);
  const at = me.pos.clone();
  play(2, { y: 1, look: new Vector3(0, 0, 1) });
  expect(me.pos.distanceTo(at)).toBeGreaterThan(15);
});

test("whoever leaps off a limb that swings goes along with it first, and is never inside it", () => {
  let leaps = 0;
  for (const mood of ["slam", "sweep"] as const)
    for (const seconds of [0.7, 1, 1.3, 1.6, 2])
      for (const part of ["upper", "fore", "hand"] as const)
        for (const axis of [0, 1, 2] as const)
          for (const sign of [1, -1] as const) {
            const h = hunt();
            h.g.attack(mood, h.g.body.clone().add(new Vector3(20, 0, 10)));
            h.play(seconds - 0.3);
            const box = h.g[part][1];
            h.cling(box, new Vector3(1, 1, 1), { axis, sign });
            if (h.me.state !== "climb" || sunk(h.world, h.me) > 0) continue;
            h.play(DT, { dodge: true, y: 1, look: new Vector3(0, 0, -1) });
            leaps++;
            expect(h.seen.deepest).toBeLessThan(0.02);
          }
  expect(leaps).toBeGreaterThan(40);
});
