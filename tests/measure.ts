/**
 * Plays twelve hunts against Breakpalm with the human-handed computer player and prints how the
 * fight feels in numbers. Not a test: run it with `bun tests/measure.ts`, before and after a change.
 */
import { MOVES } from "../src/sim/weapons";
import { alone, good, hunt, oneButton, type Player, SEEDS } from "./players";

const all = SEEDS.map((seed) => hunt(seed, good()));
for (const key of Object.keys(all[0].row) as (keyof (typeof all)[0]["row"])[]) {
  const values = all.map((r) => r.row[key]).sort((p, q) => p - q);
  const [low, middle, high] = [0, values.length >> 1, values.length - 1].map((i) =>
    values[i].toFixed(2),
  );
  console.log(key.padEnd(8), "middle", middle, " from", low, "to", high);
}
console.log(
  "per hunt",
  MOVES.map(
    (m) =>
      `${m} ${(all.reduce((sum, r) => sum + (r.used.get(m) ?? 0), 0) / all.length).toFixed(1)}`,
  ).join(", "),
);

const MOST = 240;
const best = alone(good());
const players: [string, () => Player, number][] = [
  ["good", good, best],
  ["holds", () => oneButton("hold"), alone(oneButton("hold", 0), MOST)],
  ["taps", () => oneButton("tap"), alone(oneButton("tap", 0), MOST)],
];
for (const [name, make, time] of players) {
  const rows = name === "good" ? all : SEEDS.map((seed) => hunt(seed, make(), 900));
  const won = rows.filter((r) => r.row.won).length;
  console.log(
    name.padEnd(8),
    `won ${won} of ${SEEDS.length},`,
    time >= MOST
      ? `one still plate not off after ${MOST} s`
      : `one still plate in ${time.toFixed(1)} s (${(time / best).toFixed(1)}x)`,
  );
}
