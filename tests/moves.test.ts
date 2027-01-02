import { expect, test } from "bun:test";
import { type Act, Moves, type Stance } from "../src/sim/moves";
import {
  type Armour,
  BITE,
  bite,
  canWrench,
  feelOf,
  hangOff,
  mark,
  stageOf,
  WORN,
  within,
} from "../src/sim/stages";
import { T } from "../src/sim/tuning";
import { CUTTERS, type Cutter } from "../src/sim/weapons";

const W = CUTTERS.knives;
const firm: Stance = {
  footing: "firm",
  speed: 0,
  canDive: false,
  canRise: false,
  canWrench: false,
  isComing: false,
  canSweep: false,
  isAcross: false,
  canArrive: false,
};
const air: Stance = { ...firm, footing: "air", speed: 10, canRise: true };
const fast: Stance = { ...air, speed: 40, canRise: false };

/** Hands on the buttons, without a world around them. */
function hands(cutter: Cutter = W) {
  const moves = new Moves();
  moves.cutter = cutter;
  const landed: Act[] = [];
  const begun: Act[] = [];
  const run = (seconds: number, strike = false, s = firm, leap = false) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds * 60)); i++) {
      const hit = moves.step(strike, leap && i === 0, s, T.step);
      if (moves.started) begun.push(moves.started);
      if (hit) landed.push(hit);
    }
  };
  const tap = (s = firm, hold = 0.05) => {
    run(hold, true, s);
    run(T.step, false, s);
  };
  return { moves, landed, begun, run, tap };
}

test("each tap is one blow of the chain, the last is the biggest, and a pause starts over", () => {
  const { landed, run, tap } = hands();
  for (const blow of W.chain) {
    tap();
    run(blow.time);
  }
  expect(landed.map((a) => a.index)).toEqual(W.chain.map((_, i) => i));
  expect(landed.at(-1)!.cut).toBeGreaterThan(landed[0].cut * 1.5);
  tap();
  run(0.3);
  run(W.window + 0.1);
  tap();
  run(0.3);
  expect(landed.at(-1)!.index).toBe(0);
});

test("a tap during a blow is kept for the next one", () => {
  const { landed, run, tap } = hands();
  tap();
  tap();
  run(0.8);
  expect(landed.map((a) => a.index)).toEqual([0, 1]);
});

test("holding strikes nothing until let go, and a longer hold cuts deeper up to the full wind-up", () => {
  const held = (seconds: number) => {
    const { landed, run, tap, moves } = hands();
    run(seconds, true);
    expect(landed).toHaveLength(0);
    expect(moves.charge).toBeGreaterThan(0);
    tap(firm, T.step);
    run(0.5);
    expect(landed.map((a) => a.move)).toEqual(["heavy"]);
    return landed[0].cut;
  };
  expect(held(0.5)).toBeGreaterThan(held(0.3));
  expect(held(0.8)).toBeCloseTo(W.heavy.cut);
  expect(held(5)).toBeCloseTo(W.heavy.cut);
});

test("a tap in fast flight brings the edge out for a while, and speed cuts deeper", () => {
  const { moves, run, tap, begun } = hands();
  tap(fast);
  expect(moves.isOut).toBe(true);
  run(W.pass.open / 2, false, fast);
  expect(moves.isOut).toBe(true);
  run(W.pass.open, false, fast);
  expect(moves.isOut).toBe(false);
  expect(begun).toHaveLength(0);
  const slow = new Moves().passCut(20);
  expect(new Moves().passCut(40)).toBeCloseTo(slow * 2);
});

test("holding while falling is a dive, and height makes it harder", () => {
  const dive = (drop: number) => {
    const { moves, run } = hands();
    run(0.4, true, { ...air, canDive: true });
    expect(moves.act?.move).toBe("dive");
    expect(moves.act?.isCarried).toBe(true);
    return moves.arrive(drop)!.cut;
  };
  expect(dive(30)).toBeGreaterThan(dive(5) * 1.5);
});

test("a strike right after a leap rises, a late one does not", () => {
  for (const [wait, move] of [
    [0.1, "rise"],
    [T.moves.rise + 0.2, "quick"],
  ] as const) {
    const { moves, run, tap, begun } = hands();
    moves.leapt(true);
    run(wait, false, air);
    tap(air);
    expect(begun[0].move).toBe(move);
  }
});

test("holding on through a rising cut dives from the top", () => {
  const { moves, run } = hands();
  moves.leapt(true);
  run(0.3, true, air);
  expect(moves.act?.move).toBe("rise");
  moves.cancel();
  moves.follow();
  run(T.step, true, air);
  expect(moves.act?.move).toBe("dive");
});

test("out of a dodge comes an answer, stronger when a blow just missed", () => {
  const answer = (missed: boolean) => {
    const { moves, run, tap } = hands();
    moves.leapt(false);
    if (missed) moves.missed();
    run(0.2);
    tap();
    expect(moves.act?.move).toBe("counter");
    return moves.act!.cut;
  };
  expect(answer(true)).toBeCloseTo(answer(false) * W.counter.close);
});

test("an answer pressed before the blow has missed waits for it", () => {
  const { moves, tap, run } = hands();
  moves.leapt(true, true);
  const coming = { ...air, isComing: true };
  tap(coming);
  run(0.3, false, coming);
  expect(moves.act).toBeNull();
  moves.missed();
  run(T.step, false, air);
  expect(moves.act?.move).toBe("counter");
  expect(moves.act?.isClose).toBe(true);
});

test("a leap with the cable in something loose wrenches", () => {
  const { moves, run } = hands();
  run(T.step, false, firm, true);
  expect(moves.act).toBeNull();
  run(T.step, false, { ...firm, canWrench: true }, true);
  expect(moves.act?.move).toBe("wrench");
});

test("leaping or hooking ends a blow and a wind-up at once", () => {
  const { moves, run, tap, landed } = hands();
  tap();
  moves.leapt(true);
  run(0.5, false, air);
  expect(landed).toHaveLength(0);
  run(0.5, true);
  moves.cancel();
  run(0.5, true);
  expect(moves.charge).toBe(0);
  run(0.5);
  expect(landed).toHaveLength(0);
});

test("mixing moves cuts deeper than repeating one", () => {
  const { moves, run, tap } = hands();
  tap();
  run(0.4);
  run(1, true);
  run(T.step);
  expect(moves.act!.cut).toBeCloseTo(W.heavy.cut * T.moves.mixed);
});

test("another weapon is only other numbers", () => {
  const big: Cutter = {
    ...W,
    hands: ["right"],
    chain: [{ cut: 20, lands: 0.3, time: 0.9, weight: 1 }],
  };
  const { landed, run, tap } = hands(big);
  tap();
  run(0.2);
  expect(landed).toHaveLength(0);
  run(0.2);
  expect(landed[0].cut).toBe(20);
});

const armour = (share: number) => ({ tear: share * 100, toughness: 100, broken: share >= 1 });

test("armour goes whole, cracked, loose, gone, and back if it is mended", () => {
  const [cracks, loosens] = T.stages;
  expect([0, cracks, loosens, 1].map((s) => stageOf(armour(s)))).toEqual([...WORN, "gone"]);
  expect(within(armour(cracks / 2))).toBeCloseTo(0.5);
  const a = armour(1);
  a.broken = false;
  a.tear = 0;
  expect(stageOf(a)).toBe("whole");
  expect(canWrench(armour(cracks))).toBe(false);
  expect(canWrench(armour(loosens))).toBe(true);
});

test("every state has a move that bites deep and one that glances off but still cuts", () => {
  const [cracks, loosens] = T.stages;
  const [whole, cracked, loose] = [0.1, cracks + 0.01, loosens + 0.01].map(armour);
  for (const m of ["quick", "arrive", "pass"] as const) expect(feelOf(bite(whole, m))).toBe("deep");
  expect(feelOf(bite(whole, "heavy"))).toBe("dull");
  for (const m of ["heavy", "dive"] as const) expect(feelOf(bite(cracked, m))).toBe("deep");
  expect(feelOf(bite(cracked, "quick"))).toBe("dull");
  expect(feelOf(bite(loose, "rise"))).toBe("deep");
  for (const a of [whole, cracked, loose]) {
    expect(feelOf(bite(a, "pass"))).not.toBe("dull");
    for (const m of Object.keys(BITE) as (keyof typeof BITE)[])
      expect(bite(a, m)).toBeGreaterThan(0);
  }
});

test("only the last blow of a chain opens a seam, and any other move closes it", () => {
  const { landed, run, tap } = hands();
  const a: Armour = armour(0.1);
  for (const blow of W.chain) {
    tap();
    run(blow.time);
  }
  expect(landed.map((l) => l.isFinish)).toEqual(W.chain.map((_, i) => i === W.chain.length - 1));
  mark(a, "quick", false);
  expect(a.seam).toBeFalsy();
  mark(a, "quick", true);
  mark(a, "quick", false);
  expect(a.seam).toBe(true);
  expect(bite(a, "quick")).toBe(BITE.quick[0]);
  expect(bite(a, "pass")).toBeCloseTo(BITE.pass[0] * T.moves.seam);
  mark(a, "pass", false);
  expect(bite(a, "pass")).toBe(BITE.pass[0]);
});

test("a tap in the air near a target sweeps past it, and holding there still dives", () => {
  const near = { ...air, canSweep: true, canDive: true };
  const { moves, run, tap } = hands();
  tap(near);
  expect(moves.act?.move).toBe("pass");
  expect(moves.act?.isCarried).toBe(true);
  // A second tap on the way is kept for the next sweep.
  tap(near);
  const first = moves.act!.id;
  moves.arrive();
  run(0.5, false, near);
  expect(moves.act?.move).toBe("pass");
  expect(moves.act!.id).not.toBe(first);
  moves.cancel();
  run(0.4, true, near);
  expect(moves.act?.move).toBe("dive");
  for (const [isAcross, move] of [
    [true, "pass"],
    [false, "rise"],
  ] as const) {
    const h = hands();
    h.moves.leapt(true);
    h.tap({ ...near, isAcross });
    expect(h.begun[0].move).toBe(move);
  }
});

test("what is asked for on the way in waits for the arrival, and is forgotten without one", () => {
  const pulled: Stance = { ...firm, footing: "pulled", speed: 60, canArrive: true };
  const { moves, run, tap, begun } = hands();
  tap(pulled);
  run(0.5, false, pulled);
  expect(moves.isDrawn).toBe(true);
  expect(begun).toHaveLength(0);
  expect(moves.arriveCut()).toBeGreaterThan(30 * W.arrive.perMetre * 0.95);
  moves.fetch();
  tap(pulled);
  expect(moves.isDrawn).toBe(false);
  expect(moves.kick()?.move).toBe("wrench");
  expect(moves.kick()).toBeNull();
  moves.fetch();
  run(T.step, false, air);
  expect(moves.kick()).toBeNull();
});

test("only loose armour hangs off, furthest at its top", () => {
  const loose = armour(T.stages[1] + 0.01);
  expect(hangOff(armour(T.stages[0] + 0.01), 1, 10, false)).toBe(0);
  expect(hangOff(loose, -1, 10, false)).toBe(0);
  expect(hangOff(loose, 1, 10, false)).toBeGreaterThan(hangOff(loose, 0, 10, false));
  expect(hangOff(loose, 0, 10, true)).toBeGreaterThan(1);
});
