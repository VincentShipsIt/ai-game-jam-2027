/** The same twelve hunts with each weapon, side by side. `bun tests/measure.ts all`. */
import { T } from "../src/sim/tuning";
import { CUTTERS, MOVES, type WeaponId } from "../src/sim/weapons";
import { alone, good, hunt, oneButton, type Player, SEEDS } from "./players";

const MOST = 240;
const mid = (v: number[]) => [...v].sort((p, q) => p - q)[v.length >> 1] ?? Number.NaN;
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

export function compare(ids: WeaponId[]) {
  const base = ids.includes("knives") ? null : mid(SEEDS.map((s) => hunt(s, good()).row.length));
  let knives = base ?? 0;
  for (const id of ids) {
    const all = SEEDS.map((s) => hunt(s, good(), 400, id, true));
    const of = (k: keyof (typeof all)[0]["row"]) => all.map((r) => r.row[k]);
    const more = (k: keyof (typeof all)[0]["more"]) => all.map((r) => r.more[k]);
    const length = mid(of("length"));
    if (id === "knives") knives = length;
    const span = (v: number[]) =>
      `${mid(v).toFixed(1)} (${Math.min(...v).toFixed(1)} to ${Math.max(...v).toFixed(1)})`;
    console.log(`\n${CUTTERS[id].name}`);
    console.log(`  won                 ${of("won").reduce((s, x) => s + x, 0)} of ${SEEDS.length}`);
    console.log(
      `  length              ${span(of("length"))} s, ${(length / knives).toFixed(2)}x knives`,
    );
    console.log(`  first leg broken    ${span(more("knees"))} s`);
    console.log(`  first cut           ${span(of("first"))} s`);
    console.log(`  longest gap         ${span(of("gap"))} s`);
    console.log(`  nothing to attack   ${span(more("idle"))} s`);
    console.log(`  moves used          ${span(of("moves"))}`);
    console.log(`  longest run of one  ${span(more("run"))}`);
    console.log(`  hurt                ${mean(of("hurts")).toFixed(1)}`);
    console.log(`  biggest blow        ${span(more("biggest"))}`);
    if (id !== "knives")
      console.log(
        `  in time             ${mean(more("timed")).toFixed(1)}, great falls ${mean(more("great")).toFixed(1)}`,
      );
    console.log(
      `  per hunt            ${MOVES.map((m) => `${m} ${mean(all.map((r) => r.used.get(m) ?? 0)).toFixed(1)}`).join(", ")}`,
    );
    const best = alone(good(), MOST, 1, id);
    console.log(
      `  one still plate     ${best.toFixed(1)} s, cracked after ${alone(good(), MOST, T.stages[0], id).toFixed(1)} s`,
    );
    const others: [string, (only?: number) => Player][] = [
      ["holds", (o) => oneButton("hold", o)],
      ["charges", (o) => oneButton("charge", o)],
      ["taps", (o) => oneButton("tap", o)],
      ["taps+dodges", (o) => oneButton("tap", o, true)],
    ];
    for (const [name, make] of others) {
      const rows = SEEDS.map((s) => hunt(s, make(), 900, id).row).filter((r) => r.won);
      const t = alone(make(0), MOST, 1, id);
      console.log(
        `  ${name.padEnd(20)}won ${rows.length} of ${SEEDS.length}${rows.length ? ` in ${mid(rows.map((r) => r.length)).toFixed(0)} s` : ""}, one still plate ${t >= MOST ? `not off after ${MOST} s` : `in ${t.toFixed(1)} s (${(t / best).toFixed(1)}x)`}`,
      );
    }
  }
}
