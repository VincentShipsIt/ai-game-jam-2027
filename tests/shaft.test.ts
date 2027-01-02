import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { grow, SLACK } from "../src/render/look/shaft-stone";
import { type Fighter, type Input, idle } from "../src/sim/fighter";
import { Inside, type InsideEvent } from "../src/sim/inside";
import { BUD, LEVELS, ROOM, Shaft } from "../src/sim/shaft";
import { BITES, type Breed, type Guard, middle, postOf, toss } from "../src/sim/shaft-guards";
import { T } from "../src/sim/tuning";
import { insideStep } from "../src/way";
import { climb, enterShaft, good, oneButton, SEEDS, watch } from "./climbers";

/** The shaft with only these guards in it, all of them holding still unless told otherwise. */
function room(...keep: Breed[]) {
  const r = enterShaft(3);
  for (const g of r.fight.guards) {
    if (keep.includes(g.breed)) {
      g.set("drift");
      g.rest = 999;
    } else if (!keep.length && g.breed === "crust") {
      // One sleeper on the crown keeps the bud shut.
      g.set("recover", "", 1e6);
    } else r.fight.harm(g, 1e6);
  }
  const guard = (b: Breed) => r.fight.guards.find((g) => g.breed === b)!;
  return { ...r, guard };
}
type Room = ReturnType<typeof room>;

const lookAt = (me: Fighter, p: Vector3) =>
  p
    .clone()
    .sub(me.pos)
    .setY(p.y - me.pos.y - 1.7)
    .normalize();

function run(
  { hall, me }: Pick<Room, "hall" | "me">,
  seconds: number,
  input: Partial<Input> | ((i: number) => Partial<Input>) = {},
) {
  const seen: InsideEvent[] = [];
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const now = typeof input === "function" ? input(i) : input;
    hall.send(me.id, { ...idle(), ...now, look: (now.look ?? idle().look).clone() });
    hall.step();
    seen.push(...hall.events);
  }
  return seen;
}
const put = (me: Fighter, x: number, y: number, z: number) => {
  me.pos.set(x, y, z);
  me.vel.set(0, 0, 0);
  me.state = "ground";
};
const blows = (seen: InsideEvent[]) =>
  seen.flatMap((e) => (e.type === "blow" && e.on === "armour" ? [e] : []));
const tap = (i: number, at = 0) => i >= at && i < at + 3;
const hookAt = (r: Room, p: Vector3, seconds = 2) => {
  const look = lookAt(r.me, p);
  return run(r, seconds, (i) => ({ look, hook: tap(i) }));
};

test("the shaft is clearly higher than it is wide, with ledges at three heights", () => {
  expect(ROOM.roof - ROOM.floor).toBeGreaterThan(ROOM.half * 2 * 1.4);
  const { fight, hall } = room();
  const tops = new Set(fight.shaft.places.map((p) => p.top));
  for (const l of LEVELS) expect(tops.has(l)).toBe(true);
  expect(hall.buds[1].box.pos.y).toBeGreaterThan(LEVELS[5]);
  // From the landing the gold at the top is in plain sight.
  const eye = hall.starts[1].clone().setY(ROOM.floor + 1.7);
  expect(fight.shaft.clear(eye, BUD)).toBe(true);
});

test("from everywhere you can stand, three other places are in reach of the hook", () => {
  const { fight } = room();
  const { shaft } = fight;
  for (const p of shaft.places)
    for (let x = p.x0 + 1; x < p.x1; x += 3)
      for (let z = p.z0 + 1; z < p.z1; z += 3) {
        if (shaft.body(new Vector3(x, p.top + 0.05, z))) continue;
        const n = shaft.holds(new Vector3(x, p.top + 1.7, z), T.hook.range, p).length;
        expect(n).toBeGreaterThanOrEqual(3);
      }
});

test("more than one way leads up from every height by the rising cut alone", () => {
  const r = room();
  const { shaft } = r.fight;
  for (const level of LEVELS.slice(0, 5)) {
    const ways = new Set<string>();
    for (const p of shaft.places.filter((q) => q.top === level))
      for (let x = p.x0 + 1; x < p.x1; x += 2)
        for (let z = p.z0 + 1; z < p.z1; z += 2) {
          if (shaft.body(new Vector3(x, level + 0.05, z))) continue;
          r.me.pos.set(x, level + 2, z);
          for (let k = 0; k < 8; k++) {
            const up = r.fight.ledgeAbove(
              r.me,
              new Vector3(Math.sin(k * 0.8), 0, Math.cos(k * 0.8)),
            );
            if (up && up.at.y > level)
              ways.add(level === LEVELS[4] ? p.name : up.solid.place!.name);
          }
        }
    expect(ways.size).toBeGreaterThanOrEqual(2);
  }
});

test("you go up by the hook, by the rising cut, and by leaping from wall to wall", () => {
  const r = room();
  const shelf = r.fight.shaft.named("left shelf");
  put(r.me, 0, ROOM.floor, -120);
  hookAt(r, new Vector3(shelf.x1, shelf.top - 0.8, -120));
  expect(r.me.state).toBe("ground");
  expect(r.me.pos.y).toBe(shelf.top);

  put(r.me, -4, ROOM.floor, -128);
  const look = new Vector3(-1, 0, 0);
  run(r, 1.5, (i) => ({ look, dodge: tap(i), strike: tap(i, 8) }));
  expect(r.me.state).toBe("ground");
  expect(r.me.pos.y).toBe(LEVELS[1]);

  // In the cleft behind the knuckle.
  const knuckle = r.fight.shaft.named("knuckle");
  const x = (knuckle.x0 + knuckle.x1) / 2;
  put(r.me, x, ROOM.floor, knuckle.z0 - 3);
  let dir = 1;
  let kicks = 0;
  run(r, 8, (i) => {
    // Above the knuckle: on over its top.
    if (r.me.pos.y > knuckle.top + 0.5)
      return { look: new Vector3(0, 0, 1), y: r.me.pos.z + r.me.vel.z * 0.8 < -146 ? 1 : -1 };
    const look = new Vector3(0, 0, dir);
    if (r.me.state === "ground")
      return r.me.pos.y > ROOM.floor ? {} : { look, y: 1, dodge: i % 20 === 0 };
    if (r.me.state === "climb") {
      dir = -dir;
      kicks++;
      return { look, dodge: !r.me.held.dodge };
    }
    return { look, y: 1 };
  });
  expect(kicks).toBeGreaterThanOrEqual(2);
  expect(r.me.pos.y).toBe(knuckle.top);
});

test("hands off on the cable means hanging still", () => {
  const r = room();
  put(r.me, 0, ROOM.floor, -100);
  const look = lookAt(r.me, new Vector3(ROOM.half, 30, -96));
  run(r, 4, { look, hook: true });
  expect(r.me.state).toBe("swing");
  const at = r.me.pos.clone();
  run(r, 2, { look, hook: true });
  expect(r.me.pos.distanceTo(at)).toBeLessThan(0.3);
});

test("a fall costs no health, and ten seconds are enough to be back at the top", () => {
  const r = room();
  const crown = r.fight.shaft.named("crown");
  r.me.pos.set(0, crown.top, crown.z1 + 3);
  r.me.state = "air";
  run(r, 4);
  expect<string>(r.me.state).toBe("ground");
  expect(r.me.health).toBe(100);
  put(r.me, 0, ROOM.floor, -100);
  const start = r.hall.time;
  for (const name of ["left shelf", "high shelf", "crown"]) {
    const p = r.fight.shaft.named(name);
    const at = new Vector3(
      Math.max(p.x0, Math.min(p.x1, r.me.pos.x)),
      p.top - 0.6,
      Math.max(p.z0, Math.min(p.z1, r.me.pos.z)),
    ).lerp(middle(p, new Vector3()).setY(p.top - 0.6), 0.3);
    for (let k = 0; k < 4 && r.me.pos.y !== p.top; k++) hookAt(r, at, 1.6);
  }
  expect(r.me.pos.y).toBe(crown.top);
  expect(r.hall.time - start).toBeLessThan(10);
});

test("running breaks a salt ledge after a warning, walking softly does not, and it grows back", () => {
  const pace = (brace: boolean) => {
    const r = room();
    const salt = r.fight.shaft.named("low salt");
    const c = middle(salt, new Vector3());
    put(r.me, c.x - 4, c.y, c.z);
    const seen = run(r, 6, (i) => ({
      y: 1,
      brace,
      look: new Vector3(Math.floor(i / 40) % 2 ? -1 : 1, 0, 0),
    }));
    return { r, gave: seen.filter((e) => e.type === "give").length };
  };
  expect(pace(true).gave).toBe(0);
  expect(pace(true).r.me.pos.y).toBe(LEVELS[1]);
  const { r, gave } = pace(false);
  expect(gave).toBeGreaterThan(0);
  run(r, 1.5);
  expect(r.me.pos.y).toBe(ROOM.floor);
  expect(r.me.health).toBe(100);
  run(r, T.inside.salt.back + 0.5);
  expect(r.fight.shaft.crusts.every((c) => c.gone === 0)).toBe(true);

  const c = r.fight.shaft.crusts[0];
  r.fight.shaft.press(c, 1);
  run(r, T.inside.salt.give - 0.1);
  expect(c.gone).toBe(0);
  run(r, 0.2);
  expect(c.gone).toBeGreaterThan(0);
});

test("a guard thrown on cracked salt goes through, and on whole salt it does not", () => {
  const thrown = (crack: number) => {
    const r = room("leaper");
    const g = r.guard("leaper");
    for (const c of r.fight.shaft.crusts) c.crack = crack;
    const c = r.fight.shaft.crusts[1];
    g.pos.set(c.x, c.top, c.z);
    toss(g, new Vector3(0, 5, 0));
    run(r, 2);
    return g.pos.y;
  };
  expect(thrown(0.6)).toBe(ROOM.floor);
  expect(thrown(0)).toBe(LEVELS[1]);
});

test("a cut pillar falls on the guard below it and grows back", () => {
  const r = room("leaper");
  const g = r.guard("leaper");
  const p = r.fight.shaft.pillars[0];
  g.pos.set(p.home.x, p.under, p.home.z);
  g.follow();
  r.me.pos.set(p.home.x + 3, p.tip + 1, p.home.z);
  r.me.state = "air";
  const look = new Vector3(-1, 0, 0);
  const seen = run(r, 2.5, (i) => ({ look, strike: tap(i) }));
  expect(seen.some((e) => e.type === "shatter" && e.crushed)).toBe(true);
  expect(g.tear).toBeCloseTo(g.toughness * T.shaft.crush);
  put(r.me, 0, ROOM.floor, -100);
  run(r, T.inside.salt.back);
  expect(p.state).toBe("hangs");
});

test("every guard is weak to some moves and strong against others", () => {
  const { fight } = enterShaft(1);
  expect(fight.guards.length).toBeGreaterThanOrEqual(4);
  expect(fight.guards.length).toBeLessThanOrEqual(5);
  for (const g of fight.guards) {
    const first = Object.values(BITES[g.breed]).map((b) => b[0]);
    expect(Math.max(...first)).toBeGreaterThan(1);
    expect(Math.min(...first)).toBeLessThan(0.7);
  }
});

/** Lets one guard attack a hunter who stands at `at`, heeding the warning or not. */
function face(breed: Breed, place: (g: Guard) => Vector3, heed: boolean) {
  const r = room(breed);
  const g = r.guard(breed);
  const at = place(g);
  put(r.me, at.x, at.y, at.z);
  g.facing = Math.atan2(at.x - g.pos.x, at.z - g.pos.z);
  g.rest = 0;
  g.settled = 0;
  let warned = -1;
  let leapt = false;
  const seen = run(r, 4.2, () => {
    if (warned < 0 && g.mood === "windup") warned = r.hall.time;
    if (warned >= 0) g.rest = 999;
    const look = lookAt(r.me, g.box.pos);
    const soon =
      (g.mood === "windup" && g.isSet && breed !== "leaper" && breed !== "spitter") ||
      (g.mood === "attack" && breed === "leaper" && g.clock > 0.4) ||
      r.fight.spits.some((s) => s.pos.distanceTo(r.me.pos) < 12);
    if (heed && !leapt && soon) {
      leapt = true;
      return { look, dodge: true, x: 1 };
    }
    return { look, x: leapt && r.me.state === "air" ? 1 : 0 };
  });
  return { r, g, seen, hurt: seen.some((e) => e.type === "hurt"), warned };
}

const beside = (dx: number, dz: number) => (g: Guard) => g.pos.clone().add(new Vector3(dx, 0, dz));
const CASES: [Breed, (g: Guard) => Vector3][] = [
  ["spitter", () => new Vector3(12, LEVELS[1], -116)],
  ["leaper", () => new Vector3(-12, LEVELS[2], -146)],
  ["flier", () => new Vector3(11, LEVELS[2], -136)],
  ["shell", beside(6, 0)],
  ["crust", beside(3.5, 0)],
];
for (const [breed, place] of CASES)
  test(`the ${breed} announces its blow, which hits who stays and misses who moves`, () => {
    const stay = face(breed, place, false);
    expect(stay.seen.some((e) => e.type === "warn")).toBe(true);
    expect(stay.hurt).toBe(true);
    const go = face(breed, place, true);
    expect(go.hurt).toBe(false);
    expect(go.seen.some((e) => e.type === "evaded")).toBe(true);
  });

test("after its blow a guard is open, and striking back carries you to it", () => {
  const r = room("leaper");
  const g = r.guard("leaper");
  put(r.me, -12, LEVELS[2], -146);
  g.rest = 0;
  let leapt = -1;
  let open = false;
  let closest = 99;
  const seen = run(r, 4, (i) => {
    if (g.tear > 0) closest = Math.min(closest, r.me.pos.distanceTo(g.pos));
    const look = lookAt(r.me, g.box.pos);
    if (g.mood !== "drift") g.rest = 999;
    open ||= g.isOpen;
    if (leapt < 0 && g.mood === "attack" && g.clock > 0.3) {
      leapt = i;
      return { look, dodge: true, x: 1 };
    }
    return { look, strike: r.me.moves.isClose && !r.me.held.strike };
  });
  expect(open).toBe(true);
  expect(blows(seen).map((b) => b.move)).toContain("counter");
  expect(closest).toBeLessThan(6);
});

test("the spitter leaves its ledge when reached, and a hook pulls it off", () => {
  const r = room("spitter");
  const g = r.guard("spitter");
  const home = g.pos.clone();
  g.settled = 5;
  put(r.me, home.x - 3, home.y, home.z - 3);
  run(r, 4);
  expect(g.pos.distanceTo(home)).toBeGreaterThan(12);

  const q = room("spitter");
  const s = q.guard("spitter");
  put(q.me, 12, LEVELS[1], -116);
  hookAt(q, s.box.pos, 3);
  expect(q.me.pos.y).toBe(LEVELS[1]);
  expect(s.pos.y).toBeLessThan(LEVELS[3]);
  expect(s.tear).toBeGreaterThan(0);
});

test("the leaper marks where it comes down", () => {
  const r = room("leaper");
  const g = r.guard("leaper");
  put(r.me, -12, LEVELS[2], -146);
  g.rest = 0;
  run(r, 0.5);
  expect(g.mood).toBe("windup");
  expect(g.aim.distanceTo(r.me.pos)).toBeLessThan(1);
});

test("a hook pulls you to the flier, and flying past cuts it", () => {
  const r = room("flier");
  const g = r.guard("flier");
  g.pos.set(0, 30, -124);
  g.follow();
  put(r.me, 0, ROOM.floor, -104);
  hookAt(r, g.box.pos, 1.2);
  expect(r.fight.gripped(r.me)).toBe(g);

  const q = room("flier");
  const f = q.guard("flier");
  f.set("recover", "", 99);
  f.pos.set(0, 30, -124);
  f.follow();
  q.me.pos.set(0, 30, -106);
  q.me.state = "air";
  q.me.vel.set(0, 2, -40);
  f.pos.x = 3;
  f.follow();
  const seen = run(q, 0.7, (i) => ({ look: new Vector3(0, 0, -1), strike: tap(i, 5) }));
  expect(blows(seen)[0]?.move).toBe("pass");
  expect(blows(seen)[0]?.feel).toBe("deep");
});

test("the shell stops blows from the front, not from behind, above or below", () => {
  const r = room("shell");
  const g = r.guard("shell");
  g.facing = 0;
  const front = g.pos.clone().add(new Vector3(0, 1, 3));
  const back = g.pos.clone().add(new Vector3(0, 1, -3));
  expect(g.share("heavy", front)).toBeLessThan(0.2);
  expect(g.share("quick", back)).toBeGreaterThan(0.7);
  expect(g.share("dive", front)).toBeGreaterThan(1);
  expect(g.share("rise", front)).toBeGreaterThan(1);
  expect(g.share("quick", g.pos.clone().add(new Vector3(0, -3, 3)))).toBeGreaterThan(0.7);
});

test("the same buttons give the same moves as outside", () => {
  const setup = () => {
    const r = room("crust");
    const g = r.guard("crust");
    put(r.me, g.pos.x + 4, g.pos.y, g.pos.z);
    return { r, g, look: new Vector3(-1, 0, 0) };
  };
  let { r, g, look } = setup();
  expect(blows(run(r, 0.5, (i) => ({ look, strike: tap(i) })))[0].move).toBe("quick");
  expect(blows(run(r, 1.2, (i) => ({ look, strike: i < 50 })))[0].move).toBe("heavy");
  ({ r, g, look } = setup());
  const seen = run(r, 2, (i) => ({
    look: lookAt(r.me, g.box.pos),
    dodge: tap(i),
    strike: i >= 8 && i < 60,
  }));
  expect(blows(seen).map((b) => b.move)).toEqual(["rise", "dive"]);
  ({ r, g, look } = setup());
  r.fight.harm(g, g.toughness * 0.8);
  run(r, 1, (i) => ({ look, hook: tap(i), dodge: tap(i, 10) }));
  expect(g.alive).toBe(false);
  // Holding alone never strikes.
  ({ r, g, look } = setup());
  expect(blows(run(r, 3, { look, strike: true }))).toHaveLength(0);
});

test("a strike on the way in cuts on arrival, deeper after a longer flight", () => {
  const flown = (z: number) => {
    const r = room("flier");
    const g = r.guard("flier");
    g.set("recover", "", 99);
    g.pos.set(0, 30, -128);
    g.follow();
    r.me.pos.set(0, 28, z);
    r.me.state = "air";
    const seen = run(r, 1.5, (i) => ({
      look: lookAt(r.me, g.box.pos),
      hook: tap(i),
      strike: r.me.state === "zip" && r.me.moves.run > 1 && !r.me.moves.isDrawn,
    }));
    expect(blows(seen).map((b) => b.move)).toEqual(["arrive"]);
    expect(r.fight.gripped(r.me)).toBe(g);
    return g.tear;
  };
  expect(flown(-92)).toBeGreaterThan(flown(-112) * 1.5);
});

test("three quick cuts open a seam, and the next other move goes deeper through it", () => {
  const r = room("shell");
  const g = r.guard("shell");
  g.set("recover", "", 99);
  g.facing = Math.PI / 2;
  put(r.me, g.pos.x - 4, g.pos.y, g.pos.z);
  const look = new Vector3(1, 0, 0);
  const seen = run(r, 1.6, (i) => ({ look, strike: i < 60 && i % 20 < 3 }));
  expect(seen.filter((e) => e.type === "seam")).toHaveLength(1);
  expect(g.seam).toBe(true);
  const after = blows(run(r, 1.2, (i) => ({ look, strike: i < 50 })));
  expect(after[0].move).toBe("heavy");
  expect(after[0].seam).toBe(true);
  expect(g.seam).toBe(false);
});

test("leaping sideways and striking sweeps past a guard and flies on", () => {
  const r = room("leaper");
  const g = r.guard("leaper");
  g.set("recover", "", 99);
  put(r.me, g.pos.x + 4, g.pos.y, g.pos.z);
  const look = lookAt(r.me, g.box.pos);
  let carried = false;
  const seen = run(r, 1, (i) => {
    carried ||= r.me.moves.act?.move === "pass" && r.me.moves.act.isCarried;
    return { look, x: 1, dodge: tap(i), strike: tap(i, 8) };
  });
  expect(carried).toBe(true);
  expect(blows(seen).map((b) => b.move)).toEqual(["pass"]);
});

test("a wrench from afar draws you in first", () => {
  const r = room("crust");
  const g = r.guard("crust");
  g.set("recover", "", 99);
  r.fight.harm(g, g.toughness * 0.8);
  r.me.pos.set(0, 44, -125);
  r.me.state = "air";
  run(r, 2.5, (i) => ({
    look: lookAt(r.me, g.box.pos),
    hook: tap(i),
    dodge: r.me.state === "zip" && !r.me.moves.isFetching,
  }));
  expect(g.alive).toBe(false);
});

test("what you look at decides whether a rising cut goes to a ledge or up along a flier", () => {
  const r = room("flier");
  const g = r.guard("flier");
  g.set("recover", "", 99);
  g.pos.set(6, 14, -128);
  g.follow();
  r.me.pos.set(-4, 8, -128);
  r.me.state = "air";
  const toLedge = r.fight.riseFor(r.me, { ...idle(), look: new Vector3(-0.6, 0.8, 0).normalize() });
  expect(toLedge.guard).toBeNull();
  expect(toLedge.onto?.place?.name).toBe("left shelf");
  const toFlier = r.fight.riseFor(r.me, { ...idle(), look: lookAt(r.me, g.box.pos) });
  expect(toFlier.guard).toBe(g);
});

test("nobody jumps from place to place, and the cable never runs through stone", () => {
  for (const seed of [1, 2]) {
    const { hall, me, fight } = enterShaft(seed);
    const bot = good();
    const was = new Vector3();
    let most = 0;
    let through = 0;
    let inside = 0;
    while (hall.area === 1 && !fight.isCarried(me) && hall.time < 150) {
      was.copy(me.pos);
      const down = !me.alive;
      hall.send(me.id, bot(hall, me));
      hall.step();
      if (down || !me.alive) continue;
      most = Math.max(most, was.distanceTo(me.pos));
      if (fight.shaft.body(me.pos, 0.35, 1.7)) inside++;
      if (me.hook && me.hook.flight <= 0 && me.state === "zip" && !fight.isTaut(me.pos, me.hook))
        through++;
    }
    // No faster than the fastest flight.
    expect(most).toBeLessThan(T.swing.most * T.step + 0.05);
    expect(inside).toBe(0);
    expect(through).toBe(0);
  }
});

test("a hook under a ledge carries you around its edge and on top", () => {
  const r = room();
  const shelf = r.fight.shaft.named("left shelf");
  put(r.me, -12, ROOM.floor, -120);
  hookAt(r, new Vector3(-12.5, shelf.top - shelf.thick, -121), 2.5);
  expect(r.me.state).toBe("ground");
  expect(r.me.pos.y).toBe(shelf.top);
});

test("two heavy blows drive the brute up to the next ledge", () => {
  const r = room("crust");
  const g = r.guard("crust");
  put(r.me, g.pos.x + 4, g.pos.y, g.pos.z);
  run(r, 4, (i) => ({ look: lookAt(r.me, g.box.pos), strike: i % 80 < 50 }));
  expect(g.pos.y).toBe(LEVELS[5]);
});

test("the flier beats its wings and then slips aside", () => {
  const r = room("flier");
  const g = r.guard("flier");
  g.pos.set(0, 44, -124);
  g.follow();
  r.me.pos.set(0, 44, -112);
  r.me.state = "air";
  run(r, 0.1);
  expect(g.slip).toBeGreaterThan(0);
  const from = g.pos.clone();
  run(r, T.shaft.flier.slip.warn - 0.15);
  expect(g.pos.distanceTo(from)).toBeLessThan(0.5);
  run(r, T.shaft.flier.slip.time + 0.1);
  expect(g.pos.distanceTo(from)).toBeGreaterThan(3);
});

test("after a guard falls the next one up is shown, and the brute comes last", () => {
  const { hall, me, fight } = enterShaft(1);
  const order = [...fight.guards].sort((p, q) => postOf(p) - postOf(q));
  expect(order.at(-1)!.breed).toBe("crust");
  expect(Math.max(...fight.guards.map((g) => g.toughness))).toBe(order.at(-1)!.toughness);
  fight.harm(order[0], 1e6);
  hall.step();
  expect(fight.herald?.guard).toBe(order[1]);
  expect(insideStep(hall, me, 0).marks[0].label).toStartWith("Next");
  run({ hall, me }, T.shaft.herald + 0.1);
  expect(fight.herald).toBeNull();
});

test("drawn stone stays inside what is solid, and roots and ribs stay behind the walls", () => {
  const shaft = new Shaft();
  shaft.mouth.isThere = true;
  const p = grow(shaft).geometry().attributes.position;
  const v = new Vector3();
  let stray = 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (
      Math.abs(v.x) > ROOM.half - SLACK ||
      v.z > ROOM.front - SLACK ||
      v.z < ROOM.back + SLACK ||
      v.y < ROOM.floor + 0.1 ||
      v.y > ROOM.roof ||
      shaft.touching(v, SLACK)
    )
      continue;
    // Only the thin roots that hold pillars and the bud cross the open air.
    if (
      shaft.pillars.some(
        (q) => Math.hypot(q.home.x - v.x, q.home.z - v.z) < 1.6 && v.y > q.home.y - 0.5,
      )
    )
      continue;
    if (Math.hypot(BUD.x - v.x, BUD.z - v.z) < 3 && v.y > BUD.y) continue;
    stray++;
  }
  expect(stray).toBe(0);
});

test("the bud at the top opens after the last guard and carries you on", () => {
  const r = enterShaft(2);
  r.hall.step();
  expect(r.hall.buds[1].open).toBe(false);
  for (const g of r.fight.guards) r.fight.harm(g, 1e6);
  r.hall.step();
  expect(r.hall.buds[1].open).toBe(true);
  const crown = r.fight.shaft.named("crown");
  put(r.me, 0, crown.top, crown.z1 - 3);
  const look = lookAt(r.me, BUD);
  let i = 0;
  while (r.hall.area === 1 && i < 360) run(r, T.step, { look, hook: i++ < 60 });
  expect(r.hall.area).toBe(2);
  expect(r.me.state).toBe("ground");
});

test("two hunters share the shaft", () => {
  const hall = new Inside(4, 2, 20, "salt");
  hall.area = 1;
  const bots = [good(), good()];
  // The second is still in the first hall and is brought along.
  put(hall.fighters[0], 0, ROOM.floor, -100);
  for (let i = 0; i < 60 * 3; i++) hall.step();
  expect(hall.fighters[1].pos.z).toBeLessThan(ROOM.front);
  for (let i = 0; i < 60 * 40; i++) {
    for (const f of hall.fighters) hall.send(f.id, bots[f.id](hall, f));
    hall.step();
  }
  expect(hall.salt!.guards.some((g) => g.tear > 0)).toBe(true);
  for (const f of hall.fighters) expect(Number.isFinite(f.pos.y)).toBe(true);
});

test("the screen always says what to do and where", () => {
  const { hall, me } = enterShaft(5);
  const bot = good();
  while (hall.area === 1 && hall.time < 150) {
    hall.send(0, bot(hall, me));
    hall.step();
    if (Math.round(hall.time * 60) % 20) continue;
    const s = insideStep(hall, me, 0);
    expect(s.goal).not.toBe("");
    expect(s.marks.length).toBeGreaterThan(0);
  }
});

test("the other giants keep their rooms", () => {
  for (const way of ["street", "lung", null] as const) {
    const hall = new Inside(1, 1, 10, way);
    expect(hall.salt).toBeNull();
    expect(hall.spirits.filter((s) => s.area === 1)).toHaveLength(10);
  }
});

for (const part of [0, 1, 2])
  test(`human hands clear the shaft, mostly up high and with many moves (${part + 1} of 3)`, () => {
    for (const seed of SEEDS.slice(part * 4, part * 4 + 4)) {
      const { row } = climb(seed, good(), 200);
      expect(row.won).toBe(1);
      expect(row.high).toBeGreaterThan(0.6);
      expect(row.moves).toBeGreaterThanOrEqual(5);
      expect(row.idle).toBeLessThanOrEqual(3);
    }
  });

test("only tapping or only holding is far slower", () => {
  const best = climb(1, good(), 200).row.length;
  for (const how of ["tap", "hold"] as const) {
    const { row } = climb(1, oneButton(how), best * 1.8);
    expect(row.won).toBe(0);
  }
});

for (const aim of [false, true])
  test(`hunter and guard stay in view in the shaft, ${aim ? "where the player aims" : "camera alone"}`, () => {
    const views = [1, 2, 3].map((seed) => watch(seed, aim, 60));
    const mean = (of: "seen" | "both" | "inStone") =>
      views.reduce((s, v) => s + v[of], 0) / views.length;
    expect(mean("seen")).toBeGreaterThan(0.95);
    expect(mean("both")).toBeGreaterThan(0.95);
    expect(mean("inStone")).toBeLessThan(0.02);
  });
