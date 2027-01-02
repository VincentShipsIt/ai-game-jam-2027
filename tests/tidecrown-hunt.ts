/** Plays a hunt against Tidecrown and notes how it went, for the tests and for measuring. */
import { Vector3 } from "three";
import { Box } from "../src/sim/boxes";
import { GIANTS } from "../src/sim/round";
import { hungAt } from "../src/sim/route";
import { stageOf } from "../src/sim/stages";
import { Tidecrown } from "../src/sim/tidecrown";
import { createTidecrownBot } from "../src/sim/tidecrown-bot";
import { T } from "../src/sim/tuning";
import { World } from "../src/sim/world";
import type { Player } from "./players";

export const tidecrownWorld = (seed = 1, size: number = T.company.size) =>
  new World(seed, GIANTS.indexOf("hushbill"), size, new Tidecrown());

const l = new Vector3();
const waist = new Vector3();
const hung = new Box("hung", new Vector3());
/** How deep a point is inside any part or plate of the giant, loose plates where they hang. */
export function sunkIn(g: Tidecrown, p: Vector3) {
  let most = 0;
  const test = (b: Box) => {
    b.toLocal(p, l);
    most = Math.max(
      most,
      Math.min(b.half.x - Math.abs(l.x), b.half.y - Math.abs(l.y), b.half.z - Math.abs(l.z)),
    );
  };
  for (const b of g.parts) test(b);
  for (const q of g.plates) {
    if (q.broken) continue;
    if (stageOf(q) !== "loose") {
      test(q.box);
      continue;
    }
    hung.half.copy(q.box.half);
    hungAt(q, hung.pos, hung.quat);
    test(hung);
  }
  return most;
}

export function huntTidecrown(
  seed: number,
  player: Player = createTidecrownBot(),
  most = 400,
  watch?: (world: World, g: Tidecrown) => void,
) {
  const world = tidecrownWorld(seed);
  const me = world.join()!;
  const g = world.giant as Tidecrown;
  const row = {
    won: 0,
    length: 0,
    first: -1,
    gap: 0,
    hurts: 0,
    plates: 0,
    high: 0,
    falls: 0,
    inside: 0,
    crowd: 0,
    slide: 0,
  };
  const order: string[] = [];
  const stood = g.legs.map((leg) => ({ at: leg.foot.pos.clone(), yaw: leg.yaw, on: true }));
  let last = 0;
  let steps = 0;
  while (world.outcome === "fighting" && world.time < most) {
    world.send(me.id, player(world, me));
    world.step();
    steps++;
    for (const e of world.events) {
      if (e.type === "hurt" && e.who === me.id) row.hurts++;
      if (e.type === "knees") row.falls++;
      if (e.type === "rip") order.push(`${e.plate.name} ${world.time.toFixed(0)}`);
      if (e.type === "blow" && e.who === me.id && e.on === "armour") {
        if (row.first < 0) row.first = world.time;
        else row.gap = Math.max(row.gap, world.time - last);
        last = world.time;
      }
    }
    if (me.pos.y > g.hips.pos.y) row.high++;
    if (me.alive && sunkIn(g, me.pos) > 0.1) row.inside++;
    if (steps % 10 === 0)
      for (const f of world.fighters)
        if (f !== me && f.alive && sunkIn(g, waist.copy(f.pos).setY(f.pos.y + 1)) > 0.1)
          row.crowd++;
    for (const [i, leg] of g.legs.entries()) {
      const s = stood[i];
      const on = leg.swung < 0;
      if (on && s.on)
        row.slide = Math.max(row.slide, s.at.distanceTo(leg.foot.pos), Math.abs(s.yaw - leg.yaw));
      else if (on) {
        s.at.copy(leg.foot.pos);
        s.yaw = leg.yaw;
      }
      s.on = on;
    }
    watch?.(world, g);
  }
  row.won = world.outcome === "won" ? 1 : 0;
  row.length = world.time;
  row.plates = g.plates.filter((p) => p.broken).length;
  row.high /= Math.max(1, steps);
  return { row, order, world, g, me };
}
