import { expect, test } from "bun:test";
import { Hushbill } from "../src/sim/hushbill";
import { LANDS } from "../src/sim/round";
import { forThumbs, INTROS, TALK } from "../src/words";

test("every land has an introduction, and none says what taking or sparing a heart brings", () => {
  expect(INTROS).toHaveLength(LANDS.length);
  for (const intro of INTROS) expect(intro).not.toMatch(/\b(spare|take the heart|ally)\b/i);
});

test("a phone is never told to use a mouse", () => {
  expect(forThumbs("Hold left mouse, right mouse, Space, Shift. W to move")).toBe(
    "Hold Strike, Hook, Leap, Hold on. Push the left side to move",
  );
});

test("before Breakpalm nobody is taught to haul or wait", () => {
  expect(INTROS[0]).not.toMatch(/haul|wait|to tear|bait/i);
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
