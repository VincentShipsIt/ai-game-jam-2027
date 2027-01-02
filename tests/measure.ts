/**
 * Plays twelve hunts against Breakpalm with the human-handed computer player and prints how the
 * fight feels in numbers. `first` counts from the start of the hunt, `taps` is the longest row of
 * quick blows. Not a test: run it with `bun tests/measure.ts`, before and after a change.
 * `bun tests/measure.ts sword` measures another weapon, `all` sets every weapon side by side.
 * Those also count the longest time with nothing to attack: no plate that a blow, a cut in flight,
 * a fall or the cable already in it could reach. Time spent climbing away by choice is left out.
 */
import { T } from "../src/sim/tuning";
import { CUTTERS, MOVES, type Move, type WeaponId } from "../src/sim/weapons";
import { compare } from "./compare";
import { alone, good, hunt, oneButton, type Player, SEEDS } from "./players";

const which = process.argv[2];
if (which) {
  const ids = Object.keys(CUTTERS) as WeaponId[];
  compare(which === "all" ? ids : ids.filter((id) => id === which));
  process.exit(0);
}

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
const count = (moves: readonly Move[]) =>
  all.reduce((sum, r) => sum + moves.reduce((n, m) => n + (r.used.get(m) ?? 0), 0), 0);
const share = (moves: readonly Move[]) => `${Math.round((100 * count(moves)) / count(MOVES))}%`;
console.log(
  "share   ",
  `quick taps ${share(["quick"])}, cuts in flight ${share(["pass", "dive", "counter"])} (pass, dive, counter)`,
);

const best = alone(good());
console.log(
  "crack   ",
  `whole armour of a leg cracks in ${alone(good(), MOST, T.stages[0]).toFixed(1)} s`,
);
const players: [string, () => Player, number][] = [
  ["good", good, best],
  ["holds", () => oneButton("hold"), alone(oneButton("hold", 0), MOST)],
  ["taps", () => oneButton("tap"), alone(oneButton("tap", 0), MOST)],
  ["taps+dodges", () => oneButton("tap", null, true), alone(oneButton("tap", 0, true), MOST)],
];
for (const [name, make, time] of players) {
  const rows = name === "good" ? all : SEEDS.map((seed) => hunt(seed, make(), 900));
  const won = rows.filter((r) => r.row.won).length;
  const times = rows
    .filter((r) => r.row.won)
    .map((r) => r.row.length)
    .sort((p, q) => p - q);
  const took = times.length ? ` in ${times[times.length >> 1].toFixed(0)} s` : "";
  console.log(
    name.padEnd(11),
    `won ${won} of ${SEEDS.length}${took},`,
    time >= MOST
      ? `one still plate not off after ${MOST} s`
      : `one still plate in ${time.toFixed(1)} s (${(time / best).toFixed(1)}x)`,
  );
}
