import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { idle } from "../src/sim/fighter";
import { Inside, WAYS, type Way } from "../src/sim/inside";
import { createInsideBot } from "../src/sim/inside-bot";
import { T } from "../src/sim/tuning";

function play(seed: number, choice: "take" | "spare", seconds = 900, way: Way = null) {
  const hall = new Inside(seed, 1, 120, way);
  const me = hall.fighters[0];
  const bot = createInsideBot(choice);
  const log: string[] = [];
  for (let i = 0; i < seconds * 60 && hall.outcome === "fighting"; i++) {
    hall.send(me.id, bot(hall, me));
    hall.step();
    for (const e of hall.events)
      if (["area", "rise", "rip", "kneel", "end", "takeover", "snap"].includes(e.type))
        log.push(`${hall.time.toFixed(0)} ${e.type}`);
    if (!Number.isFinite(me.pos.x + me.pos.y + me.pos.z)) throw new Error("lost the hunter");
  }
  if (process.env.LOG)
    console.log(seed, hall.outcome, hall.time.toFixed(0), "company", hall.company, log.join(" | "));
  return { hall, log };
}

test("an average player reaches the heart and can choose either way", () => {
  for (const seed of [1, 2, 3]) expect(play(seed, "take").hall.outcome).toBe("take");
  expect(play(4, "spare").hall.outcome).toBe("spare");
});

test("the same seed replays the same way in", () => {
  expect(play(5, "take", 60).log).toEqual(play(5, "take", 60).log);
});

test("a bud opens only when its guards are gone", () => {
  const hall = new Inside(1, 1, 10);
  hall.step();
  expect(hall.buds[0].open).toBe(false);
  for (const s of hall.spirits) if (s.area === 0) s.set("gone");
  hall.step();
  expect(hall.buds[0].open).toBe(true);
});

test("the fallen giant lies still: nobody slides in any of the three halls", () => {
  for (const way of ["salt", "street", "lung"] as const) {
    const hall = new Inside(2, 1, 10, way);
    const at = hall.fighters[0].pos;
    const x = at.x;
    for (const s of hall.spirits) if (s.area === 0) s.pos.z = -60;
    for (let i = 0; i < 20 * 60; i++) {
      hall.fighters[0].health = 100;
      hall.send(0, idle());
      hall.step();
    }
    expect(Math.abs(at.x - x)).toBeLessThan(0.01);
  }
});

test("a hook pulls a light defender into reach and off balance", () => {
  const hall = new Inside(1, 1, 10);
  const s = hall.spirits[0];
  const me = hall.fighters[0];
  me.pos.set(s.pos.x, 0, s.pos.z + 16);
  hall.send(0, { ...idle(), hook: true, look: new Vector3(0, 0, -1) });
  for (let i = 0; i < 50; i++) hall.step();
  expect(s.mood).toBe("stagger");
  expect(me.pos.distanceTo(s.pos)).toBeLessThan(T.inside.strike.reach);
});

test("a defender dragged across the gap is gone, and its bud still opens", () => {
  for (const way of [null, ...WAYS]) {
    const hall = new Inside(1, 1, 10, way);
    hall.area = 1;
    for (const x of hall.spirits) if (x.area === 1) x.set("gone");
    const s = hall.spirits.find((x) => x.area === 1 && x.kind === "dancer")!;
    // As fast as a hook pulls it that is thrown from far below the edge.
    s.set("stagger");
    s.pos.set(12, 8, -130);
    s.vel.set(0, 0, -56);
    for (let i = 0; i < 180; i++) hall.step();
    expect(s.mood).toBe("gone");
    expect(hall.buds[1].open).toBe(true);
  }
});

test("nobody gets stuck behind a defender that flew away", () => {
  expect(play(665196, "spare", 900, "salt").hall.outcome).toBe("spare");
  expect(play(673115, "take", 900, "lung").hall.outcome).toBe("take");
});

test("the guardian cannot be beaten while it wears its plates", () => {
  const hall = new Inside(1, 1, 10);
  hall.area = 2;
  const g = hall.guardian;
  const me = hall.fighters[0];
  for (let i = 0; i < 60 * 60; i++) {
    me.pos.set(g.pos.x, 2, g.pos.z + 4);
    me.health = 100;
    me.state = "ground";
    hall.send(0, { ...idle(), strike: i % 2 === 0 });
    hall.step();
  }
  expect(g.mood).not.toBe("kneel");
  expect(g.health).toBeGreaterThan(g.full * 0.5);
});

/** One hunter alone on the salt. */
function onSalt() {
  const hall = new Inside(3, 1, 10, "salt");
  for (const s of hall.spirits) s.set("gone");
  hall.area = 1;
  const me = hall.fighters[0];
  me.pos.set(-15, 6, -106);
  return { hall, me, salt: hall.salt! };
}
/** Back and forth along one row of tiles. */
function pace(brace: boolean) {
  const { hall, me, salt } = onSalt();
  let holes = 0;
  for (let i = 0; i < 360; i++) {
    const look = new Vector3(Math.floor(i / 120) % 2 ? -1 : 1, 0, 0);
    hall.send(0, { ...idle(), y: 1, brace, look });
    hall.step();
    holes += salt.dropped.length;
  }
  return { holes, height: me.pos.y };
}

test("running back over the salt breaks it, and walking softly does not", () => {
  expect(pace(false).holes).toBeGreaterThan(0);
  expect(pace(true)).toEqual({ holes: 0, height: 6 });
});

test("salt that gives way leaves time to get off, and grows back", () => {
  const { hall, me, salt } = onSalt();
  const tile = salt.at(me.pos.x, me.pos.z)!;
  salt.press(me.pos.x, me.pos.z, 1);
  for (let i = 0; i < T.inside.salt.give * 60 - 3; i++) hall.step();
  expect(me.state).toBe("ground");
  for (let i = 0; i < 12; i++) hall.step();
  expect(tile.gone).toBeGreaterThan(0);
  expect(me.state).toBe("air");
  for (let i = 0; i < 120; i++) hall.step();
  // The fall costs health and leads back to the start of the stretch.
  expect(me.pos.z).toBe(hall.starts[1].z);
  for (let i = 0; i < T.inside.salt.back * 60; i++) hall.step();
  expect(tile.gone).toBe(0);
});

test("a defender thrown on cracked salt goes through, and on whole salt it does not", () => {
  const thrown = (crack: number) => {
    const { hall, me, salt } = onSalt();
    const s = hall.spirits.find((x) => x.area === 1 && x.kind === "dancer")!;
    for (const tile of salt.tiles) if (tile) tile.crack = crack;
    s.pos.set(0, 6, -112);
    s.set("stagger");
    s.vel.set(0, 5, 0);
    me.pos.set(0, 6, -99);
    for (let i = 0; i < 150; i++) hall.step();
    return s.mood;
  };
  expect(thrown(0.6)).toBe("gone");
  expect(thrown(0)).not.toBe("gone");
});

test("an average player crosses the salt, and the other giants have none", () => {
  for (const seed of [1, 2, 3]) expect(play(seed, "take", 900, "salt").hall.outcome).toBe("take");
  expect(WAYS).toEqual(["salt", "street", "lung"]);
  expect(new Inside(1, 1, 10).salt).toBeNull();
});

test("a hunter and a defender step up onto every raised stone instead of walking into it", () => {
  const stones = new Inside(1, 1, 10).floors.filter((f) => !f.wet && f.hx < 10);
  expect(stones.length).toBe(5);
  for (const stone of stones) {
    const hall = new Inside(1, 1, 10);
    const me = hall.fighters[0];
    hall.area = stone.z < -90 ? 1 : 0;
    const guard = hall.spirits.find((s) => s.area === hall.area && s.alive)!;
    for (const s of hall.spirits) if (s !== guard) s.set("gone");
    const below = hall.floors.find((f) => f.hx > 15 && Math.abs(f.z - stone.z) < f.hz)!;
    const edge = stone.z + stone.hz;
    me.pos.set(stone.x, below.top, edge + 4);
    let sunk = 0;
    for (let i = 0; i < 50; i++) {
      hall.send(0, { ...idle(), y: 1, look: new Vector3(0, 0, -1) });
      hall.step();
      if (me.pos.z < edge - 0.5) sunk = Math.max(sunk, stone.top - me.pos.y);
    }
    expect(me.pos.z).toBeLessThan(edge - 1);
    expect(me.pos.y).toBeCloseTo(stone.top);
    expect(sunk).toBeLessThan(0.3);

    guard.pos.set(stone.x, below.top, stone.z);
    me.pos.set(stone.x, below.top, edge + 4);
    for (let i = 0; i < 30; i++) {
      hall.send(0, idle());
      hall.step();
    }
    expect(guard.pos.y).toBeGreaterThan(stone.top - 0.1);
  }
});

/** One hunter in the street, at the last moment before it turns. */
function inStreet(x: number) {
  const hall = new Inside(3, 1, 10, "street");
  for (const s of hall.spirits) if (s.area !== 1) s.set("gone");
  hall.area = 1;
  const street = hall.street!;
  street.turnIn = 1;
  const me = hall.fighters[0];
  me.pos.set(x, 6, -122);
  return { hall, me, street };
}
const alone = (hall: Inside) => {
  for (const s of hall.spirits) s.set("gone");
};
/** Until the street has turned once and lies still again. */
function turn(hall: Inside, input = idle()) {
  let hurt = 0;
  for (let i = 0; i < 60 * (T.inside.street.time + 1.2); i++) {
    hall.send(0, input);
    hall.step();
    for (const e of hall.events) if (e.type === "hurt") hurt += e.damage;
  }
  return hurt;
}

test("the street turns the left wall into the floor and never leaves a gap", () => {
  const { hall, me, street } = inStreet(0);
  alone(hall);
  expect(street.walls[street.coming].box.pos.x).toBeLessThan(-16);
  let last = me.pos.y;
  for (let i = 0; i < 60 * 32; i++) {
    hall.step();
    expect(me.state).toBe("ground");
    // No faster than a slide down a steep wall: nobody drops or is thrown up.
    expect(Math.abs(me.pos.y - last)).toBeLessThan(0.7);
    expect(Math.abs(me.pos.x)).toBeLessThan(24);
    last = me.pos.y;
    if (street.isTurning) continue;
    for (const x of [-16, 0, 16]) expect(street.floorAt(x)).toBeCloseTo(6);
  }
  expect(street.turns).toBe(3);
});

test("the turning street throws who stays on the old floor, not who waits by the coming wall", () => {
  const right = inStreet(13);
  alone(right.hall);
  expect(turn(right.hall)).toBe(T.inside.street.damage);
  const left = inStreet(-15);
  alone(left.hall);
  expect(turn(left.hall)).toBe(0);
});

test("a hunter who hangs from a lamp stays above the turn", () => {
  const { hall, me, street } = inStreet(6);
  alone(hall);
  const look = street.lamps[1].pos.clone().sub(me.pos).setY(15.4).normalize();
  let highest = 0;
  for (let i = 0; i < 60 * (T.inside.street.time + 1.2); i++) {
    hall.send(0, { ...idle(), y: 1, hook: true, look });
    hall.step();
    if (i > 90) expect(me.pos.y).toBeGreaterThan(9);
    highest = Math.max(highest, me.pos.y);
  }
  expect(me.state).toBe("swing");
  expect(me.health).toBe(100);
  // Below the lamp, never over the top of it.
  expect(highest).toBeLessThan(street.lamps[1].pos.y);
});

test("defenders who are caught by the turn lose their balance", () => {
  const { hall, me } = inStreet(-15);
  me.pos.z = -138;
  const guard = hall.spirits.find((s) => s.area === 1 && s.alive)!;
  for (const s of hall.spirits) if (s !== guard) s.set("gone");
  guard.pos.set(14, 6, -106);
  let fell = false;
  for (let i = 0; i < 60 * 6; i++) {
    hall.step();
    fell ||= guard.mood === "stagger";
  }
  expect(fell).toBe(true);
  expect(guard.alive).toBe(true);
});

test("an average player gets through the turning street", () => {
  for (const seed of [1, 2, 3]) expect(play(seed, "take", 900, "street").hall.outcome).toBe("take");
});

test("nobody runs, leaps or flies out of the street beside the landing", () => {
  for (const x of [-15, -10, 10, 15])
    for (const speed of [0, 45]) {
      const { hall, me, street } = inStreet(x);
      alone(hall);
      street.turnIn = 99;
      me.pos.z = -108;
      if (speed) {
        me.state = "air";
        me.vel.set(0, 8, speed);
      }
      for (let i = 0; i < 90; i++) {
        hall.send(0, { ...idle(), y: 1, dodge: i % 30 === 0, look: new Vector3(0, 0, 1) });
        hall.step();
        expect(me.pos.y).toBeGreaterThan(5.5);
      }
    }
});

/** One hunter in the lung, at a moment of its breath. */
function inLung(clock: number, z = -114) {
  const hall = new Inside(3, 1, 10, "lung");
  alone(hall);
  hall.area = 1;
  const lung = hall.lung!;
  lung.clock = clock;
  const me = hall.fighters[0];
  me.pos.set(0, 6, z);
  return { hall, me, lung };
}
const L = T.inside.lung;

test("the lung breathes in and carries walkers away, unless the lance is planted", () => {
  const walk = (brace: boolean) => {
    const { hall, me } = inLung(1);
    for (let i = 0; i < 180; i++) {
      hall.send(0, { ...idle(), brace });
      hall.step();
    }
    return me.pos.z;
  };
  expect(walk(false)).toBeLessThan(-120);
  expect(walk(true)).toBeCloseTo(-114);
  // Standing still is never a fall, however long it blows.
  const { hall, me } = inLung(0, -136);
  for (let i = 0; i < 60 * 40; i++) hall.step();
  expect(me.pos.z).toBeLessThan(-136);
  expect(me.health).toBe(100);
});

test("the lung breathes out and folds its floor into walls nobody gets through", () => {
  for (const look of [1, -1]) {
    // Once they are up. While they still rise you can leap on top, and be lifted.
    const { hall, me, lung } = inLung(L.in + L.rise);
    lung.fold = 1;
    for (let i = 0; i < 60 * (L.out - 2 * L.rise); i++) {
      hall.send(0, { ...idle(), y: 1, dodge: i % 40 === 0, look: new Vector3(0, 0, look) });
      hall.step();
      expect(lung.inside(me.pos)).toBeNull();
    }
    expect(Math.abs(me.pos.z + 114)).toBeLessThan(3);
    for (let i = 0; i < 70; i++) hall.step();
    expect(lung.fold).toBe(0);
  }
});

test("a fold lifts who stands on it", () => {
  const { hall, me } = inLung(L.in - 0.01, -118);
  for (let i = 0; i < 90; i++) hall.step();
  expect(me.pos.y).toBeCloseTo(6 + L.tall);
  expect(me.state).toBe("ground");
});

test("a folded floor stops shots and hides defenders from the hook", () => {
  for (const clock of [1, L.in + 1]) {
    const { hall, me, lung } = inLung(clock);
    for (let i = 0; i < 60; i++) hall.step();
    me.pos.set(0, 6, -114);
    const s = hall.spirits.find((x) => x.area === 1)!;
    s.set("drift");
    s.pos.set(0, 6, -122);
    s.follow();
    const eye = new Vector3(0, 7.5, -114);
    const aim = hall.aimAt(eye, s.box.pos.clone().sub(eye).normalize());
    expect(aim?.box === s.box).toBe(lung.fold === 0);
  }
});

test("the wind takes a thrown defender over the edge", () => {
  const thrown = (clock: number) => {
    const { hall, me } = inLung(clock, -108);
    me.pos.x = -14;
    const s = hall.spirits.find((x) => x.area === 1 && x.kind === "dancer")!;
    s.set("stagger");
    s.pos.set(8, 6, -128);
    s.vel.set(0, 5, -T.inside.strike.throw);
    for (let i = 0; i < 150; i++) hall.step();
    return s.mood;
  };
  expect(thrown(2)).toBe("gone");
  expect(thrown(L.in + L.out - L.rise)).not.toBe("gone");
});

test("a fish carries a hunter over the floor and lets go before the edge", () => {
  const { hall, me, lung } = inLung(0, -102);
  let farthest = 0;
  let isCarried = false;
  for (let i = 0; i < 60 * 6; i++) {
    const fish = lung.fish.find((f) => f.flies && f.box.pos.distanceTo(me.pos) < 30);
    const from = me.pos.clone().setY(me.pos.y + 1.6);
    const look = fish ? fish.box.pos.clone().sub(from).normalize() : new Vector3(0, 0, -1);
    hall.send(0, { ...idle(), hook: !!fish && !isCarried, brace: true, look });
    hall.step();
    if (me.state === "swing") farthest = Math.min(farthest, me.pos.z);
    else if (farthest < -120) isCarried = true;
  }
  expect(farthest).toBeLessThan(-122);
  expect(me.health).toBe(100);
  expect(me.pos.y).toBeCloseTo(6);
});

test("an average player gets through the lung", () => {
  for (const seed of [1, 2, 3]) expect(play(seed, "take", 900, "lung").hall.outcome).toBe("take");
});
