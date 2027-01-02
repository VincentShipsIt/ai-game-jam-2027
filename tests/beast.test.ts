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
