import { expect, test } from "bun:test";
import "../e2e/faults/canvas";
import { FogExp2, PerspectiveCamera, Scene, ShaderMaterial, Vector3, Vector4 } from "three";
import { Spray } from "../src/render/effects";
import { OpeningLook } from "../src/render/opening";
import { Bare, Recorder, readReplay, replayBare } from "../src/replay";
import { idle } from "../src/sim/fighter";
import { OPENING } from "../src/sim/opening";
import { createOpeningBot } from "../src/sim/opening-bot";
import { RUNTS } from "../src/sim/runts";
import { T } from "../src/sim/tuning";
import type { World, WorldEvent } from "../src/sim/world";

/** A first visit without a picture, with everything that is recorded. */
function visit(seed = 1, isOpened = true) {
  const hunt = new Bare({ commit: "dev", map: 0, seed, size: T.company.size, friends: [] });
  const { world, me } = hunt;
  const tape = new Recorder(world, seed);
  if (isOpened) world.playOpening();
  const heard: { time: number; event: WorldEvent }[] = [];
  /** Plays on until this second, with what `play` does to an input without any key. */
  const until = (time: number, play: (i: ReturnType<typeof idle>) => void = () => {}) => {
    while (world.time < time - 1e-6 && world.outcome === "fighting") {
      const input = idle();
      input.look.set(0, 0, -1);
      play(input);
      world.send(me.id, input);
      hunt.advance();
      for (const event of world.events) heard.push({ time: world.time, event });
    }
  };
  const first = (type: WorldEvent["type"]) => heard.find((h) => h.event.type === type);
  return { hunt, world, me, tape, until, first, heard };
}

/** The lens of the opening, over one that follows the hunter from a fixed place. */
function picture(world: World) {
  const scene = new Scene();
  scene.fog = new FogExp2("#607a96", 0.00135);
  const sea = new ShaderMaterial({ uniforms: { ebb: { value: new Vector4(0, 0, 1, 0) } } });
  const look = new OpeningLook(scene, sea, new Spray(64));
  const lens = new PerspectiveCamera(62, 16 / 9);
  const home = new Vector3();
  return {
    look,
    lens,
    home,
    fog: scene.fog,
    draw() {
      const opening = world.opening!;
      look.release(lens);
      home.copy(world.fighters[0].pos).add(new Vector3(1, 2.5, 7));
      lens.position.copy(home);
      lens.quaternion.identity();
      look.frame(opening, world.giant, lens, T.step);
      look.draw(world, opening, lens, world.time);
    },
  };
}

test("the giant rises, one knuckle comes down and the bell rings once", () => {
  const { world, until, first, heard } = visit();
  // Also in the picture that is drawn before the first step.
  expect(Math.max(...world.giant.plates.map((p) => p.box.pos.y))).toBeLessThan(20);
  until(0.1);
  expect(world.giant.body.y).toBeLessThan(0);
  until(7);
  expect(world.giant.body.y).toBeGreaterThan(50);
  expect(first("surf")!.time).toBeGreaterThan(2.5);
  expect(first("surf")!.time).toBeLessThan(3.5);
  expect(heard.filter((h) => h.event.type === "bell")).toHaveLength(1);
  expect(first("bell")!.time).toBeGreaterThan(first("surf")!.time);
});

test("the hunter already runs, and answers long before second 4", () => {
  for (const at of [0.1, 1, 2.5, 3.9]) {
    const { me, until } = visit();
    until(at);
    expect(me.vel.z).toBeLessThan(-3);
    const { x, z } = me.pos;
    // To the side instead of ahead, and it happens at once.
    until(at + 0.5, (i) => (i.x = 1));
    expect(me.pos.x - x).toBeGreaterThan(2);
    until(at + 1, (i) => (i.y = -1));
    expect(me.pos.z).toBeGreaterThan(z - 4);
  }
});

test("the lens is behind the hunter within 7 seconds, and at any moment within one when skipped", () => {
  const seconds = (skip: number) => {
    const { world, until } = visit();
    const p = picture(world);
    while (true) {
      until(world.time + T.step);
      if (world.time > skip) p.look.skip();
      p.draw();
      if (!p.look.isAway) break;
      if (world.time > 20) break;
    }
    // Nothing of the opening's own view is left.
    expect(p.lens.position.distanceTo(p.home)).toBe(0);
    expect(p.lens.fov).toBe(62);
    return world.time;
  };
  expect(seconds(99)).toBeGreaterThan(5);
  expect(seconds(99)).toBeLessThan(7);
  for (const at of [0, 0.5, 2, 3.5, 5]) expect(seconds(at) - at).toBeLessThan(1);
});

test("the lens never jumps on its way down", () => {
  const { world, until } = visit();
  const p = picture(world);
  const last = new Vector3();
  let most = 0;
  while (world.time < 8) {
    until(world.time + T.step);
    p.draw();
    if (world.time > 0.1) most = Math.max(most, p.lens.position.distanceTo(last));
    last.copy(p.lens.position);
  }
  expect(most).toBeLessThan(1.6);
  expect(p.fog.density).toBeCloseTo(0.00135, 6);
});

test("a saved hunt plays again step by step, with the opening and without", () => {
  for (const isOpened of [true, false]) {
    const { world, me, tape, until } = visit(5, isOpened);
    const was: number[] = [];
    const play = (i: ReturnType<typeof idle>) => {
      was.push(me.pos.x, me.pos.z, world.giant.body.y, world.giant.body.z, me.health);
      i.y = world.time > 3 ? 1 : 0;
      i.strike = world.time % 0.5 < 0.1;
    };
    until(40, play);
    const replay = readReplay(tape.save());
    expect(replay.notes.filter((n) => n.kind === "opening")).toHaveLength(isOpened ? 1 : 0);
    const player = replayBare(replay);
    const now: number[] = [];
    while (!player.isOver) {
      const { world, me } = player.stage;
      now.push(me.pos.x, me.pos.z, world.giant.body.y, world.giant.body.z, me.health);
      player.step();
    }
    expect(now).toEqual(was);
  }
});

test("something can be struck by second 10, wherever the hunter runs", () => {
  const ways: [string, (i: ReturnType<typeof idle>) => void][] = [
    ["nothing", () => {}],
    ["ahead", (i) => (i.y = 1)],
    ["back", (i) => (i.y = -1)],
    ["aside", (i) => (i.x = 1)],
  ];
  for (const [name, play] of ways) {
    const { world, me, until } = visit();
    let at = 99;
    while (world.time < 15) {
      until(world.time + T.step, play);
      const isNear = world.opening!.runts.standing.some((r) => r.pos.distanceTo(me.pos) < 5);
      if (isNear) at = Math.min(at, world.time);
    }
    expect({ name, isSoon: at < 10 }).toEqual({ name, isSoon: true });
    // They do not hurt yet.
    expect(me.health).toBe(100);
  }
});

test("the small ones fall after two or three light blows, and after one heavy one", () => {
  const { world, me, until } = visit();
  until(9);
  const { runts } = world.opening!;
  const hits = (move: "quick" | "heavy") => {
    const r = runts.standing[0];
    let n = 0;
    while (r.health > 0) {
      me.pos.copy(r.pos).setY(0);
      me.pos.z += 1;
      const met = runts.struck(me, move, new Vector3(0, 0, -1));
      if (met.includes(r)) n++;
      if (n > 9) break;
    }
    return n;
  };
  for (let i = 0; i < 3; i++) {
    const n = hits("quick");
    expect(n).toBeGreaterThanOrEqual(2);
    expect(n).toBeLessThanOrEqual(3);
  }
  expect(hits("heavy")).toBe(1);
});

test("the computer player clears the small ones, and then the hunt goes on", () => {
  for (const seed of [1, 2, 3]) {
    const { world, me, until, first, heard } = visit(seed);
    const bot = createOpeningBot();
    until(60, (i) => world.time > 4 && Object.assign(i, bot(world, me)));
    expect(first("swat")!.time).toBeLessThan(10);
    const fell = heard.filter((h) => h.event.type === "swat" && h.event.fell).length;
    expect(fell).toBeGreaterThan(RUNTS.count / 2);
    expect(world.opening!.isOver).toBe(true);
    expect(first("hook")!.time).toBeLessThan(40);
  }
});

test("doing nothing and running away both end in the normal hunt", () => {
  for (const y of [0, -1]) {
    const { world, until } = visit();
    until(80, (i) => (i.y = y));
    const { opening } = world;
    expect(opening!.isOver).toBe(true);
    expect(opening!.runts.standing).toHaveLength(0);
  }
});

test("the giant strikes back only once the player has left its body", () => {
  for (const seed of [1, 2, 3, 4]) {
    const { world, me, until, heard } = visit(seed);
    const bot = createOpeningBot();
    let left = 0;
    let wasOn = 0;
    until(90, (i) => {
      if (world.time > 4) Object.assign(i, bot(world, me));
      if (me.state === "climb") wasOn += T.step;
      else if (wasOn > 0.5 && !me.onGiant) left ||= world.time;
    });
    expect(left).toBeGreaterThan(10);
    const blows = heard.filter(
      (h) => h.event.type === "warn" || h.event.type === "slap" || h.event.type === "roar",
    );
    expect(blows[0].time).toBeGreaterThanOrEqual(left);
    // A hand, never a foot.
    expect(blows[0].event).toMatchObject({
      type: "warn",
      kind: expect.stringMatching(/slap|sweep|slam/),
    });
    expect(blows[0].time).toBeLessThan(left + 30);
  }
});

test("the light stays on one plate for whoever runs to and fro between the legs", () => {
  const { world, me, until } = visit();
  until(OPENING.past + 1, (i) => (i.y = world.time < 14 ? 1 : 0));
  const { opening, giant } = world;
  // The lower plate of each leg.
  const low = [...giant.holds].sort((p, q) => p.box.pos.y - q.box.pos.y);
  const [one, two] = low.map((p) => p.box.pos.x);
  const middle = (one + two) / 2;
  const lit = new Set<unknown>();
  for (let n = 0; n < 8; n++) {
    me.pos.x = middle + (n % 2 ? 3 : -3);
    until(world.time + 0.2);
    lit.add(opening!.plate);
  }
  expect(opening!.plate).not.toBeNull();
  expect(lit.size).toBe(1);
});

test("who clings and stays is not struck either, until patience ends", () => {
  const { world, me, until, heard } = visit();
  const bot = createOpeningBot();
  until(OPENING.patience + 12, (i) => {
    if (world.time > 4 && me.state !== "climb") Object.assign(i, bot(world, me));
  });
  const warn = heard.find((h) => h.event.type === "warn");
  expect(warn!.time).toBeGreaterThan(OPENING.patience);
});

test("a hunt without the opening has nothing of it", () => {
  const { world, me, until, first } = visit(1, false);
  expect(me.pos.z).toBeLessThan(-470);
  until(20, (i) => (i.y = 1));
  expect(world.opening).toBeNull();
  for (const type of ["surf", "bell", "swat"] as const) expect(first(type)).toBeUndefined();
});
