import { expect, test } from "bun:test";
import { Scene, Vector3 } from "three";
import { Crowd } from "../src/render/pack";
import type { Mood } from "../src/sim/brawl";
import type { Figure } from "../src/sim/pack";

const figure = (mood: Mood, age = 0.3): Figure => ({
  pos: new Vector3(1, 0, 2),
  facing: 1,
  mood,
  age,
});

test("all small monsters are drawn as one crowd, and only those that warn mark the ground", () => {
  const scene = new Scene();
  const crowd = new Crowd(scene);
  expect(scene.children.length).toBe(2);
  crowd.draw([]);
  expect(crowd.bodies.visible).toBe(false);
  const moods: Mood[] = [
    "rise",
    "wait",
    "drift",
    "windup",
    "attack",
    "recover",
    "stagger",
    "fall",
    "flee",
  ];
  crowd.draw([...moods.map((m) => figure(m)), figure("gone")]);
  expect(crowd.bodies.count).toBe(moods.length);
  expect(crowd.lanes.count).toBe(1);
  expect([...crowd.bodies.instanceMatrix.array].every(Number.isFinite)).toBe(true);
  crowd.bodies.geometry.computeBoundingBox();
  const size = crowd.bodies.geometry.boundingBox!.getSize(new Vector3());
  // Between knee and hip of the hunter, and wider than tall.
  expect(size.y).toBeGreaterThan(0.5);
  expect(size.y).toBeLessThan(1);
  expect(size.x).toBeGreaterThan(size.y);
});
