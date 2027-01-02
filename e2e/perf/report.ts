import type { Counts } from "./page";
import { LONG, SHORT } from "./scenes";
import { BUDGET, type Spread, type Summary } from "./stats";

export interface Measured extends Summary, Counts {
  scene: string;
  about: string;
  build: string;
  size: string;
  seed: number;
  moment: string;
  at: number;
  company: number;
  repeats: number;
  busy: number;
  /** The same build measured a second time beside itself. */
  control?: { frame: number; apart: number };
  bytes?: number;
  gc?: { count: number; longest: number };
}
export interface Failed {
  scene: string;
  build: string;
  size: string;
  failed: string;
}
export type Row = Measured | Failed;
export interface Growth {
  giant: string;
  scene: string;
  build: string;
  steps: { times: number; row: Row }[];
}
export interface Load {
  cpu: number[];
  cores: number;
  card: number | null;
}
export interface Report {
  graphics: string;
  budget: number;
  repeats: number;
  builds: string[];
  before: Load;
  after: Load;
  seconds: number;
  waited: number;
  spent: Record<string, number>;
  rows: Row[];
  growth: Growth[];
  notes: string[];
}

export const isMeasured = (r: Row): r is Measured => !("failed" in r);
const ms = (n: number) => (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2));
const three = (s: Spread) => `${ms(s.median)} / ${ms(s.p99)} / ${ms(s.max)}`;
const two = (s: Spread) => `${ms(s.median)} / ${ms(s.max)}`;
const kilo = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : `${Math.round(n / 1e3)}k`);
const percent = (n: number) => `${(n * 100).toFixed(0)}%`;

function table(head: string[], rows: string[][]) {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r: string[]) =>
    r
      .map((c, i) => c.padEnd(widths[i]))
      .join("  ")
      .trimEnd();
  return [line(head), line(widths.map((w) => "-".repeat(w))), ...rows.map(line)].join("\n");
}

function marks(r: Measured) {
  const out: string[] = [];
  if (r.noise) out.push(`noise ${percent(r.halves?.apart ?? 0)}`);
  if (r.busy) out.push(`busy ${r.busy}/${r.repeats}`);
  if (r.differs) out.push(`replay differs (frames: ${r.differs})`);
  if (r.lightens) out.push("would lighten picture");
  if (r.newPrograms.length)
    out.push(`new shaders ${r.newPrograms.map((p) => `+${p.added}@${p.frame}`).join(" ")}`);
  return out.join(", ");
}
const control = (r: Measured) => (r.control ? percent(r.control.apart) : "");

const load = (l: Load) =>
  `${l.cpu.map((n) => n.toFixed(1)).join(" ")} on ${l.cores} cores` +
  (l.card === null ? "" : `, card ${l.card}% busy`);

export function print(r: Report, slow: boolean) {
  const many = r.builds.length > 1;
  const name = (row: Row) => (many ? `${row.scene} [${row.build}]` : row.scene);
  const done = r.rows.filter(isMeasured);
  const out = [
    `Graphics: ${r.graphics}`,
    `Load before: ${load(r.before)}`,
    `Load after:  ${load(r.after)}`,
    `Milliseconds. For each frame or block, the fastest of ${r.repeats} repeats.`,
    `"frame": clock time per frame over ${LONG} frames back to back, processor and card together. Slowest / typical block.`,
    `"${SHORT} frames": the same over ${SHORT} frames, in turns with the long blocks through the window. Includes the wait at the end of each block.`,
    `"processor": hunt.draw, median / slowest 1% / longest. Other columns: median / longest.`,
    `"raw": processor frames of all repeats together, with what other programs add. Slowest 1% / longest / frames over ${BUDGET} ms.`,
    `"budget": inside when the slowest block of ${LONG} and the longest processor frame are both under ${BUDGET} ms.`,
    '"control": gap between the same build measured twice.',
  ];
  for (const size of new Set(r.rows.map((row) => row.size))) {
    const here = r.rows.filter((row) => row.size === size);
    const good = here.filter(isMeasured);
    out.push("", size);
    if (good.length)
      out.push(
        table(
          [
            "scene",
            "frame",
            "budget",
            "control",
            `${SHORT} frames`,
            "processor",
            "raw",
            "rules/step",
            "draw calls",
            "other",
            "calls",
            "tris",
            "prog/geo/tex",
            "KB/frame",
            "GC n/max",
            "notes",
          ],
          good.map((g) => [
            name(g),
            `${ms(g.times.frame.max)} / ${ms(g.times.frame.median)}`,
            g.inside ? "inside" : "over",
            control(g),
            two(g.times.short),
            three(g.times.cpu),
            `${ms(g.raw.p99)} / ${ms(g.raw.max)} / ${g.raw.over}`,
            two(g.times.step),
            two(g.times.render),
            two(g.times.other),
            String(g.calls),
            kilo(g.triangles),
            `${g.programs}/${g.geometries}/${g.textures}`,
            g.bytes === undefined ? "" : (g.bytes / 1024).toFixed(0),
            g.gc ? `${g.gc.count}/${ms(g.gc.longest)}` : "",
            marks(g),
          ]),
        ),
      );
    for (const row of here) if (!isMeasured(row)) out.push(`${name(row)}: FAILED, ${row.failed}`);
    if (good.length && (slow || size === done[0]?.size)) {
      out.push("", slow ? "Slowest 5 frames:" : "Slowest frame (--slow shows 5):");
      for (const g of good)
        for (const f of g.slowest.slice(0, slow ? 5 : 1))
          out.push(
            `  ${name(g)} #${f.frame}: ${ms(f.cpu)} ms, ${f.steps ? "rule step" : "no rule step"}, ` +
              `rules ${ms(f.rules)} / draw calls ${ms(f.render)} / other ${ms(f.other)}, ` +
              `${f.shaders} new shaders, ${(f.sent / 1024).toFixed(0)} KB sent, ${f.made} new geometries or textures`,
          );
    }
  }
  if (r.growth.length) {
    out.push("", "Growth with the company (median / longest, and the median against 1x)");
    const rows: string[][] = [];
    const lost: string[] = [];
    for (const g of r.growth) {
      const base = g.steps[0].row;
      const b = isMeasured(base) ? base.times : undefined;
      for (const { times, row } of g.steps) {
        const label = g.scene === g.giant ? name(row) : `${g.giant}: ${name(row)}`;
        if (!isMeasured(row)) {
          lost.push(`${label} ${times}x: FAILED, ${row.failed}`);
          continue;
        }
        const cell = (k: keyof typeof row.times) =>
          two(row.times[k]) +
          (b && times > 1 && b[k].median > 0
            ? ` (${(row.times[k].median / b[k].median).toFixed(2)}x)`
            : "");
        rows.push([
          label,
          `${times}x`,
          String(row.company),
          cell("step"),
          cell("render"),
          cell("cpu"),
          cell("frame"),
          control(row),
          `${row.calls} / ${kilo(row.triangles)}`,
          marks(row),
        ]);
      }
    }
    out.push(
      table(
        [
          "scene",
          "size",
          "company",
          "rules/step",
          "draw calls",
          "processor",
          "frame",
          "control",
          "calls / tris",
          "notes",
        ],
        rows,
      ),
      ...lost,
    );
  }
  const first = done.filter((d) => d.size === done[0]?.size);
  if (first.length) {
    out.push("", "Moments measured:");
    for (const d of first)
      out.push(`  ${name(d)}: ${d.about}; ${d.moment}, at ${d.at.toFixed(1)} s, seed ${d.seed}`);
  }
  out.push("", ...r.notes);
  out.push(
    `Took ${Math.round(r.seconds)} s, of which ${Math.round(r.waited)} s waiting for a quiet card.`,
  );
  out.push(
    `Spent on: ${Object.entries(r.spent)
      .map(([part, s]) => `${part} ${Math.round(s)} s`)
      .join(", ")}.`,
  );
  console.log(out.join("\n"));
}
