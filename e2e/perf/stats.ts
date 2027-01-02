import { Quality } from "../../src/render/quality";
import type { Frames, NewPrograms } from "./page";

export const BUDGET = 3.3;
const NOISE = 0.1;

export interface Spread {
  median: number;
  /** The slowest 1%: one in a hundred takes longer. */
  p99: number;
  max: number;
}

export function spread(values: number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)] ?? 0;
  return { median: at(0.5), p99: at(0.99), max: sorted.at(-1) ?? 0 };
}
export const median = (values: number[]) => spread(values).median;
export const apart = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-9, Math.min(a, b));

/** For every index, the fastest of the repeats. Other programs only ever add time. */
export const fastest = (runs: number[][]) =>
  runs[0].map((_, i) => Math.min(...runs.map((run) => run[i])));

export interface Times {
  /** Clock time per frame, drawn back to back in long blocks. */
  frame: Spread;
  /** The same in short blocks. */
  short: Spread;
  /** Rules on the frames that carry a step. */
  step: Spread;
  render: Spread;
  other: Spread;
  cpu: Spread;
}

function times(runs: Frames[]): Times {
  const of = (pick: (f: Frames) => number[]) => fastest(runs.map(pick));
  const rules = of((f) => f.rules);
  return {
    frame: spread(of((f) => f.blocks)),
    short: spread(of((f) => f.short)),
    step: spread(rules.filter((_, i) => runs[0].steps[i] > 0)),
    render: spread(of((f) => f.render)),
    other: spread(of((f) => f.cpu.map((c, i) => Math.max(0, c - f.rules[i] - f.render[i])))),
    cpu: spread(of((f) => f.cpu)),
  };
}

/** Feeds the frames to the game's own judge of a slow computer. */
export function wouldLighten(frames: number[]) {
  const scope = globalThis as { location?: unknown; document?: unknown };
  const before = { location: scope.location, document: scope.document };
  Object.assign(scope, {
    location: { search: "" },
    document: { createElement: () => ({ getContext: () => null }) },
  });
  try {
    const quality = new Quality();
    return frames.some((ms) => quality.frame(ms / 1000));
  } finally {
    Object.assign(scope, before);
  }
}

/** What happened in one frame, taken from the repeat in which it was fastest. */
function explain(runs: Frames[], frame: number) {
  const f = runs.reduce((a, b) => (b.cpu[frame] < a.cpu[frame] ? b : a));
  return {
    frame,
    cpu: f.cpu[frame],
    steps: f.steps[frame],
    rules: f.rules[frame],
    render: f.render[frame],
    other: Math.max(0, f.cpu[frame] - f.rules[frame] - f.render[frame]),
    shaders: f.programs.find((p) => p.frame === frame)?.added ?? 0,
    sent: f.sent[frame],
    made: f.made[frame],
  };
}

export function summarise(runs: Frames[]) {
  const all = times(runs);
  const odd = runs.filter((_, i) => i % 2 === 0);
  const even = runs.filter((_, i) => i % 2 === 1);
  // Halves of equal size, or the larger half would look faster by itself.
  const half = Math.min(odd.length, even.length);
  let halves: { odd: number; even: number; apart: number } | null = null;
  if (half > 0) {
    const a = times(odd.slice(0, half)).frame.median;
    const b = times(even.slice(0, half)).frame.median;
    halves = { odd: a, even: b, apart: apart(a, b) };
  }
  const first = runs[0];
  let differs = 0;
  for (let i = 0; i < first.cpu.length; i++)
    if (runs.some((r) => r.calls[i] !== first.calls[i] || r.triangles[i] !== first.triangles[i]))
      differs++;
  const cpu = fastest(runs.map((r) => r.cpu));
  const pace = fastest(runs.map((r) => r.pace));
  const programs: NewPrograms[] = [];
  for (const run of runs)
    for (const p of run.programs) if (!programs.some((q) => q.frame === p.frame)) programs.push(p);
  // Pauses that fall on another frame each time vanish from the fastest of the repeats.
  const raw = runs.flatMap((r) => r.cpu);
  const { p99, max } = spread(raw);
  return {
    times: all,
    inside: all.frame.max < BUDGET && all.cpu.max < BUDGET,
    raw: { p99, max, over: raw.filter((c) => c > BUDGET).length, frames: raw.length },
    slowest: [...cpu.keys()]
      .sort((a, b) => cpu[b] - cpu[a])
      .slice(0, 5)
      .map((i) => explain(runs, i)),
    halves,
    noise: !!halves && halves.apart > NOISE,
    differs,
    calls: Math.max(...first.calls),
    triangles: Math.max(...first.triangles),
    newPrograms: programs.sort((a, b) => a.frame - b.frame),
    lightens: wouldLighten(cpu.map((c, i) => Math.max(c, pace[i]))),
  };
}
export type Summary = ReturnType<typeof summarise>;
