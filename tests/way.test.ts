import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { type Fighter, idle } from "../src/sim/fighter";
import { Hollow } from "../src/sim/hollow";
import { HEART, Inside, WAYS } from "../src/sim/inside";
import { LANDS, newRound } from "../src/sim/round";
import { T } from "../src/sim/tuning";
import { eye, World } from "../src/sim/world";
import { hollowStep, insideStep, type Step, shoreStep } from "../src/way";

/**
 * Knows the keys and nothing of the rules: it walks to the pointer and does what the two lines on
 * the screen say, with what it saw a quarter of a second ago.
 */
function follower() {
  const seen: Step[] = [];
  const from = new Vector3();
  let time = 0;
  let hook = 0;
  let detour = 0;
  let best = Infinity;
  let since = 0;
  let side = 1;
  let goal = "";
  return (step: Step, me: Fighter) => {
    seen.push({ ...step, marks: step.marks.map((m) => ({ ...m, at: m.at.clone() })) });
    const s = seen.length > 15 ? seen.shift()! : seen[0];
    time += T.step;
    const input = idle();
    const mark = s.marks.at(-1);
    if (!mark) return input;
    eye(me, from);
    input.look.copy(mark.at).sub(from).normalize();
    const far = mark.at.distanceTo(me.pos);
    if (s.goal !== goal || far < best - 1) {
      goal = s.goal;
      best = far;
      since = time;
    }
    // Nothing comes closer: try it a little to one side.
    if (time - since > 4) {
      side = -side;
      detour = time + 1.2;
      since = time;
      best = far;
    }
    const words = `${s.goal} ${s.hint}`;
    const isFight = /guards|Strike|Left mouse/.test(words);
    const isHook = /right mouse|Hook the/.test(words);
    const stands = /Look at it|Aim at|Keep holding/.test(s.hint) && far < 34;
    input.y = far > 4 && !stands ? 1 : 0;
    input.x = time < detour ? side : 0;
    input.strike = isFight && Math.floor(time * 4) % 2 === 0;
    input.dodge = isFight && far < 7 && time % 2.5 < 0.1;
    if (isHook && time > hook + 1) hook = time;
    input.hook = isHook && time - hook < (/hold/.test(words) ? 0.9 : 0.12);
    if (/Keep holding/.test(s.hint)) {
      input.hook = true;
      hook = time;
    }
    input.brace = /hold Shift/i.test(words) && far < 5;
    return input;
  };
}

const answers = (s: Step) => {
  expect(s.where).not.toBe("");
  expect(s.goal).not.toBe("");
};

for (const land of [0, 1, 2])
  test(`who only follows the screen gets from the wound to the heart of ${LANDS[land]}`, () => {
    const hall = new Inside(5, 1, 120, WAYS[land]);
    const me = hall.fighters[0];
    const play = follower();
    const goals = new Set<string>();
    for (let i = 0; i < 900 * 60; i++) {
      const step = insideStep(hall, me, land);
      answers(step);
      goals.add(step.goal.replace(/\d+/, "N"));
      if (step.goal.startsWith("Take the heart")) break;
      hall.send(me.id, play(step, me));
      hall.step();
    }
    expect([...goals].at(-1)).toBe("Take the heart, or spare it?");
    expect(Math.hypot(me.pos.x - HEART.x, me.pos.z - HEART.z)).toBeLessThan(T.inside.heart.reach);
  });

test("inside there is always something to go to, until you stand at the heart", () => {
  const hall = new Inside(3, 1, 120);
  const me = hall.fighters[0];
  let without = 0;
  for (let i = 0; i < 60 * 60; i++) {
    if (!insideStep(hall, me, 0).marks.length) without++;
    hall.step();
  }
  // Only while the next guards climb out.
  expect(without).toBeLessThan(5 * 60);
});

test("a hook on an open bud carries you across, tapped or held", () => {
  for (const ticks of [6, 120]) {
    const hall = new Inside(1, 1, 10);
    const me = hall.fighters[0];
    for (const s of hall.spirits) if (s.area === 0) s.set("gone");
    hall.step();
    const bud = hall.buds[0].box.pos;
    me.pos.set(0, hall.starts[0].y, bud.z + 24);
    const from = new Vector3();
    for (let i = 0; i < 300 && hall.area === 0; i++) {
      const input = idle();
      input.look.copy(bud).sub(eye(me, from)).normalize();
      input.hook = i < ticks;
      input.y = me.state === "air" ? 1 : 0;
      if (me.state === "air") input.look.set(0, 0, -1);
      hall.send(me.id, input);
      hall.step();
    }
    expect(hall.area).toBe(1);
  }
});

test("the small dungeon always says where the goods and the way out are", () => {
  const hall = new Hollow(4, 1, 9);
  const me = hall.fighters[0];
  const first = hollowStep(hall, me, 0);
  answers(first);
  for (const s of hall.spirits) if (s.area === 0) s.set("gone");
  const rest = hollowStep(hall, me, 0);
  expect(rest.goal).toStartWith("Break loose what shines");
  expect(rest.marks).toHaveLength(1);
  for (const d of hall.deposits) if (d.area === 0) d.health = 0;
  hall.step();
  expect(hollowStep(hall, me, 0).marks.map((m) => m.label)).toEqual(["Up", "Way out"]);
});

test("before the sea arrives the screen sends you out, also past guards", () => {
  const hall = new Hollow(4, 1, 9);
  const me = hall.fighters[0];
  hall.tide += (hall.dry - 15) * T.hollow.tide.speed;
  const step = hollowStep(hall, me, 0);
  expect(step.goal).toStartWith("The sea is close");
  expect(step.marks[0].label).toBe("Way out");
});

test("the shore says what the portal needs, then to bring it, then to walk through", () => {
  for (const land of [0, 1, 2]) {
    const world = new World(1, land);
    const me = world.join()!;
    world.rest(true);
    const round = { ...newRound(land), phase: "gather" as const };
    const none = { timber: 0, stone: 0, bronze: 0 };
    const empty = shoreStep(world, me, true, round, none);
    expect(empty.where).toBe(`On the shore. ${LANDS[land]} sleeps`);
    expect(empty.goal).toMatch(/still needs \d+ timber, \d+ stone and \d+ bronze/);
    expect(empty.marks[0].label).toBe("Way in");
    expect(shoreStep(world, me, true, round, { ...none, stone: 20 }).goal).toContain("needs");
    const some = shoreStep(world, me, true, round, { ...none, stone: 90 });
    expect(some.goal).toStartWith("Bring what you have to the portal");
    expect(some.marks[0].label).toBe("Portal");
    world.portalOpen = true;
    expect(shoreStep(world, me, true, { ...round, phase: "gather" }, none).goal).toContain(
      "Walk through it",
    );
  }
});

test("the way into the body can be reached by walking to the pointer and hooking what is ahead", () => {
  for (const land of [0, 1, 2])
    for (const x of [0, -25, 25]) {
      const world = new World(5, land);
      const me = world.join()!;
      world.rest(true);
      world.stepOut(me);
      me.pos.x += x;
      const from = new Vector3();
      const way = new Vector3();
      let isIn = false;
      for (let i = 0; i < 60 * 60 && !isIn; i++) {
        const input = idle();
        world.mouth(way).y += 2;
        input.look.copy(way).sub(eye(me, from)).normalize();
        input.y = 1;
        // Only from the ground: who stands on the giant walks.
        input.hook = !me.onGiant && i % 80 < 8;
        world.send(me.id, input);
        world.step();
        isIn = world.events.some((e) => e.type === "enter");
      }
      expect([land, x, isIn]).toEqual([land, x, true]);
    }
});
