import { expect, test } from "bun:test";
import { Box3, Vector3 } from "three";
import { BeastLook, SHAPE } from "../src/render/beast";
import { Duel } from "../src/sim/duel";

function look() {
  const s = new Duel(1).beast;
  s.pos.set(0, 0, 0);
  s.facing = 0;
  s.set("drift");
  const l = new BeastLook();
  l.draw(s, 1, 0);
  l.root.updateMatrixWorld(true);
  return { s, l };
}

test("the monster keeps its measures", () => {
  const { l } = look();
  const all = new Box3().setFromObject(l.root, true).getSize(new Vector3());
  expect(all.x).toBeCloseTo(SHAPE.log, 0);
  expect(Math.abs(all.z - SHAPE.long)).toBeLessThan(0.15);
  const bare = new Box3().setFromObject(l.bare, true);
  expect(bare.min.z).toBeCloseTo(-SHAPE.long / 2, 1);
});

test("without its log the other body shows", () => {
  const { s, l } = look();
  expect(l.isBare).toBe(false);
  l.logTaken = true;
  l.draw(s, 0.1, 0);
  expect(l.isBare).toBe(true);
  expect(l.laden.visible).toBe(false);
  l.logTaken = false;
  s.set("fall");
  s.isBroken = true;
  l.draw(s, 0.1, 0);
  expect(l.isBare).toBe(true);
});

test("the long end of the log points ahead in the step a sweep lands", () => {
  const d = new Duel(1);
  const s = d.beast;
  d.me.pos.set(0, 0, 0);
  s.pos.set(0, 0, -3);
  s.facing = 0;
  s.set("drift");
  d.provoke("sweep");
  const l = new BeastLook();
  let landed = false;
  for (let i = 0; i < 120 && !landed; i++) {
    d.step();
    l.draw(s, 1 / 60, d.time, d.gap);
    landed = d.events.some((e) => e.type === "land");
  }
  expect(landed).toBe(true);
  l.root.updateMatrixWorld(true);
  let end: Vector3 | null = null;
  l.root.traverse((o) => {
    if (o.position.x === SHAPE.left) end = o.getWorldPosition(new Vector3());
  });
  expect(Math.abs(end!.x)).toBeLessThan(0.3);
  expect(Math.abs(end!.z)).toBeLessThan(1.2);
});
