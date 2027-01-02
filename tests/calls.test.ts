import { expect, test } from "bun:test";
import { createBot } from "../src/sim/bot";
import { createHushbillBot } from "../src/sim/hushbill-bot";
import { createKeelpickerBot } from "../src/sim/keelpicker-bot";
import { World } from "../src/sim/world";

const BOTS = [() => createBot(), () => createKeelpickerBot(), createHushbillBot];
const count = (list: readonly string[], what: string) => list.filter((e) => e === what).length;

for (const [map, make] of BOTS.entries())
  test(`what giant ${map} calls out in a hunt arrives once`, () => {
    const world = new World(1, map);
    const me = world.join()!;
    const { giant } = world;
    const bot = make();
    const called: string[] = [];
    const heard: string[] = [];
    // Everything a giant says goes through its list, whoever made it speak.
    const listen = (list: typeof giant.events) => {
      const push = list.push.bind(list);
      list.push = (...all) => {
        for (const e of all)
          called.push(e.type === "breath" ? e.part : e.type === "fall" ? "knees" : e.type);
        return push(...all);
      };
      return list;
    };
    let now = listen([]);
    Object.defineProperty(giant, "events", {
      get: () => now,
      set: (list) => {
        now = listen(list);
      },
    });
    while (world.outcome === "fighting" && world.time < 240) {
      world.send(me.id, bot(world, me));
      world.step();
      for (const e of world.events) heard.push(e.type === "breath" ? e.part : e.type);
    }
    for (const what of ["roar", "knees", "whistle", "gulp", "hush", "mend", "warn", "slap"])
      expect([what, count(heard, what)]).toEqual([what, count(called, what)]);
    expect(count(heard, "knees")).toBeGreaterThan(0);
    if (map === 2) expect(count(heard, "whistle")).toBeGreaterThan(3);
  });
