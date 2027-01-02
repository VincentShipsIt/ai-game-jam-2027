import { expect, test } from "bun:test";
import { Box3, Line3, MeshBasicMaterial, Vector3 } from "three";
import { Belt, clearOf, heldModel, sheath } from "../src/render/look/held";
import { CHAIN, STROKES, strokeOf, takesPart } from "../src/render/look/strokes";

const material = new MeshBasicMaterial();

test("the ring runs round the belt to the side of the hook, and the winch stays put", () => {
  const belt = new Belt(material);
  belt.group.position.set(5, 10, -3);
  belt.group.rotation.y = 0.7;
  belt.group.updateMatrixWorld(true);
  const winch = belt.drum.getWorldPosition(new Vector3());
  for (let i = 0; i < 16; i++) {
    const turn = (i / 16) * Math.PI * 2;
    const hook = new Vector3(Math.sin(turn) * 20, 15, Math.cos(turn) * 20).add(belt.group.position);
    belt.follow(hook, 1 / 60);
    belt.group.updateMatrixWorld(true);
    const ring = belt.ring.getWorldPosition(new Vector3());
    const out = ring.clone().sub(belt.group.position).setY(0).normalize();
    const way = hook.clone().sub(belt.group.position).setY(0).normalize();
    expect(out.dot(way)).toBeGreaterThan(0.99);
    expect(belt.drum.getWorldPosition(new Vector3()).distanceTo(winch)).toBeLessThan(1e-9);
  }
});

test("a weapon is moved out of the way of the cable", () => {
  const from = new Vector3(0.4, 0, 0);
  const way = new Vector3(0.5, 1, 0).normalize();
  const cable = new Line3(from, from.clone().addScaledVector(way, 10));
  const hand = new Vector3(0.6, 0.4, 0);
  const to = new Vector3(0.5, 1, 0.1).normalize();
  clearOf(from, way, hand, to, 1.6);
  const near = (p: Vector3) => cable.closestPointToPoint(p, true, new Vector3()).distanceTo(p);
  expect(near(hand)).toBeGreaterThan(0.4);
  expect(near(hand.clone().addScaledVector(to, 1.6))).toBeGreaterThan(0.3);
});

test("a model has its grip at the origin, and its length is read from it", () => {
  const { mesh, tip } = heldModel("knives", material);
  const box = new Box3().setFromObject(mesh);
  expect(box.min.y).toBeLessThanOrEqual(0);
  expect(box.min.y).toBeGreaterThan(-0.5);
  expect(tip.y).toBeCloseTo(box.max.y);
});

test("every stroke works with one hand or with two", () => {
  for (const stroke of [...CHAIN, ...Object.values(STROKES)]) {
    expect(takesPart(stroke, 0, 1)).toBe(true);
    expect(takesPart(stroke, 0, 2) || takesPart(stroke, 1, 2)).toBe(true);
  }
  expect(new Set([0, 1, 2, 3].map((i) => strokeOf("quick", i, 4))).size).toBe(4);
});

test("the winch sits on the left hip", () => {
  const belt = new Belt(material);
  belt.group.updateMatrixWorld(true);
  // The hunter faces +z, so left is +x.
  expect(belt.drum.getWorldPosition(new Vector3()).x).toBeGreaterThan(0.1);
});

test("a sheath covers the blade and leaves the grip free", () => {
  const { mesh } = heldModel("knives", material);
  const blade = new Box3().setFromObject(mesh);
  const cover = new Box3().setFromObject(sheath(material, mesh));
  expect(cover.min.y).toBeGreaterThan(0);
  expect(cover.max.y).toBeGreaterThanOrEqual(blade.max.y);
  expect(cover.min.z).toBeLessThanOrEqual(blade.min.z);
});
