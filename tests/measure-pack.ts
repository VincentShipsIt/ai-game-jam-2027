/**
 * Plays the small monsters on the shore on twelve seeds for each giant: the fight with the first
 * group, and whole hunts with and without taking the wood. Not a test: `bun tests/measure-pack.ts`.
 * `bun tests/measure-pack.ts 1` measures one giant only.
 */
import { LANDS } from "../src/sim/round";
import { onlyTaps, type Player, runsPast, skirmish, takesWood, wholeHunt } from "./pack-players";
import { SEEDS } from "./players";

const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
const middle = (v: number[]) => [...v].sort((p, q) => p - q)[v.length >> 1] ?? 0;
const n = (x: number) => x.toFixed(1);

const only = process.argv[2];
for (const [map, name] of LANDS.entries()) {
  if (only !== undefined && Number(only) !== map) continue;
  console.log(`\n${name}`);
  const players: [string, () => Player][] = [
    ["good", () => takesWood(map)],
    ["only taps", () => onlyTaps()],
    ["taps, stands", () => onlyTaps(true)],
  ];
  for (const [who, make] of players) {
    const all = SEEDS.map((seed) => skirmish(seed, map, make()));
    const used = new Map<string, number>();
    for (const r of all) for (const [m, k] of r.used) used.set(m, (used.get(m) ?? 0) + k);
    console.log(
      `  ${who.padEnd(13)} ${n(mean(all.map((r) => r.time)))} s,`,
      `felled ${n(mean(all.map((r) => r.felled)))} of ${n(mean(all.map((r) => r.size)))},`,
      `hit ${n(mean(all.map((r) => r.hurts)))} times for ${n(mean(all.map((r) => r.damage)))},`,
      `at most ${Math.max(...all.map((r) => r.attackers))} attack at once |`,
      [...used].map(([m, k]) => `${m} ${n(k / all.length)}`).join(", "),
    );
  }
  const before = SEEDS.map((seed) => wholeHunt(seed, map, runsPast(map), false));
  const past = SEEDS.map((seed) => wholeHunt(seed, map, runsPast(map)));
  const wood = SEEDS.map((seed) => wholeHunt(seed, map, takesWood(map)));
  for (const [who, all] of [
    ["without them", before],
    ["runs past", past],
    ["takes wood", wood],
  ] as const) {
    const won = all.filter((r) => r.won).map((r) => r.time);
    const more = all.flatMap((r, i) => (r.won && before[i].won ? [r.time - before[i].time] : []));
    console.log(
      `  ${who.padEnd(13)} won ${won.length} of ${all.length}, middle ${n(middle(won))} s, mean ${n(mean(won))} s,`,
      `change mean ${n(mean(more))} s, middle ${n(middle(more))} s,`,
      `felled ${n(mean(all.map((r) => r.felled)))}, woke them in ${all.filter((r) => r.woke).length}`,
    );
  }
  console.log(
    "  seconds      ",
    SEEDS.map((s, i) => `${s}: ${n(before[i].time)}/${n(past[i].time)}/${n(wood[i].time)}`).join(
      "  ",
    ),
  );
}
