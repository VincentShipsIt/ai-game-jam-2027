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

test("planting the lance keeps you in place when the giant leans", () => {
  const drift = (brace: boolean) => {
    const hall = new Inside(2, 1, 10);
    hall.swayIn = 0.01;
    for (let i = 0; i < 90; i++) {
      hall.send(0, { ...idle(), brace });
      hall.step();
    }
    return Math.abs(hall.fighters[0].pos.x);
  };
  expect(drift(true)).toBe(0);
  expect(drift(false)).toBeGreaterThan(3);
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
  hall.swayIn = 999;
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
  expect(WAYS).toEqual(["salt", null, null]);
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
    hall.swayIn = 999;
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
