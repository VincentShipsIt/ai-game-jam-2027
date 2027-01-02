import { expect, test } from "bun:test";
import { Line3, Vector3 } from "three";
import { createBot } from "../src/sim/bot";
import { ride as rideOne } from "../src/sim/cable";
import { AIR, CLING, DOWN, GROUND, ride, STRIDE, SWING, TETHER, ZIP } from "../src/sim/company";
import { Fighter, idle } from "../src/sim/fighter";
import type { Giant } from "../src/sim/giant";
import type { Hushbill } from "../src/sim/hushbill";
import type { Keelpicker } from "../src/sim/keelpicker";
import { LANDS } from "../src/sim/round";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";

const L = T.flight;
const maps = LANDS.map((_, i) => i);

/** A company around the giant, with the one person far off and the giant left to itself. */
function gather(map = 0, size = 120, seed = 3) {
  const world = new World(seed, map, size + 1);
  const me = world.join()!;
  Object.assign(world, { decide: () => {} });
  const { company, giant } = world;
  const park = () => me.pos.set(150, 0, giant.body.z + 200);
  park();
  for (const f of world.fighters) {
    if (f === me) continue;
    giant.post(f, f.id * 2.4, false, f.pos);
  }
  const play = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      world.step();
      each?.();
    }
  };
  const all = (mode: number) =>
    world.fighters.filter((f) => company.mode[f.id] === mode).map((f) => f.id);
  return { world, me, company, giant, play, all };
}
const aloft = (mode: number) => mode === AIR || mode === SWING || mode === ZIP || mode === CLING;

test("on the cable the company flies by the same rules as a person", () => {
  const f = new Fighter(0);
  f.pos.set(10, 20, 5);
  f.vel.set(12, -4, 20);
  f.hook = {
    flight: 0,
    box: new World(1, 0, 1).giant.torso,
    plate: null,
    local: new Vector3(),
    length: 40,
    hanging: false,
  };
  const body = new Float64Array([10, 20, 5, 12, -4, 20, 0, 0, 0]);
  const length = new Float64Array([40]);
  const at = new Vector3(0, 50, 0);
  const drift = new Vector3(2, 1, 3);
  const steer = new Vector3(0.6, 0, -0.8);
  for (let i = 0; i < 240; i++) {
    const reel = i < 120 ? 18 : 0;
    at.addScaledVector(drift, T.step);
    rideOne(f, at, drift, steer, reel, T.step);
    ride(body, 0, length, 0, at.x, at.y, at.z, 2, 1, 3, 0.6, 0, -0.8, reel, T.step);
  }
  expect(f.pos.distanceTo(new Vector3(body[0], body[1], body[2]))).toBeLessThan(1e-6);
  expect(f.vel.distanceTo(new Vector3(body[3], body[4], body[5]))).toBeLessThan(1e-6);
});

for (const map of maps)
  test(`${LANDS[map]}: the company swings, clings, lets go and comes down, and some stay afoot`, () => {
    const { company, play, all, world } = gather(map);
    const seen = new Set<number>();
    let least = 1e9;
    let most = 0;
    let landed = 0;
    const was = Uint8Array.from(company.mode);
    let low = 1e9;
    let high = 0;
    play(25, () => {
      let up = 0;
      for (let i = 1; i < company.count; i++) {
        const mode = company.mode[i];
        seen.add(mode);
        if (aloft(mode)) {
          up++;
          if (!company.isFlyer(i) && mode !== AIR) throw new Error("a runner took off");
          if (mode === SWING) {
            low = Math.min(low, world.fighters[i].pos.y);
            high = Math.max(high, world.fighters[i].pos.y);
          }
        }
        if (was[i] === AIR && mode === GROUND) landed++;
        was[i] = mode;
      }
      most = Math.max(most, up);
      least = Math.min(least, all(GROUND).length + all(TETHER).length);
    });
    for (const mode of [GROUND, TETHER, AIR, SWING, ZIP, CLING]) expect(seen.has(mode)).toBe(true);
    expect(most).toBeGreaterThan(40);
    expect(landed).toBeGreaterThan(10);
    expect(high - low).toBeGreaterThan(20);
    // Some always run on the ground.
    expect(least).toBeGreaterThanOrEqual(Math.floor(120 * L.afoot * 0.8));
  });

test("they neither think nor set off in step", () => {
  const { world, company, play } = gather(0, 198);
  const slots = new Map<number, number>();
  for (const f of world.fighters.slice(1)) {
    const slot = Math.floor(f.brain.think / T.step);
    slots.set(slot, (slots.get(slot) ?? 0) + 1);
  }
  const steps = Math.round(L.think / T.step);
  expect(slots.size).toBeGreaterThanOrEqual(steps - 1);
  expect(Math.max(...slots.values())).toBeLessThan((198 / steps) * 2);

  const first = new Map<number, number>();
  play(L.start + 4, () => {
    for (let i = 1; i < company.count; i++)
      if (aloft(company.mode[i]) && !first.has(i)) first.set(i, world.time);
  });
  const times = [...first.values()].sort((a, b) => a - b);
  expect(times.length).toBeGreaterThan(80);
  expect(times[times.length - 10] - times[10]).toBeGreaterThan(L.start * 0.5);
  // No half second holds most of the starts.
  for (const t of times)
    expect(times.filter((u) => u >= t && u < t + 0.5).length).toBeLessThan(times.length * 0.3);
});

/** Hunters who heed a warning in time. */
const heeds = (world: World, i: number) => !world.company.isSlow(i);

test("warned of a stomp, those on that leg let go", () => {
  const { world, company, giant, play, all } = gather(0, 160);
  const g = giant as Giant;
  const legs = [0, 1].map((s) => [g.thigh[s], g.shin[s], g.foot[s]]);
  const on = (s: number) =>
    [...all(CLING), ...all(SWING), ...all(ZIP)].filter((i) =>
      legs[s].includes(company.holdsOn(i)!),
    );
  for (let n = 0; n < 1200 && Math.max(on(0).length, on(1).length) < 6; n++) play(T.step);
  const s = on(0).length > on(1).length ? 0 : 1;
  const held = on(s);
  expect(held.length).toBeGreaterThanOrEqual(6);
  g.attack("stomp", g.feet[s].clone());
  play(T.step);
  const warned = held.filter((i) => heeds(world, i));
  expect(warned.length).toBeGreaterThan(2);
  play(1.2);
  for (const i of warned) expect(legs[s].includes(company.holdsOn(i)!)).toBe(false);
});

test("warned of a hand coming down, those below run clear", () => {
  const { world, company, giant, play, all } = gather(0, 120);
  const g = giant as Giant;
  play(1);
  const at = new Vector3(g.body.x + 20, 0, g.body.z + 60);
  const below = all(GROUND)
    .filter((i) => !company.isFlyer(i))
    .slice(0, 10);
  for (const [n, i] of below.entries()) {
    world.fighters[i].pos.set(at.x + (n % 5) * 2 - 4, 0, at.z - 9 + Math.floor(n / 5) * 3);
  }
  play(T.step);
  g.attack("slam", at);
  play(T.step);
  const warned = below.filter((i) => heeds(world, i));
  expect(warned.length).toBeGreaterThan(5);
  play(1.8);
  const centre = at.clone().setZ(at.z - 9);
  for (const i of warned) {
    expect(world.fighters[i].pos.distanceTo(centre)).toBeGreaterThan(T.hit.slam.radius);
    expect(world.fighters[i].health).toBe(100);
  }
});

test("before a shudder, a roll or a stab the warned let go", () => {
  const shake = gather(0, 120);
  shake.play(10);
  expect(shake.all(CLING).length + shake.all(SWING).length).toBeGreaterThan(10);
  shake.giant.setMood("shake");
  shake.play(1.2);
  const held = (c: typeof shake) =>
    [...c.all(CLING), ...c.all(SWING), ...c.all(ZIP)].filter((i) => heeds(c.world, i));
  expect(held(shake)).toEqual([]);

  const roll = gather(1, 120);
  roll.play(10);
  const k = roll.giant as Keelpicker;
  k.aim.set(k.hub.x, 0, k.hub.z + 80);
  k.setMood("roll");
  roll.play(1.2);
  expect(held(roll)).toEqual([]);

  const stab = gather(2, 120);
  stab.play(8);
  const h = stab.giant as Hushbill;
  h.setMood("breathe");
  for (let n = 0; n < 900 && !h.mark; n++) stab.play(T.step);
  stab.play(1.3);
  for (let i = 1; i < stab.company.count; i++)
    if (heeds(stab.world, i) && aloft(stab.company.mode[i]))
      expect(stab.company.isThreatened(i) && stab.company.holdsOn(i) !== null).toBe(false);
});

test("whoever stays on is thrown off by a shake, a slap or a sweep", () => {
  const stay = (c: ReturnType<typeof gather>) => {
    Object.assign(c.company, { notice: () => {} });
    (c.company as unknown as { heed: Float64Array }).heed.fill(99);
    (c.company as unknown as { left: Float64Array }).left.fill(99);
  };
  const shake = gather(0, 120);
  shake.play(10);
  stay(shake);
  const clung = shake.all(CLING);
  expect(clung.length).toBeGreaterThan(3);
  shake.giant.setMood("shake");
  shake.play(T.giant.shakeWarn + 0.7);
  for (const i of clung) expect(shake.company.mode[i]).not.toBe(CLING);
  expect(clung.some((i) => shake.world.fighters[i].health < 100)).toBe(true);

  const slap = gather(0, 120);
  slap.play(10);
  stay(slap);
  const [one] = slap.all(CLING);
  const f = slap.world.fighters[one];
  slap.giant.events.push({
    type: "slap",
    at: f.pos.clone(),
    hand: (slap.giant as Giant).hand[0],
    out: new Vector3(0, 0, 1),
  });
  (slap.world as unknown as { hearGiant(): void }).hearGiant();
  expect(slap.company.mode[one]).toBe(AIR);
  expect(f.health).toBeLessThan(100);

  const sweep = gather(0, 120);
  sweep.play(6);
  stay(sweep);
  const g = sweep.giant as Giant;
  g.attack("sweep", new Vector3(g.body.x + 30, 0, g.body.z + 50));
  sweep.play(1.9);
  const [flyer] = sweep.all(SWING);
  const victim = sweep.world.fighters[flyer];
  const hand = g.hand[g.attackSide];
  victim.pos.set(hand.pos.x, 12, hand.pos.z);
  sweep.company.body.set([hand.pos.x, 12, hand.pos.z], flyer * STRIDE);
  let hurt = false;
  sweep.play(0.1, () => {
    hurt ||= sweep.world.events.some((e) => e.type === "hurt" && e.who === flyer);
  });
  expect(hurt).toBe(true);
  expect(sweep.company.mode[flyer]).not.toBe(SWING);
});

for (const map of maps)
  test(`${LANDS[map]}: nobody of the company takes a plate past the limit`, () => {
    const { world, giant, company, play } = gather(map, 198);
    world.supply({ reserves: 0, tear: 1.4, cooldown: 0 });
    for (const p of giant.holds) p.tear = p.toughness * T.company.aiLimit - 1;
    let worked = false;
    play(30, () => {
      world.callLeft = 5;
      const count = giant.plates.map(() => 0);
      for (let i = 0; i < company.count; i++) {
        const p = company.worksAt(i);
        if (p) count[giant.plates.indexOf(p)]++;
      }
      for (const [k, n] of count.entries()) {
        if (n !== company.taken[k])
          throw new Error(`plate ${k}: ${n} counted as ${company.taken[k]}`);
        if (n > T.company.maxAiHooksPerPlate * 2) throw new Error(`plate ${k} is crowded: ${n}`);
        worked ||= n > 0;
      }
    });
    expect(worked).toBe(true);
    let reached = 0;
    for (const p of giant.plates) {
      const limit = giant.holds.includes(p) ? p.toughness * T.company.aiLimit : 0;
      expect(p.tear).toBeLessThanOrEqual(limit + 1e-6);
      expect(p.broken).toBe(false);
      if (limit > 0 && p.tear > limit - 0.01) reached++;
    }
    expect(reached).toBeGreaterThan(0);
  });

test("the same seed gives the same flight, another seed another", () => {
  const run = (seed: number) => {
    const world = new World(seed, 0, 80);
    const me = world.join()!;
    const bot = createBot();
    for (let i = 0; i < 60 * 20; i++) {
      world.send(me.id, bot(world, me));
      world.step();
    }
    return Array.from(world.company.body);
  };
  const a = run(5);
  expect(run(5)).toEqual(a);
  expect(run(6)).not.toEqual(a);
});

test("the space around the player and in front of their eyes stays free", () => {
  const world = new World(4, 0, 199);
  const me = world.join()!;
  const bot = createBot();
  const { company } = world;
  const eyes = new Vector3();
  const chest = new Vector3();
  const at = new Vector3();
  const near = new Vector3();
  const line = new Line3();
  let closest = 1e9;
  let closestLine = 1e9;
  let around = 0;
  for (let n = 0; n < 60 * 40; n++) {
    world.send(me.id, bot(world, me));
    world.step();
    if (!company.eyesOf(me.id, eyes)) continue;
    chest.copy(me.pos).setY(me.pos.y + 1);
    line.set(chest, eyes);
    for (let i = 1; i < company.count; i++) {
      if (company.mode[i] === DOWN) continue;
      at.copy(world.fighters[i].pos);
      at.y += 1;
      const d = at.distanceTo(chest);
      closest = Math.min(closest, d);
      if (d < 25) around++;
      line.closestPointToPoint(at, true, near);
      closestLine = Math.min(closestLine, near.distanceTo(at));
    }
  }
  // They do come near, and stop there.
  expect(around).toBeGreaterThan(1000);
  expect(closest).toBeGreaterThan(L.space - 0.1);
  expect(closestLine).toBeGreaterThan(L.sight - 0.1);
});

test("a person can take over a hunter in flight, and carry on as one after a fall", () => {
  const { world, me, company, play, all } = gather(0, 80);
  play(10);
  const [i] = all(CLING);
  for (const f of world.fighters) if (f !== me && f.id < i) f.driver = "person";
  const taken = world.join()!;
  expect(taken.id).toBe(i);
  expect(taken.state).toBe("air");
  expect(taken.hook).toBeNull();
  world.send(i, idle());
  play(0.5);
  world.leave(i);
  play(4);
  expect(Number.isFinite(taken.pos.y)).toBe(true);
  for (const f of world.fighters) if (f !== me && f.driver === "person") world.leave(f.id);

  me.state = "down";
  me.downFor = 3;
  play(T.step);
  expect(world.events.some((e) => e.type === "takeover")).toBe(true);
  expect(me.pos.y).toBe(0);
  expect(company.taken.reduce((a, b) => a + b, 0)).toBe(
    world.fighters.filter((f) => company.worksAt(f.id)).length,
  );
});

test("when the giant is down, everyone lets go and comes down", () => {
  const { world, company, play } = gather(0, 80);
  play(10);
  world.outcome = "won";
  world.giant.setMood("dead");
  play(T.fall.time);
  let down = 0;
  for (let i = 1; i < company.count; i++) {
    expect([CLING, SWING, ZIP, TETHER]).not.toContain(company.mode[i]);
    if (world.fighters[i].pos.y < 1) down++;
  }
  expect(down).toBeGreaterThan(60);
});
