import { expect, test } from "bun:test";
import { type Mesh, Scene, Vector3 } from "three";
import "../e2e/faults/canvas";
import { TidecrownLook } from "../src/render/tidecrown";
import { Recorder, readReplay, replayBare } from "../src/replay";
import type { Box } from "../src/sim/boxes";
import { calmBot } from "../src/sim/calm-bot";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import { Hushbill } from "../src/sim/hushbill";
import { faceOf } from "../src/sim/route";
import { stageOf } from "../src/sim/stages";
import { createSwingBot } from "../src/sim/swing-bot";
import { type Shell, Tidecrown } from "../src/sim/tidecrown";
import { LEG, type StanceName } from "../src/sim/tidecrown-body";
import { createTidecrownBot } from "../src/sim/tidecrown-bot";
import { trialIn, trialOf } from "../src/sim/trials";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";
import { huntTidecrown, sunkIn, tidecrownWorld } from "./tidecrown-hunt";

const C = T.tidecrown;
const run = (g: Tidecrown, seconds: number, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    g.step(T.step);
    each?.();
  }
};
const corners = (b: Box) => {
  const all: Vector3[] = [];
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1])
        all.push(b.toWorld(new Vector3(x * b.half.x, y * b.half.y, z * b.half.z), new Vector3()));
  return all;
};
const lowest = (b: Box) => Math.min(...corners(b).map((c) => c.y));
const highest = (b: Box) => Math.max(...corners(b).map((c) => c.y));
const plate = (g: Tidecrown, name: string) => g.plates.find((p) => p.name === name)!;

function alone(size = 1) {
  const world = tidecrownWorld(1, size);
  const me = world.join()!;
  const g = world.giant as Tidecrown;
  const play = (seconds: number, input: (i: number) => Partial<Input> = () => ({})) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      world.send(me.id, { ...idle(), ...input(i) });
      world.step();
    }
  };
  return { world, me, g, play };
}
const tearOff = (world: World, p: Shell) =>
  (world as unknown as { tearOff(p: Shell): void }).tearOff(p);

// ---------------------------------------------------------------- the body

test("it is reached by its id only, and the third land keeps its own giant", () => {
  const trial = trialOf("tidecrown")!;
  expect(trialIn(trial.make())).toBe(trial);
  expect(new World(1, trial.map, 1).giant).toBeInstanceOf(Hushbill);
  expect(trialOf("nobody")).toBeUndefined();
  expect(trialIn(new World(1, 0, 1).giant)).toBeUndefined();
});

/** Where some of its parts are in each stance, as the body was laid out. */
const LAID: Partial<Record<StanceName, Record<string, [number, number, number]>>> = {
  high: {
    torso: [0, 52, 14],
    head: [0, 77.01, 63.49],
    storm3: [39, 127.51, 1.99],
    plough3: [-32, 97.51, 103.99],
    "front thigh1": [20.66, 44.05, 17.36],
    "hind shin0": [-19.28, 18.4, -42.33],
  },
  walk: {
    neck: [0, 65.53, 42.89],
    storm2: [30.5, 104.07, 42.67],
    plough2: [-30, 85.36, 85.99],
    "front foot1": [23, 4.5, 24],
  },
  charge: {
    torso: [0, 48.85, 14.28],
    head: [0.42, 37.89, 62.63],
    plough3: [-34.12, 28.38, 105.07],
    "front shin0": [-22.15, 20.74, 13.38],
  },
  kneel: {
    hips: [0, 38, -46],
    head: [1.03, 20.26, 62.33],
    storm3: [20.4, 103.66, 39.47],
    plough3: [-36.06, 7.21, 101.57],
    "hind thigh1": [17.84, 32.03, -39.16],
  },
  open: {
    torso: [0, 34.58, 14.39],
    head: [0, 56.3, 67.24],
    storm2: [30.5, 88.62, 31.4],
    plough2: [-30, 82.58, 78.19],
    "front shin0": [-22.09, 17.04, 9.19],
  },
};

test("its body is 24 parts and nine plates, standing as laid out", () => {
  const g = new Tidecrown();
  expect(g.parts.length).toBe(24);
  expect(g.plates.map((p) => `${p.role}`).sort()).toEqual([
    "breast",
    "collar",
    "collar",
    "hip",
    "hip",
    "hump",
    "hump",
    "leg",
    "leg",
  ]);
  g.body.set(0, 0, 0);
  for (const [how, parts] of Object.entries(LAID)) {
    g.stand(how as StanceName);
    for (const [name, at] of Object.entries(parts))
      expect(g.parts.find((b) => b.name === name)!.pos.distanceTo(new Vector3(...at))).toBeLessThan(
        0.02,
      );
  }
  g.stand("high");
  expect(Math.max(...g.parts.map(highest))).toBeCloseTo(138, 0);
  expect(highest(g.hump)).toBeCloseTo(85, 5);
  expect(lowest(g.torso)).toBeCloseTo(32, 5);
  // The storm horn on its left lies back, the plough horn on its right forward.
  expect(g.storm[2].pos.x).toBeGreaterThan(0);
  expect(g.storm[2].pos.z).toBeLessThan(g.head.pos.z);
  expect(g.plough[2].pos.x).toBeLessThan(0);
  expect(g.plough[2].pos.z).toBeGreaterThan(g.head.pos.z);
});

test("every drawn box is exactly the box of the rules", () => {
  const g = new Tidecrown();
  const scene = new Scene();
  const look = new TidecrownLook(scene, g, () => {});
  run(g, 5);
  look.draw(T.step);
  for (const b of [...g.parts, ...g.plates.map((p) => p.box)]) {
    const mesh = scene.children.find((m) => m.position.equals(b.pos)) as Mesh;
    expect(mesh.quaternion.equals(b.quat)).toBe(true);
    mesh.geometry.computeBoundingBox();
    expect(mesh.geometry.boundingBox!.max.distanceTo(b.half)).toBeLessThan(1e-4);
  }
});

// ---------------------------------------------------------------- walking

/** Follows every foot and returns how far one moved or turned while it stood. */
function watchFeet(g: Tidecrown) {
  const seen = { slide: 0, steps: 0, most: 0, reach: 0, turned: 0 };
  const stood = g.legs.map((l) => ({
    at: l.foot.pos.clone(),
    quat: l.foot.quat.clone(),
    on: true,
  }));
  const each = () => {
    let up = 0;
    for (const [i, l] of g.legs.entries()) {
      const s = stood[i];
      const on = l.swung < 0;
      if (!on) up++;
      if (on && s.on) {
        seen.slide = Math.max(seen.slide, s.at.distanceTo(l.foot.pos));
        if (!s.quat.equals(l.foot.quat)) seen.turned++;
      } else if (on) {
        s.at.copy(l.foot.pos);
        s.quat.copy(l.foot.quat);
        seen.steps++;
      }
      s.on = on;
      const hip = l.thigh.toWorld(new Vector3(0, l.thigh.half.y - LEG.past, 0), new Vector3());
      const ankle = l.foot.toWorld(LEG.ankle, new Vector3());
      seen.reach = Math.max(seen.reach, hip.distanceTo(ankle));
    }
    seen.most = Math.max(seen.most, up);
  };
  return { seen, each };
}

test("it walks on four legs, one foot at a time, and a standing foot never slides", () => {
  const g = new Tidecrown();
  const { seen, each } = watchFeet(g);
  let bend = 0;
  run(g, 120, () => {
    each();
    bend = Math.max(bend, Math.abs(g.heading));
  });
  expect(g.body.z - T.field.giantStart).toBeGreaterThan(250);
  expect(bend).toBeGreaterThan(0.25);
  expect(seen.steps).toBeGreaterThan(70);
  expect(seen.most).toBe(1);
  expect(seen.slide).toBe(0);
  expect(seen.turned).toBe(0);
  expect(seen.reach).toBeLessThan(LEG.upper + LEG.shin);
});

test("it turns right round on its feet without sliding one", () => {
  const g = new Tidecrown();
  const { seen, each } = watchFeet(g);
  g.course = 3;
  run(g, 70, each);
  expect(g.heading).toBeCloseTo(3, 1);
  for (const l of g.legs) expect(Math.abs(l.yaw - 3)).toBeLessThan(0.1);
  expect(seen.slide).toBe(0);
  expect(seen.reach).toBeLessThan(LEG.upper + LEG.shin);
});

test("left alone it reaches the town", () => {
  const { world, play } = alone();
  play(400);
  expect(world.outcome).toBe("lost");
});

// ---------------------------------------------------------------- falling

test("a bare front leg brings it to its knees, a bare hip opens the breast", () => {
  const { world, g, play } = alone();
  play(8);
  const { seen, each } = watchFeet(g);
  tearOff(world, plate(g, "left leg"));
  for (let i = 0; i < 60 * 3; i++) {
    play(T.step);
    each();
  }
  expect(g.mood).toBe("kneel");
  expect(g.held).toBe("kneel");
  expect(g.gives).toBe(false);
  expect(lowest(g.plough[2])).toBeLessThan(0);
  for (let i = 0; i < 60 * (C.fallen + 4); i++) {
    play(T.step);
    each();
  }
  expect(g.mood).toBe("walk");
  tearOff(world, plate(g, "right hip"));
  for (let i = 0; i < 60 * 3; i++) {
    play(T.step);
    each();
  }
  expect(g.held).toBe("open");
  expect(g.gives).toBe(true);
  expect(g.head.pos.y).toBeGreaterThan(g.chest.box.pos.y + 20);
  expect(seen.slide).toBe(0);
});

test("between any two stances no part jumps or flips", () => {
  const all: StanceName[] = ["walk", "high", "charge", "kneel", "open", "kneel", "high", "lie"];
  const g = new Tidecrown();
  g.mood = "arrived";
  let moved = 0,
    turned = 0;
  for (const how of all) {
    g.take(how, C.fall);
    run(g, C.fall + 0.2, () => {
      for (const b of g.parts) {
        moved = Math.max(moved, b.pos.distanceTo(b.prevPos));
        turned = Math.max(turned, b.quat.angleTo(b.prevQuat));
      }
    });
  }
  expect(moved).toBeLessThan(2.5);
  expect(turned).toBeLessThan(0.08);
});

test("a spared giant will be able to hold its horns and take its legs", () => {
  const g = new Tidecrown();
  g.pin(6);
  run(g, 3);
  expect(g.held).toBe("kneel");
  run(g, 4);
  expect(g.mood).toBe("walk");
  g.trip();
  run(g, 3);
  expect(g.gives).toBe(true);
});

// ---------------------------------------------------------------- lying down

function lying(spared: boolean, heading: number) {
  const h = alone(20);
  h.g.heading = heading;
  h.g.stand();
  h.g.chest.broken = true;
  h.world.outcome = "won";
  h.world.rest(spared);
  return h;
}

test("dead it lies still on its belly, spared it breathes", () => {
  for (const spared of [false, true]) {
    const { world, g } = lying(spared, 0.2);
    expect(lowest(g.torso)).toBeLessThan(1);
    expect(lowest(g.head)).toBeLessThan(3);
    const at = g.parts.map((b) => b.pos.clone());
    let moved = 0;
    for (let i = 0; i < 600; i++) {
      world.step();
      for (const [j, b] of g.parts.entries()) moved = Math.max(moved, b.pos.distanceTo(at[j]));
    }
    if (spared) expect(moved).toBeGreaterThan(0.5);
    else expect(moved).toBe(0);
    expect(moved).toBeLessThan(2);
  }
});

test("however it lies, you climb into the way in on its back and walk to the portal", () => {
  for (const [i, heading] of [-0.4, -0.15, 0, 0.2, 0.4].entries()) {
    const { world, me, g } = lying(i % 2 === 1, heading);
    for (const f of world.fighters) expect(world.touching(f.pos.clone().setY(1.2), 0.4)).toBeNull();
    expect(world.mouth(new Vector3()).y).toBeGreaterThan(40);
    const until = (type: string) => {
      for (let n = 0; n < 60 * 40; n++) {
        world.send(me.id, calmBot(world, me));
        world.step();
        if (world.events.some((e) => e.type === type)) return true;
      }
      return false;
    };
    expect(until("enter")).toBe(true);
    expect(me.on?.box).toBe(g.hump);
    world.stepOut(me);
    world.send(me.id, idle());
    world.fillPortal();
    for (let n = 0; n < 60 * 15; n++) world.step();
    expect(world.filled).toBe(1);
    world.portalOpen = true;
    expect(until("onward")).toBe(true);
  }
});

// ---------------------------------------------------------------- the company

test("the company gathers round it, pulls at its plates and stays out of its feet", () => {
  const world = tidecrownWorld(2);
  const g = world.giant as Tidecrown;
  const sides = new Set<number>();
  let pulled = 0;
  let deepest = 0;
  for (let i = 0; i < 60 * 40; i++) {
    world.step();
    for (const f of world.fighters) {
      if (!f.alive) continue;
      deepest = Math.max(deepest, sunkIn(g, waist(f)));
      if (f.state === "tether") pulled++;
      const at = g.into(f.pos, new Vector3());
      if (i > 60 * 25 && at.z < 0) sides.add(Math.sign(at.x));
    }
  }
  expect(deepest).toBe(0);
  expect(pulled).toBeGreaterThan(0);
  expect(sides.size).toBe(2);
});

// ---------------------------------------------------------------- cutting

/** Flies in from before a plate, holds on and cuts. */
function cutAt(h: ReturnType<typeof alone>, p: Shell, seconds: number) {
  const { world, me, play } = h;
  const face = faceOf(p)!;
  const u = (face.axis + 1) % 3,
    w = (face.axis + 2) % 3;
  const { half } = p.box;
  const out = new Vector3().setComponent(face.axis, face.sign).applyQuaternion(p.box.quat);
  me.release();
  me.on = me.left = null;
  me.state = "air";
  me.vel.set(0, 0, 0);
  me.pos
    .copy(p.box.pos)
    .addScaledVector(out, 25)
    .setY(p.box.pos.y + 8);
  play(seconds, (i) => {
    const from = eye(me, new Vector3());
    const look = p.box.pos.clone().sub(from).normalize();
    if (me.state === "climb") return { look, strike: i % 12 < 3 };
    for (const [a, b] of [
      [0, 0],
      [0.8, 0],
      [0.8, -0.8],
      [0.8, 0.8],
    ]) {
      const at = new Vector3()
        .setComponent(face.axis, face.sign * half.getComponent(face.axis))
        .setComponent(u, a * half.getComponent(u))
        .setComponent(w, b * half.getComponent(w));
      const way = p.box.toWorld(at, at).sub(from).normalize();
      if (world.aimAt(from, way)?.plate === p) {
        look.copy(way);
        break;
      }
    }
    return { look, hook: !me.hook && i % 10 === 0 };
  });
}

test("every plate can be flown to, held and cut", () => {
  const h = alone();
  expect(h.g.isDirect).toBe(true);
  for (const p of h.g.plates) {
    cutAt(h, p, 4);
    expect([p.name, p.tear > 0, h.me.state]).toEqual([p.name, true, "climb"]);
  }
});

test("its plates go through the common stages", () => {
  const h = alone();
  const p = plate(h.g, "left leg");
  p.tear = p.toughness * T.stages[0] - 1;
  cutAt(h, p, 3);
  expect(stageOf(p)).toBe("cracked");
});

test("the middle of a horn carries a hunter, its tip does not", () => {
  for (const [i, holds] of [
    [1, true],
    [2, false],
  ] as const) {
    const { me, g, play } = alone();
    const box = g.plough[i];
    me.state = "air";
    me.pos.copy(box.pos).add(new Vector3(0, 30, 0));
    play(1.5, (n) => ({
      look: box.pos.clone().sub(eye(me, new Vector3())).normalize(),
      hook: n === 0,
    }));
    expect(me.on?.box === box).toBe(holds);
  }
});

// ---------------------------------------------------------------- nobody inside

const waist = (f: Fighter) => f.pos.clone().setY(f.pos.y + 1);

test("a foot that comes down on somebody pushes them out", () => {
  const { me, g, play } = alone();
  play(6);
  while (!g.legs.some((l) => l.swung > 0.3)) play(T.step);
  const leg = g.legs.find((l) => l.swung > 0.3)!;
  me.pos.copy(leg.to).add(new Vector3(leg.side * 8, 0, 10));
  me.health = 1e6;
  play(1.5, () => {
    expect(sunkIn(g, waist(me))).toBe(0);
    return {};
  });
  expect(leg.swung).toBe(-1);
});

test("whoever stands where the horn comes down is pushed clear", () => {
  for (const [x, z] of [
    [-37, 111],
    [-37, 107],
  ]) {
    const { me, g, play } = alone();
    g.pin(10);
    const at = g.out(me.pos.set(x, 0, z)).clone();
    for (let i = 0; i < 180; i++) {
      play(T.step);
      expect(sunkIn(g, waist(me))).toBe(0);
    }
    expect(me.pos.distanceTo(at)).toBeGreaterThan(0.5);
  }
});

test("a climber caught between two parts lets go into the open", () => {
  const { me, g, play } = alone();
  // On the hips, deep inside the thigh.
  const local = new Vector3(g.hips.half.x, -4, 2);
  me.on = { box: g.hips, face: { axis: 0, sign: 1 }, local };
  me.state = "climb";
  g.hips.toWorld(local, me.pos).x += 0.5;
  play(T.step);
  expect(me.on).toBeNull();
  expect(String(me.state)).toBe("air");
  expect(sunkIn(g, me.pos)).toBe(0);
});

/** The plate comes loose in the middle of the next step, as it does under a blow. */
function loosenDuring(world: World, p: Shell) {
  const own = world as unknown as {
    stepPerson(...a: unknown[]): void;
    tear(p: Shell, n: number): void;
  };
  const step = own.stepPerson.bind(world);
  own.stepPerson = (...a) => {
    step(...a);
    own.stepPerson = step;
    own.tear(p, p.toughness * T.stages[1] + 1);
  };
}

test("a plate that springs loose pushes out whoever hangs against it", () => {
  const { world, me, g, play } = alone();
  const p = plate(g, "left leg");
  const local = new Vector3(p.box.half.x, 6, 0);
  p.box.toWorld(local, me.pos).x += 0.6;
  me.state = "tether";
  me.hook = { flight: 0, box: p.box, plate: p, local, length: 1, hanging: true };
  me.held.hook = true;
  play(0.2, () => ({ hook: true }));
  loosenDuring(world, p);
  play(T.step, () => ({ hook: true }));
  expect(stageOf(p)).toBe("loose");
  expect(sunkIn(g, me.pos)).toBe(0);
  expect(p.box.toLocal(me.pos, new Vector3()).x).toBeGreaterThan(p.box.half.x);
});

test("a plate that springs loose takes along whoever clings to it", () => {
  const { world, me, g, play } = alone();
  const p = plate(g, "left leg");
  const local = new Vector3(p.part.half.x, 6, 0);
  me.on = { box: p.part, face: { axis: 0, sign: 1 }, local };
  me.state = "climb";
  p.part.toWorld(local, me.pos).x += 3;
  play(0.5);
  loosenDuring(world, p);
  play(T.step);
  expect(stageOf(p)).toBe("loose");
  expect(me.on?.box).toBe(p.part);
  expect(sunkIn(g, me.pos)).toBe(0);
});

test("one of the company knocked into a leg stays outside it", () => {
  const { world, g, play } = alone(2);
  const f = world.fighters[1];
  const shin = g.legs[1].shin;
  f.state = "air";
  f.pos.copy(shin.pos).add(new Vector3(9, 0, 0));
  f.vel.set(-30, 5, 0);
  for (let i = 0; i < 90; i++) {
    play(T.step);
    expect(sunkIn(g, f.pos)).toBe(0);
  }
});

// ---------------------------------------------------------------- whole hunts

test("the computer player wins, cuts early and is never inside the body", () => {
  for (const [seed, other] of [
    [1, false],
    [2, true],
  ] as const) {
    const { row } = huntTidecrown(seed, createTidecrownBot(other), 300);
    expect(row.won).toBe(1);
    expect(row.first).toBeLessThan(10);
    expect(row.inside).toBe(0);
    expect(row.crowd).toBe(0);
    expect(row.slide).toBe(0);
  }
});

test("swinging round it nobody gets inside", () => {
  const { row } = huntTidecrown(2, createSwingBot(-1), 90);
  expect(row.inside).toBe(0);
});

test("a saved hunt against it plays again against it", () => {
  const world = tidecrownWorld(5, 10);
  const me = world.join()!;
  const rec = new Recorder(world, 5, "dev");
  const bot = createTidecrownBot();
  for (let i = 0; i < 600; i++) {
    world.send(me.id, bot(world, me));
    world.step();
  }
  const back = replayBare(readReplay(rec.save()));
  while (!back.isOver) back.step();
  expect(back.stage.world.giant).toBeInstanceOf(Tidecrown);
  expect(back.stage.me.pos.distanceTo(me.pos)).toBeLessThan(1e-6);
});
