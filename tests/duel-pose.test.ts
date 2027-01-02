import { expect, test } from "bun:test";
import { Vector3 } from "three";
import { closePose, defend, stepTarget } from "../src/render/look/rig/duel";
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
    [1, 1, "next"],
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
