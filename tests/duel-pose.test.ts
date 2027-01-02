import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { closePose, defend, rollFrame, stepTarget } from "../src/render/look/rig/duel";
import { along } from "../src/render/look/strokes";
import { Fighter } from "../src/sim/fighter";

const open = { isParrying: false, isGuarding: false, sinceParry: 9, reply: "none", reels: 0 };

function tap(me: Fighter, index: number) {
  const blow = me.cutter.chain[index];
  me.moves.act = {
    ...blow,
    move: "quick",
    index,
    id: index + 1,
    age: blow.lands,
    hasLanded: true,
    isCarried: false,
    isClose: false,
    bonus: 1,
    isFinish: index === 2,
  };
}

test("the three knife contacts step and cut in different directions", () => {
  const me = new Fighter(1);
  const contacts = [0, 1, 2].map((i) => {
    tap(me, i);
    const pose = closePose(me, open)!;
    const edge = new Vector3();
    along(pose.stroke!, pose.lead, pose.progress, new Vector3(), edge);
    expect(edge.z).toBeGreaterThan(0.9);
    expect(stepTarget(pose, pose.lead).z).toBeGreaterThan(0.2);
    return [pose.lead, Math.sign(edge.y), pose.stroke!.by];
  });
  expect(contacts).toEqual([
    [-1, -1, "lead"],
    [1, -1, "next"],
    [-1, 1, "all"],
  ]);
});

test("parry crosses both edges then gives way immediately to a cut or dodge", () => {
  const me = new Fighter(1);

  for (const side of [-1, 1]) {
    const wrist = new Vector3(),
      edge = new Vector3();
    defend(closePose(me, { ...open, sinceParry: 0 })!, side, wrist, edge);
    expect(wrist.x * side).toBeGreaterThan(0);
    expect(edge.x * side).toBeLessThan(0);
    defend(closePose(me, { ...open, sinceParry: 0.179 })!, side, wrist, edge);
    expect(edge.x * side).toBeGreaterThan(0);
  }
  tap(me, 1);
  expect(closePose(me, { ...open, sinceParry: 0.03 })?.stroke?.by).toBe("next");
  me.dodge = 0.3;
  expect(closePose(me, open)).toBeUndefined();
  expect(closePose(me, { ...open, isGuarding: true })).toBeUndefined();
});

test("guard absorbs the push without moving the fighter or changing the hunt", () => {
  const me = new Fighter(1);
  const stance = { ...open, isGuarding: true } as const;
  const guard = closePose(me, stance)!;
  me.vel.z = 12;
  const pushed = closePose(me, stance)!;
  expect(pushed.height).toBeLessThan(guard.height);
  expect(pushed.advance).toBeLessThan(guard.advance);
  expect(me.pos.length()).toBe(0);
  expect(closePose(me)).toBeUndefined();
  me.state = "air";
  expect(closePose(me, stance)).toBeUndefined();
});

test("the turn follows the dodge and comes back to face the opponent", () => {
  const me = new Fighter(1);
  for (const facing of [0, Math.PI / 3, -Math.PI]) {
    me.facing = facing;
    for (const side of [-1, 1]) {
      me.vel.set(Math.cos(facing) * side, 0, -Math.sin(facing) * side);
      expect(rollFrame(me, 0.45).yaw).toBeCloseTo((side * Math.PI) / 2);
      expect(rollFrame(me, 1).yaw).toBeCloseTo(0);
    }
    me.vel.set(-Math.sin(facing), 0, -Math.cos(facing));
    expect(rollFrame(me, 0.2).sample).toBeGreaterThan(rollFrame(me, 0.8).sample);
    expect(rollFrame(me, 0.5).yaw).toBeCloseTo(0);
  }
});

test("the ground finisher lands low with both edges and lets go on cancellation", () => {
  const me = new Fighter(1);
  tap(me, 2);
  const act = me.moves.act!;
  Object.assign(act, me.cutter.heavy, { move: "heavy", age: 0, hasLanded: false });
  const high = closePose(me, open)!;
  act.age = act.lands;
  act.hasLanded = true;
  const hit = closePose(me, open)!;
  expect(hit.height).toBeLessThan(high.height - 0.18);
  expect(hit.stroke?.by).toBe("all");
  expect(hit.progress).toBe(0.5);
  me.moves.cancel();
  expect(closePose(me, open)).toBeUndefined();
  expect(closePose(me, { ...open, isParrying: true })?.guard).toBe("parry");
});

test("the air chain rises, alternates hands and suspends the knives above the shoulders", () => {
  const me = new Fighter(1);
  me.state = "air";
  const up = { ...open, aloft: 0.3 };
  expect(closePose(me, open)).toBeUndefined();
  expect(closePose(me, up)?.lift).toBeGreaterThan(0.3);
  tap(me, 0);
  const act = me.moves.act!;
  act.move = "rise";
  const rise = closePose(me, up)!;
  expect(rise.stroke?.by).toBe("all");
  // The target is still below the hunter on contact. Lift through it.
  expect(rise.stroke!.from.to[1]).toBeLessThan(rise.stroke!.via[1]);
  expect(rise.stroke!.via[1]).toBeLessThan(0);
  expect(rise.stroke!.end.to[1]).toBeGreaterThan(0);
  act.move = "pass";
  for (const index of [0, 1, 2]) {
    act.index = index;
    const pass = closePose(me, up)!;
    expect(pass.progress).toBe(0.5);
    expect(pass.stroke?.by).toBe(index === 1 ? "lead" : "next");
  }
  me.moves.cancel();
  expect(closePose(me, up)?.progress).toBe(0);
  expect(closePose(me)).toBeUndefined();
});

test("dive follows remaining flight and plants on arrival even after a short drop", () => {
  const me = new Fighter(1);
  me.state = "air";
  tap(me, 0);
  const act = me.moves.act!;
  Object.assign(act, me.cutter.dive, { move: "dive", age: 0, isCarried: true, hasLanded: false });
  me.vel.y = -32;
  me.pos.y = 1.6;
  const falling = closePose(me, open)!;
  expect(falling.progress).toBeCloseTo(0.25);
  expect(falling.lift).toBeGreaterThan(0);
  me.pos.y = me.vel.y = 0;
  me.state = "ground";
  me.moves.arrive(1.6);
  const hit = closePose(me, open)!;
  expect(hit.progress).toBe(0.5);
  expect(hit.height).toBeLessThan(0.6);
  expect(hit.stroke?.by).toBe("all");
  expect(hit.stroke!.via[1]).toBeLessThan(-0.5);
  for (const side of [-1, 1]) expect(stepTarget(hit, side).y).toBeCloseTo(0.104);
  act.age = act.time;
  expect(closePose(me, open)!.height).toBeGreaterThan(0.8);
  me.moves.cancel();
  expect(closePose(me, open)).toBeUndefined();
});
