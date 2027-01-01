import { expect, test } from "bun:test";
import { Hushbill } from "../src/sim/hushbill";
import { LANDS } from "../src/sim/round";
import { INTROS, LINES, lineFor, TALK } from "../src/words";

const all = (land: number, isPhone: boolean) =>
  LINES.map((_, i) => lineFor(land, isPhone, i / LINES.length));

test("every land has an introduction, and the last one promises no ally", () => {
  expect(INTROS).toHaveLength(LANDS.length);
  expect(all(0, false).join()).toContain("ally");
  expect(all(LANDS.length - 1, false).join()).not.toContain("ally");
  expect(lineFor(2, false, 0.9999)).toBeTruthy();
});

test("a phone is never told to use a mouse", () => {
  expect(all(0, false).join()).toContain("right mouse");
  expect(all(0, true).join()).not.toContain("mouse");
});

test("Hushbill breathes as Nera counts it: whistle, gulps, hush, stab and steps in fifteen seconds", () => {
  const says = TALK.find((t) => t.who === "Nera Sluice")!.says;
  expect(says).toContain("fifteen beats");
  const g = new Hushbill();
  const parts: string[] = [];
  const whistles: number[] = [];
  let gulps = 0;
  let steps = 0;
  for (let i = 0; i < 60 * 60 && whistles.length < 2; i++) {
    const was = g.breath;
    g.step(1 / 60);
    if (whistles.length === 1)
      for (const e of g.events) {
        if (e.type === "breath" && e.part === "gulp") gulps++;
        if (e.type === "impact" && e.kind === "step") steps++;
      }
    if (g.breath === was) continue;
    if (g.breath === "whistle") whistles.push(i / 60);
    if (whistles.length === 1) parts.push(g.breath);
  }
  expect(parts).toEqual(["whistle", "in", "hush", "stab", "out"]);
  expect([gulps, steps]).toEqual([3, 3]);
  expect(Math.round(whistles[1] - whistles[0])).toBe(15);
});
