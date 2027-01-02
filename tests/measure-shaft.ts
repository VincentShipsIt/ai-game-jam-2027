/**
 * Plays the salt shaft on twelve seeds with human hands and prints how it went. Not a test: run
 * `bun tests/measure-shaft.ts`. `good`, `tap`, `hold`, `heave` or `view` picks one part.
 */
import { MOVES } from "../src/sim/weapons";
import { type Climber, climb, good, oneButton, SEEDS, watch } from "./climbers";

const only = process.argv[2];
const wants = (part: string) => !only || only === part;
const spread = (values: number[]) => {
  const v = [...values].sort((p, q) => p - q);
  return `middle ${v[v.length >> 1].toFixed(2)}  from ${v[0].toFixed(2)} to ${v[v.length - 1].toFixed(2)}`;
};

if (wants("good")) {
  const all = SEEDS.map((seed) => climb(seed, good()));
  for (const key of Object.keys(all[0].row) as (keyof (typeof all)[0]["row"])[])
    console.log(key.padEnd(8), spread(all.map((r) => r.row[key])));
  console.log(
    "per run ",
    MOVES.map(
      (m) => `${m} ${(all.reduce((s, r) => s + (r.used.get(m) ?? 0), 0) / all.length).toFixed(1)}`,
    ).join(", "),
  );
}

const MOST = 400;
for (const how of ["tap", "hold", "heave"] as const) {
  if (!wants(how)) continue;
  const make = (): Climber => oneButton(how);
  // With the lives a company has, and with a single life.
  const many = SEEDS.map((seed) => climb(seed, make(), MOST, 120).row);
  const one = SEEDS.map((seed) => climb(seed, make(), MOST, 1).row);
  const won = many.filter((r) => r.won);
  console.log(
    `${how.padEnd(8)} one life: won ${one.filter((r) => r.won).length} of 12, guards left ${spread(one.map((r) => r.left))}`,
  );
  console.log(
    `${"".padEnd(8)} 120 lives: won ${won.length} of 12 in ${MOST} s` +
      (won.length ? `, seconds ${spread(won.map((r) => r.length))}` : "") +
      `, lives lost ${spread(many.map((r) => r.fallen))}`,
  );
}
if (wants("good")) {
  const one = SEEDS.map((seed) => climb(seed, good(), MOST, 1).row);
  console.log(`good     one life: won ${one.filter((r) => r.won).length} of 12`);
}
if (wants("view"))
  for (const aim of [false, true]) {
    const v = SEEDS.map((seed) => watch(seed, aim));
    const mean = (of: keyof (typeof v)[0]) =>
      (v.reduce((s, x) => s + x[of], 0) / v.length).toFixed(3);
    console.log(
      `view ${aim ? "aimed " : "alone "} hunter ${spread(v.map((x) => x.seen))}; mean ${mean("seen")}`,
    );
    console.log(
      `           with guard ${spread(v.map((x) => x.both))}; mean ${mean("both")}; looking steeply down ${mean("down")}; lens in stone ${mean("inStone")}`,
    );
  }
