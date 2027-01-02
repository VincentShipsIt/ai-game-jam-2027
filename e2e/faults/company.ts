// How often the hunters of the company are inside the drawn giant: bun run faults --company
import "./canvas";
import { Vector3 } from "three";
import { T } from "../../src/sim/tuning";
import { World } from "../../src/sim/world";
import { BODY, Body } from "./body";
import { LIMIT, seeded } from "./detect";
import { Drawn, hit, makeLook, NAMES, type Piece, toBox } from "./drawn";
import { player } from "./players";
import { table } from "./run";

/** Every so many steps the whole company is looked at. */
const EVERY = 6;

export interface Crowd {
  map: number;
  /** Looks at one hunter, and how many of them found that hunter inside. */
  looks: number;
  inside: number;
  /** Of those inside: deeper than half a metre, and inside a box of the rules. */
  deep: number;
  inBox: number;
  doing: Record<string, { looks: number; inside: number }>;
  parts: Record<string, number>;
}

export function watchCompany(map: number, seed: number, who: string, minutes: number): Crowd {
  return seeded(seed, () => {
    const world = new World(seed, map);
    const me = world.join()!;
    const g = world.giant;
    const drawn = new Drawn(g, (s) => makeLook(s, g), `map${map}`);
    const { company } = new Body(world).look;
    company.follow(world);
    const brain = player(who, map, seed);
    const out: Crowd = { map, looks: 0, inside: 0, deep: 0, inBox: 0, doing: {}, parts: {} };
    const low = new Vector3(),
      high = new Vector3(),
      mid = new Vector3(),
      up = new Vector3(),
      p = new Vector3(),
      spot = new Vector3();
    const h = hit(),
      h2 = hit();
    const half = BODY.height / 2 - BODY.radius;
    const most = Math.round((minutes * 60) / T.step);
    for (let s = 0; s < most && world.outcome === "fighting"; s++) {
      world.send(me.id, brain(world, me));
      world.step();
      for (const e of world.events) {
        if (e.type === "rip") drawn.rip(e.plate);
        if (e.type === "mend") drawn.mend(e.plate);
      }
      if (s % EVERY) continue;
      drawn.pose(T.step * EVERY, world.time);
      company.draw(world, me, me.pos, world.time);
      for (const f of world.fighters) {
        if (f.driver === "person" || !f.alive) continue;
        const doing = f.state === "tether" && f.pos.y > 0 ? "swing" : f.state;
        out.doing[doing] ??= { looks: 0, inside: 0 };
        const row = out.doing[doing];
        out.looks++;
        row.looks++;
        company.upOf(f.id, up);
        mid.copy(f.pos).y += BODY.height / 2;
        if (!drawn.distance(mid, BODY.radius + half, h).piece) continue;
        low.copy(mid).addScaledVector(up, -half);
        high.copy(mid).addScaledVector(up, half);
        let best = Infinity;
        let piece: Piece | null = null;
        for (let k = 0; k <= 4; k++) {
          p.lerpVectors(low, high, k / 4);
          drawn.distance(p, BODY.radius, h2, true);
          if (h2.piece && h2.d < best) {
            best = h2.d;
            piece = h2.piece;
            spot.copy(p);
          }
        }
        if (!piece || BODY.radius - best < LIMIT.hunter) continue;
        out.inside++;
        row.inside++;
        if (best < -0.5) out.deep++;
        if (
          g.parts.some((b) => toBox(b, spot) < 0) ||
          g.plates.some((b) => !b.broken && toBox(b.box, spot) < 0)
        )
          out.inBox++;
        const part = drawn.nameOf(piece, spot);
        out.parts[part] = (out.parts[part] ?? 0) + 1;
      }
    }
    return out;
  });
}

const share = (n: number, of: number) => `${((100 * n) / (of || 1)).toFixed(2)}%`;

export function showCompany(map: number, all: Crowd[]) {
  const sum = (k: "looks" | "inside" | "deep" | "inBox") => all.reduce((n, c) => n + c[k], 0);
  const looks = sum("looks");
  const doing: Crowd["doing"] = {};
  const parts: Crowd["parts"] = {};
  for (const c of all) {
    for (const [k, r] of Object.entries(c.doing)) {
      doing[k] ??= { looks: 0, inside: 0 };
      doing[k].looks += r.looks;
      doing[k].inside += r.inside;
    }
    for (const [k, n] of Object.entries(c.parts)) parts[k] = (parts[k] ?? 0) + n;
  }
  const top = Object.entries(parts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, n]) => `${k} ${n}`)
    .join(", ");
  return [
    `== ${NAMES[map]}: the company inside the drawn giant, ${all.length} hunts ==`,
    table(
      ["", "looks", "inside", "time"],
      [
        ["all", looks, sum("inside"), share(sum("inside"), looks)],
        ["  deeper than 0.5 m", "", sum("deep"), share(sum("deep"), looks)],
        ["  inside a box", "", sum("inBox"), share(sum("inBox"), looks)],
        ...Object.entries(doing).map(([k, r]) => [
          `  ${k}`,
          r.looks,
          r.inside,
          share(r.inside, r.looks),
        ]),
      ],
    ),
    `Parts: ${top || "none"}`,
  ].join("\n");
}
