import { expect, test } from "bun:test";
import { Duel } from "../src/sim/duel";
import { createDuelBot, type Style } from "../src/sim/duel-bot";

function play(style: Style, seeds = 30) {
  let fell = 0;
  let won = 0;
  let seconds = 0;
  for (let s = 1; s <= seeds; s++) {
    const d = new Duel(s);
    const bot = createDuelBot(style, s);
    while (d.outcome === "fighting" && d.clock < 90) {
      d.send(0, bot(d));
      d.step();
    }
    if (d.outcome === "lost") fell++;
    if (d.outcome === "won") {
      won++;
      seconds += d.took;
    }
  }
  return { fell, won, seconds: seconds / Math.max(1, won) };
}

test("mixing pays, parrying is quickest, and only tapping loses", () => {
  const taps = play("taps");
  const dodges = play("dodges");
  const mixed = play("mixed");
  const parries = play("parries");
  expect(taps.fell > 15 || taps.seconds > 2 * mixed.seconds).toBe(true);
  for (const r of [mixed, parries]) {
    expect(r.won).toBeGreaterThan(24);
    expect(r.seconds).toBeGreaterThan(8);
    expect(r.seconds).toBeLessThan(15);
  }
  expect(parries.seconds).toBeLessThan(mixed.seconds);
  expect(mixed.seconds).toBeLessThan(dodges.seconds);
});
