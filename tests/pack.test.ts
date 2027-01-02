import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { Bare, Recorder, readReplay, replayBare } from "../src/replay";
import { Brawler, isOpen } from "../src/sim/brawl";
import { type Input, idle } from "../src/sim/fighter";
import { Inside } from "../src/sim/inside";
import { fellSeconds, isFelled, isSmall, sourceOf } from "../src/sim/monsters";
import type { Critter, PackEvent, Placing } from "../src/sim/pack";
import { LANDS } from "../src/sim/round";
import { finishHunt, newTown, reward } from "../src/sim/town";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";
import { onlyTaps, runsPast, skirmish, takesWood } from "./pack-players";

const P = T.pack;
const kind = sourceOf("small-timber");
if (!isSmall(kind)) throw new Error("small-timber is missing");
const flat = (p: Vector3, q: Vector3) => Math.hypot(p.x - q.x, p.z - q.z);

/** One hunter far from the giant, looking along -z, with a group of its own. */
function field(map = 0, count = 10, more: Partial<Placing> = {}) {
  const world = new World(1, map, 1);
  const me = world.join()!;
  world.pack.clear();
  me.pos.set(0, 0, -100);
  const group = world.pack.place({ at: new Vector3(0, 0, -110), count, ...more })!;
  const events: PackEvent[] = [];
  const look = new Vector3(0, 0, -1);
  let hurts = 0;
  const play = (seconds: number, input: Partial<Input> = {}) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      world.send(me.id, { ...idle(), look: look.clone(), ...input });
      world.step();
      events.push(...world.pack.events);
      hurts += world.events.filter((e) => e.type === "hurt").length;
    }
  };
  const tap = () => {
    play(0.05, { strike: true });
    play(0.45);
  };
  /** Puts them where the test wants them, and keeps them from attacking. */
  const put = (...spots: [number, number][]) => {
    group.foe = me;
    for (const [i, m] of group.members.entries()) {
      const [x, z] = spots[i] ?? [60 + i * 3, 60];
      m.pos.set(me.pos.x + x, 0, me.pos.z + z);
      m.vel.set(0, 0, 0);
      m.set("recover");
      m.clock = -100;
      m.patience = 100;
      m.follow();
    }
    return group.members;
  };
  const face = (m: Critter) => look.copy(m.box.pos).sub(eye(me, new Vector3())).normalize();
  const hits = () => events.flatMap((e) => (e.type === "hit" ? [e] : []));
  return { world, me, group, events, look, play, tap, put, face, hits, hurts: () => hurts };
}

test("the shore and the rooms share one way of fighting", () => {
  expect(new Inside(1, 1, 1).spirits[0]).toBeInstanceOf(Brawler);
  expect(field().group.members[0]).toBeInstanceOf(Brawler);
});

for (const [map, name] of LANDS.entries()) {
  test(`before ${name} a group of 8 to 12 waits beside the way`, () => {
    for (let seed = 1; seed <= 12; seed++) {
      const world = new World(seed, map, 1);
      const me = world.join()!;
      world.step();
      const [group] = world.pack.groups;
      expect(group.members.length).toBeGreaterThanOrEqual(8);
      expect(group.members.length).toBeLessThanOrEqual(12);
      const way = world.giant.body.clone().sub(me.pos).setY(0).normalize();
      const to = group.at.clone().sub(me.pos).setY(0);
      expect(Math.abs(to.x * way.z - to.z * way.x)).toBeGreaterThan(P.wake);
    }
  });

  test(`before ${name} whoever runs past is left alone`, () => {
    for (const seed of [1, 2, 3, 4]) {
      const [crowded, without] = [0, 1].map(() => {
        const world = new World(seed, map, 20);
        return { world, me: world.join()!, bot: runsPast(map) };
      });
      without.world.pack.clear();
      for (let i = 0; i < 60 * 40; i++)
        for (const h of [crowded, without]) {
          h.world.send(h.me.id, h.bot(h.world, h.me));
          h.world.step();
        }
      expect(crowded.world.pack.groups.length).toBeGreaterThan(0);
      expect(crowded.me.pos.toArray()).toEqual(without.me.pos.toArray());
      expect(crowded.me.health).toBe(without.me.health);
    }
  });

  test(`before ${name} moving beats only tapping`, () => {
    let good = 0;
    let taps = 0;
    let hurtGood = 0;
    let hurtTaps = 0;
    for (const seed of [1, 2, 3, 4]) {
      const g = skirmish(seed, map, takesWood(map));
      const t = skirmish(seed, map, onlyTaps());
      expect(g.felled).toBe(g.size);
      expect(g.attackers).toBeLessThanOrEqual(2);
      expect(t.attackers).toBeLessThanOrEqual(2);
      expect(fellSeconds({ [kind.id]: g.felled })).toBeLessThan(g.time);
      good += g.time;
      taps += t.time;
      hurtGood += g.hurts;
      hurtTaps += t.hurts;
    }
    expect(taps).toBeGreaterThan(good * 1.25);
    expect(hurtTaps).toBeGreaterThan(hurtGood);
  });

  test(`before ${name} every move works on them`, () => {
    // A sweep meets three at most, and three light blows fell one.
    const f = field(map);
    const all = f.put([0, -2.5], [1.5, -3], [-1.5, -3], [0, -4], [2.5, -3.5]);
    f.tap();
    expect(f.hits()[0].count).toBe(3);
    expect(all.filter((m) => m.health < m.full).length).toBe(3);
    f.put([0, -2.5]);
    f.tap();
    expect(all[0].alive).toBe(true);
    f.put([0, -2.5]);
    f.tap();
    expect(all[0].alive).toBe(false);
    expect(f.world.pack.felled).toEqual({ "small-timber": 1 });

    // A heavy blow throws one into the others.
    const h = field(map);
    const row = h.put([0, -3], [0, -8], [0.5, -10], [-0.5, -11]);
    h.play(0.6, { strike: true });
    h.play(1);
    expect(h.hits()[0].move).toBe("heavy");
    expect(flat(row[0].pos, h.me.pos)).toBeGreaterThan(7);
    expect(row[1].health).toBeLessThan(row[1].full);
    expect(row.filter((m) => m.health < m.full).length).toBeLessThanOrEqual(kind.atOnce);

    // The hook pulls one in.
    const k = field(map);
    const [one] = k.put([0, -18]);
    k.face(one);
    k.play(0.05, { hook: true });
    k.play(0.8);
    expect(k.me.hook).toBeNull();
    expect(k.me.state).toBe("ground");
    expect(flat(one.pos, k.me.pos)).toBeLessThan(P.reach);
    expect(isOpen(one)).toBe(true);

    // A dive scatters them.
    const d = field(map);
    const ring = d.put(
      ...Array.from({ length: 8 }, (_, i): [number, number] => [
        Math.sin(i * 0.8) * 3,
        -12 + Math.cos(i * 0.8) * 3,
      ]),
    );
    const middle = d.me.pos.clone().setZ(d.me.pos.z - 12);
    d.me.state = "air";
    d.me.pos.y = 20;
    d.me.airTime = 1;
    d.look.copy(middle).sub(d.me.pos).normalize();
    d.play(0.3, { strike: true });
    for (let i = 0; i < 90 && !d.hits().length; i++) d.play(T.step);
    expect(d.hits()[0]?.move).toBe("dive");
    d.play(0.6);
    const eight = ring.slice(0, 8);
    expect(eight.filter((m) => m.health < m.full).length).toBe(kind.atOnce);
    const spread = eight.reduce((s, m) => s + flat(m.pos, d.me.pos), 0) / 8;
    expect(spread).toBeGreaterThan(5);
  });
}

test("every rush is announced long enough to dodge, and an answer follows a dodge", () => {
  expect(P.kinds["small-timber"].windup).toBeGreaterThanOrEqual(T.inside.dancer.windup);
  const f = field(0, 8, { at: new Vector3(0, 0, -106) });
  let warned = -1;
  for (let i = 0; i < 600 && warned < 0; i++) {
    f.play(T.step);
    if (f.events.some((e) => e.type === "warn")) warned = f.world.time;
  }
  expect(warned).toBeGreaterThan(0);
  const m = f.group.members.find((x) => x.mood === "windup")!;
  f.face(m);
  f.play(m.build.windup - 0.1);
  expect(m.mood).toBe("windup");
  expect(f.hurts()).toBe(0);
  f.play(T.step, { dodge: true, x: 1 });
  f.play(0.45);
  expect(f.hurts()).toBe(0);
  expect(f.events.some((e) => e.type === "dodged")).toBe(true);
  f.tap();
  expect(f.hits()[0].move).toBe("counter");
  expect(m.health).toBeLessThan(m.full);
});

test("they hurt little and never bring a hunter down", () => {
  const f = field(0, 12, { at: new Vector3(0, 0, -104), hunts: true });
  f.me.health = 14;
  f.play(20);
  expect(f.hurts()).toBeGreaterThan(3);
  expect(f.me.alive).toBe(true);
  expect(f.me.health).toBeGreaterThanOrEqual(P.spare);
  expect(P.kinds["small-timber"].damage).toBeLessThan(T.inside.dancer.damage / 2);
});

test("a second group comes later, nearer the town, once the first is gone", () => {
  const world = new World(2, 0, 1);
  const me = world.join()!;
  world.step();
  for (let i = 0; i < 60 * 5; i++) world.step();
  expect(world.pack.groups.length).toBe(1);
  world.pack.groups[0].leave();
  for (let i = 0; i < 60 * (P.later - 1); i++) world.step();
  expect(world.pack.groups.length).toBe(1);
  for (let i = 0; i < 120; i++) world.step();
  expect(world.pack.groups.length).toBe(2);
  expect(world.pack.groups[1].at.z).toBeGreaterThan(me.pos.z);
  expect(world.pack.felled).toEqual({});
});

test("no more come in one hunt than the list of monsters allows", () => {
  const { world } = field(0, 12);
  for (let i = 0; i < 6; i++)
    world.pack.place({ at: new Vector3(i * 20 - 60, 0, -200), count: 12 });
  expect(world.pack.alive).toBe(kind.most);
  expect(world.pack.place({ at: new Vector3() })).toBeNull();
  for (const g of world.pack.groups) g.leave();
  expect(world.pack.place({ at: new Vector3() })).toBeNull();
});

test("a group can be placed at a given spot and time", () => {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  world.pack.clear();
  const at = me.pos.clone().set(me.pos.x, 0, me.pos.z - 20);
  const group = world.pack.place({ at, time: 3, count: 9, hunts: true, harmless: true })!;
  for (let i = 0; i < 170; i++) world.step();
  expect(group.members.length).toBe(0);
  expect(group.isDone).toBe(false);
  for (let i = 0; i < 60 * 8; i++) world.step();
  expect(world.pack.groups).toEqual([group]);
  expect(group.standing.length).toBe(9);
  expect(world.pack.fights(me)).toBe(true);
  expect(me.health).toBe(100);
  group.leave();
  expect(group.isDone).toBe(true);
});

test("they flee when the giant steps near, and that pays nothing", () => {
  const world = new World(1, 0, 1);
  world.join();
  world.step();
  const [group] = world.pack.groups;
  for (let i = 0; i < 60 * 90 && !group.isDone; i++) world.step();
  expect(group.isDone).toBe(true);
  expect(group.members.some((m) => m.mood === "flee")).toBe(true);
  expect(world.pack.felled).toEqual({});
});

test("the company leaves them alone", () => {
  const world = new World(1, 0);
  world.join();
  for (let i = 0; i < 60 * 8; i++) world.step();
  const [group] = world.pack.groups;
  expect(group.foe).toBeNull();
  expect(group.members.every((m) => m.health === m.full)).toBe(true);
});

test("a lost hunt pays for those that fell", () => {
  const world = new World(1, 0, 1);
  const me = world.join()!;
  const bot = takesWood(0);
  world.step();
  while (!world.pack.groups[0].isDone && world.time < 40) {
    world.send(me.id, bot(world, me));
    world.step();
  }
  world.outcome = "lost";
  world.step();
  const { felled } = world.pack;
  expect(isFelled(felled)).toBe(true);
  const won = finishHunt(newTown(0), 0, "lost", 0, felled);
  expect(won.timber).toBe(reward(0, "lost").timber + 5 * world.pack.groups[0].count);
});

test("a saved hunt with them replays the same", () => {
  const start = { commit: "dev", map: 0, seed: 3, size: 10, friends: [] };
  const live = new Bare(start);
  const tape = new Recorder(live.world, 3);
  const bot = takesWood(0);
  for (let i = 0; i < 60 * 8; i++) {
    live.world.send(live.me.id, bot(live.world, live.me));
    live.advance();
  }
  const back = replayBare(readReplay(tape.save()));
  while (!back.isOver) back.step();
  const seen = (w: World) => w.pack.members.map((m) => [m.pos.x, m.pos.z, m.mood, m.health]);
  expect(Object.keys(live.world.pack.felled).length).toBe(1);
  expect(seen(back.stage.world)).toEqual(seen(live.world));
});
