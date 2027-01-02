import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";
import { Bulk, type Flight, oneByOne } from "./flight";

const STEPS = 900;
for (const map of [0, 1, 2])
  for (const count of [200, 800]) {
    const run = (make: (n: number, parts: any) => Flight) => {
      const best = new Float64Array(STEPS).fill(1e9),
        out = new Float64Array(count * 9);
      let parts = 0;
      for (let r = 0; r < 4; r++) {
        const w = new World(1, map, 8),
          ps = [...(w.giant.parts as Iterable<any>)];
        parts = ps.length;
        for (let i = 0; i < 1500; i++) w.step(); // the giant is walking by now
        const f = make(count, ps);
        for (let i = 0; i < STEPS; i++) {
          w.step();
          const t = performance.now();
          f.step(0, T.step);
          best[i] = Math.min(best[i], performance.now() - t);
          if (i === 300 && r === 0) f.read(out);
        }
      }
      const v = [...best.slice(60)].sort((a, b) => a - b),
        p = (k: number) => v[Math.min(v.length - 1, Math.floor(v.length * k))].toFixed(3);
      return { text: `median ${p(0.5)} slowest1% ${p(0.99)} longest ${p(1)}`, out, parts };
    };
    const a = run(oneByOne),
      b = run((n, p) => new Bulk(n, p));
    let gap = 0,
      high = 0,
      fast = 0;
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 3; k++)
        gap = Math.max(gap, Math.abs(a.out[i * 9 + k] - b.out[i * 9 + k]));
      if (b.out[i * 9 + 1] > 5) high++;
      fast += Math.hypot(b.out[i * 9 + 3], b.out[i * 9 + 4], b.out[i * 9 + 5]) / count;
    }
    console.log(
      `map ${map}, ${count} flying, ${a.parts} parts\n  one by one: ${a.text} ms\n  in bulk:    ${b.text} ms   (largest difference after 5 s ${gap.toExponential(1)} m, ${high} above 5 m, mean speed ${fast.toFixed(0)} m/s)`,
    );
  }
