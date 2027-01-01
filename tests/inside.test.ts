import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { idle } from "../src/sim/fighter";
import { Inside } from "../src/sim/inside";
import { createInsideBot } from "../src/sim/inside-bot";
import { T } from "../src/sim/tuning";

function play(seed: number, choice: "take" | "spare", seconds = 900) {
  const hall = new Inside(seed, 1, 120);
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
