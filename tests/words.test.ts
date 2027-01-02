import { expect, test } from "bun:test";
import { Hushbill } from "../src/sim/hushbill";
import { LANDS } from "../src/sim/round";
import { forThumbs, INTROS, LINES, lineFor, TALK } from "../src/words";

const all = (land: number, isPhone: boolean) =>
  LINES.map((_, i) => lineFor(land, isPhone, i / LINES.length));

test("every land has an introduction, and no line says what taking or sparing a heart brings", () => {
  expect(INTROS).toHaveLength(LANDS.length);
  for (const land of LANDS.keys()) {
    expect(`${all(land, false).join()} ${INTROS[land]}`).not.toMatch(
      /\b(spare|take the heart|ally)\b/i,
    );
  }
  expect(lineFor(2, false, 0.9999)).toBeTruthy();
});

test("a phone is never told to use a mouse", () => {
  for (const land of [0, 1]) {
    expect(all(land, false).join()).toContain("right mouse");
    expect(all(land, true).join()).not.toContain("mouse");
  }
  expect(forThumbs("Hold left mouse, right mouse, Space, Shift. W to move")).toBe(
    "Hold Strike, Hook, Leap, Hold on. Push the left side to move",
  );
});

test("before Breakpalm nobody is taught to haul or wait, and the other giants keep their lines", () => {
  const first = `${all(0, false).join()} ${INTROS[0]}`;
  expect(first).not.toMatch(/haul|wait|to tear|bait/i);
  expect(first).toContain("heavy blow");
  for (const land of [1, 2]) {
    expect(all(land, false).join()).toContain("haul with left mouse");
    expect(all(land, false).join()).not.toContain("heavy blow");
  }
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
